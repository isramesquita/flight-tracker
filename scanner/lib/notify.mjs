import { addDays, diffNights, toDateOnly } from './date.mjs';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatDateBr(dateStr) {
  const clean = toDateOnly(dateStr);
  if (!clean) return '';
  const [, m, d] = clean.split('-');
  return `${d}/${m}`;
}

function formatTimeShort(iso) {
  if (!iso || typeof iso !== 'string') return '';
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

function weekdayShortPt(dateStr) {
  const names = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const [y, m, d] = toDateOnly(dateStr).split('-').map(Number);
  return names[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function stopsLabel(transfers) {
  if (!Number.isFinite(transfers) || transfers <= 0) return 'direto';
  return transfers === 1 ? '1 escala' : `${transfers} escalas`;
}

const AIRPORT_CITY_GROUPS = {
  LHR: 'LON',
  LGW: 'LON',
  LTN: 'LON',
  LCY: 'LON',
};

function normalizeDedupAirport(code) {
  const upper = String(code || '').toUpperCase();
  return AIRPORT_CITY_GROUPS[upper] || upper;
}

/**
 * Filtra candidatos que realmente merecem virar aviso no Telegram.
 *
 * Regras:
 * - Alertas curta / longa / evento: mesma rota (alertId + origem + destino + retorno,
 *   agrupando aeroportos da mesma cidade como Londres -> LON) com data de ida dentro de
 *   ±2 dias nos últimos 14 dias é suprimida, a menos que total <= 90% do menor preço já
 *   avisado para aquela janela.
 * - Alerta explorar: mesma cidade destino nos últimos 30 dias é suprimida,
 *   a menos que total <= 90% do último preço avisado.
 */
export function filterNewAlerts({ candidates, notified = [], today, isExplore = false }) {
  const fresh = [];
  const skipped = [];

  for (const cand of candidates || []) {
    if (isExplore) {
      const cityKey = cand.cityDestination || cand.destination;
      const matches = notified.filter((n) => {
        if (n.alertId !== cand.alertId) return false;
        const nCity = n.cityDestination || n.destination;
        if (nCity !== cityKey) return false;
        const ageDays = diffNights(toDateOnly(n.sentAt), today);
        return ageDays <= 30;
      });
      if (matches.length === 0) {
        fresh.push(cand);
        continue;
      }
      const lowestSent = Math.min(...matches.map((m) => Number(m.total)));
      if (cand.total <= lowestSent * 0.9) {
        fresh.push(cand);
      } else {
        skipped.push(cand);
      }
      continue;
    }

    const depDate = toDateOnly(cand.departureDate || cand.departureAt);
    const candOrig = normalizeDedupAirport(cand.origin);
    const candDest = normalizeDedupAirport(cand.destination);
    const candRetOrig = normalizeDedupAirport(cand.returnOrigin || cand.destination);
    const candRetDest = normalizeDedupAirport(cand.returnDestination || cand.origin);

    const matches = notified.filter((n) => {
      if (n.alertId !== cand.alertId) return false;
      if (
        normalizeDedupAirport(n.origin) !== candOrig ||
        normalizeDedupAirport(n.destination) !== candDest
      ) {
        return false;
      }
      if (normalizeDedupAirport(n.returnOrigin || n.destination) !== candRetOrig) {
        return false;
      }
      if (normalizeDedupAirport(n.returnDestination || n.origin) !== candRetDest) {
        return false;
      }
      const ageDays = diffNights(toDateOnly(n.sentAt), today);
      if (ageDays > 14) return false;
      const dayDiff = Math.abs(diffNights(toDateOnly(n.departureDate), depDate));
      return dayDiff <= 2;
    });

    if (matches.length === 0) {
      fresh.push(cand);
      continue;
    }
    const lowestSent = Math.min(...matches.map((m) => Number(m.total)));
    if (cand.total <= lowestSent * 0.9) {
      fresh.push(cand);
    } else {
      skipped.push(cand);
    }
  }

  return { fresh, skipped };
}

/**
 * Remove registros antigos de notificações enviadas.
 */
export function pruneNotified(notified, today) {
  return (notified || []).filter((n) => {
    const age = diffNights(toDateOnly(n.sentAt), today);
    if (age > 45) return false;
    if (n.departureDate && toDateOnly(n.departureDate) < addDays(today, -3)) {
      return false;
    }
    return true;
  });
}

/**
 * Mantém no máximo `maxDays` dias de histórico diário e últimas 120 entradas de achados.
 */
export function pruneHistory(history, today, maxDays = 180) {
  const cutoff = addDays(today, -maxDays);
  const daily = {};
  for (const [alertId, entries] of Object.entries(history?.daily || {})) {
    daily[alertId] = (entries || [])
      .filter((e) => e?.date && e.date >= cutoff)
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  const findings = (history?.findings || [])
    .filter((f) => f?.date && f.date >= cutoff)
    .slice(0, 120);
  return { daily, findings };
}

/**
 * Formata uma mensagem HTML enxuta para o Telegram.
 */
export function formatTelegramMessage({ findings, group = 'voos' }) {
  const lines = [];

  for (const item of findings) {
    const { alert, offer, extras = [], reason } = item;

    if (alert.type === 'explorar') {
      lines.push(
        `🧭 <b>${escapeHtml(alert.name)}</b> — destinos abaixo de €${alert.ceiling}:`
      );
      const exploreList = [offer, ...extras].slice(0, 8);
      for (const ex of exploreList) {
        const dest = escapeHtml(ex.cityDestination || ex.destination);
        const orig = escapeHtml(ex.origin);
        const dateRange = `${formatDateBr(ex.departureDate)}–${formatDateBr(ex.returnDate)}`;
        const link = ex.url
          ? `<a href="${escapeHtml(ex.url)}">Ver oferta</a>`
          : '';
        lines.push(`• <b>${dest}</b> €${ex.total} (${orig}, ${dateRange}) ${link}`);
      }
      lines.push('⚠️ <i>Preço de cache — confirme bagagem e valor final no link.</i>');
      lines.push('');
      continue;
    }

    const sepBadge = offer.bookingType === 'separate' ? ' <i>(ida+volta separadas)</i>' : '';
    const routeLabel = offer.isOpenJaw
      ? `${offer.origin}→${offer.destination} / ${offer.returnOrigin}→${offer.returnDestination}`
      : `${offer.origin}→${offer.destination}`;

    const outTime = formatTimeShort(offer.departureAt);
    const retTime = formatTimeShort(offer.returnAt);
    const depLabel = `${weekdayShortPt(offer.departureDate)} ${formatDateBr(offer.departureDate)}${outTime ? ` ${outTime}` : ''}`;
    const retLabel = `${weekdayShortPt(offer.returnDate)} ${formatDateBr(offer.returnDate)}${retTime ? ` ${retTime}` : ''}`;

    const reasonText =
      reason === 'median'
        ? `Abaixo da mediana (teto €${alert.ceiling})`
        : `Teto €${alert.ceiling}`;

    lines.push(
      `✈️ <b>${escapeHtml(alert.name)} · €${offer.total}</b>${sepBadge}`
    );
    lines.push(`${escapeHtml(routeLabel)} · ${depLabel} → ${retLabel}`);
    lines.push(
      `${escapeHtml(offer.airline || '—')} · ${stopsLabel(offer.transfers)}${
        offer.bookingType === 'separate'
          ? ` / ${stopsLabel(offer.return?.transfers)}`
          : ''
      }`
    );

    if (offer.bookingType === 'separate') {
      lines.push(
        `${reasonText}. Ida €${offer.outbound.price} + Volta €${offer.return.price} + desloc. €${offer.groundCost}.`
      );
    } else {
      lines.push(
        `${reasonText}. Voo €${offer.flightPrice} + desloc. €${offer.groundCost}.`
      );
    }

    if (extras.length > 0) {
      const extraText = extras
        .slice(0, 2)
        .map((e) => {
          const r = e.isOpenJaw
            ? `${e.origin}→${e.destination}/${e.returnOrigin}→${e.returnDestination}`
            : `${e.origin}→${e.destination}`;
          return `${r} ${formatDateBr(e.departureDate)}–${formatDateBr(e.returnDate)} (€${e.total})`;
        })
        .join('; ');
      lines.push(`Outras opções: ${escapeHtml(extraText)}`);
    }

    if (alert.type === 'longa' && (offer.origin === 'LIS' || offer.origin === 'OPO')) {
      lines.push('ℹ️ Exige voo separado até Portugal.');
    }

    if (offer.bookingType === 'separate') {
      lines.push('⚠️ <i>2 reservas independentes · preço de cache — confirme bagagem e valor final nos links.</i>');
      const links = [];
      if (offer.outbound?.url) {
        links.push(`<a href="${escapeHtml(offer.outbound.url)}">Reservar ida (€${offer.outbound.price})</a>`);
      }
      if (offer.return?.url) {
        links.push(`<a href="${escapeHtml(offer.return.url)}">Reservar volta (€${offer.return.price})</a>`);
      }
      if (links.length > 0) lines.push(links.join(' · '));
    } else {
      lines.push('⚠️ <i>Preço de cache — confirme bagagem e valor final no link.</i>');
      if (offer.url) {
        lines.push(`<a href="${escapeHtml(offer.url)}">Ver e reservar</a>`);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim() || `Flight Tracker (${group}): sem novidades.`;
}

/**
 * Envia mensagem HTML para o chat configurado no Telegram Bot API.
 */
export async function sendTelegramMessage({
  text,
  token,
  chatId,
  fetchImpl = fetch,
}) {
  if (!token || !chatId) {
    throw new Error('TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID ausente.');
  }
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Telegram HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
  return true;
}
