import { isBlockedAirport } from './matcher.mjs';

const API_BASE = 'https://api.travelpayouts.com';
const AVIASALES_BASE = 'https://www.aviasales.com';
const REQUEST_TIMEOUT_MS = 12_000;

/**
 * Monta link de reserva preservando o marker de afiliado da Travelpayouts.
 * @param {string | null | undefined} linkPath
 * @param {string} [marker]
 * @returns {string}
 */
export function buildAffiliateUrl(linkPath, marker = '') {
  if (!linkPath) return '';
  let fullUrl;
  if (/^https?:\/\//i.test(linkPath)) {
    fullUrl = linkPath;
  } else {
    fullUrl = `${AVIASALES_BASE}${linkPath.startsWith('/') ? '' : '/'}${linkPath}`;
  }
  if (!marker) return fullUrl;
  try {
    const url = new URL(fullUrl);
    if (!url.searchParams.has('marker')) {
      url.searchParams.set('marker', marker);
    }
    return url.toString();
  } catch {
    return fullUrl;
  }
}

/**
 * Normaliza um item retornado pela Travelpayouts Data API v3.
 * Descarta expirados e aeroportos bloqueados (STN).
 */
export function normalizeOffer(raw, { tripType = 'roundtrip', marker = '', now = new Date() } = {}) {
  if (!raw || typeof raw !== 'object') return null;

  const expiresAt = raw.expires_at || raw.expiresAt || null;
  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs) && expMs < now.getTime()) {
      return null;
    }
  }

  const origin = String(raw.origin_airport || raw.origin || '').toUpperCase();
  const destination = String(raw.destination_airport || raw.destination || '').toUpperCase();
  if (!origin || !destination) return null;
  if (isBlockedAirport(origin) || isBlockedAirport(destination)) return null;

  const price = Number(raw.price ?? raw.value);
  if (!Number.isFinite(price) || price <= 0) return null;

  const departureAt = raw.departure_at || raw.depart_date || '';
  if (!departureAt) return null;

  const transfers = Number.isFinite(raw.transfers)
    ? raw.transfers
    : Number.isFinite(raw.number_of_changes)
      ? raw.number_of_changes
      : 0;

  const url = buildAffiliateUrl(raw.link, marker);

  if (tripType === 'oneway') {
    return {
      origin,
      destination,
      cityOrigin: raw.origin || origin,
      cityDestination: raw.destination || destination,
      departureAt,
      price,
      airline: raw.airline || raw.gate || '',
      flightNumber: raw.flight_number ? `${raw.airline || ''}${raw.flight_number}` : '',
      transfers,
      durationMinutes: Number.isFinite(raw.duration) ? raw.duration : null,
      url,
      expiresAt,
    };
  }

  const returnAt = raw.return_at || raw.return_date || '';
  if (!returnAt) return null;

  const returnTransfers = Number.isFinite(raw.return_transfers)
    ? raw.return_transfers
    : Number.isFinite(raw.transfers)
      ? raw.transfers
      : null;

  return {
    origin,
    destination,
    cityOrigin: raw.origin || origin,
    cityDestination: raw.destination || destination,
    departureAt,
    returnAt,
    price,
    airline: raw.airline || '',
    flightNumber: raw.flight_number ? `${raw.airline || ''}${raw.flight_number}` : '',
    transfers,
    returnTransfers,
    durationMinutes: Number.isFinite(raw.duration) ? raw.duration : null,
    url,
    expiresAt,
  };
}

/**
 * Faz requisição JSON com timeout e 1 retry para falhas transitórias (5xx/rede).
 */
