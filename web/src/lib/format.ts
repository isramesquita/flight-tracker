import type { AlertConfig, FlightOffer } from '../types';

export function formatEur(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? `€${rounded}` : `€${rounded.toFixed(2).replace('.', ',')}`;
}

export function formatDateShort(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const clean = dateStr.slice(0, 10);
  const [, m, d] = clean.split('-');
  if (!m || !d) return dateStr;
  return `${d}/${m}`;
}

export function formatTime(iso?: string | null): string {
  if (!iso) return '';
  const m = iso.match(/T(\d{2}:\d{2})/);
  return m ? m[1] : '';
}

export function formatDateTimeBr(iso?: string | null): string {
  if (!iso) return 'Ainda não rodou';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'Europe/Vienna',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function formatMonthPt(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const names = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  return `${names[m - 1]}/${String(y).slice(2)}`;
}

export function formatRoute(offer: Pick<FlightOffer, 'origin' | 'destination' | 'returnOrigin' | 'returnDestination' | 'isOpenJaw'>): string {
  if (offer.isOpenJaw) {
    return `${offer.origin}→${offer.destination} / ${offer.returnOrigin}→${offer.returnDestination}`;
  }
  return `${offer.origin}→${offer.destination}`;
}

export function stopsLabel(transfers: number | null | undefined): string {
  if (transfers === null || transfers === undefined || !Number.isFinite(transfers)) return '—';
  if (transfers <= 0) return 'Direto';
  return transfers === 1 ? '1 escala' : `${transfers} escalas`;
}

export function typeLabel(type: AlertConfig['type']): string {
  switch (type) {
    case 'curta':
      return 'Curta';
    case 'longa':
      return 'Longa';
    case 'explorar':
      return 'Explorar';
    case 'evento':
      return 'Evento';
  }
}

export function tripModeLabel(mode: AlertConfig['tripMode']): string {
  switch (mode) {
    case 'roundtrip':
      return 'Só ida+volta';
    case 'separate':
      return 'Só separadas';
    default:
      return 'Combinada + separadas';
  }
}

export function costModeLabel(mode: AlertConfig['costMode']): string {
  switch (mode) {
    case 'destino':
      return 'Pelo destino';
    case 'nenhum':
      return 'Não somar';
    default:
      return 'Pela origem';
  }
}
