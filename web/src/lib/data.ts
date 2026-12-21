import type { AirportConfig, AlertConfig, HistoryData, LatestData, RunRecord } from '../types';

async function fetchJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

export interface DashboardBundle {
  airports: AirportConfig[];
  alerts: AlertConfig[];
  latest: LatestData;
  history: HistoryData;
  runs: RunRecord[];
}

export async function loadDashboardData(): Promise<DashboardBundle> {
  const [airports, alerts, latest, history, runs] = await Promise.all([
    fetchJson<AirportConfig[]>('./config/airports.json', []),
    fetchJson<AlertConfig[]>('./config/alerts.json', []),
    fetchJson<LatestData>('./data/latest.json', { updatedAt: null, isMock: false, alerts: {} }),
    fetchJson<HistoryData>('./data/history.json', { daily: {}, findings: [] }),
    fetchJson<RunRecord[]>('./data/runs.json', []),
  ]);
  return { airports, alerts, latest, history, runs };
}
