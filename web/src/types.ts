export type AlertType = 'curta' | 'longa' | 'explorar' | 'evento';
export type CostMode = 'origem' | 'destino' | 'nenhum';
export type TripMode = 'both' | 'roundtrip' | 'separate';
export type WindowMode = 'dias' | 'datas';

export interface AirportConfig {
  code: string;
  name: string;
  cost: number;
}

export interface AlertConfig {
  id: string;
  name: string;
  active: boolean;
  type: AlertType;
  origins: string[];
  destinations: string[];
  costMode: CostMode;
  tripMode: TripMode;
  allowOpenJaw: boolean;
  ceiling: number;
  nightsFrom: number;
  nightsTo: number;
  windowMode: WindowMode;
  winFrom: number;
  winTo: number;
  dateFrom: string;
  dateTo: string;
  retFrom: string;
  retTo: string;
}

export interface FlightLeg {
  origin: string;
  destination: string;
  departureAt: string;
  price: number | null;
  airline: string;
  transfers: number | null;
  url: string;
}

export interface FlightOffer {
  bookingType: 'roundtrip' | 'separate';
  isOpenJaw: boolean;
  origin: string;
  destination: string;
  returnOrigin: string;
  returnDestination: string;
  cityDestination?: string;
  departureAt: string;
  returnAt: string;
  departureDate: string;
  returnDate: string;
  nights: number;
  flightPrice: number;
  groundCost: number;
  groundOut: number;
  groundRet: number;
  total: number;
  airline: string;
  transfers: number;
  returnTransfers: number | null;
  url: string;
  outbound: FlightLeg;
  return: FlightLeg;
}

export interface MonthlyPrice {
  month: string;
  price: number;
  groundCost: number;
  total: number;
  airline: string;
  transfers: number;
  origin: string;
  destination: string;
  departureAt: string;
  returnAt: string;
  url: string;
}

export interface AlertSnapshot {
  id: string;
  name: string;
  type: AlertType;
  tripMode: TripMode;
  ceiling: number;
  status: 'ok' | 'expired' | 'error';
  updatedAt: string;
  best: FlightOffer | null;
  offers: FlightOffer[];
  monthly: MonthlyPrice[];
  median: number | null;
  errorCount: number;
}

export interface LatestData {
  updatedAt: string | null;
  isMock: boolean;
  alerts: Record<string, AlertSnapshot>;
}

export interface HistoryEntry {
  date: string;
  price: number;
  bookingType?: 'roundtrip' | 'separate';
}

export interface FindingRecord {
  date: string;
  at: string;
  alertId: string;
  alertName: string;
  total: number;
  origin: string;
  destination: string;
  returnOrigin?: string;
  returnDestination?: string;
  isOpenJaw?: boolean;
  bookingType: 'roundtrip' | 'separate';
  departureDate: string;
  returnDate: string;
  url?: string;
  returnUrl?: string;
}

export interface HistoryData {
  daily: Record<string, HistoryEntry[]>;
  findings: FindingRecord[];
}

export interface RunRecord {
  at: string;
  group: string;
  durationMs: number;
  alertsChecked: number;
  findingsCount: number;
  errorCount: number;
  errors: string[];
  isMock?: boolean;
}

export interface GitHubSettings {
  owner: string;
  repo: string;
  branch: string;
  token: string;
}