async function fetchJsonWithRetry(url, { token, fetchImpl = fetch, retries = 1 } = {}) {
  const headers = {
    'Accept-Encoding': 'gzip, deflate',
    Accept: 'application/json',
  };
  if (token) headers['X-Access-Token'] = token;

  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetchImpl(url, { headers, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        const err = new Error(`Travelpayouts HTTP ${res.status}`);
        err.status = res.status;
        if (res.status >= 500 && attempt < retries) {
          lastErr = err;
          continue;
        }
        throw err;
      }
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries && (!err.status || err.status >= 500)) {
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr;
}

/**
 * Consulta /aviasales/v3/prices_for_dates.
 */
export async function fetchPricesForDates(
  {
    origin,
    destination = '',
    departureAt = '',
    returnAt = '',
    oneWay = false,
    direct = false,
    currency = 'eur',
    sorting = 'price',
    limit = 100,
    unique = false,
  },
  { token, marker = '', fetchImpl = fetch, now = new Date() } = {}
) {
  const qs = new URLSearchParams({
    origin,
    currency,
    one_way: String(Boolean(oneWay)),
    sorting,
    limit: String(limit),
    unique: String(Boolean(unique)),
  });
  if (destination) qs.set('destination', destination);
  if (departureAt) qs.set('departure_at', departureAt);
  if (!oneWay && returnAt) qs.set('return_at', returnAt);
  if (direct) qs.set('direct', 'true');

  const url = `${API_BASE}/aviasales/v3/prices_for_dates?${qs.toString()}`;
  const json = await fetchJsonWithRetry(url, { token, fetchImpl });
  const items = Array.isArray(json?.data) ? json.data : [];
  const tripType = oneWay ? 'oneway' : 'roundtrip';

  return items
    .map((item) => normalizeOffer(item, { tripType, marker, now }))
    .filter(Boolean);
}

/**
 * Consulta /aviasales/v3/grouped_prices (calendário mensal para voos longos).
 */
export async function fetchGroupedPrices(
  { origin, destination, groupBy = 'month', currency = 'eur', tripDuration },
  { token, marker = '', fetchImpl = fetch, now = new Date() } = {}
) {
  const qs = new URLSearchParams({
    origin,
    destination,
    group_by: groupBy,
    currency,
    one_way: 'false',
  });
  if (Number.isFinite(tripDuration) && tripDuration > 0) {
    qs.set('trip_duration', String(Math.round(tripDuration)));
  }
  const url = `${API_BASE}/aviasales/v3/grouped_prices?${qs.toString()}`;
  const json = await fetchJsonWithRetry(url, { token, fetchImpl });
  const rawMap = json?.data && typeof json.data === 'object' ? json.data : {};

  const out = [];
  for (const [key, entry] of Object.entries(rawMap)) {
    const normalized = normalizeOffer(entry, { tripType: 'roundtrip', marker, now });
    if (!normalized) continue;
    out.push({
      month: key.slice(0, 7),
      price: Math.round(normalized.price),
      airline: normalized.airline,
      transfers: normalized.transfers,
      origin: normalized.origin,
      destination: normalized.destination,
      departureAt: normalized.departureAt,
      returnAt: normalized.returnAt,
      url: normalized.url,
    });
  }
  return out.sort((a, b) => a.month.localeCompare(b.month));
}

/**
 * Busca modo Explorar (qualquer destino): tenta v3 sem destination;
 * se a API exigir destination ou vier vazio, faz fallback para /v2/prices/latest.
 */
export async function fetchExplorePrices(
  { origin, currency = 'eur', limit = 60 },
  { token, marker = '', fetchImpl = fetch, now = new Date() } = {}
) {
  try {
    const v3Results = await fetchPricesForDates(
      { origin, oneWay: false, currency, sorting: 'price', limit, unique: true },
      { token, marker, fetchImpl, now }
    );
    if (v3Results.length > 0) return v3Results;
  } catch {
    // Fallback abaixo para v2/prices/latest
  }

  const qs = new URLSearchParams({
    origin,
    currency,
    one_way: 'false',
    period_type: 'year',
    sorting: 'price',
    limit: String(limit),
    show_to_affiliates: 'true',
  });
  const url = `${API_BASE}/v2/prices/latest?${qs.toString()}`;
  const json = await fetchJsonWithRetry(url, { token, fetchImpl });
  const items = Array.isArray(json?.data) ? json.data : [];

  return items
    .map((item) => normalizeOffer(item, { tripType: 'roundtrip', marker, now }))
    .filter(Boolean);
}

export function createTravelpayoutsClient({ token, marker = '', fetchImpl = fetch, now = new Date() }) {
  return {
    fetchPricesForDates: (params) => fetchPricesForDates(params, { token, marker, fetchImpl, now }),
    fetchGroupedPrices: (params) => fetchGroupedPrices(params, { token, marker, fetchImpl, now }),
    fetchExplorePrices: (params) => fetchExplorePrices(params, { token, marker, fetchImpl, now }),
  };
}
