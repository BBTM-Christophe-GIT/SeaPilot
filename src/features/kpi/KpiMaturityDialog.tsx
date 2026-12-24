import { FileDown, ListChecks, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActionPlanData } from '../actionPlan/actionPlanQueries';
import { KpiPilotList } from './KpiPilotList';
import { PilotFilter, type PilotSelection } from './KpiScopeFilter';
import { KpiTaskFilter, type TaskFilter } from './KpiTaskFilter';
import { KpiMaturityTable, RowActions } from './KpiMaturityTable';
import { TaskObjectiveDetails, TaskObjectiveDialog } from './KpiTaskObjective';
import { qhsePolicyOwnerLabel, type QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { qhsePolicyToday } from '../qhsePolicy/qhsePolicyPresentation';
import { buildPilotReport, type PilotReport } from './kpiPilotReport';
import { buildPilotReportPdf, pilotReportFileName } from './kpiPilotReportPdf';
import { downloadQhseBlob } from './qhseReportPdf';
import { fetchKpiMaturityPeople, kpiMaturityGroups } from './kpiMaturityPilots';
import { AppConfirmDialog, AppDialog } from '../../components/AppDialog';
import { completeMaturityTask, isKpiMaturity, maturitySummary, newlyCompletedTask, type KpiMaturity, type KpiMaturityLevel, type KpiMaturityTask, type MaturityObjectiveChange } from './kpiMaturity';
import type { KpiOrganization } from './kpiOrganization';
import './kpiMaturityDialog.css';

interface Props {
  client: SupabaseClient;
  vessels: ActionPlanData['vessels'];
  year: number;
  cutoff?: string;
  organization: KpiOrganization;
  config: KpiMaturity;
  canEdit: boolean;
  policy?: QhsePolicySnapshot | null;
  initialTask?: string;
  initialProcess?: string;
  taskFilter?: TaskFilter;
  pilotFilter?: PilotSelection;
  onPolicySaved?: () => void;
  onClose: () => void;
  onSave: (config: KpiMaturity, objective?: MaturityObjectiveChange) => Promise<KpiMaturity | void>;
}

const views = ['Matrice', 'Niveaux', 'Pilotes'] as const;
const normalize = (text: string) => text.trim().toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const focus = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());
const secondary = 'sp-button sp-button--secondary';

