import { useEffect, useMemo, useState } from 'react';
import {
  Home,
  Bell,
  TrendingDown,
  MapPin,
  Play,
  Plus,
  RefreshCw,
  Pencil,
  Split,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Save,
  KeyRound,
} from 'lucide-react';
import type {
  AirportConfig,
  AlertConfig,
  FlightOffer,
  GitHubSettings,
} from './types';
import { loadDashboardData, type DashboardBundle } from './lib/data';
import {
  commitJsonToRepo,
  isGitHubReady,
  loadGitHubSettings,
  saveGitHubSettings,
  triggerWorkflow,
} from './lib/github';
import {
  costModeLabel,
  formatDateShort,
  formatDateTimeBr,
  formatEur,
  formatRoute,
  tripModeLabel,
  typeLabel,
} from './lib/format';
import { PriceChart } from './components/PriceChart';
import { MonthlyGrid } from './components/MonthlyGrid';
import { FlightDetailModal } from './components/FlightDetailModal';
import { AlertFormModal } from './components/AlertFormModal';

type Tab = 'inicio' | 'alertas' | 'precos' | 'aeroportos';

export function App() {
  const [tab, setTab] = useState<Tab>('inicio');
  const [bundle, setBundle] = useState<DashboardBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedAlertId, setSelectedAlertId] = useState<string>('');
  const [detailTarget, setDetailTarget] = useState<{
    alert: AlertConfig;
    offer: FlightOffer;
    median: number | null;
  } | null>(null);
  const [editingAlert, setEditingAlert] = useState<AlertConfig | null | 'new'>(null);
  const [gh, setGh] = useState<GitHubSettings>(() => loadGitHubSettings());
  const [airportDrafts, setAirportDrafts] = useState<AirportConfig[]>([]);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4000);
  };

  const refresh = async () => {
    setLoading(true);
    const data = await loadDashboardData();
    setBundle(data);
    setAirportDrafts(data.airports);
    if (!selectedAlertId && data.alerts.length > 0) {
      setSelectedAlertId(data.alerts[0].id);
    }
    setLoading(false);
  };

  useEffect(() => {
    void refresh();
  }, []);

  const ghReady = isGitHubReady(gh);

  const lastShortRun = useMemo(
    () => bundle?.runs.find((r) => r.group === 'curtas' || r.group === 'all') || null,
    [bundle]
  );
  const lastLongRun = useMemo(
    () => bundle?.runs.find((r) => r.group === 'longas' || r.group === 'all') || null,
    [bundle]
  );

  const persistAlerts = async (nextAlerts: AlertConfig[], commitMsg: string) => {
    if (!bundle) return;
    setBundle({ ...bundle, alerts: nextAlerts });
    if (!ghReady) {
      showToast('ok', 'Salvo localmente na tela. Conecte o GitHub na aba Aeroportos para gravar no repo.');
      return;
    }
    setBusy(true);
    try {
      await commitJsonToRepo(gh, 'config/alerts.json', nextAlerts, commitMsg);
      showToast('ok', 'Alertas salvos no GitHub.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao salvar alertas.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAlert = async (alert: AlertConfig) => {
    if (!bundle) return;
    const exists = bundle.alerts.some((a) => a.id === alert.id);
    const next = exists
      ? bundle.alerts.map((a) => (a.id === alert.id ? alert : a))
      : [...bundle.alerts, alert];
    setEditingAlert(null);
    await persistAlerts(next, `chore(alerts): ${exists ? 'update' : 'add'} ${alert.name}`);
  };

  const handleToggleAlert = async (alert: AlertConfig) => {
    if (!bundle) return;
    const next = bundle.alerts.map((a) =>
      a.id === alert.id ? { ...a, active: !a.active } : a
    );
    await persistAlerts(next, `chore(alerts): toggle ${alert.name}`);
  };

  const handleDeleteAlert = async (id: string) => {
    if (!bundle) return;
    const target = bundle.alerts.find((a) => a.id === id);
    const next = bundle.alerts.filter((a) => a.id !== id);
    setEditingAlert(null);
    await persistAlerts(next, `chore(alerts): delete ${target?.name || id}`);
  };

  const handleTrigger = async (wf: 'scan-short.yml' | 'scan-long.yml') => {
    if (!ghReady) {
      setTab('aeroportos');
      showToast('err', 'Configure o token do GitHub para disparar varreduras.');
      return;
    }
    setBusy(true);
    try {
      await triggerWorkflow(gh, wf);
      showToast('ok', `Varredura ${wf === 'scan-short.yml' ? 'curtas' : 'longas'} iniciada no GitHub Actions.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Falha ao disparar workflow.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAirports = async () => {
    if (!bundle) return;
    setBundle({ ...bundle, airports: airportDrafts });
    if (!ghReady) {
      showToast('ok', 'Custos atualizados nesta sessão. Conecte o GitHub para salvar.');
      return;
    }
    setBusy(true);
    try {
      await commitJsonToRepo(gh, 'config/airports.json', airportDrafts, 'chore(airports): update ground costs');
      showToast('ok', 'Aeroportos salvos no GitHub.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao salvar aeroportos.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveGh = () => {
    saveGitHubSettings(gh);
    showToast('ok', isGitHubReady(gh) ? 'GitHub conectado neste aparelho.' : 'Configuração salva.');
  };

  const selectedAlert = bundle?.alerts.find((a) => a.id === selectedAlertId) || bundle?.alerts[0] || null;
  const selectedSnapshot = selectedAlert ? bundle?.latest.alerts[selectedAlert.id] : undefined;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1>Monitor de Voos</h1>
          <p className="header-sub">
            {bundle?.latest.updatedAt
              ? `Atualizado ${formatDateTimeBr(bundle.latest.updatedAt)}`
              : 'Pronto para primeira varredura'}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void refresh()}
          aria-label="Atualizar dados"
          disabled={loading}
        >
          <RefreshCw size={18} className={loading ? 'spin' : ''} />
        </button>
      </header>

      {bundle?.latest.isMock && (
        <div className="mock-banner">
          <AlertCircle size={15} />
          Dados simulados (modo preview) — conecte o token Travelpayouts no GitHub para preços reais.
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.kind === 'err' ? 'toast-err' : 'toast-ok'}`}>
          {toast.kind === 'err' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span>{toast.text}</span>
        </div>
      )}

      <main className="app-main">
        {loading && !bundle ? (
          <div className="empty-box">Carregando dados do monitor…</div>
        ) : !bundle ? (
          <div className="empty-box">Não foi possível carregar os dados.</div>
        ) : (
          <>
            {/* ABA INÍCIO */}
            {tab === 'inicio' && (
              <div className="stack">
                <section className="card status-card">
                  <div className="card-head">
                    <h2>Rotinas na nuvem</h2>
                    <span className={`pill ${ghReady ? 'pill-ok' : 'pill-muted'}`}>
                      {ghReady ? 'GitHub conectado' : 'Somente leitura'}
                    </span>
                  </div>

                  <div className="run-row">
                    <div>
                      <strong>Curtas e eventos</strong>
                      <div className="muted-sm">
                        {lastShortRun ? `Última: ${formatDateTimeBr(lastShortRun.at)}` : '07:43 e 19:43 (Viena)'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => void handleTrigger('scan-short.yml')}
                      disabled={busy}
                    >
                      <Play size={13} /> Rodar
                    </button>
                  </div>

                  <div className="run-row">
                    <div>
                      <strong>Longas e explorar</strong>
                      <div className="muted-sm">
                        {lastLongRun ? `Última: ${formatDateTimeBr(lastLongRun.at)}` : '12:17 (Viena)'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => void handleTrigger('scan-long.yml')}
                      disabled={busy}
                    >
                      <Play size={13} /> Rodar
                    </button>
                  </div>
                </section>

                <section className="card">
                  <div className="card-head">
                    <h2>Alertas agora</h2>
                    <span className="muted-sm">
                      {bundle.alerts.filter((a) => a.active).length} ativos
                    </span>
                  </div>
                  <div className="deal-list">
                    {bundle.alerts.map((alert) => {
                      const snap = bundle.latest.alerts[alert.id];
                      const best = snap?.best || null;
                      const isDeal = best ? best.total < alert.ceiling : false;
                      return (
                        <button
                          key={alert.id}
                          type="button"
                          className={`deal-row ${!alert.active ? 'is-off' : ''}`}
                          onClick={() => {
                            if (best) {
                              setDetailTarget({
                                alert,
                                offer: best,
                                median: snap?.median ?? null,
                              });
                            } else {
                              setTab('alertas');
                            }
                          }}
                        >
                          <div className="deal-row-left">
                            <div className="deal-name">
                              {alert.name}
                              {best?.bookingType === 'separate' && (
                                <span className="mini-tag">
                                  <Split size={10} /> Separadas
                                </span>
                              )}
                            </div>
                            <div className="muted-sm">
                              {best
                                ? `${formatRoute(best)} · ${formatDateShort(best.departureDate)}–${formatDateShort(best.returnDate)}`
                                : !alert.active
                                  ? 'Pausado'
                                  : snap?.status === 'expired'
                                    ? 'Datas vencidas'
                                    : 'Aguardando varredura'}
                            </div>
                          </div>
                          <div className="deal-row-right tabular">
                            <div className={`deal-price ${isDeal ? 'text-deal' : ''}`}>
                              {best ? formatEur(best.total) : '—'}
                            </div>
                            <div className="muted-sm">teto {formatEur(alert.ceiling)}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="card">
                  <div className="card-head">
                    <h2>Últimos achados</h2>
                    <span className="muted-sm">Telegram</span>
                  </div>
                  {bundle.history.findings.length === 0 ? (
                    <div className="empty-box">Nenhum achado registrado ainda.</div>
                  ) : (
                    <div className="deal-list">
                      {bundle.history.findings.slice(0, 8).map((f, idx) => (
                        <div key={`${f.alertId}-${f.at}-${idx}`} className="finding-row">
                          <div>
                            <div className="deal-name">
                              {f.alertName}
                              {f.bookingType === 'separate' && (
                                <span className="mini-tag">
                                  <Split size={10} /> Separadas
                                </span>
                              )}
                            </div>
                            <div className="muted-sm">
                              {f.origin}→{f.destination}
                              {f.isOpenJaw && f.returnOrigin ? ` / ${f.returnOrigin}→${f.returnDestination}` : ''} ·{' '}
                              {formatDateShort(f.departureDate)}–{formatDateShort(f.returnDate)}
                            </div>
                          </div>
                          <div className="finding-right">
                            <strong className="tabular text-deal">{formatEur(f.total)}</strong>
                            {f.url && (
                              <a href={f.url} target="_blank" rel="noreferrer" className="link-inline">
                                Link <ExternalLink size={11} />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ABA ALERTAS */}
            {tab === 'alertas' && (
              <div className="stack">
                <div className="section-top">
                  <h2>Seus alertas</h2>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => setEditingAlert('new')}
                  >
                    <Plus size={15} /> Novo alerta
                  </button>
                </div>

                {bundle.alerts.map((alert) => {
                  const snap = bundle.latest.alerts[alert.id];
                  const best = snap?.best || null;
                  return (
                    <article key={alert.id} className={`card alert-card ${!alert.active ? 'is-off' : ''}`}>
                      <div className="card-head">
                        <div>
                          <div className="deal-name">
                            {alert.name}
                            <span className="badge badge-neutral">{typeLabel(alert.type)}</span>
                          </div>
                          <div className="muted-sm">
                            {alert.origins.join(', ')} →{' '}
                            {alert.type === 'explorar' ? 'Qualquer destino' : alert.destinations.join(', ')}
                          </div>
                        </div>
                        <label className="switch" aria-label={`Ativar ou pausar ${alert.name}`}>
                          <input
                            type="checkbox"
                            checked={alert.active}
                            onChange={() => void handleToggleAlert(alert)}
                          />
                          <span className="slider" />
                        </label>
                      </div>

                      <div className="alert-meta-row">
                        <span className="muted-sm">Teto {formatEur(alert.ceiling)}</span>
                        <span className="muted-sm">• {costModeLabel(alert.costMode)}</span>
                        {alert.type !== 'explorar' && (
                          <span className="muted-sm">• {tripModeLabel(alert.tripMode)}</span>
                        )}
                      </div>

                      <div className="alert-foot">
                        <button
                          type="button"
                          className="best-pill tabular"
                          onClick={() => {
                            if (best) {
                              setDetailTarget({ alert, offer: best, median: snap?.median ?? null });
                            }
                          }}
                          disabled={!best}
                        >
                          {best ? (
                            <>
                              Melhor: <strong>{formatEur(best.total)}</strong>
                              {best.bookingType === 'separate' ? ' (separadas)' : ''}
                            </>
                          ) : (
                            'Sem preço ainda'
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => setEditingAlert(alert)}
                        >
                          <Pencil size={13} /> Editar
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* ABA PREÇOS */}
            {tab === 'precos' && selectedAlert && (
              <div className="stack">
                <div className="chip-scroll">
                  {bundle.alerts.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`chip ${a.id === selectedAlert.id ? 'is-active' : ''}`}
                      onClick={() => setSelectedAlertId(a.id)}
                    >
                      {a.name}
                    </button>
                  ))}
                </div>

                <section className="card">
                  <div className="card-head">
                    <h2>{selectedAlert.name}</h2>
                    <span className="muted-sm tabular">Teto {formatEur(selectedAlert.ceiling)}</span>
                  </div>
                  <PriceChart
                    entries={bundle.history.daily[selectedAlert.id] || []}
                    ceiling={selectedAlert.ceiling}
                  />
                </section>

                {selectedSnapshot?.monthly && selectedSnapshot.monthly.length > 0 && (
                  <MonthlyGrid monthly={selectedSnapshot.monthly} ceiling={selectedAlert.ceiling} />
                )}

                <section className="card">
                  <div className="card-head">
                    <h3>Opções atuais</h3>
                    <span className="muted-sm">{selectedSnapshot?.offers.length || 0} ofertas</span>
                  </div>
                  {!selectedSnapshot || selectedSnapshot.offers.length === 0 ? (
                    <div className="empty-box">Nenhuma oferta registrada para este alerta ainda.</div>
                  ) : (
                    <div className="deal-list">
                      {selectedSnapshot.offers.map((o, idx) => (
                        <button
                          key={`${o.origin}-${o.destination}-${o.departureDate}-${o.returnDate}-${idx}`}
                          type="button"
                          className="deal-row"
                          onClick={() =>
                            setDetailTarget({
                              alert: selectedAlert,
                              offer: o,
                              median: selectedSnapshot.median ?? null,
                            })
                          }
                        >
                          <div className="deal-row-left">
                            <div className="deal-name">
                              {formatRoute(o)}
                              {o.bookingType === 'separate' && (
                                <span className="mini-tag">
                                  <Split size={10} /> Separadas
                                </span>
                              )}
                            </div>
                            <div className="muted-sm">
                              {formatDateShort(o.departureDate)}–{formatDateShort(o.returnDate)} · {o.nights} noites · {o.airline || '—'}
                            </div>
                          </div>
                          <div className={`deal-price tabular ${o.total < selectedAlert.ceiling ? 'text-deal' : ''}`}>
                            {formatEur(o.total)}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* ABA AEROPORTOS & CONFIG */}
            {tab === 'aeroportos' && (
              <div className="stack">
                <section className="card">
                  <div className="card-head">
                    <h2>Custo de deslocamento</h2>
                    <span className="muted-sm">Ida + volta (€)</span>
                  </div>
                  <p className="muted-sm" style={{ marginTop: 0 }}>
                    Em combinações só-ida + só-volta, cada trecho soma metade do valor do aeroporto.
                  </p>
                  <div className="airport-list">
                    {airportDrafts.map((ap, i) => (
                      <div key={ap.code} className="airport-row">
                        <div>
                          <strong>{ap.code}</strong>
                          <span className="muted-sm"> · {ap.name}</span>
                        </div>
                        <div className="cost-input-wrap">
                          <span>€</span>
                          <input
                            type="number"
                            min={0}
                            value={ap.cost}
                            onChange={(e) => {
                              const next = [...airportDrafts];
                              next[i] = { ...ap, cost: Number(e.target.value) };
                              setAirportDrafts(next);
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void handleSaveAirports()}
                    disabled={busy}
                    style={{ marginTop: 12, width: '100%' }}
                  >
                    <Save size={15} /> Salvar custos
                  </button>
                </section>

                <section className="card">
                  <div className="card-head">
                    <h2>
                      <KeyRound size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                      Conexão GitHub
                    </h2>
                    <span className={`pill ${ghReady ? 'pill-ok' : 'pill-muted'}`}>
                      {ghReady ? 'Ativa' : 'Opcional'}
                    </span>
                  </div>
                  <p className="muted-sm" style={{ marginTop: 0 }}>
                    Salve um <strong>fine-grained PAT</strong> (só com permissão de <code>Contents</code> e <code>Actions</code> neste repo) para editar alertas e clicar em “Rodar” direto pelo celular. Fica guardado apenas neste navegador.
                  </p>
                  <div className="form-grid">
                    <div className="field-row">
                      <label className="field">
                        <span>Owner / Usuário</span>
                        <input
                          type="text"
                          value={gh.owner}
                          onChange={(e) => setGh({ ...gh, owner: e.target.value })}
                          placeholder="israelmesquita"
                        />
                      </label>
                      <label className="field">
                        <span>Repositório</span>
                        <input
                          type="text"
                          value={gh.repo}
                          onChange={(e) => setGh({ ...gh, repo: e.target.value })}
                          placeholder="flight-tracker"
                        />
                      </label>
                    </div>
                    <div className="field-row">
                      <label className="field">
                        <span>Branch</span>
                        <input
                          type="text"
                          value={gh.branch}
                          onChange={(e) => setGh({ ...gh, branch: e.target.value })}
                          placeholder="main"
                        />
                      </label>
                      <label className="field">
                        <span>Token (PAT)</span>
                        <input
                          type="password"
                          value={gh.token}
                          onChange={(e) => setGh({ ...gh, token: e.target.value })}
                          placeholder="github_pat_..."
                        />
                      </label>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleSaveGh}
                    style={{ marginTop: 12, width: '100%' }}
                  >
                    Salvar neste aparelho
                  </button>
                </section>
              </div>
            )}
          </>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Navegação principal">
        <button
          type="button"
          className={`nav-item ${tab === 'inicio' ? 'is-active' : ''}`}
          onClick={() => setTab('inicio')}
        >
          <Home size={20} />
          <span>Início</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === 'alertas' ? 'is-active' : ''}`}
          onClick={() => setTab('alertas')}
        >
          <Bell size={20} />
          <span>Alertas</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === 'precos' ? 'is-active' : ''}`}
          onClick={() => setTab('precos')}
        >
          <TrendingDown size={20} />
          <span>Preços</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === 'aeroportos' ? 'is-active' : ''}`}
          onClick={() => setTab('aeroportos')}
        >
          <MapPin size={20} />
          <span>Aeroportos</span>
        </button>
      </nav>

      {detailTarget && (
        <FlightDetailModal
          alert={detailTarget.alert}
          offer={detailTarget.offer}
          median={detailTarget.median}
          onClose={() => setDetailTarget(null)}
        />
      )}

      {editingAlert && bundle && (
        <AlertFormModal
          initial={editingAlert === 'new' ? null : editingAlert}
          airports={bundle.airports}
          onSave={(a) => void handleSaveAlert(a)}
          onDelete={(id) => void handleDeleteAlert(id)}
          onClose={() => setEditingAlert(null)}
        />
      )}
    </div>
  );
}
