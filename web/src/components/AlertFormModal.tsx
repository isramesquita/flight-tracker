import { useState, type FormEvent } from 'react';
import { X, Trash2 } from 'lucide-react';
import type { AirportConfig, AlertConfig, AlertType, CostMode, TripMode } from '../types';

interface AlertFormModalProps {
  initial: AlertConfig | null;
  airports: AirportConfig[];
  onSave: (alert: AlertConfig) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}

function makeEmptyAlert(): AlertConfig {
  return {
    id: `a${Date.now().toString(36)}`,
    name: '',
    active: true,
    type: 'curta',
    origins: ['VIE'],
    destinations: [],
    costMode: 'origem',
    tripMode: 'both',
    allowOpenJaw: true,
    ceiling: 120,
    nightsFrom: 2,
    nightsTo: 5,
    windowMode: 'dias',
    winFrom: 4,
    winTo: 120,
    dateFrom: '',
    dateTo: '',
    retFrom: '',
    retTo: '',
  };
}

export function AlertFormModal({
  initial,
  airports,
  onSave,
  onDelete,
  onClose,
}: AlertFormModalProps) {
  const [form, setForm] = useState<AlertConfig>(initial ? { ...initial } : makeEmptyAlert());
  const [destInput, setDestInput] = useState((initial?.destinations || []).join(', '));
  const [error, setError] = useState('');

  const toggleOrigin = (code: string) => {
    setForm((prev) => {
      const has = prev.origins.includes(code);
      const next = has ? prev.origins.filter((c) => c !== code) : [...prev.origins, code];
      return { ...prev, origins: next };
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const name = form.name.trim();
    if (!name) return setError('Informe um nome para o alerta.');
    if (form.origins.length === 0) return setError('Escolha pelo menos uma origem.');

    const destinations = destInput
      .split(/[,;\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    if (form.type !== 'explorar' && destinations.length === 0) {
      return setError('Informe pelo menos um destino IATA (ex.: OPO, LIS).');
    }
    if (destinations.includes('STN') || form.origins.includes('STN')) {
      return setError('Stansted (STN) está bloqueado pelas suas regras.');
    }
    if (!Number.isFinite(form.ceiling) || form.ceiling <= 0) {
      return setError('Informe um teto em euros válido.');
    }

    onSave({
      ...form,
      name,
      destinations: form.type === 'explorar' ? [] : destinations,
      windowMode: form.type === 'evento' ? 'datas' : form.windowMode,
      allowOpenJaw: form.tripMode === 'roundtrip' ? false : form.allowOpenJaw,
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={initial ? 'Editar alerta' : 'Novo alerta'}>
      <form className="modal-sheet" onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 className="modal-title">{initial ? 'Editar alerta' : 'Novo alerta'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </div>

        <div className="form-grid">
          <label className="field">
            <span>Nome</span>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ex.: Barcelona"
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span>Tipo</span>
              <select
                value={form.type}
                onChange={(e) => {
                  const type = e.target.value as AlertType;
                  setForm({
                    ...form,
                    type,
                    windowMode: type === 'evento' ? 'datas' : 'dias',
                    tripMode: type === 'explorar' ? 'roundtrip' : form.tripMode,
                  });
                }}
              >
                <option value="curta">Curta (fim de semana)</option>
                <option value="longa">Longa</option>
                <option value="evento">Evento (datas fixas)</option>
                <option value="explorar">Explorar (qualquer lugar)</option>
              </select>
            </label>

            <label className="field">
              <span>Teto (€)</span>
              <input
                type="number"
                min={1}
                value={form.ceiling}
                onChange={(e) => setForm({ ...form, ceiling: Number(e.target.value) })}
              />
            </label>
          </div>

          <div className="field">
            <span>Origens</span>
            <div className="chip-group">
              {airports.map((ap) => {
                const selected = form.origins.includes(ap.code);
                return (
                  <button
                    key={ap.code}
                    type="button"
                    className={`chip ${selected ? 'is-active' : ''}`}
                    onClick={() => toggleOrigin(ap.code)}
                  >
                    {ap.code}
                  </button>
                );
              })}
            </div>
          </div>

          {form.type !== 'explorar' && (
            <label className="field">
              <span>Destinos (códigos IATA, separados por vírgula — sem STN)</span>
              <input
                type="text"
                value={destInput}
                onChange={(e) => setDestInput(e.target.value)}
                placeholder="Ex.: OPO, LIS"
              />
            </label>
          )}

          <div className="field-row">
            <label className="field">
              <span>Custo de deslocamento</span>
              <select
                value={form.costMode}
                onChange={(e) => setForm({ ...form, costMode: e.target.value as CostMode })}
              >
                <option value="origem">Pela origem</option>
                <option value="destino">Pelo destino</option>
                <option value="nenhum">Não somar</option>
              </select>
            </label>

            {form.type !== 'explorar' && (
              <label className="field">
                <span>Combinação de passagens</span>
                <select
                  value={form.tripMode}
                  onChange={(e) => setForm({ ...form, tripMode: e.target.value as TripMode })}
                >
                  <option value="both">Ida+volta e separadas</option>
                  <option value="roundtrip">Só ida+volta combinada</option>
                  <option value="separate">Só ida + só volta separadas</option>
                </select>
              </label>
            )}
          </div>

          {form.type !== 'explorar' && form.tripMode !== 'roundtrip' && (
            <label className="toggle-row">
              <span>Permitir aeroportos diferentes na volta (open-jaw)</span>
              <input
                type="checkbox"
                checked={form.allowOpenJaw}
                onChange={(e) => setForm({ ...form, allowOpenJaw: e.target.checked })}
              />
            </label>
          )}

          {form.type === 'evento' || form.windowMode === 'datas' ? (
            <>
              <div className="field-row">
                <label className="field">
                  <span>Ida de</span>
                  <input
                    type="date"
                    value={form.dateFrom}
                    onChange={(e) => setForm({ ...form, dateFrom: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Ida até</span>
                  <input
                    type="date"
                    value={form.dateTo}
                    onChange={(e) => setForm({ ...form, dateTo: e.target.value })}
                  />
                </label>
              </div>
              <div className="field-row">
                <label className="field">
                  <span>Volta de</span>
                  <input
                    type="date"
                    value={form.retFrom}
                    onChange={(e) => setForm({ ...form, retFrom: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Volta até</span>
                  <input
                    type="date"
                    value={form.retTo}
                    onChange={(e) => setForm({ ...form, retTo: e.target.value })}
                  />
                </label>
              </div>
            </>
          ) : (
            <>
              <div className="field-row">
                <label className="field">
                  <span>Noites (mín)</span>
                  <input
                    type="number"
                    min={1}
                    value={form.nightsFrom}
                    onChange={(e) => setForm({ ...form, nightsFrom: Number(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>Noites (máx)</span>
                  <input
                    type="number"
                    min={1}
                    value={form.nightsTo}
                    onChange={(e) => setForm({ ...form, nightsTo: Number(e.target.value) })}
                  />
                </label>
              </div>
              <div className="field-row">
                <label className="field">
                  <span>Partida em (hoje + dias)</span>
                  <input
                    type="number"
                    min={0}
                    value={form.winFrom}
                    onChange={(e) => setForm({ ...form, winFrom: Number(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>Até (hoje + dias)</span>
                  <input
                    type="number"
                    min={1}
                    value={form.winTo}
                    onChange={(e) => setForm({ ...form, winTo: Number(e.target.value) })}
                  />
                </label>
              </div>
            </>
          )}
        </div>

        {error && <div className="form-error">{error}</div>}

        <div className="modal-actions form-footer">
          {initial && onDelete && (
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={() => onDelete(initial.id)}
            >
              <Trash2 size={15} /> Excluir
            </button>
          )}
          <button type="submit" className="btn btn-primary flex-1">
            Salvar alerta
          </button>
        </div>
      </form>
    </div>
  );
}
