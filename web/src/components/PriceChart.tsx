import type { HistoryEntry } from '../types';
import { formatDateShort, formatEur } from '../lib/format';

interface PriceChartProps {
  entries: HistoryEntry[];
  ceiling: number;
}

export function PriceChart({ entries, ceiling }: PriceChartProps) {
  if (!entries || entries.length === 0) {
    return (
      <div className="empty-box">
        Ainda não há pontos suficientes no histórico para este alerta.
      </div>
    );
  }

  const width = 340;
  const height = 160;
  const padL = 38;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const values = entries.map((e) => e.price);
  const minVal = Math.min(...values, ceiling) * 0.9;
  const maxVal = Math.max(...values, ceiling) * 1.1;
  const range = Math.max(10, maxVal - minVal);

  const xAt = (idx: number) =>
    entries.length === 1 ? padL + innerW / 2 : padL + (idx / (entries.length - 1)) * innerW;
  const yAt = (val: number) => padT + innerH - ((val - minVal) / range) * innerH;

  const linePath = entries
    .map((e, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(e.price).toFixed(1)}`)
    .join(' ');

  const areaPath =
    entries.length > 1
      ? `${linePath} L ${xAt(entries.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';

  const ceilingY = yAt(ceiling);
  const firstLabel = formatDateShort(entries[0].date);
  const lastLabel = formatDateShort(entries[entries.length - 1].date);

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img" aria-label="Evolução do menor preço diário">
        <defs>
          <linearGradient id="priceAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f8f6f" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0f8f6f" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Eixo Y min/max */}
        <text x={padL - 6} y={padT + 4} textAnchor="end" className="chart-label">
          €{Math.round(maxVal)}
        </text>
        <text x={padL - 6} y={padT + innerH} textAnchor="end" className="chart-label">
          €{Math.round(minVal)}
        </text>

        {/* Linha do teto */}
        <line
          x1={padL}
          x2={width - padR}
          y1={ceilingY}
          y2={ceilingY}
          stroke="#d97706"
          strokeDasharray="4 4"
          strokeWidth="1.4"
        />
        <text x={width - padR} y={Math.max(11, ceilingY - 4)} textAnchor="end" className="chart-ceiling-label">
          Teto €{ceiling}
        </text>

        {/* Área e linha */}
        {areaPath && <path d={areaPath} fill="url(#priceAreaGrad)" />}
        {entries.length > 1 && (
          <path d={linePath} fill="none" stroke="#0f8f6f" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {/* Pontos */}
        {entries.map((e, i) => (
          <circle
            key={e.date}
            cx={xAt(i)}
            cy={yAt(e.price)}
            r={entries.length === 1 ? 5 : 3.2}
            fill={e.price < ceiling ? '#0f8f6f' : '#334155'}
            stroke="#fff"
            strokeWidth="1.5"
          >
            <title>{`${formatDateShort(e.date)}: ${formatEur(e.price)}`}</title>
          </circle>
        ))}

        {/* Labels do eixo X */}
        <text x={padL} y={height - 8} textAnchor="start" className="chart-label">
          {firstLabel}
        </text>
        {entries.length > 1 && (
          <text x={width - padR} y={height - 8} textAnchor="end" className="chart-label">
            {lastLabel}
          </text>
        )}
      </svg>
    </div>
  );
}