function swap<T>(list: T[], item: T, other: T) {
  return list.map((value) => value === item ? other : value === other ? item : value);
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

function PilotList({ title, names }: { title: string; names: string[] }) {
  return <section className="kpi-maturity-directory">
    <h3>{title} <span>({names.length})</span></h3>
    {names.length ? <ul>{names.map((name, index) => <li key={index}>{name}</li>)}</ul> : <p>Aucun résultat.</p>}
  </section>;
}

export function KpiMaturityDialog({ client, vessels, year, cutoff = qhsePolicyToday(), organization, config, canEdit, policy, onPolicySaved, initialTask = '', initialProcess = '', taskFilter, pilotFilter, onClose, onSave }: Props) {
  const hideCompleted = taskFilter?.hideCompleted ?? false;
  const currentCampaign = year === Number(cutoff.slice(0, 4));
  const [draft, setDraft] = useState(config);
  const [savedConfig, setSavedConfig] = useState(config);
  const [beforeAdd, setBeforeAdd] = useState<KpiMaturity>();
  const [view, setView] = useState<typeof views[number]>('Matrice');
  const [processId, setProcessId] = useState(initialProcess);
  const [localPilots, setLocalPilots] = useState<string[]>([]);
  const pilotKeys = pilotFilter?.selected ?? localPilots;
  const setPilotKeys = pilotFilter?.onChange ?? setLocalPilots;
  const [pilotInput, setPilotInput] = useState('');
  const pilotSummary = useRef<HTMLElement>(null);
  const onPilotFocus = useCallback((id: string) => {
    setPilotInput(id);
    if (!id) requestAnimationFrame(() => {
      // Tab can land in a row that disappears as soon as the pilot changes.
      if (document.activeElement === document.body) pilotSummary.current?.focus();
    });
  }, []);
  const [exporting, setExporting] = useState<PilotReport['groupBy']>();
  const [exportError, setExportError] = useState('');
  const exportTrigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!exporting && exportTrigger.current) {
      exportTrigger.current.focus({ preventScroll: true });
      exportTrigger.current = null;
    }
  }, [exporting]);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(initialTask);
  const [newId, setNewId] = useState('');
  const [people, setPeople] = useState<string[] | null>();
  const [pilotSearch, setPilotSearch] = useState('');
  useEffect(() => {
    if (!canEdit) return;
    let active = true;
    void fetchKpiMaturityPeople(client).then((names) => {
      if (active) setPeople(names);
    }).catch(() => { if (active) setPeople(null); });
    return () => { active = false; };
  }, [client, canEdit]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removal, setRemoval] = useState<{ title: string; description: string; remove: () => void }>();
  const baseId = useId();
  const { levels, tasks, pilots } = draft;
  const objectives = useMemo(() => new Map(policy?.objectives.map((item) => [item.id, item])), [policy]);
  const axes = useMemo(() => new Map(policy?.processes.filter((axis) => !axis.archived).map((axis) => [axis.id, axis.name])), [policy]);
  const canLink = canEdit && policy?.canEdit && axes.size > 0;
  const previous = useMemo(() => new Map(savedConfig.tasks.map((item) => [item.id, item])), [savedConfig]);
  // Preview completion in the table and draft PDFs. Use saved progress for checkbox locking
  // so the last check remains reversible until the user actually saves.
  const draftPolicy = useMemo(() => {
    if (!currentCampaign || !canLink || !policy || draft === savedConfig) return policy;
    const completed = new Set(tasks.filter((task) => task.objectiveId && newlyCompletedTask(task, previous.get(task.id)))
      .map((task) => task.objectiveId));
    if (!completed.size) return policy;
    return { ...policy, objectives: policy.objectives.map((item) =>
      completed.has(item.id) && !item.archived && axes.has(item.processId) ? { ...item, progress: 100 } : item) };
  }, [currentCampaign, canLink, policy, draft, savedConfig, tasks, previous, axes]);
  const processNames = new Map(organization.processes.map(({ id, label }) => [id, label]));
  const processOptions = organization.processes.map(({ id, label }) => <option key={id} value={id}>{label}</option>);
  const { options, filtered: matches, report, processReport, progressByTask } = useMemo(() => buildPilotReport({
    config: draft, policy: draftPolicy, organization, year, cutoff, processId, search, pilotKeys, hideCompleted, draft: draft !== savedConfig,
  }), [draft, draftPolicy, organization, year, cutoff, processId, search, pilotKeys, hideCompleted, savedConfig]);
  // Keep the focused input mounted when typing changes the pilot used by the filter.
  const filtered = pilotInput && (pilotKeys.length || search.trim())
    ? tasks.filter((task) => task.id === pilotInput || matches.includes(task)) : matches;
  const locked = busy || !!exporting;
  async function exportTasks(button: HTMLButtonElement, report: PilotReport) {
    if (locked || !report.groups.length) return;
    exportTrigger.current = button;
    setExportError('');
    setExporting(report.groupBy ?? 'pilot');
    try {
      const blob = await buildPilotReportPdf(report);
      if (button.isConnected) downloadQhseBlob(blob, pilotReportFileName(report));
    } catch {
      setExportError('Impossible de générer le PDF des tâches. Réessayez.');
    } finally {
      setExporting(undefined);
    }
  }
  const groups = useMemo(() => canEdit ? kpiMaturityGroups(vessels) : [], [canEdit, vessels]);
  const pilotOptions = useMemo(() => [...new Set([...(people ?? []), ...groups, ...pilots.map((name) => name.trim()).filter(Boolean)])],
    [people, groups, pilots]);
  const pilotQuery = normalize(pilotSearch);
  const matchesPilot = (name: string) => normalize(name).includes(pilotQuery);
  const editor = canEdit ? tasks.find((item) => item.id === editing) : undefined;
  const linked = editor?.objectiveId ? objectives.get(editor.objectiveId) : undefined;
  const assigned = new Set(tasks.map((item) => item.objectiveId));
  const available = editor && canLink
    ? policy.objectives.filter((item) => !item.archived && axes.has(item.processId) && !assigned.has(item.id)) : [];
  useEffect(() => {
    if (!initialTask) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(baseId + (canEdit ? '-editor' : '-row-' + initialTask));
      target?.scrollIntoView?.({ block: 'nearest' });
      target?.querySelector('select')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [baseId, canEdit, initialTask]);

  function change(patch: Partial<KpiMaturity>) {
    if (!canEdit || busy) return;
    setError('');
    setDraft({ ...draft, ...patch });
  }
  const changeTasks = useCallback((update: (items: KpiMaturityTask[]) => KpiMaturityTask[]) => {
    if (!canEdit || busy) return;
    setError('');
    setDraft((current) => ({ ...current, tasks: update(current.tasks) }));
  }, [canEdit, busy]);
  const updateTask = useCallback((item: KpiMaturityTask, patch: Partial<KpiMaturityTask>) => {
    const next = { ...item, ...patch };
    const linked = currentCampaign && next.objectiveId ? objectives.get(next.objectiveId) : undefined;
    const updated = linked && !linked.archived && axes.has(linked.processId) ? completeMaturityTask(next, linked.progress) : next;
    changeTasks((items) => items.map((row) => row === item ? updated : row));
  }, [changeTasks, currentCampaign, objectives, axes]);
  const moveTask = useCallback((item: KpiMaturityTask, other: KpiMaturityTask) => {
    changeTasks((items) => swap(items, item, other));
  }, [changeTasks]);
  const removeTask = useCallback((item: KpiMaturityTask, label: string) => {
    setRemoval({ title: 'Supprimer cette tâche ?', description: label + (item.objectiveId ? ' · L’objectif et son historique resteront dans la politique.' : ''),
      remove: () => changeTasks((items) => items.filter((row) => row !== item)) });
  }, [changeTasks]);
  const openEditor = useCallback((id: string) => {
    setEditing(id);
    setError('');
    requestAnimationFrame(() => {
      const panel = document.getElementById(baseId + '-editor');
      (panel?.querySelector('textarea') ?? panel?.querySelector('select'))?.focus({ preventScroll: true });
      panel?.scrollIntoView?.({ block: 'start' });
    });
  }, [baseId]);
  function finishEditing() {
    setEditing('');
    setBeforeAdd(undefined);
    setNewId('');
    setError('');
    requestAnimationFrame(() => {
      const row = document.getElementById(baseId + '-row-' + editing);
      row?.querySelector('button')?.focus({ preventScroll: true });
      row?.scrollIntoView?.({ block: 'center' });
    });
  }
  function addTask() {
    const id = crypto.randomUUID();
    setBeforeAdd(draft);
    setNewId(id);
    const row = { id, processId: processId || organization.processes[0].id, section: '', category: '', task: '', pilot: '', goals: [], done: [] };
    change({ tasks: [...tasks, row] });
    setSearch('');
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
  async function save(row?: KpiMaturityTask, objective?: MaturityObjectiveChange) {
    if (!canEdit || busy) return;
    const rows = row ? tasks.map((item) => item.id === row.id ? row : item) : tasks;
    const invalidTask = rows.find((item) => !processNames.has(item.processId)
      || (!item.task.trim() && (!item.category.trim() || item.goals.length || item.done.length)));
    if (invalidTask) {
      setView('Matrice');
      openEditor(invalidTask.id);
      setError('Choisissez un processus et précisez la tâche. Une catégorie sans tâche peut être conservée si ses cases sont vides.');
      return;
    }
    const unlinked = !objective && canLink && rows.find((row) => row.task.trim() && !row.objectiveId
      && !config.tasks.some((item) => item.id === row.id && item.task.trim()));
    if (unlinked) {
      setView('Matrice');
      openEditor(unlinked.id);
      setError('Créez l’objectif de cette tâche ou choisissez un objectif existant.');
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
      tasks: rows.map((row) => ({ ...row, task: row.task.trim(), section: row.section.trim(),
        category: row.category.trim(), pilot: row.pilot.trim(), goals: [...row.goals], done: [...row.done] })),
    };
    if (!isKpiMaturity(next)) {
      setError('Vérifiez les niveaux, les tâches et les pilotes avant d’enregistrer.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const saved = objective ? await onSave(next, objective) : await onSave(next);
      if (objective || draftPolicy !== policy) onPolicySaved?.();
      if (row && !initialTask) {
        setDraft(saved ?? next);
        setSavedConfig(saved ?? next);
        setBusy(false);
        finishEditing();
      } else onClose();
    } catch (reason) {
      setBusy(false);
      setError(reason instanceof Error ? reason.message : 'Impossible d’enregistrer la maturité.');
    }
  }

  if (editor && canLink && policy && (!editor.objectiveId || (linked && !linked.archived && axes.has(linked.processId)))) {
    return <TaskObjectiveDialog key={editor.id} task={editor} policy={policy} client={client} year={year} currentCampaign={currentCampaign}
      isNew={newId === editor.id} previous={previous.get(editor.id)} available={available} levels={levels} organization={organization}
      pilots={pilots} busy={busy} error={error} onSave={(row, objective) => void save(row, objective)}
      onClose={() => {
        if (initialTask) return onClose();
        if (newId === editor.id && beforeAdd) setDraft(beforeAdd);
        finishEditing();
      }} />;
  }

  return <div className="kpi-maturity">
    <div inert={!!removal}>
    <AppDialog title="Maturité des processus" eyebrow={`Campagne ${year}${canEdit ? '' : ' · Lecture seule'}`}
      size="xl" isBusy={locked} onClose={onClose} icon={<ListChecks size={20} aria-hidden="true" />}
      footer={<>
        {error && <p role="alert">{error}</p>}
        <div className="app-dialog__actions">
          <button type="button" className="is-secondary" disabled={locked} onClick={onClose}>{canEdit ? 'Annuler' : 'Terminer'}</button>
          {canEdit && <button type="button" className="is-primary" disabled={locked || draft === savedConfig} onClick={() => void save()}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>}
        </div>
      </>}>
      <fieldset disabled={locked} className="kpi-maturity-body">
        {canEdit && <div className="kpi-maturity-tabs" role="group" aria-label="Gestion de la maturité">
          {views.map((name) => <button key={name} type="button" aria-pressed={view === name} onClick={(event) => {
            setView(name);
            event.currentTarget.closest('.app-dialog__content')?.scrollTo?.(0, 0);
          }}>{name}</button>)}
        </div>}
        {(view === 'Matrice' || !canEdit) && <>
          <div className="kpi-maturity-filters" onChange={() => setExportError('')}>
            <label>Processus<select value={processId} onChange={(event) => { setProcessId(event.target.value); setEditing(''); }}>
              <option value="">Tous les processus</option>{processOptions}
            </select></label>
            <PilotFilter summaryRef={pilotSummary} options={options} selected={pilotKeys} disabled={locked}
              onChange={(keys) => { setPilotKeys(keys); setEditing(''); }} />
            <label>Rechercher<input type="search" value={search} placeholder="Tâche, indicateur, catégorie ou pilote"
              onChange={(event) => { setSearch(event.target.value); setEditing(''); }} /></label>
            <div className="kpi-maturity-tools">
              {[processReport, report].map((exportReport) => {
                const byProcess = exportReport.groupBy === 'process';
                const label = byProcess ? 'PDF par processus' : 'PDF par pilote';
                const active = exporting === exportReport.groupBy;
                return <button key={label} className={secondary} type="button" disabled={!exportReport.groups.length} aria-busy={active} aria-label={label}
                  title={'Tâches classées par niveau de maturité, une fiche par ' + (byProcess ? 'processus' : 'pilote')}
                  onClick={(event) => void exportTasks(event.currentTarget, exportReport)}>
                  <FileDown size={16} aria-hidden="true" />{active ? 'Génération…' : label}
                </button>;
              })}
              {canEdit && <button className={secondary} type="button" onClick={addTask}><Plus size={16} aria-hidden="true" />Ajouter une tâche</button>}
            </div>
            {taskFilter && <KpiTaskFilter {...taskFilter} />}
          </div>
          {exportError && <p role="alert">{exportError}</p>}
          <Progress config={draft} processId={processId} />
          <p>Chaque tâche figure au premier niveau visé. Seules les cases « Objectif » comptent pour valider les niveaux dans l’ordre.
            {currentCampaign && canLink && ' Cochez « Réalisé » pour tous les niveaux visés pour porter l’avancement à 100 % à l’enregistrement.'}</p>
          {editor && <div id={baseId + '-editor'} className="kpi-maturity-editor" role="group" aria-label="Modifier la tâche">
            <label>Processus de la tâche<select value={editor.processId} onChange={(event) => updateTask(editor, { processId: event.target.value })}>
              {!processNames.has(editor.processId) && <option value={editor.processId}>Choisir un processus</option>}{processOptions}
            </select></label>
            <label>Section (feuille source)<input value={editor.section} onChange={(event) => updateTask(editor, { section: event.target.value })} /></label>
            <label>Catégorie<input value={editor.category} onChange={(event) => updateTask(editor, { category: event.target.value })} /></label>
            {editor.objectiveId ? <>
              <label>Pilotes<input readOnly value={linked ? qhsePolicyOwnerLabel(linked) : editor.pilot} placeholder="À préciser" /></label>
              {linked && policy ? <TaskObjectiveDetails objective={linked} policy={policy} />
                : <p className="kpi-task-objective">{editor.task}</p>}
            </> : <>
              <label>Pilote<input list={baseId + '-pilots'} value={editor.pilot} onChange={(event) => updateTask(editor, { pilot: event.target.value })} /></label>
              <label>Libellé de la tâche<textarea id={baseId + '-task'} rows={2} value={editor.task} onChange={(event) => updateTask(editor, { task: event.target.value })} /></label>
            </>}
            {available.length > 0 && <label className="kpi-task-objective">
              {editor.objectiveId ? 'Changer l’objectif lié' : 'Lier un objectif existant'}
              <select value="" onChange={(event) => {
                const target = objectives.get(event.target.value);
                if (target) updateTask(editor, { objectiveId: target.id, task: target.title, pilot: qhsePolicyOwnerLabel(target) });
              }}>
                <option value="">Choisir un objectif de la politique</option>
                {available.map((item) => <option value={item.id} key={item.id}>{axes.get(item.processId)} · {item.title}</option>)}
              </select>
            </label>}
            <button type="button" className={secondary} onClick={finishEditing}>Terminer la saisie</button>
          </div>}
          {canEdit && <datalist id={baseId + '-pilots'}>{Array.from(pilotOptions, (pilot) => <option value={pilot} key={pilot} />)}</datalist>}
          {filtered.length ? <>
            <div className="kpi-maturity-count">
              <span>{filtered.length} ligne{filtered.length > 1 ? 's' : ''}{(search.trim() || pilotKeys.length > 0 || hideCompleted) && ' · Les filtres ne modifient pas les scores.'}</span>
              {report.groups.length > 0 && <span>{report.draft ? 'PDF en brouillon' : 'PDF'} · {processReport.groups.length} processus · {report.groups.length} fiche{report.groups.length > 1 ? 's' : ''} pilote</span>}
            </div>
            <KpiMaturityTable baseId={baseId} levels={levels} tasks={filtered} processNames={processNames} objectives={objectives} axes={axes} progressByTask={progressByTask} currentCampaign={currentCampaign}
              canEdit={canEdit} editing={editing} onPilotFocus={onPilotFocus} onUpdate={updateTask} onEdit={openEditor} onMove={moveTask} onRemove={removeTask} />
          </> : <p role="status">{tasks.length ? 'Aucune tâche ne correspond aux filtres.' : 'Aucune tâche renseignée pour cette campagne.'}</p>}
        </>}
        {canEdit && view === 'Niveaux' && <>
          <p>Le seuil indique la part des objectifs à réaliser pour valider un niveau. Les flèches changent l’ordre de validation.</p>
          {levels.map((level, index) => <div key={level.id} className="kpi-maturity-setting">
            <label>Nom du niveau {index + 1}<input id={baseId + level.id} value={level.label}
              onChange={(event) => updateLevel(level, { label: event.target.value })} /></label>
            <label>Seuil (%)<input type="number" step="any" min={1} max={100} aria-label={'Seuil du niveau ' + (index + 1)}
              value={Number.isFinite(level.threshold) ? level.threshold : ''} onChange={(event) => updateLevel(level, { threshold: event.target.valueAsNumber })} /></label>
            <RowActions label={level.label || 'Nouveau niveau'}
              onUp={index > 0 ? () => change({ levels: swap(levels, level, levels[index - 1]) }) : undefined}
              onDown={index < levels.length - 1 ? () => change({ levels: swap(levels, level, levels[index + 1]) }) : undefined}
              onRemove={levels.length > 1 ? () => removeLevel(level) : undefined} />
          </div>)}
          <button type="button" className={secondary} onClick={() => {
            const id = crypto.randomUUID();
            change({ levels: [...levels, { id, label: 'Niveau ' + (levels.length + 1), threshold: 100 }] });
            focus(baseId + id);
          }}><Plus size={16} aria-hidden="true" />Ajouter un niveau</button>
        </>}
        {canEdit && view === 'Pilotes' && <>
          <label>Rechercher un collaborateur ou un groupe<input type="search" value={pilotSearch}
            placeholder="Prénom, nom, fonction ou navire" onChange={(event) => setPilotSearch(event.target.value)} /></label>
          {canLink ? <KpiPilotList client={client} search={pilotSearch} /> : <>
          {people === undefined && <p role="status">Chargement des collaborateurs en poste…</p>}
          {people === null && <p role="status">La liste des collaborateurs est indisponible. Vous pouvez saisir un pilote dans la matrice.</p>}
          {people && <PilotList title="Collaborateurs en poste" names={people.filter(matchesPilot)} />}
          <PilotList title="Groupes par navire" names={groups.filter(matchesPilot)} />
          </>}
          <div className="kpi-maturity-directory">
            <h3>Suggestions personnalisées</h3>
            <p>Vous pouvez aussi saisir librement un pilote dans la matrice. Modifier ces suggestions conserve les affectations existantes.</p>
          </div>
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
    </div>
    {removal && canEdit && <AppConfirmDialog title={removal.title} description={removal.description}
      tone="danger" confirmLabel="Supprimer" onCancel={() => setRemoval(undefined)}
      onConfirm={() => { removal.remove(); setRemoval(undefined); }} />}
  </div>;
}
