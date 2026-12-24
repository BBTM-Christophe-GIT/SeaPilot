import { ArrowDown, ArrowUp, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { AppConfirmDialog, AppDialog } from '../../components/AppDialog';
import { isKpiMaturity, maturitySummary, type KpiMaturity, type KpiMaturityLevel, type KpiMaturityTask } from './kpiMaturity';
import type { KpiOrganization } from './kpiOrganization';
import './kpiMaturityDialog.css';

interface Props {
  year: number;
  organization: KpiOrganization;
  config: KpiMaturity;
  canEdit: boolean;
  onClose: () => void;
  onSave: (config: KpiMaturity) => Promise<void>;
}

const views = ['Matrice', 'Niveaux', 'Pilotes'] as const;
const pageSize = 20;
const normalize = (text: string) => text.trim().toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const focus = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());
const secondary = 'sp-button sp-button--secondary';

function swap<T>(list: T[], item: T, other: T) {
  return list.map((value) => value === item ? other : value === other ? item : value);
}

function RowActions({ label, index, length, onMove, onRemove, onEdit }: {
  label: string; index: number; length: number; onMove: (index: number) => void; onRemove?: () => void; onEdit?: () => void;
}) {
  return <div className="kpi-maturity-actions">
    {onEdit && <button className={secondary} type="button" aria-label={'Modifier ' + label} title="Modifier" onClick={onEdit}>
      <Pencil size={16} aria-hidden="true" />
    </button>}
    <button className={secondary} type="button" aria-label={'Monter ' + label} title="Monter" disabled={index === 0} onClick={() => onMove(index - 1)}>
      <ArrowUp size={16} aria-hidden="true" />
    </button>
    <button className={secondary} type="button" aria-label={'Descendre ' + label} title="Descendre" disabled={index === length - 1} onClick={() => onMove(index + 1)}>
      <ArrowDown size={16} aria-hidden="true" />
    </button>
    {onRemove && <button className={secondary} type="button" aria-label={'Supprimer ' + label} title="Supprimer" onClick={onRemove}>
      <Trash2 size={16} aria-hidden="true" />
    </button>}
  </div>;
}

function Progress({ config, processId }: { config: KpiMaturity; processId: string }) {
  const summary = maturitySummary(config, processId);
  const tasks = config.tasks.filter((item) => !processId || item.processId === processId);
  return <div className="kpi-maturity-progress" aria-label="Avancement par niveau" role="group">
    <div className="kpi-maturity-global">
      <small>Niveau atteint</small>
      <strong>{summary.label}</strong>
      <span>{summary.done} / {summary.total} {summary.total === 1 ? 'objectif réalisé' : 'objectifs réalisés'}</span>
    </div>
    {config.levels.map(({ id, label, threshold }) => {
      const goals = tasks.filter((item) => item.goals.includes(id));
      const done = goals.filter((item) => item.done.includes(id)).length;
      const percent = goals.length ? 100 * done / goals.length : 0;
      return <div key={id}>
        <strong>{label}</strong>
        <span>{goals.length ? `${done} / ${goals.length} · ${percent.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %` : 'Aucun objectif'}</span>
        <progress aria-label={'Avancement ' + label} max={100} value={percent} />
        <small>Seuil {threshold.toLocaleString('fr-FR')} %</small>
      </div>;
    })}
  </div>;
}

function LevelChecks({ item, level, canEdit, onChange }: {
  item: KpiMaturityTask; level: KpiMaturityLevel; canEdit: boolean; onChange: (patch: Partial<KpiMaturityTask>) => void;
}) {
  return <td className="kpi-maturity-level">
    <strong>{level.label}</strong>
    <div className="kpi-maturity-pair">
      {(['goals', 'done'] as const).map((field) => {
        const label = field === 'goals' ? 'Objectif' : 'Réalisé';
        const checked = item[field].includes(level.id);
        return <label key={field}>
          <span>{label}</span>
          <input type="checkbox" checked={checked} disabled={!canEdit || (!item.task.trim() && !checked)}
            aria-label={[label, level.label, item.task || item.category || 'Nouvelle tâche'].join(' · ')}
            onChange={() => onChange({ [field]: checked ? item[field].filter((id) => id !== level.id) : [...item[field], level.id] })} />
        </label>;
      })}
    </div>
  </td>;
}

