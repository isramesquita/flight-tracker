import { X, ExternalLink, AlertTriangle, Split, ArrowRight } from 'lucide-react';
import type { AlertConfig, FlightOffer } from '../types';
import {
  formatDateShort,
  formatEur,
  formatRoute,
  formatTime,
  stopsLabel,
} from '../lib/format';

interface FlightDetailModalProps {
  alert: AlertConfig;
  offer: FlightOffer;
  median: number | null;
  onClose: () => void;
}

export function FlightDetailModal({
  alert,
  offer,
  median,
  onClose,
}: FlightDetailModalProps) {
  const isSeparate = offer.bookingType === 'separate';
  const diffCeiling = alert.ceiling - offer.total;
  const isBelow = diffCeiling > 0;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Detalhes do voo">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="modal-eyebrow">{alert.name}</div>
            <h2 className="modal-title tabular">
              {formatEur(offer.total)}{' '}
              <span className={`badge ${isBelow ? 'badge-deal' : 'badge-neutral'}`}>
                {isBelow ? `${formatEur(diffCeiling)} abaixo do teto` : `Teto ${formatEur(alert.ceiling)}`}
              </span>
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <div className="detail-tags">
          {isSeparate && (
            <span className="badge badge-split">
              <Split size={12} /> Ida + volta separadas
            </span>
          )}
          {offer.isOpenJaw && <span className="badge badge-warn">Open-jaw</span>}
          <span className="badge badge-neutral">{offer.nights} noites</span>
        </div>

        <div className="detail-route-box">
          <div className="route-line">
            <strong>{formatRoute(offer)}</strong>
            <span className="muted-sm">{offer.airline || '—'}</span>
          </div>

          <div className="leg-card">
            <div className="leg-head">
              <span className="leg-label">Ida</span>
              {isSeparate && <strong className="tabular">{formatEur(offer.outbound.price)}</strong>}
            </div>
            <div className="leg-body">
              <span>
                {offer.outbound.origin} <ArrowRight size={12} /> {offer.outbound.destination}
              </span>
              <span className="tabular">
                {formatDateShort(offer.departureDate)}{' '}
                {formatTime(offer.outbound.departureAt)}
              </span>
            </div>
            <div className="muted-sm">
              {offer.outbound.airline || offer.airline || '—'} · {stopsLabel(offer.outbound.transfers)}
            </div>
          </div>

          <div className="leg-card">
            <div className="leg-head">
              <span className="leg-label">Volta</span>
              {isSeparate && <strong className="tabular">{formatEur(offer.return.price)}</strong>}
            </div>
            <div className="leg-body">
              <span>
                {offer.return.origin} <ArrowRight size={12} /> {offer.return.destination}
              </span>
              <span className="tabular">
                {formatDateShort(offer.returnDate)}{' '}
                {formatTime(offer.return.departureAt)}
              </span>
            </div>
            <div className="muted-sm">
              {offer.return.airline || offer.airline || '—'} · {stopsLabel(offer.return.transfers)}
            </div>
          </div>
        </div>

        <div className="breakdown-box">
          {isSeparate ? (
            <>
              <div className="breakdown-row">
                <span>Voo de ida</span>
                <span className="tabular">{formatEur(offer.outbound.price)}</span>
              </div>
              <div className="breakdown-row">
                <span>Voo de volta</span>
                <span className="tabular">{formatEur(offer.return.price)}</span>
              </div>
              <div className="breakdown-row">
                <span>
                  Deslocamento ({formatEur(offer.groundOut)} + {formatEur(offer.groundRet)})
                </span>
                <span className="tabular">{formatEur(offer.groundCost)}</span>
              </div>
            </>
          ) : (
            <>
              <div className="breakdown-row">
                <span>Passagem ida e volta</span>
                <span className="tabular">{formatEur(offer.flightPrice)}</span>
              </div>
              <div className="breakdown-row">
                <span>Deslocamento</span>
                <span className="tabular">{formatEur(offer.groundCost)}</span>
              </div>
            </>
          )}
          <div className="breakdown-row total">
            <span>Total porta a porta</span>
            <span className="tabular">{formatEur(offer.total)}</span>
          </div>
          {median !== null && (
            <div className="breakdown-row muted-sm">
              <span>Mediana (últimos 30 dias)</span>
              <span className="tabular">{formatEur(median)}</span>
            </div>
          )}
        </div>

        <div className="warning-banner">
          <AlertTriangle size={16} />
          <span>
            Preço de cache da Travelpayouts — confirme <strong>bagagem</strong> e valor final ao abrir o link.
            {isSeparate && ' Atenção: são 2 reservas independentes (compre as duas antes que subam).'}
          </span>
        </div>

        <div className="modal-actions">
          {isSeparate ? (
            <div className="dual-cta">
              <a
                href={offer.outbound.url || '#'}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary"
              >
                Reservar ida ({formatEur(offer.outbound.price)}) <ExternalLink size={15} />
              </a>
              <a
                href={offer.return.url || '#'}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary"
              >
                Reservar volta ({formatEur(offer.return.price)}) <ExternalLink size={15} />
              </a>
            </div>
          ) : (
            <a
              href={offer.url || '#'}
              target="_blank"
              rel="noreferrer"
              className="btn btn-primary"
            >
              Ver e reservar <ExternalLink size={15} />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
