import type { SupabaseClient } from '@supabase/supabase-js';
import { useState } from 'react';
import { ObjectiveEditor, UpdateEditor } from '../qhsePolicy/QhsePolicyPage';
import { saveQhsePolicyObjectiveUpdateWithAttachments } from '../qhsePolicy/qhsePolicyAttachments';
import { qhsePolicyIndicatorLabel, type QhsePolicyObjective, type QhsePolicyProcess, type QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { orderQhsePolicyUpdates, qhsePolicyDate, qhsePolicyError, qhsePolicyPercent } from '../qhsePolicy/qhsePolicyPresentation';
import { saveQhsePolicyObjective } from '../qhsePolicy/qhsePolicyQueries';
import type { KpiMaturityTask, NewMaturityObjective } from './kpiMaturity';
import type { KpiOrganization } from './kpiOrganization';

export type TaskAction = 'objective' | 'update';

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

export function TaskObjectiveDetails({ objective, policy, onAction }: {
  objective: QhsePolicyObjective; policy: QhsePolicySnapshot; onAction: (action: TaskAction) => void;
}) {
  const axis = policy.processes.find((item) => item.id === objective.processId);
  const updates = orderQhsePolicyUpdates(policy.updates.filter((item) => item.objectiveId === objective.id));
  const active = axis && !axis.archived && !objective.archived;
  return <section className="kpi-task-objective">
    <strong>{objective.title} · {qhsePolicyPercent(objective.progress)}</strong>
    <p>{[axis?.name, objective.ownerLabel || 'Pilote à préciser', qhsePolicyDate(objective.dueOn)].join(' · ')}</p>
    <p>{objective.indicatorId ? qhsePolicyIndicatorLabel(objective.indicatorId) : 'Aucun indicateur lié'}</p>
    {objective.description && <p>{objective.description}</p>}
    {updates.length > 0 && <details>
      <summary>Historique ({updates.length})</summary>
      {updates.map((item) => <p key={item.id}>
        <strong>{qhsePolicyDate(item.occurredOn)} · {qhsePolicyPercent(item.progress)}</strong> · {item.actorName} · {item.note}
      </p>)}
    </details>}
    {!active && <p>Objectif ou axe archivé dans la politique.</p>}
    {active && policy.canEdit && <div>
      <button type="button" className="sp-button sp-button--secondary" onClick={() => onAction('objective')}>Modifier l’objectif</button>
      <button type="button" className="sp-button sp-button--secondary" onClick={() => onAction('update')}>Ajouter un suivi</button>
    </div>}
  </section>;
}

export function TaskObjectiveDialog({ client, task, action, policy, organization, pilots, error, busy,
  onClose, onPolicySaved, onCreate }: {
  client: SupabaseClient; task: KpiMaturityTask; action: TaskAction; policy: QhsePolicySnapshot;
  organization: KpiOrganization; pilots: string[]; busy: boolean; error: string;
  onClose: () => void; onPolicySaved: () => void; onCreate: (value: NewMaturityObjective) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const objective = policy.objectives.find((item) => item.id === task.objectiveId);
  const axes = policy.processes.filter((item) => !item.archived);
  if (!policy.canEdit || (task.objectiveId && !objective)) return null;
  const done = task.goals.filter((level) => task.done.includes(level)).length;
  async function commit(write: () => Promise<unknown>) {
    if (busy || saving) return;
    setSaving(true);
    setFeedback('');
    try {
      await write();
      onClose();
      onPolicySaved();
    } catch (reason) {
      setFeedback(qhsePolicyError(reason, 'Impossible d’enregistrer cet objectif.'));
      setSaving(false);
    }
  }
  if (action === 'update' && objective) {
    return <UpdateEditor objective={objective} saving={saving} error={feedback} onClose={onClose}
      onSave={(draft, files) => void commit(() => saveQhsePolicyObjectiveUpdateWithAttachments(client,
        { ...draft, objectiveId: objective.id, expectedRevision: objective.revision }, files))} />;
  }
  return <ObjectiveEditor client={client} processes={axes} objective={objective}
    processId={objective?.processId ?? suggestedAxis(task, axes)} organization={organization}
    kpiProcessLabel={organization.processes.find(({ id }) => id === task.processId)?.label}
    initialTitle={task.task} initialProgress={task.goals.length ? 100 * done / task.goals.length : 0}
    initialOwnerLabel={task.pilot} pilotOptions={pilots} saving={saving || busy} error={feedback || error} onClose={onClose}
    onSave={(draft) => objective ? void commit(() => saveQhsePolicyObjective(client, draft)) : onCreate({ taskId: task.id, draft })} />;
}