export function KpiMaturityDialog({ year, organization, config, canEdit, onClose, onSave }: Props) {
  const [draft, setDraft] = useState(config);
  const [view, setView] = useState<typeof views[number]>('Matrice');
  const [processId, setProcessId] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removal, setRemoval] = useState<{ title: string; description: string; remove: () => void }>();
  const baseId = useId();
  const { levels, tasks, pilots } = draft;
  const processNames = new Map(organization.processes.map(({ id, label }) => [id, label]));
  const processOptions = organization.processes.map(({ id, label }) => <option key={id} value={id}>{label}</option>);
  const query = normalize(search);
  const filtered = tasks.filter((item) => (!processId || item.processId === processId) && (!query
    || normalize([item.section, item.category, item.task, item.pilot, processNames.get(item.processId)].join(' ')).includes(query)));
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const currentPage = Math.min(page, last);
  const start = currentPage * pageSize;
  const editor = canEdit ? tasks.find((item) => item.id === editing) : undefined;

  function change(patch: Partial<KpiMaturity>) {
    if (!canEdit || busy) return;
    setError('');
    setDraft({ ...draft, ...patch });
  }
  function updateTask(item: KpiMaturityTask, patch: Partial<KpiMaturityTask>) {
    change({ tasks: tasks.map((row) => row === item ? { ...row, ...patch } : row) });
  }
  function openEditor(id: string) {
    setEditing(id);
    requestAnimationFrame(() => {
      const input = document.getElementById(baseId + '-task');
      input?.focus({ preventScroll: true });
      input?.closest('.kpi-maturity-editor')?.scrollIntoView?.({ block: 'start' });
    });
  }
  function finishEditing() {
    setEditing('');
    requestAnimationFrame(() => {
      const row = document.getElementById(baseId + '-row-' + editing);
      row?.querySelector('button')?.focus({ preventScroll: true });
      row?.scrollIntoView?.({ block: 'nearest' });
    });
  }
  function addTask() {
    const id = crypto.randomUUID();
    const row = { id, processId: processId || organization.processes[0].id, section: '', category: '', task: '', pilot: '', goals: [], done: [] };
    change({ tasks: [...tasks, row] });
    setSearch('');
    setPage(Math.floor(tasks.filter((item) => !processId || item.processId === processId).length / pageSize));
    openEditor(id);
  }
  function updateLevel(item: KpiMaturityLevel, patch: Partial<KpiMaturityLevel>) {
    change({ levels: levels.map((row) => row === item ? { ...row, ...patch } : row) });
  }
  function removeLevel(level: KpiMaturityLevel) {
    setRemoval({
      title: 'Supprimer ce niveau ?',
      description: `Les cases Objectif et Réalisé du niveau « ${level.label} » seront supprimées pour toutes les tâches.`,
      remove: () => change({
        levels: levels.filter((item) => item !== level),
        tasks: tasks.map((item) => ({ ...item, goals: item.goals.filter((id) => id !== level.id), done: item.done.filter((id) => id !== level.id) })),
      }),
    });
  }
  async function save() {
    if (!canEdit || busy) return;
    const invalidTask = tasks.find((item) => !processNames.has(item.processId)
      || (!item.task.trim() && (!item.category.trim() || item.goals.length || item.done.length)));
    if (invalidTask) {
      setView('Matrice');
      openEditor(invalidTask.id);
      setError('Choisissez un processus et précisez la tâche. Une catégorie sans tâche peut être conservée si ses cases sont vides.');
      return;
    }
    const invalidLevel = levels.find((item) => !item.label.trim() || !Number.isFinite(item.threshold) || item.threshold < 1 || item.threshold > 100);
    if (invalidLevel) {
      setView('Niveaux');
      setError('Donnez un nom à chaque niveau et saisissez un seuil de 1 à 100 %.');
      return;
    }
    const suggestions = pilots.map((pilot) => pilot.trim());
    if (suggestions.includes('') || new Set(suggestions).size !== suggestions.length) {
      setView('Pilotes');
      setError('Chaque suggestion de pilote doit avoir un nom distinct et non vide.');
      return;
    }
    const next = {
      levels: levels.map((level) => ({ ...level, label: level.label.trim() })),
      pilots: suggestions,
      tasks: tasks.map((row) => ({ ...row, task: row.task.trim(), section: row.section.trim(),
        category: row.category.trim(), pilot: row.pilot.trim(), goals: [...row.goals], done: [...row.done] })),
    };
    if (!isKpiMaturity(next)) {
      setError('Vérifiez les niveaux, les tâches et les pilotes avant d’enregistrer.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(next);
      onClose();
    } catch (reason) {
      setBusy(false);
      setError(reason instanceof Error ? reason.message : 'Impossible d’enregistrer la maturité.');
    }
  }

  return <div className="kpi-maturity">
    <AppDialog title="Maturité des processus" eyebrow={`Campagne ${year}${canEdit ? '' : ' · Lecture seule'}`}
      size="xl" isBusy={busy} onClose={onClose} icon={<ListChecks size={20} aria-hidden="true" />}
      footer={<>
        {error && <p role="alert">{error}</p>}
        <div className="app-dialog__actions">
          <button type="button" className="is-secondary" disabled={busy} onClick={onClose}>{canEdit ? 'Annuler' : 'Terminer'}</button>
          {canEdit && <button type="button" className="is-primary" disabled={busy || draft === config} onClick={() => void save()}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>}
        </div>
      </>}>
      <fieldset disabled={busy} className="kpi-maturity-body">
        {canEdit && <div className="kpi-maturity-tabs" role="group" aria-label="Gestion de la maturité">
          {views.map((name) => <button key={name} type="button" aria-pressed={view === name} onClick={(event) => {
            setView(name);
            event.currentTarget.closest('.app-dialog__content')?.scrollTo?.(0, 0);
          }}>{name}</button>)}
        </div>}
        {(view === 'Matrice' || !canEdit) && <>
          <div className="kpi-maturity-filters">
            <label>Processus<select value={processId} onChange={(event) => { setProcessId(event.target.value); setPage(0); setEditing(''); }}>
              <option value="">Tous les processus</option>{processOptions}
            </select></label>
            <label>Rechercher<input type="search" value={search} placeholder="Tâche, section, catégorie ou pilote"
              onChange={(event) => { setSearch(event.target.value); setPage(0); setEditing(''); }} /></label>
            {canEdit && <button className={secondary} type="button" onClick={addTask}><Plus size={16} aria-hidden="true" />Ajouter une tâche</button>}
          </div>
          <Progress config={draft} processId={processId} />
          <p>Les niveaux se valident dans l’ordre, en ignorant ceux sans objectif. Seules les tâches cochées « Objectif » comptent dans le seuil de réalisation.</p>
          {editor && <div className="kpi-maturity-editor" role="group" aria-label="Modifier la tâche">
            <label>Processus de la tâche<select value={editor.processId} onChange={(event) => updateTask(editor, { processId: event.target.value })}>
              {!processNames.has(editor.processId) && <option value={editor.processId}>Choisir un processus</option>}{processOptions}
            </select></label>
            <label>Section (feuille source)<input value={editor.section} onChange={(event) => updateTask(editor, { section: event.target.value })} /></label>
            <label>Catégorie<input value={editor.category} onChange={(event) => updateTask(editor, { category: event.target.value })} /></label>
            <label>Pilote<input list={baseId + '-pilots'} value={editor.pilot} onChange={(event) => updateTask(editor, { pilot: event.target.value })} /></label>
            <label>Libellé de la tâche<textarea id={baseId + '-task'} rows={2} value={editor.task} onChange={(event) => updateTask(editor, { task: event.target.value })} /></label>
            <button type="button" className={secondary} onClick={finishEditing}>Terminer la saisie</button>
          </div>}
          {canEdit && <datalist id={baseId + '-pilots'}>{pilots.map((pilot, index) => <option value={pilot} key={index} />)}</datalist>}
          {filtered.length ? <>
            <div className="kpi-maturity-count">
              <span>{filtered.length} ligne{filtered.length > 1 ? 's' : ''}{query ? ' · La recherche ne modifie pas les scores.' : ''}</span>
              {last > 0 && <div>
                <button className={secondary} type="button" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Précédent</button>
                <span>{currentPage + 1} / {last + 1}</span>
                <button className={secondary} type="button" disabled={currentPage === last} onClick={() => setPage(currentPage + 1)}>Suivant</button>
              </div>}
            </div>
            <div className="kpi-maturity-scroll" role="region" aria-label="Suivi de la maturité" tabIndex={0}>
              <table aria-label="Matrice de maturité">
                <thead><tr>
                  <th scope="col">Tâche</th><th scope="col">Pilote</th>
                  {levels.map((level) => <th scope="col" key={level.id}>{level.label}
                    <div className="kpi-maturity-pair"><span>Objectif</span><span>Réalisé</span></div>
                  </th>)}
                  {canEdit && <th scope="col">Actions</th>}
                </tr></thead>
                <tbody>{filtered.slice(start, start + pageSize).map((item, index) => {
                  const label = item.task || (item.category ? 'Catégorie à compléter · ' + item.category : 'Nouvelle tâche');
                  return <tr key={item.id} id={baseId + '-row-' + item.id} className={editor === item ? 'is-editing' : ''}>
                    <th scope="row">
                      <small>{[processNames.get(item.processId) ?? 'Processus à réaffecter', item.section, item.category].filter(Boolean).join(' · ')}</small>
                      <strong>{label}</strong>
                    </th>
                    <td className="kpi-maturity-pilot"><span>Pilote</span>{canEdit ? <input aria-label={'Pilote de ' + label} value={item.pilot} list={baseId + '-pilots'}
                      placeholder="À préciser" onChange={(event) => updateTask(item, { pilot: event.target.value })} /> : item.pilot || 'Non attribué'}</td>
                    {levels.map((level) => <LevelChecks key={level.id} item={item} level={level} canEdit={canEdit} onChange={(patch) => updateTask(item, patch)} />)}
                    {canEdit && <td><RowActions label={label} index={start + index} length={filtered.length}
                      onEdit={() => openEditor(item.id)}
                      onMove={(target) => { change({ tasks: swap(tasks, item, filtered[target]) }); setPage(Math.floor(target / pageSize)); }}
                      onRemove={() => setRemoval({ title: 'Supprimer cette tâche ?', description: label,
                        remove: () => change({ tasks: tasks.filter((row) => row !== item) }) })} /></td>}
                  </tr>;
                })}</tbody>
              </table>
            </div>
          </> : <p role="status">{tasks.length ? 'Aucune tâche ne correspond aux filtres.' : 'Aucune tâche renseignée pour cette campagne.'}</p>}
        </>}
        {canEdit && view === 'Niveaux' && <>
          <p>Le seuil indique la part des objectifs à réaliser pour valider un niveau. Les flèches changent l’ordre de validation.</p>
          {levels.map((level, index) => <div key={level.id} className="kpi-maturity-setting">
            <label>Nom du niveau {index + 1}<input id={baseId + level.id} value={level.label}
              onChange={(event) => updateLevel(level, { label: event.target.value })} /></label>
            <label>Seuil (%)<input type="number" step="any" min={1} max={100} aria-label={'Seuil du niveau ' + (index + 1)}
              value={Number.isFinite(level.threshold) ? level.threshold : ''} onChange={(event) => updateLevel(level, { threshold: event.target.valueAsNumber })} /></label>
            <RowActions index={index} length={levels.length} label={level.label || 'Nouveau niveau'}
              onMove={(target) => change({ levels: swap(levels, level, levels[target]) })}
              onRemove={levels.length > 1 ? () => removeLevel(level) : undefined} />
          </div>)}
          <button type="button" className={secondary} onClick={() => {
            const id = crypto.randomUUID();
            change({ levels: [...levels, { id, label: 'Niveau ' + (levels.length + 1), threshold: 100 }] });
            focus(baseId + id);
          }}><Plus size={16} aria-hidden="true" />Ajouter un niveau</button>
        </>}
        {canEdit && view === 'Pilotes' && <>
          <p>Ces noms sont proposés à la saisie. Un pilote peut être saisi librement. Modifier les suggestions conserve les affectations existantes.</p>
          {pilots.map((pilot, index) => <div key={index} className="kpi-maturity-setting">
            <label>Suggestion {index + 1}<input id={baseId + '-pilot-' + index} value={pilot}
              onChange={(event) => change({ pilots: pilots.map((name, i) => i === index ? event.target.value : name) })} /></label>
            <button type="button" className={secondary} aria-label={'Retirer la suggestion ' + (index + 1)}
              onClick={() => change({ pilots: pilots.filter((_, i) => i !== index) })}><Trash2 size={16} aria-hidden="true" />Retirer</button>
          </div>)}
          <button type="button" className={secondary} onClick={() => {
            change({ pilots: [...pilots, ''] });
            focus(baseId + '-pilot-' + pilots.length);
          }}><Plus size={16} aria-hidden="true" />Ajouter une suggestion</button>
        </>}
      </fieldset>
    </AppDialog>
    {removal && canEdit && <AppConfirmDialog title={removal.title} description={removal.description}
      tone="danger" confirmLabel="Supprimer" onCancel={() => setRemoval(undefined)}
      onConfirm={() => { removal.remove(); setRemoval(undefined); }} />}
  </div>;
}
