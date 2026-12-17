import { useMemo, useState } from 'react';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import { rep } from './TowingMarkerDialog';
import type { TowingPlanVersion } from './towingPlanVersions';

export function groupPlans(versions: TowingPlanVersion[]) {
  const groups = new Map<string, TowingPlanVersion[]>();
  for (const row of versions) {
    const existing = groups.get(row.plan_id);
    if (existing) existing.push(row);
    else groups.set(row.plan_id, [row]);
  }
  return [...groups.values()].map(rows => {
    rows.sort((a, b) => b.version - a.version);
    return { latest: rows[0], rows };
  }).sort((a, b) => Date.parse(b.latest.saved_at) - Date.parse(a.latest.saved_at) || b.latest.id - a.latest.id);
}

const savedAt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' });

interface Props {
  vessel: string;
  currentId: string;
  openedVersion?: number;
  versions: TowingPlanVersion[];
  onClose: () => void;
  onOpen: (version: TowingPlanVersion, history: TowingPlanVersion[]) => void;
  refresh: () => Promise<TowingPlanVersion[]>;
}

export function TowingPlanHistory({ vessel, currentId, openedVersion, versions, onClose, onOpen, refresh }: Props) {
  const [history, setHistory] = useState(versions);
  const [planId, setPlanId] = useState(currentId);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const plans = useMemo(() => groupPlans(history), [history]);
  const filter = normalizeFleetName(query);
  const visible = filter ? plans.filter(({ rows }) => rows.some(row => normalizeFleetName(row.title).includes(filter))) : plans;
  const selected = visible.find(({ latest }) => latest.plan_id === planId) ?? visible[0];

  async function reload() {
    setBusy(true);
    setError('');
    try { setHistory(await refresh()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Historique indisponible.'); }
    finally { setBusy(false); }
  }

  return <AppDialog size="lg" title="Plans et versions" eyebrow={vessel} onClose={onClose}
    description="Choisissez un plan, puis la version à ouvrir. Les versions enregistrées restent disponibles.">
    <div className="tp-fields">
      <div className="tp-line">
        <label>Rechercher un plan
          <input type="search" value={query} placeholder="Nom actuel ou ancien nom" onChange={event => setQuery(event.target.value)}/>
        </label>
        <button className="sp-button sp-button--secondary" type="button" onClick={reload} disabled={busy}>
          <RefreshCw size={15}/>{busy ? 'Actualisation…' : 'Actualiser'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!selected ? <p>{plans.length ? 'Aucun plan ne correspond à la recherche.' : 'Aucun plan enregistré pour ce navire.'}</p>
        : <div className="tp-history">
          <section aria-label="Plans enregistrés">
            <h3>Plans · {visible.length}</h3>
            <div className="tp-history-list">
              {visible.map(({ latest, rows }) => <button key={latest.plan_id} type="button" className="tp-history-plan"
                aria-pressed={selected.latest.plan_id === latest.plan_id} onClick={() => setPlanId(latest.plan_id)}>
                <strong>{latest.title}</strong>
                <small>{rows.length} version{rows.length > 1 ? 's' : ''} · {savedAt.format(new Date(latest.saved_at))}
                  {latest.plan_id === currentId && ' · En cours'}
                  {plans.some(p => p.latest.plan_id !== latest.plan_id && p.latest.title === latest.title) && ' · ' + latest.plan_id.slice(0, 6)}
                </small>
              </button>)}
            </div>
          </section>
          <section aria-label="Versions du plan">
            <h3>Versions · {selected.rows.length}</h3>
            <div className="tp-history-list">
              {selected.rows.map(row => <button className="tp-marker" type="button" key={row.id} disabled={busy}
                onClick={() => onOpen(row, history)}>
                <span className="tp-number">V{rep(row.version)}</span>
                <span><strong>{row.title}</strong><small>{savedAt.format(new Date(row.saved_at))}
                  {row === selected.latest && ' · Dernière version'}
                  {row.plan_id === currentId && row.version === openedVersion && ' · Ouverte'}
                </small></span><ChevronRight size={16}/>
              </button>)}
            </div>
          </section>
        </div>}
    </div>
  </AppDialog>;
}
