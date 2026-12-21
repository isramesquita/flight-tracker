import {
  diffNights,
  getAlertWindow,
  getHourFromIso,
  getWeekday,
  toDateOnly,
} from './date.mjs';
import { computeGroundCost } from './pricing.mjs';

const BLOCKED_AIRPORTS = new Set(['STN']);

export function isBlockedAirport(code) {
  return BLOCKED_AIRPORTS.has(String(code || '').toUpperCase());
}

/**
 * Regras padrão de dias, horário e escalas por tipo de alerta.
 * @param {any} alert
 */
export function getAlertRules(alert) {
  const isCurta = alert.type === 'curta';
  const isExplorar = alert.type === 'explorar';
  const isLonga = alert.type === 'longa';

  return {
    flyDays: Array.isArray(alert.flyDays)
      ? alert.flyDays
      : isCurta || isExplorar
        ? [4, 5] // qui, sex
        : null,
    retFlyDays: Array.isArray(alert.retFlyDays)
      ? alert.retFlyDays
      : isCurta || isExplorar
        ? [0, 1, 2] // dom, seg, ter
        : null,
    minDepHour: Number.isFinite(alert.minDepHour)
      ? alert.minDepHour
      : isCurta || isExplorar
        ? 17
        : null,
    maxStops: Number.isFinite(alert.maxStops)
      ? alert.maxStops
      : isLonga
        ? 2
        : 1,
  };
}

/**
 * Verifica se uma perna (só-ida ou só-volta) passa nos filtros do alerta.
 * @param {any} leg
 * @param {any} alert
 * @param {string} today
 * @param {'out' | 'ret'} side
 * @returns {boolean}
 */
export function filterLeg(leg, alert, today, side) {
  if (!leg) return false;
  if (isBlockedAirport(leg.origin) || isBlockedAirport(leg.destination)) return false;

  const depDate = toDateOnly(leg.departureAt);
  if (!depDate) return false;

  const win = getAlertWindow(alert, today);
  if (win.expired) return false;

  if (side === 'out') {
    if (depDate < win.depFrom || depDate > win.depTo) return false;
  } else {
    if (depDate < win.retFrom || depDate > win.retTo) return false;
  }

  const rules = getAlertRules(alert);
  if (Number.isFinite(leg.transfers) && leg.transfers > rules.maxStops) return false;

  if (side === 'out') {
    if (rules.flyDays && !rules.flyDays.includes(getWeekday(depDate))) return false;
    if (rules.minDepHour !== null) {
      const hour = getHourFromIso(leg.departureAt);
      // A Travelpayouts v3 costuma trazer hora; se não vier, não descartamos injustamente
      if (hour !== null && hour < rules.minDepHour) return false;
    }
  } else if (rules.retFlyDays && !rules.retFlyDays.includes(getWeekday(depDate))) {
    return false;
  }

  return true;
}

/**
 * Verifica se uma passagem ida+volta combinada passa nos filtros do alerta.
 * @param {any} offer
 * @param {any} alert
 * @param {string} today
 * @returns {boolean}
 */
export function filterRoundtrip(offer, alert, today) {
  if (!offer) return false;
  if (isBlockedAirport(offer.origin) || isBlockedAirport(offer.destination)) return false;

  const depDate = toDateOnly(offer.departureAt);
  const retDate = toDateOnly(offer.returnAt);
  if (!depDate || !retDate) return false;

  const win = getAlertWindow(alert, today);
  if (win.expired) return false;
  if (depDate < win.depFrom || depDate > win.depTo) return false;

  const rules = getAlertRules(alert);

  if (alert.windowMode === 'datas') {
    if (retDate < win.retFrom || retDate > win.retTo) return false;
  } else {
    const nights = diffNights(depDate, retDate);
    if (nights < alert.nightsFrom || nights > alert.nightsTo) return false;
  }

  if (Number.isFinite(offer.transfers) && offer.transfers > rules.maxStops) return false;
  if (Number.isFinite(offer.returnTransfers) && offer.returnTransfers > rules.maxStops) {
    return false;
  }

  if (rules.flyDays && !rules.flyDays.includes(getWeekday(depDate))) return false;
  if (rules.retFlyDays && !rules.retFlyDays.includes(getWeekday(retDate))) return false;

  if (rules.minDepHour !== null) {
    const hour = getHourFromIso(offer.departureAt);
    if (hour !== null && hour < rules.minDepHour) return false;
  }

  return true;
}

