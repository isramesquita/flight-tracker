const VIENNA_TZ = 'Europe/Vienna';

/**
 * Retorna a data civil atual em Europe/Vienna no formato YYYY-MM-DD.
 * @param {Date} [now]
 * @returns {string}
 */
export function getViennaToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VIENNA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Retorna data/hora atual formatada em ISO-like com timezone de Viena.
 * @param {Date} [now]
 * @returns {string}
 */
export function getViennaNowIso(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VIENNA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZoneName: 'shortOffset',
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const rawOffset = map.timeZoneName || 'GMT+1';
  const match = rawOffset.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  let offset = '+01:00';
  if (match) {
    const sign = match[1];
    const hh = match[2].padStart(2, '0');
    const mm = (match[3] || '00').padStart(2, '0');
    offset = `${sign}${hh}:${mm}`;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}:${map.second}${offset}`;
}

/**
 * Extrai apenas a data YYYY-MM-DD de uma string ISO ou data simples.
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function toDateOnly(value) {
  if (!value || typeof value !== 'string') return '';
  return value.slice(0, 10);
}

/**
 * Converte YYYY-MM-DD para timestamp UTC à meia-noite (imune a DST).
 * @param {string} dateStr
 * @returns {number}
 */
function toUtcMidnightMs(dateStr) {
  const [y, m, d] = toDateOnly(dateStr).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Soma N dias civis a uma data YYYY-MM-DD.
 * @param {string} dateStr
 * @param {number} days
 * @returns {string}
 */
export function addDays(dateStr, days) {
  const dt = new Date(toUtcMidnightMs(dateStr) + days * 86_400_000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Diferença em noites (dias civis) entre ida e volta, imune a DST.
 * @param {string} depDate
 * @param {string} retDate
 * @returns {number}
 */
export function diffNights(depDate, retDate) {
  return Math.round((toUtcMidnightMs(retDate) - toUtcMidnightMs(depDate)) / 86_400_000);
}

/**
 * Dia da semana (0=dom, 1=seg, ..., 6=sáb) de uma data civil YYYY-MM-DD.
 * @param {string} dateStr
 * @returns {number}
 */
export function getWeekday(dateStr) {
  return new Date(toUtcMidnightMs(dateStr)).getUTCDay();
}

/**
 * Extrai a hora local (0..23) escrita na string ISO de partida.
 * Retorna null quando não há componente de hora.
 * @param {string | null | undefined} iso
 * @returns {number | null}
 */
export function getHourFromIso(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const match = iso.match(/T(\d{2}):\d{2}/);
  if (!match) return null;
  return Number(match[1]);
}

/**
 * Lista todos os meses YYYY-MM cobertos por [fromDate, toDate].
 * @param {string} fromDate
 * @param {string} toDate
 * @returns {string[]}
 */
export function listMonthsInRange(fromDate, toDate) {
  const from = toDateOnly(fromDate);
  const to = toDateOnly(toDate);
  if (!from || !to || from > to) return [];

  let [y, m] = from.split('-').map(Number);
  const [endY, endM] = to.split('-').map(Number);
  const months = [];

  while (y < endY || (y === endY && m <= endM)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

/**
 * Lista todas as datas civis YYYY-MM-DD em [fromDate, toDate] até o limite `maxDays`.
 * @param {string} fromDate
 * @param {string} toDate
 * @param {number} [maxDays]
 * @returns {string[]}
 */
export function listDatesInRange(fromDate, toDate, maxDays = 14) {
  const from = toDateOnly(fromDate);
  const to = toDateOnly(toDate);
  if (!from || !to || from > to) return [];

  const totalDays = diffNights(from, to) + 1;
  const count = Math.min(totalDays, maxDays);
  const dates = [];
  for (let i = 0; i < count; i += 1) {
    dates.push(addDays(from, i));
  }
  return dates;
}

/**
 * Calcula janela efetiva de ida e volta para um alerta.
 * @param {any} alert
 * @param {string} today
 */
export function getAlertWindow(alert, today) {
  if (alert.windowMode === 'datas') {
    const depFrom = toDateOnly(alert.dateFrom) || today;
    const depTo = toDateOnly(alert.dateTo) || depFrom;
    const retFrom = toDateOnly(alert.retFrom) || depTo;
    const retTo = toDateOnly(alert.retTo) || retFrom;
    const expired = depTo < today;
    return {
      depFrom: depFrom < today ? today : depFrom,
      depTo,
      retFrom,
      retTo,
      expired,
    };
  }

  const winFrom = Number.isFinite(alert.winFrom) ? alert.winFrom : 4;
  const winTo = Number.isFinite(alert.winTo) ? alert.winTo : 120;
  const nightsTo = Number.isFinite(alert.nightsTo) ? alert.nightsTo : 5;
  const depFrom = addDays(today, winFrom);
  const depTo = addDays(today, winTo);
  return {
    depFrom,
    depTo,
    retFrom: addDays(depFrom, Number.isFinite(alert.nightsFrom) ? alert.nightsFrom : 1),
    retTo: addDays(depTo, nightsTo),
    expired: false,
  };
}
