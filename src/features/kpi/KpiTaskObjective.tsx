import type { SupabaseClient } from '@supabase/supabase-js';
import { ListChecks, Plus } from 'lucide-react';
import { useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { qhsePolicyIndicatorIds, qhsePolicyIndicatorLabel, qhsePolicyOwnerLabel, qhsePolicyOwners, type QhsePolicyAdditionalOwner,
  type QhsePolicyObjective, type QhsePolicyProcess, type QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { orderQhsePolicyUpdates, qhsePolicyDate, qhsePolicyPercent } from '../qhsePolicy/qhsePolicyPresentation';
import { useObjectiveForm, usePolicyUpdateForm } from '../qhsePolicy/usePolicyForms';
import { LevelChecks } from './KpiMaturityTable';
import { KpiTaskPilots } from './KpiTaskPilots';
import { completeMaturityTask, newlyCompletedTask, type KpiMaturityLevel, type KpiMaturityTask, type MaturityObjectiveChange } from './kpiMaturity';
import type { KpiOrganization } from './kpiOrganization';

function suggestedAxis(item: KpiMaturityTask, axes: QhsePolicyProcess[]) {
  const subject = [item.task, item.category].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const key = /cyber|informatique|securite des donnees|acces securise/.test(subject) ? 'cybersecurity'
    : /pollution|dechets|environnement|emissions|14001/.test(subject) ? 'environment'
    : /corruption|fraude|ethique|achats?|fournisseurs?/.test(subject) ? 'ethics'
    : /medica|sante|discrimination|bien-etre|formation/.test(subject) ? 'health'
    : /securite|urgence|prevention|accident|levage/.test(subject) ? 'safety'
    : /client|prospect|commercial/.test(subject) ? 'customer'
    : /maintenance|technique|materiel/.test(subject) ? 'technical'
    : ({ safety: 'safety', health: 'health', environment: 'environment', maintenance: 'technical',
      humanResources: 'health', operations: 'customer' } as Record<string, string>)[item.processId];
  return axes.find((axis) => key && axis.iconKey === key)?.id ?? (axes.length === 1 ? axes[0].id : '');
}

function TaskHistory({ objective, policy }: { objective: QhsePolicyObjective; policy: QhsePolicySnapshot }) {
  const updates = orderQhsePolicyUpdates(policy.updates.filter((item) => item.objectiveId === objective.id));
  return updates.length ? <details className="kpi-task-history">
    <summary>Historique ({updates.length})</summary>
    {updates.map((item) => <p key={item.id}>
      <strong>{qhsePolicyDate(item.occurredOn)} · {qhsePolicyPercent(item.progress)}</strong> · {item.actorName} · {item.note}
    </p>)}
  </details> : null;
}

export function TaskObjectiveDetails({ objective, policy }: { objective: QhsePolicyObjective; policy: QhsePolicySnapshot }) {
  const axis = policy.processes.find((item) => item.id === objective.processId);
  return <section className="kpi-task-objective">
    <strong>{objective.title} · {qhsePolicyPercent(objective.progress)}</strong>
    <p>{[axis?.name, qhsePolicyOwnerLabel(objective) || 'Pilote à préciser', qhsePolicyDate(objective.dueOn)].join(' · ')}</p>
    <p>{qhsePolicyIndicatorIds(objective).map(qhsePolicyIndicatorLabel).join('\n') || 'Aucun indicateur lié'}</p>
    {objective.description && <p>{objective.description}</p>}
    <TaskHistory objective={objective} policy={policy} />
    {(!axis || axis.archived || objective.archived) && <p>Objectif ou axe archivé dans la politique.</p>}
  </section>;
}

interface TaskProps {
  client: SupabaseClient; task: KpiMaturityTask; policy: QhsePolicySnapshot;
  available: QhsePolicyObjective[]; levels: KpiMaturityLevel[]; year: number; isNew: boolean;
  currentCampaign: boolean;
  previous?: KpiMaturityTask;
  organization: KpiOrganization; pilots: string[]; busy: boolean; error: string;
  onClose: () => void; onSave: (row: KpiMaturityTask, change?: MaturityObjectiveChange) => void;
}

export function TaskObjectiveDialog(props: TaskProps) {
  const [row, setRow] = useState(props.task);
  const objective = props.policy.objectives.find((item) => item.id === row.objectiveId);
  return <TaskForm key={row.objectiveId ?? row.id} {...props} row={row} objective={objective}
    change={(patch) => setRow((current) => {
      const next = { ...current, ...patch };
      if (!next.objectiveId) delete next.objectiveId;
      return next;
    })} />;
}

function TaskForm({ client, task, row, previous, change, policy, available, levels, year, currentCampaign, isNew, organization, pilots,
  busy, error, onClose, onSave, objective }: TaskProps & {
  row: KpiMaturityTask; change: (patch: Partial<KpiMaturityTask>) => void; objective?: QhsePolicyObjective;
}) {
  const [owners, setOwners] = useState<QhsePolicyAdditionalOwner[]>(() => objective ? qhsePolicyOwners(objective)
    : row.pilot.trim() ? [{ kind: 'office', id: null, label: row.pilot.trim() }] : []);
  const [addingUpdate, setAddingUpdate] = useState(false);
  const [categoryOnly, setCategoryOnly] = useState(false);
  const [validation, setValidation] = useState('');
  const axes = policy.processes.filter((item) => !item.archived);
  const done = row.goals.filter((level) => row.done.includes(level)).length;
  const completedByLevels = currentCampaign && newlyCompletedTask(row, previous);
  const form = useObjectiveForm({
    client, objective, processes: axes, processId: suggestedAxis(row, axes), organization, saving: busy, completedByLevels,
    initialTitle: row.task, initialProgress: row.goals.length ? 100 * done / row.goals.length : 0,
    renderPilots: (options) => <div className="kpi-task-owners"><KpiTaskPilots client={client} options={options}
      suggestions={pilots} value={owners} onChange={(value) => { setOwners(value); setValidation(''); }} /></div>,
  });
  const update = usePolicyUpdateForm(objective?.progress ?? 0, busy, completedByLevels);
  const progress = objective ? (addingUpdate ? update.draft.progress : objective.progress) : form.getDraft().initialProgress;
  const autoDone = currentCampaign && !completedByLevels && progress === 100;
  const feedback = validation || (addingUpdate && update.fileError) || error;
  const canSubmit = !busy && (categoryOnly || (form.ready && !(addingUpdate && update.fileError)));
  function submit() {
    if (!canSubmit) return;
    if (categoryOnly) {
      onSave(row);
      return;
    }
    const [first, ...additionalOwners] = owners;
    const unassigned = !objective?.ownerLabel && objective?.ownerKind === null;
    if (!first && !unassigned) {
      setValidation('Sélectionnez un pilote ou ajoutez un bureau.');
      return;
    }
    const draft = form.getDraft();
    const ownerKind = first?.kind ?? null;
    const pilot = owners.map((owner) => owner.label).join(' · ');
    const savedRow = autoDone ? completeMaturityTask(row, progress) : row;
    onSave({ ...savedRow, pilot, task: row.task.length > 250 ? row.task : draft.title }, {
      taskId: row.id, additionalOwners,
      draft: { ...draft, ownerKind, ownerLabel: ownerKind === 'office' ? first.label : '',
        ownerPersonId: ownerKind === 'person' ? first.id : null, ownerVesselId: ownerKind === 'vessel' ? first.id : null },
      ...(addingUpdate && objective ? { followup: { ...update.draft, files: update.files } } : {}),
    });
  }
  const linkOptions = available.filter((item) => item.id !== row.objectiveId);
  const original = policy.objectives.find((item) => item.id === task.objectiveId);
  if (original && original !== objective) linkOptions.unshift(original);
  return <div className="kpi-maturity kpi-task-form">
    <AppDialog title={isNew ? 'Ajouter une tâche' : 'Modifier la tâche'} eyebrow={'Maturité · ' + year}
      icon={<ListChecks size={20} aria-hidden="true" />} size="lg" isBusy={busy} onClose={onClose}
      onSubmit={(event) => { event.preventDefault(); submit(); }}
      footer={<>
        {feedback && <p role="alert">{feedback}</p>}
        <div className="app-dialog__actions">
          <button type="button" className="is-secondary" disabled={busy} onClick={onClose}>Annuler</button>
          <button type="submit" className="is-primary" disabled={!canSubmit}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
      </>}>
      <fieldset disabled={busy} className="kpi-maturity-body">
        {!categoryOnly && form.fields}
        {owners.length > 1 && <p>Le premier pilote est le responsable principal dans la politique QHSE.</p>}
        {!categoryOnly && <div className="kpi-task-levels" role="group" aria-label="Niveaux de maturité">
          {levels.map((level) => <LevelChecks inline key={level.id} item={row} level={level} autoDone={autoDone} canEdit onChange={change} />)}
        </div>}
        {!categoryOnly && autoDone && <p>À 100 %, les niveaux visés sont automatiquement cochés « Réalisé ».</p>}
        {!categoryOnly && completedByLevels && <p role="status">Tous les niveaux visés sont réalisés. L’avancement passera à 100 % à l’enregistrement.</p>}
        {objective && <section className="kpi-task-tracking">
          <div>
            <strong>{addingUpdate ? 'Avant ce suivi' : 'Progression'} · {qhsePolicyPercent(completedByLevels && !addingUpdate ? 100 : objective.progress)}</strong>
            <button type="button" className="sp-button sp-button--secondary" aria-expanded={addingUpdate}
              onClick={() => setAddingUpdate(!addingUpdate)}>
              {!addingUpdate && <Plus size={16} aria-hidden="true" />}{addingUpdate ? 'Retirer le suivi' : 'Ajouter un suivi'}
            </button>
          </div>
          {addingUpdate && update.fields}
          <TaskHistory objective={objective} policy={policy} />
        </section>}
        <details className="kpi-task-classification" open={isNew || !objective || undefined}>
          <summary>Classement · {organization.processes.find(({ id }) => id === row.processId)?.label}</summary>
          <div>
            <label>Processus de la tâche<select required value={row.processId} onChange={(event) => change({ processId: event.target.value })}>
              {organization.processes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            <label>Section (feuille source)<input value={row.section} onChange={(event) => change({ section: event.target.value })} /></label>
            <label>Catégorie<input required={categoryOnly} value={row.category} onChange={(event) => change({ category: event.target.value })} /></label>
            {!categoryOnly && (linkOptions.length > 0 || (!task.objectiveId && objective)) && <label>
              {objective ? 'Changer l’objectif lié' : 'Lier un objectif existant'}
              <select value="" onChange={(event) => {
                const target = linkOptions.find((item) => item.id === event.target.value);
                if (target) change({ objectiveId: target.id, task: target.title, pilot: qhsePolicyOwnerLabel(target) });
                else if (event.target.value === 'new') change({ objectiveId: undefined, task: task.task, pilot: task.pilot });
              }}>
                <option value="">Choisir un objectif de la politique</option>
                {objective && !task.objectiveId && <option value="new">Créer un nouvel objectif</option>}
                {linkOptions.map((item) => <option value={item.id} key={item.id}>
                  {axes.find((axis) => axis.id === item.processId)?.name} · {item.title}
                </option>)}
              </select>
            </label>}
            {!objective && !task.task && !row.goals.length && !row.done.length && <label className="kpi-task-empty">
              <input type="checkbox" checked={categoryOnly} onChange={(event) => setCategoryOnly(event.target.checked)} />
              Catégorie sans tâche
            </label>}
          </div>
        </details>
      </fieldset>
    </AppDialog>
  </div>;
}
