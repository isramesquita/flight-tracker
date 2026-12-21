/**
 * Constrói um mapa IATA -> { code, name, cost }.
 * @param {Array<{ code: string, name: string, cost: number }>} airports
 * @returns {Map<string, { code: string, name: string, cost: number }>}
 */
export function buildAirportsMap(airports) {
  const map = new Map();
  for (const ap of airports || []) {
    if (!ap?.code) continue;
    map.set(ap.code.toUpperCase(), {
      code: ap.code.toUpperCase(),
      name: ap.name || ap.code.toUpperCase(),
      cost: Number(ap.cost) || 0,
    });
  }
  return map;
}

/**
 * Obtém o custo ida+volta cadastrado para um aeroporto (0 se não existir).
 * @param {Map<string, { cost: number }>} airportsMap
 * @param {string | null | undefined} code
 * @returns {number}
 */
export function getAirportCost(airportsMap, code) {
  if (!code) return 0;
  const entry = airportsMap.get(String(code).toUpperCase());
  return entry ? Number(entry.cost) || 0 : 0;
}

/**
 * Calcula o custo de deslocamento porta a porta.
 *
 * Para roundtrip:
 * - costMode "origem": custo(outOrigin)
 * - costMode "destino": custo(outDest)
 * - costMode "nenhum": 0
 *
 * Para separate (só-ida + só-volta):
 * Cada aeroporto da tabela representa ida+volta, então cada perna cobra metade (custo/2).
 * Assim PRG→OPO + OPO→PRG = 10 + 10 = €20, e PRG→OPO + LIS→BUD = 10 + 15 = €25.
 *
 * @param {object} params
 * @param {any} params.alert
 * @param {Map<string, { cost: number }>} params.airportsMap
 * @param {'roundtrip' | 'separate'} params.bookingType
 * @param {string} params.outOrigin
 * @param {string} params.outDest
 * @param {string} [params.retOrigin]
 * @param {string} [params.retDest]
 * @returns {{ total: number, outCost: number, retCost: number }}
 */
export function computeGroundCost({
  alert,
  airportsMap,
  bookingType,
  outOrigin,
  outDest,
  retOrigin,
  retDest,
}) {
  const mode = alert?.costMode || 'origem';
  if (mode === 'nenhum') {
    return { total: 0, outCost: 0, retCost: 0 };
  }

  if (bookingType === 'separate') {
    const outAirport = mode === 'destino' ? outDest : outOrigin;
    const retAirport = mode === 'destino' ? (retOrigin || outDest) : (retDest || outOrigin);
    const outCost = getAirportCost(airportsMap, outAirport) / 2;
    const retCost = getAirportCost(airportsMap, retAirport) / 2;
    return {
      total: Math.round((outCost + retCost) * 100) / 100,
      outCost: Math.round(outCost * 100) / 100,
      retCost: Math.round(retCost * 100) / 100,
    };
  }

  const target = mode === 'destino' ? outDest : outOrigin;
  const cost = getAirportCost(airportsMap, target);
  return { total: cost, outCost: cost, retCost: 0 };
}

/**
 * Calcula a mediana de uma lista numérica.
 * @param {number[]} values
 * @returns {number | null}
 */
export function computeMedian(values) {
  const clean = (values || []).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

/**
 * Avalia se um candidato é um achado (abaixo do teto ou <= 80% da mediana de 7+ dias).
 * @param {object} params
 * @param {number} params.candidateTotal
 * @param {number} params.ceiling
 * @param {number[]} [params.dailyPricesLast30]
 * @returns {{ isDeal: boolean, reason: 'ceiling' | 'median' | null, median: number | null }}
 */
export function isDeal({ candidateTotal, ceiling, dailyPricesLast30 = [] }) {
  const median = computeMedian(dailyPricesLast30);
  if (candidateTotal < ceiling) {
    return { isDeal: true, reason: 'ceiling', median };
  }
  if (dailyPricesLast30.length >= 7 && median !== null && candidateTotal <= median * 0.8) {
    return { isDeal: true, reason: 'median', median };
  }
  return { isDeal: false, reason: null, median };
}