/**
 * Enriquecimento padrão de uma oferta roundtrip com custo de deslocamento.
 */
export function enrichRoundtripOffer(raw, alert, airportsMap) {
  const departureDate = toDateOnly(raw.departureAt);
  const returnDate = toDateOnly(raw.returnAt);
  const ground = computeGroundCost({
    alert,
    airportsMap,
    bookingType: 'roundtrip',
    outOrigin: raw.origin,
    outDest: raw.destination,
  });

  const flightPrice = Math.round(raw.price);
  const total = Math.round((flightPrice + ground.total) * 100) / 100;

  return {
    bookingType: 'roundtrip',
    isOpenJaw: false,
    origin: raw.origin,
    destination: raw.destination,
    returnOrigin: raw.destination,
    returnDestination: raw.origin,
    departureAt: raw.departureAt,
    returnAt: raw.returnAt,
    departureDate,
    returnDate,
    nights: diffNights(departureDate, returnDate),
    flightPrice,
    groundCost: ground.total,
    groundOut: ground.outCost,
    groundRet: 0,
    total,
    airline: raw.airline || '',
    transfers: Number.isFinite(raw.transfers) ? raw.transfers : 0,
    returnTransfers: Number.isFinite(raw.returnTransfers) ? raw.returnTransfers : null,
    url: raw.url || '',
    expiresAt: raw.expiresAt || null,
    outbound: {
      origin: raw.origin,
      destination: raw.destination,
      departureAt: raw.departureAt,
      price: flightPrice,
      airline: raw.airline || '',
      transfers: Number.isFinite(raw.transfers) ? raw.transfers : 0,
      url: raw.url || '',
    },
    return: {
      origin: raw.destination,
      destination: raw.origin,
      departureAt: raw.returnAt,
      price: null,
      airline: raw.airline || '',
      transfers: Number.isFinite(raw.returnTransfers) ? raw.returnTransfers : null,
      url: raw.url || '',
    },
  };
}

/**
 * Reduz pernas duplicadas mantendo apenas as N mais baratas por (origin, destination, date).
 */
