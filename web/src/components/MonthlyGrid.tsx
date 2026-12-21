import type { MonthlyPrice } from '../types';
import { formatEur, formatMonthPt, stopsLabel } from '../lib/format';
import { ExternalLink } from 'lucide-react';

interface MonthlyGridProps {
  monthly: MonthlyPrice[];
  ceiling: number;
}

export function MonthlyGrid({ monthly, ceiling }: MonthlyGridProps) {
  if (!monthly || monthly.length === 0) return null;

  const cheapest = Math.min(...monthly.map((m) => m.total));

  return (
    <div className="card">
      <div className="card-head">
        <h3>Calendário mensal</h3>
        <span className="muted-sm">Mais barato por mês</span>
      </div>
      <div className="monthly-grid">
        {monthly.map((item) => {
          const below = item.total < ceiling;
          const isBest = item.total === cheapest;
          return (
            <a
              key={item.month}
              href={item.url || undefined}
              target="_blank"
              rel="noreferrer"
              className={`month-tile ${below ? 'is-deal' : ''} ${isBest ? 'is-best' : ''}`}
            >
              <div className="month-name">{formatMonthPt(item.month)}</div>
              <div className="month-price tabular">{formatEur(item.total)}</div>
              <div className="month-meta">
                {item.origin} · {stopsLabel(item.transfers)}
                {item.url && <ExternalLink size={11} />}
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}
