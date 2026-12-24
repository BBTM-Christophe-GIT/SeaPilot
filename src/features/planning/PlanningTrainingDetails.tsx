import { useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { HrActionAttachment } from '../humanResources/HrActionAttachment';
import { HR_ACTION_KIND_LABELS, HR_ACTION_STATUS_LABELS } from '../humanResources/hrActionPlanning';
import { formatPlanningDate } from './planningDates';
import type { PlanningHrTraining } from './planningHrTrainings';
import './planningTrainingDetails.css';

interface TrainingDetail {
  id: number;
  person_id: number;
  title: string;
  starts_on: string;
  ends_on: string;
  kind: 'training' | 'certificate';
  status: 'planned' | 'completed';
  due_on: string | null;
  completed_on: string | null;
  location: string;
  owner_name: string;
  notes: string;
  document_title: string | null;
  attachment_name: string | null;
  attachment_path: string | null;
}

function Appointment({ detail, client, grouped }: { detail: TrainingDetail; client: SupabaseClient; grouped: boolean }) {
  const start = formatPlanningDate(detail.starts_on);
  return <section className="planning-training-appointment">
    {grouped && <h3>{detail.starts_on === detail.ends_on ? `Le ${start}` : `Du ${start} au ${formatPlanningDate(detail.ends_on)}`}</h3>}
    <dl>
      <div><dt>Type d’action</dt><dd>{HR_ACTION_KIND_LABELS[detail.kind]}</dd></div>
      <div><dt>État</dt><dd>{HR_ACTION_STATUS_LABELS[detail.status]}</dd></div>
      {detail.location && <div><dt>Lieu / organisme</dt><dd>{detail.location}</dd></div>}
      {detail.owner_name && <div><dt>Responsable du suivi</dt><dd>{detail.owner_name}</dd></div>}
      {detail.document_title && <div><dt>Document concerné</dt><dd>{detail.document_title}</dd></div>}
      {detail.due_on && <div><dt>Échéance à respecter</dt><dd>{formatPlanningDate(detail.due_on)}</dd></div>}
      {detail.completed_on && <div><dt>Réalisé le</dt><dd>{formatPlanningDate(detail.completed_on)}</dd></div>}
      {detail.notes && <div className="planning-training-wide"><dt>Informations pour l’équipe</dt><dd>{detail.notes}</dd></div>}
      {detail.attachment_path && detail.attachment_name && <div className="planning-training-wide">
        <dt>Pièce jointe</dt>
        <dd><HrActionAttachment client={client} path={detail.attachment_path} name={detail.attachment_name} /></dd>
      </div>}
    </dl>
  </section>;
}

export function PlanningTrainingDetails({ training, client }: { training: PlanningHrTraining; client?: SupabaseClient | null }) {
  const { personId, title, startsOn, endsOn } = training;
  const ids = (training.sourceIds ?? [training.id]).join(',');
  const [attempt, setAttempt] = useState(0);
  // The timeline can rebuild its objects while the dialog is open. Scope each
  // response to the client and the selected appointments, including after a retry.
  const request = useMemo(() => ({ client, personId, title, startsOn, endsOn, ids: ids.split(',').map(Number), attempt }),
    [client, personId, title, startsOn, endsOn, ids, attempt]);
  const [result, setResult] = useState<{ request: typeof request; rows: TrainingDetail[] | null }>();

  useEffect(() => {
    if (!request.client) return;
    let active = true;
    const fetchDetails = async (reader: SupabaseClient) => {
      try {
        const { data, error } = await reader.rpc('planning_hr_training_details', {
          p_person_id: request.personId, p_action_ids: request.ids,
        });
        if (error) throw error;
        const rows = ((data ?? []) as TrainingDetail[]).filter(row => request.ids.includes(row.id)
          && row.person_id === request.personId && row.title.trim() === request.title
          && row.starts_on >= request.startsOn && row.ends_on <= request.endsOn);
        if (active) setResult({ request, rows });
      } catch {
        if (active) setResult({ request, rows: null });
      }
    };
    void fetchDetails(request.client);
    return () => { active = false; };
  }, [request]);

  if (!client) return null;
  if (result?.request !== request) return <p role="status">Chargement des détails…</p>;
  if (!result.rows) return <div className="planning-training-error" role="alert">
    Impossible de charger les détails du rendez-vous.
    <button className="sp-button sp-button--secondary" type="button" onClick={() => setAttempt(value => value + 1)}>Réessayer</button>
  </div>;
  return <>
    {result.rows.map(detail => <Appointment key={detail.id} detail={detail} client={client} grouped={request.ids.length > 1} />)}
    {result.rows.length !== request.ids.length && <p role="status">
      {result.rows.length ? 'Certains rendez-vous ne sont plus disponibles.' : 'Les détails de ce rendez-vous ne sont plus disponibles.'}
    </p>}
  </>;
}