function keepCheapestLegs(legs, perKey = 1) {
  const buckets = new Map();
  for (const leg of legs) {
    const key = `${leg.origin}|${leg.destination}|${toDateOnly(leg.departureAt)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(leg);
  }
  const out = [];
  for (const list of buckets.values()) {
    list.sort((a, b) => a.price - b.price);
    out.push(...list.slice(0, perKey));
  }
  return out;
}

/**
 * Cruza pernas só-ida + só-volta em ofertas combinadas, respeitando noites/datas e allowOpenJaw.
 * @param {object} params
 * @param {any[]} params.outLegs
 * @param {any[]} params.retLegs
 * @param {any} params.alert
 * @param {Map<string, any>} params.airportsMap
 * @param {number} [params.maxResults]
 */
export function buildSeparateOffers({
  outLegs,
  retLegs,
  alert,
  airportsMap,
  maxResults = 30,
}) {
  const allowOpenJaw = alert.allowOpenJaw !== false;
  const trimmedOut = keepCheapestLegs(outLegs || [], 1)
    .sort((a, b) => a.price - b.price)
    .slice(0, 120);
  const trimmedRet = keepCheapestLegs(retLegs || [], 1)
    .sort((a, b) => a.price - b.price)
    .slice(0, 120);

  const combos = [];

  for (const outLeg of trimmedOut) {
    const depDate = toDateOnly(outLeg.departureAt);
    if (!depDate) continue;

    for (const retLeg of trimmedRet) {
      const retDate = toDateOnly(retLeg.departureAt);
      if (!retDate || retDate < depDate) continue;

      const sameEndpoints =
        outLeg.origin === retLeg.destination && outLeg.destination === retLeg.origin;
      if (!allowOpenJaw && !sameEndpoints) continue;

      if (alert.windowMode === 'datas') {
        if (alert.retFrom && retDate < toDateOnly(alert.retFrom)) continue;
        if (alert.retTo && retDate > toDateOnly(alert.retTo)) continue;
      } else {
        const nights = diffNights(depDate, retDate);
        if (nights < alert.nightsFrom || nights > alert.nightsTo) continue;
      }

      const ground = computeGroundCost({
        alert,
        airportsMap,
        bookingType: 'separate',
        outOrigin: outLeg.origin,
        outDest: outLeg.destination,
        retOrigin: retLeg.origin,
        retDest: retLeg.destination,
      });

      const outPrice = Math.round(outLeg.price);
      const retPrice = Math.round(retLeg.price);
      const flightPrice = outPrice + retPrice;
      const total = Math.round((flightPrice + ground.total) * 100) / 100;

      const airlines = [outLeg.airline, retLeg.airline].filter(Boolean);
      const airlineLabel = [...new Set(airlines)].join(' + ');

      combos.push({
        bookingType: 'separate',
        isOpenJaw: !sameEndpoints,
        origin: outLeg.origin,
        destination: outLeg.destination,
        returnOrigin: retLeg.origin,
        returnDestination: retLeg.destination,
        departureAt: outLeg.departureAt,
        returnAt: retLeg.departureAt,
        departureDate: depDate,
        returnDate: retDate,
        nights: diffNights(depDate, retDate),
        flightPrice,
        groundCost: ground.total,
        groundOut: ground.outCost,
        groundRet: ground.retCost,
        total,
        airline: airlineLabel,
        transfers: Number.isFinite(outLeg.transfers) ? outLeg.transfers : 0,
        returnTransfers: Number.isFinite(retLeg.transfers) ? retLeg.transfers : 0,
        url: outLeg.url || '',
        expiresAt: outLeg.expiresAt || retLeg.expiresAt || null,
        outbound: {
          origin: outLeg.origin,
          destination: outLeg.destination,
          departureAt: outLeg.departureAt,
          price: outPrice,
          airline: outLeg.airline || '',
          transfers: Number.isFinite(outLeg.transfers) ? outLeg.transfers : 0,
          url: outLeg.url || '',
        },
        return: {
          origin: retLeg.origin,
          destination: retLeg.destination,
          departureAt: retLeg.departureAt,
          price: retPrice,
          airline: retLeg.airline || '',
          transfers: Number.isFinite(retLeg.transfers) ? retLeg.transfers : 0,
          url: retLeg.url || '',
        },
      });
    }
  }

  combos.sort((a, b) => a.total - b.total || a.nights - b.nights);

  // Deduplica combinações idênticas de rota+datas mantendo a mais barata
  const seen = new Set();
  const unique = [];
  for (const c of combos) {
    const key = `${c.origin}|${c.destination}|${c.returnOrigin}|${c.returnDestination}|${c.departureDate}|${c.returnDate}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
    if (unique.length >= maxResults) break;
  }
  return unique;
}

/**
 * Une e ordena ofertas roundtrip e separate conforme alert.tripMode.
 */
export function rankAlertOffers({ roundtripOffers = [], separateOffers = [], alert }) {
  const mode = alert?.tripMode || 'both';
  let pool = [];
  if (mode === 'roundtrip') {
    pool = [...roundtripOffers];
  } else if (mode === 'separate') {
    pool = [...separateOffers];
  } else {
    pool = [...roundtripOffers, ...separateOffers];
  }
  return pool.sort((a, b) => {
    if (a.total !== b.total) return a.total - b.total;
    // Em empate, prefere ida+volta combinada (1 reserva só)
    if (a.bookingType !== b.bookingType) return a.bookingType === 'roundtrip' ? -1 : 1;
    return 0;
  });
}
