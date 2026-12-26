import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getAlertWindow,
  getViennaNowIso,
  getViennaToday,
  listDatesInRange,
  listMonthsInRange,
  diffNights,
} from './lib/date.mjs';
import { buildAirportsMap, isDeal } from './lib/pricing.mjs';
import {
  buildSeparateOffers,
  enrichRoundtripOffer,
  filterLeg,
  filterRoundtrip,
  rankAlertOffers,
} from './lib/matcher.mjs';
import { createTravelpayoutsClient } from './lib/travelpayouts.mjs';
import { createMockApi } from './lib/fixtures.mjs';
import {
  filterNewAlerts,
  formatTelegramMessage,
  pruneHistory,
  pruneNotified,
  sendTelegramMessage,
} from './lib/notify.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = { group: 'all', dryRun: false, mock: false, writeMock: false };
  for (const a of argv) {
    if (a.startsWith('--group=')) args.group = a.split('=')[1];
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--mock') args.mock = true;
    else if (a === '--write-mock') args.writeMock = true;
  }
  return args;
}

async function readJson(relPath, fallback) {
  const full = path.join(ROOT, relPath);
  try {
    const txt = await fs.readFile(full, 'utf8');
    return JSON.parse(txt);
  } catch {
    return fallback;
  }
}

async function writeJson(relPath, value) {
  const full = path.join(ROOT, relPath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function belongsToGroup(alert, group) {
  if (group === 'all') return true;
  if (group === 'curtas') return alert.type === 'curta' || alert.type === 'evento';
  if (group === 'longas') return alert.type === 'longa' || alert.type === 'explorar';
  return true;
}

function getLast30DailyPrices(history, alertId, today) {
  const entries = history?.daily?.[alertId] || [];
  return entries
    .filter((e) => diffNights(e.date, today) >= 0 && diffNights(e.date, today) <= 30 && Number.isFinite(e.price))
    .map((e) => e.price);
}

/**
 * Executa tarefas assíncronas com concorrência máxima controlada.
 */
async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  async function worker() {
    while (nextIdx < items.length) {
      const i = nextIdx;
      nextIdx += 1;
      results[i] = await fn(items[i], i);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

const EVENT_CITY_FALLBACK = {
  BSL: 'EAP',
};

/**
 * Para eventos com janela curta (<= 7 dias), consulta cada data exata (YYYY-MM-DD)
 * para não perder as datas do evento dentro do limit=100 do mês inteiro.
 */
export function getQueryPeriods(fromDate, toDate) {
  if (!fromDate || !toDate) return [''];
  if (diffNights(fromDate, toDate) <= 7) {
    const dates = listDatesInRange(fromDate, toDate, 8);
    if (dates.length > 0) return dates;
  }
  return listMonthsInRange(fromDate, toDate).slice(0, 2);
}

async function fetchWithEventFallback(api, params, isEvent) {
  const raw = await api.fetchPricesForDates(params);
  if (raw.length > 0 || !isEvent) return raw;

  const altOrig = EVENT_CITY_FALLBACK[params.origin];
  const altDest = EVENT_CITY_FALLBACK[params.destination];
  if (!altOrig && !altDest) return raw;

  return api.fetchPricesForDates({
    ...params,
    origin: altOrig || params.origin,
    destination: altDest || params.destination,
  });
}

/**
 * Executa a busca e avaliação de um alerta específico.
 */
export async function scanAlert({ alert, api, airportsMap, today, history }) {
  const win = getAlertWindow(alert, today);
  if (win.expired) {
    return { status: 'expired', offers: [], monthly: [], errors: [], best: null };
  }

  const errors = [];
  const tripMode = alert.tripMode || (alert.type === 'explorar' ? 'roundtrip' : 'both');

  // --- MODO EXPLORAR ---
  if (alert.type === 'explorar') {
    const allOffers = [];
    for (const origin of alert.origins || []) {
      try {
        const raw = await api.fetchExplorePrices({ origin, limit: 60 });
        for (const item of raw) {
          if (!filterRoundtrip(item, alert, today)) continue;
          allOffers.push({
            ...enrichRoundtripOffer(item, alert, airportsMap),
            cityDestination: item.cityDestination || item.destination,
          });
        }
      } catch (err) {
        errors.push(`Explorar ${origin}: ${err.message}`);
      }
    }

    // Menor preço comparável por cidade de destino
    const byCity = new Map();
    for (const o of allOffers) {
      const city = o.cityDestination || o.destination;
      const prev = byCity.get(city);
      if (!prev || o.total < prev.total) byCity.set(city, o);
    }
    const ranked = [...byCity.values()].sort((a, b) => a.total - b.total);
    return {
      status: errors.length > 0 && ranked.length === 0 ? 'error' : 'ok',
      offers: ranked.slice(0, 12),
      monthly: [],
      errors,
      best: ranked[0] || null,
      median: null,
    };
  }

  // --- CURTA / EVENTO / LONGA ---
  const roundtripOffers = [];
  const outLegs = [];
  const retLegs = [];
  const monthlyByMonth = new Map();

  // Na v3, omitir departure_at com limit=100 traz os mais baratos de todo o horizonte;
  // em evento com datas fixas, consultamos por data exata (janela <= 7d) ou mês para evitar
  // que tarifas de outros dias do mês ocupem o limit=100.
  const isEvent = alert.windowMode === 'datas';
  const depPeriods = isEvent ? getQueryPeriods(win.depFrom, win.depTo) : [''];
  const retPeriods = isEvent ? getQueryPeriods(win.retFrom, win.retTo) : [''];

  const pairs = [];
  for (const origin of alert.origins || []) {
    for (const destination of alert.destinations || []) {
      pairs.push([origin, destination]);
    }
  }

  const jobs = [];

  // 1) Roundtrip combinadas
  if (tripMode === 'both' || tripMode === 'roundtrip') {
    for (const [origin, destination] of pairs) {
      for (const depPeriod of depPeriods) {
        jobs.push(async () => {
          try {
            const raw = await fetchWithEventFallback(
              api,
              {
                origin,
                destination,
                departureAt: depPeriod,
                oneWay: false,
                limit: 100,
              },
              isEvent
            );
            for (const item of raw) {
              if (!filterRoundtrip(item, alert, today)) continue;
              roundtripOffers.push(enrichRoundtripOffer(item, alert, airportsMap));
            }
          } catch (err) {
            errors.push(`RT ${origin}→${destination}${depPeriod ? ` (${depPeriod})` : ''}: ${err.message}`);
          }
        });
      }
    }
  }

  // 2) Pernas separadas (só-ida + só-volta)
  if (tripMode === 'both' || tripMode === 'separate') {
    for (const [origin, destination] of pairs) {
      for (const depPeriod of depPeriods) {
        jobs.push(async () => {
          try {
            const rawOut = await fetchWithEventFallback(
              api,
              {
                origin,
                destination,
                departureAt: depPeriod,
                oneWay: true,
                limit: 100,
              },
              isEvent
            );
            for (const leg of rawOut) {
              if (filterLeg(leg, alert, today, 'out')) outLegs.push(leg);
            }
          } catch (err) {
            errors.push(`OW ida ${origin}→${destination}${depPeriod ? ` (${depPeriod})` : ''}: ${err.message}`);
          }
        });
      }

      for (const retPeriod of retPeriods) {
        jobs.push(async () => {
          try {
            const rawRet = await fetchWithEventFallback(
              api,
              {
                origin: destination,
                destination: origin,
                departureAt: retPeriod,
                oneWay: true,
                limit: 100,
              },
              isEvent
            );
            for (const leg of rawRet) {
              if (filterLeg(leg, alert, today, 'ret')) retLegs.push(leg);
            }
          } catch (err) {
            errors.push(`OW volta ${destination}→${origin}${retPeriod ? ` (${retPeriod})` : ''}: ${err.message}`);
          }
        });
      }
    }
  }

  // 3) Grade mensal para voos longos (Rio, Auckland)
  if (alert.type === 'longa') {
    const tripDuration = Math.round(((alert.nightsFrom || 14) + (alert.nightsTo || 14)) / 2);
    for (const [origin, destination] of pairs) {
      jobs.push(async () => {
        try {
          const grouped = await api.fetchGroupedPrices({
            origin,
            destination,
            groupBy: 'month',
            tripDuration,
          });
          for (const g of grouped) {
            const groundCost = airportsMap.get(origin)?.cost || 0;
            const total = Math.round(g.price + groundCost);
            const prev = monthlyByMonth.get(g.month);
            if (!prev || total < prev.total) {
              monthlyByMonth.set(g.month, { ...g, origin, total, groundCost });
            }
          }
        } catch (err) {
          errors.push(`Mensal ${origin}→${destination}: ${err.message}`);
        }
      });
    }
  }

  await mapWithConcurrency(jobs, 6, (fn) => fn());

  const separateOffers =
    tripMode === 'both' || tripMode === 'separate'
      ? buildSeparateOffers({ outLegs, retLegs, alert, airportsMap, maxResults: 25 })
      : [];

  const ranked = rankAlertOffers({ roundtripOffers, separateOffers, alert });

  // Deduplica por (rota, datas) mantendo a opção mais barata (seja roundtrip ou separate)
  const dedup = [];
  const seen = new Set();
  for (const o of ranked) {
    const k = `${o.origin}|${o.destination}|${o.returnOrigin}|${o.returnDestination}|${o.departureDate}|${o.returnDate}`;
    if (seen.has(k)) continue;
    seen.add(k);
    dedup.push(o);
    if (dedup.length >= 12) break;
  }

  const dailyPrices = getLast30DailyPrices(history, alert.id, today);
  const best = dedup[0] || null;
  const dealInfo = best
    ? isDeal({ candidateTotal: best.total, ceiling: alert.ceiling, dailyPricesLast30: dailyPrices })
    : { isDeal: false, reason: null, median: null };

  return {
    status: errors.length > 0 && dedup.length === 0 ? 'error' : 'ok',
    offers: dedup,
    monthly: [...monthlyByMonth.values()].sort((a, b) => a.month.localeCompare(b.month)),
    errors,
    best,
    median: dealInfo.median,
    dealInfo,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const startedAt = Date.now();
  const now = new Date();
  const today = getViennaToday(now);
  const nowIso = getViennaNowIso(now);

  const token = process.env.TRAVELPAYOUTS_TOKEN || '';
  const marker = process.env.TRAVELPAYOUTS_MARKER || '';
  const tgToken = process.env.TELEGRAM_BOT_TOKEN || '';
  const tgChatId = process.env.TELEGRAM_CHAT_ID || '';

  if (!args.mock && !token) {
    console.error('Erro: TRAVELPAYOUTS_TOKEN não definido. Use --mock --dry-run para testar localmente.');
    process.exit(1);
  }

  const api = args.mock
    ? createMockApi({ now })
    : createTravelpayoutsClient({ token, marker, now });

  const airports = await readJson('config/airports.json', []);
  const alerts = await readJson('config/alerts.json', []);
  const latest = await readJson('data/latest.json', { updatedAt: null, isMock: false, alerts: {} });
  const historyRaw = await readJson('data/history.json', { daily: {}, findings: [] });
  const notifiedRaw = await readJson('data/notified.json', []);
  const runsRaw = await readJson('data/runs.json', []);

  const airportsMap = buildAirportsMap(airports);
  const history = pruneHistory(historyRaw, today, 180);
  let notified = pruneNotified(notifiedRaw, today);

  const targets = alerts.filter((a) => a.active && belongsToGroup(a, args.group));
  const findingsToNotify = [];
  const allErrors = [];

  for (const alert of targets) {
    const res = await scanAlert({ alert, api, airportsMap, today, history });
    if (res.errors.length > 0) allErrors.push(...res.errors);

    latest.alerts[alert.id] = {
      id: alert.id,
      name: alert.name,
      type: alert.type,
      tripMode: alert.tripMode || 'both',
      ceiling: alert.ceiling,
      status: res.status,
      updatedAt: nowIso,
      best: res.best,
      offers: res.offers,
      monthly: res.monthly,
      median: res.median ?? null,
      errorCount: res.errors.length,
    };

    // Atualiza série diária (mantém o menor preço do dia por alerta)
    if (res.best) {
      if (!history.daily[alert.id]) history.daily[alert.id] = [];
      const existing = history.daily[alert.id].find((e) => e.date === today);
      if (existing) {
        if (res.best.total < existing.price) {
          existing.price = res.best.total;
          existing.bookingType = res.best.bookingType;
        }
      } else {
        history.daily[alert.id].push({
          date: today,
          price: res.best.total,
          bookingType: res.best.bookingType,
        });
      }
    }

    // Avalia se gera alerta no Telegram
    if (alert.type === 'explorar') {
      const below = res.offers.filter((o) => o.total < alert.ceiling).map((o) => ({
        ...o,
        alertId: alert.id,
      }));
      const { fresh } = filterNewAlerts({
        candidates: below,
        notified,
        today,
        isExplore: true,
      });
      if (fresh.length > 0) {
        findingsToNotify.push({
          alert,
          offer: fresh[0],
          extras: fresh.slice(1, 8),
          reason: 'ceiling',
        });
        for (const f of fresh.slice(0, 8)) {
          notified.push({
            alertId: alert.id,
            origin: f.origin,
            destination: f.destination,
            cityDestination: f.cityDestination || f.destination,
            departureDate: f.departureDate,
            total: f.total,
            sentAt: today,
          });
          history.findings.unshift({
            date: today,
            at: nowIso,
            alertId: alert.id,
            alertName: alert.name,
            total: f.total,
            origin: f.origin,
            destination: f.cityDestination || f.destination,
            bookingType: f.bookingType,
            departureDate: f.departureDate,
            returnDate: f.returnDate,
            url: f.url,
          });
        }
      }
    } else if (res.offers.length > 0) {
      const dailyPrices = getLast30DailyPrices(history, alert.id, today);
      const qualifying = [];
      for (const o of res.offers) {
        const check = isDeal({
          candidateTotal: o.total,
          ceiling: alert.ceiling,
          dailyPricesLast30: dailyPrices,
        });
        if (check.isDeal) {
          qualifying.push({ ...o, alertId: alert.id, reason: check.reason });
        }
      }
      const { fresh } = filterNewAlerts({
        candidates: qualifying,
        notified,
        today,
        isExplore: false,
      });
      if (fresh.length > 0) {
        const main = fresh[0];
        const extras = fresh.slice(1, 3);
        findingsToNotify.push({
          alert,
          offer: main,
          extras,
          reason: main.reason,
        });
        for (const f of [main, ...extras]) {
          notified.push({
            alertId: alert.id,
            origin: f.origin,
            destination: f.destination,
            returnOrigin: f.returnOrigin,
            returnDestination: f.returnDestination,
            departureDate: f.departureDate,
            total: f.total,
            sentAt: today,
          });
          history.findings.unshift({
            date: today,
            at: nowIso,
            alertId: alert.id,
            alertName: alert.name,
            total: f.total,
            origin: f.origin,
            destination: f.destination,
            returnOrigin: f.returnOrigin,
            returnDestination: f.returnDestination,
            isOpenJaw: f.isOpenJaw,
            bookingType: f.bookingType,
            departureDate: f.departureDate,
            returnDate: f.returnDate,
            url: f.url,
            returnUrl: f.return?.url || '',
          });
        }
      }
    }
  }

  latest.updatedAt = nowIso;
  latest.isMock = Boolean(args.mock);

  // Ordena achados pelo maior desconto relativo ao teto
  findingsToNotify.sort(
    (a, b) =>
      (b.alert.ceiling - b.offer.total) / Math.max(1, b.alert.ceiling) -
      (a.alert.ceiling - a.offer.total) / Math.max(1, a.alert.ceiling)
  );

  const runRecord = {
    at: nowIso,
    group: args.group,
    durationMs: Date.now() - startedAt,
    alertsChecked: targets.length,
    findingsCount: findingsToNotify.length,
    errorCount: allErrors.length,
    errors: allErrors.slice(0, 10),
    isMock: Boolean(args.mock),
  };
  const runs = [runRecord, ...(runsRaw || [])].slice(0, 30);

  if (findingsToNotify.length > 0) {
    const message = formatTelegramMessage({ findings: findingsToNotify, group: args.group });
    if (args.dryRun || args.mock) {
      console.log('--- TELEGRAM PREVIEW ---');
      console.log(message);
      console.log('------------------------');
    } else if (tgToken && tgChatId) {
      await sendTelegramMessage({ text: message, token: tgToken, chatId: tgChatId });
      console.log(`Telegram enviado com ${findingsToNotify.length} alerta(s).`);
    } else {
      console.log('Telegram não configurado; achados salvos apenas em data/.');
    }
  } else {
    console.log('Sem novidades nesta rodada.');
  }

  if (allErrors.length > 0) {
    console.warn(`Erros parciais (${allErrors.length}):`, allErrors.slice(0, 5));
  }

  if (!args.dryRun || args.writeMock) {
    await writeJson('data/latest.json', latest);
    await writeJson('data/history.json', pruneHistory(history, today, 180));
    await writeJson('data/notified.json', notified);
    await writeJson('data/runs.json', runs);
    console.log('Arquivos data/*.json atualizados.');
  }
}

const isMainModule =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  main().catch((err) => {
    console.error('Scanner falhou:', err);
    process.exit(1);
  });
}
