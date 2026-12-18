import { useMemo, useState } from 'react';
import { Pencil, RefreshCw, SquarePen, Star, Trash2 } from 'lucide-react';
import { AppDialog } from '../../components/AppDialog';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import { rep } from './TowingMarkerDialog';
import { groupPlans } from './towingPlanGroups';
import type { PlanAction, TowingPlanVersion } from './towingPlanVersions';

const savedAt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' });
type Choice = { action: 'rename' | 'delete' | 'rename_plan' | 'delete_plan'; row: TowingPlanVersion; title: string };
interface Props {
  vessel: string;
  currentId: string;
  openedVersion?: number;
  dirty: boolean;
  versions: TowingPlanVersion[];
  onClose: () => void;
  onOpen: (version: TowingPlanVersion, history: TowingPlanVersion[]) => void;
  refresh: () => Promise<TowingPlanVersion[]>;
  manage: (row: TowingPlanVersion, action: PlanAction, title?: string) => Promise<TowingPlanVersion[]>;
}

export function TowingPlanHistory({ vessel, currentId, openedVersion, dirty, versions, onClose, onOpen, refresh, manage }: Props) {
  const [history, setHistory] = useState(versions);
  const [planId, setPlanId] = useState(currentId);
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState<Choice>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const plans = useMemo(() => groupPlans(history), [history]);
  const filter = normalizeFleetName(query);
  const visible = filter ? plans.filter(({ name, rows }) => [name, ...rows.map(row => row.title)]
    .some(title => normalizeFleetName(title).includes(filter))) : plans;
  const selected = visible.find(({ latest }) => latest.plan_id === planId) ?? visible[0];
  const initial = plans[0]?.preferred;
  const current = (row: TowingPlanVersion) => row.plan_id === currentId && row.version === openedVersion;

  async function run(load: () => Promise<TowingPlanVersion[]>, success = '') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setHistory(await load());
      setNotice(success);
      if (choice) { setChoice(undefined); setQuery(''); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Historique indisponible.'); }
    finally { setBusy(false); }
  }

  if (choice && selected) {
    const { action, row, title } = choice;
    const remove = action === 'delete' || action === 'delete_plan';
    const group = action === 'delete_plan' || action === 'rename_plan';
    const what = group ? 'le plan' : 'la version V' + rep(row.version);
    const cancel = () => { setChoice(undefined); setError(''); };
    const count = selected.rows.length;
    return <AppDialog title={(remove ? 'Supprimer ' : 'Renommer ') + what} eyebrow={vessel} isBusy={busy} onClose={cancel}
      onSubmit={event => {
        event.preventDefault();
        if (!busy && (remove || title.trim())) void run(() => manage(row, action, remove ? undefined : title.trim()),
          remove ? 'Suppression enregistrée.' : 'Nouveau nom enregistré.');
      }}
      footer={<div className="app-dialog__actions">
        <button type="button" className="is-secondary" disabled={busy} onClick={cancel}>Annuler</button>
        <button type="submit" className={remove ? 'is-danger' : 'is-primary'} disabled={busy || (!remove && !title.trim())}>
          {remove ? 'Confirmer la suppression' : 'Enregistrer le nom'}
        </button>
      </div>}>
      <div className="tp-fields">
        {remove ? <>
          <strong>{group ? selected.name : row.title}</strong>
          <p>{group ? 'Ce plan et ses ' + count + ' version' + (count > 1 ? 's' : '') + ' disparaîtront de la liste de ce navire.'
            : count === 1 ? 'La dernière version sera retirée et le plan disparaîtra de la liste.'
              : 'Seule cette version sera retirée. Les autres conserveront leur numéro.'}</p>
          {(group ? selected.preferred === initial : row === initial) && <p>À la prochaine ouverture, le navire affichera le dernier plan disponible ou un plan vierge.</p>}
        </> : <>
          <label>Nouveau nom<input maxLength={92} required value={title} onChange={event => setChoice({ ...choice, title: event.target.value })}/></label>
          <small>{group ? 'Le nom du plan change dans les listes. Chaque version conserve son titre.'
            : 'Le titre de cette version change dans le dessin et le PDF. Son numéro est conservé.'}</small>
        </>}
        {error && <p role="alert">{error}</p>}
      </div>
    </AppDialog>;
  }

  return <AppDialog size="lg" title="Plans et versions" eyebrow={vessel} onClose={onClose} isBusy={busy}
    description="Ouvrez une version pour la modifier. L’étoile choisit la version qui s’ouvrira pour tous les administrateurs de ce navire.">
    <div className="tp-fields">
      <div className="tp-line">
        <label>Rechercher un plan
          <input type="search" value={query} placeholder="Nom du plan ou titre d’une version" onChange={event => setQuery(event.target.value)}/>
        </label>
        <button className="sp-button sp-button--secondary" type="button" onClick={() => run(refresh)} disabled={busy}>
          <RefreshCw size={15}/>{busy ? 'Actualisation…' : 'Actualiser'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <small role="status">{notice}</small>}
      {dirty && <small>Enregistrez vos modifications avant de renommer ou de supprimer la version ouverte.</small>}
      {!selected ? <p>{plans.length ? 'Aucun plan ne correspond à la recherche.' : 'Aucun plan enregistré pour ce navire.'}</p>
        : <div className="tp-history">
          <section aria-label="Plans enregistrés">
            <h3>Plans · {visible.length}</h3>
            <div className="tp-history-list">
              {visible.map(({ latest, rows, preferred, name }) => <button key={latest.plan_id} type="button" className="tp-history-plan"
                aria-pressed={selected.latest.plan_id === latest.plan_id} onClick={() => setPlanId(latest.plan_id)}>
                <strong>{name}</strong>
                <small>{rows.length} version{rows.length > 1 ? 's' : ''} · {savedAt.format(new Date(latest.saved_at))}
                  {latest.plan_id === currentId && ' · En cours'}
                  {plans.some(p => p.latest !== latest && p.name === name) && ' · ' + latest.plan_id.slice(0, 6)}
                </small>
                {preferred === initial && <span className="tp-preferred">V{rep(preferred.version)} par défaut</span>}
              </button>)}
            </div>
            <div className="tp-group-actions">
              <button type="button" className="sp-button sp-button--secondary" disabled={busy || (dirty && selected.latest.plan_id === currentId)}
                onClick={() => setChoice({ action: 'rename_plan', row: selected.latest, title: selected.name })}><Pencil size={15}/>Renommer le plan</button>
              <button type="button" className="sp-button sp-button--danger" disabled={busy || (dirty && selected.latest.plan_id === currentId)}
                onClick={() => setChoice({ action: 'delete_plan', row: selected.latest, title: '' })}><Trash2 size={15}/>Supprimer le plan</button>
            </div>
          </section>
          <section aria-label="Versions du plan">
            <h3>Versions · {selected.rows.length}</h3>
            <div className="tp-history-list">
              {selected.rows.map(row => {
                const code = 'V' + rep(row.version);
                const locked = busy || (dirty && current(row));
                return <div key={row.id} className="tp-version-row">
                  <button className="tp-marker" type="button" disabled={busy} onClick={() => onOpen(row, history)}>
                    <span className="tp-number">{code}</span>
                    <span><strong>{row.title}</strong><small>{savedAt.format(new Date(row.saved_at))}
                      {row === selected.latest && ' · Dernière version'}
                      {current(row) && ' · Ouverte'}
                    </small>{row === initial && <span className="tp-preferred">Par défaut</span>}
                      <small className="tp-edit-version"><SquarePen size={14}/>Ouvrir pour modifier</small>
                    </span>
                  </button>
                  <div className="tp-version-actions">
                    <button className="sp-button sp-button--secondary" type="button" disabled={busy || row.is_default}
                      aria-label={'Définir ' + code + ' par défaut'} title={row.is_default ? 'Version par défaut' : 'Définir par défaut'}
                      onClick={() => run(() => manage(row, 'default'), code + ' est la version par défaut de ' + vessel + '.')}>
                      <Star size={16} fill={row.is_default ? 'currentColor' : 'none'}/>
                    </button>
                    <button type="button" className="sp-button sp-button--secondary" aria-label={'Renommer ' + code} title="Renommer la version" disabled={locked}
                      onClick={() => setChoice({ action: 'rename', row, title: row.title })}><Pencil size={16}/></button>
                    <button type="button" className="sp-button sp-button--danger" aria-label={'Supprimer ' + code} title="Supprimer la version" disabled={locked}
                      onClick={() => setChoice({ action: 'delete', row, title: '' })}><Trash2 size={16}/></button>
                  </div>
                </div>;
              })}
            </div>
          </section>
        </div>}
    </div>
  </AppDialog>;
}
