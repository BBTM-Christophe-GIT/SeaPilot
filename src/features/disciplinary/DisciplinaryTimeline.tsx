import { useState } from 'react';
import { Field } from './DisciplinaryForm';
import { frenchDate, todayParis } from './disciplinaryModel';
import { EVENT_LABELS, PROCEDURE_STEPS, type WorkflowAction, type WorkflowEvent } from './disciplinaryWorkflow';

export function DisciplinaryTimeline({ events, busy, onAction }: {
  events: WorkflowEvent[];
  busy: boolean;
  onAction: (action: WorkflowAction, payload: Record<string, unknown>) => Promise<boolean>;
}) {
  const [step, setStep] = useState('facts');
  const [date, setDate] = useState(todayParis());
  const [note, setNote] = useState('');
  return <div>
    <h3>Suivi de la procédure</h3>
    <p className="disciplinary-muted">Consignez les étapes réellement effectuées. Vous pouvez compléter l’historique après la validation du courrier.</p>
    <div className="disciplinary-form">
      <Field label="Étape réalisée">
        <select value={step} disabled={busy} onChange={(e) => setStep(e.target.value)}>
          {Object.entries(PROCEDURE_STEPS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </Field>
      <Field label="Date de réalisation"><input type="date" value={date} disabled={busy} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Note de suivi" wide><textarea rows={2} maxLength={5000} disabled={busy} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </div>
    <button className="sp-button sp-button--primary" disabled={busy || !date} onClick={() => void onAction('procedure', { step, date, note }).then((ok) => { if (ok) setNote(''); })}>Ajouter au suivi</button>
    <ol className="disciplinary-timeline">
      {events.map((event) => <li key={event.id}>
        <strong>{event.kind === 'procedure' ? PROCEDURE_STEPS[event.detail.step] : EVENT_LABELS[event.kind]}</strong>
        <small>{frenchDate(event.detail.date || event.created_at)} · {event.actor_name}</small>
        {event.detail.note ? <p className="disciplinary-preserve-text">{event.detail.note}</p> : null}
        {event.kind === 'issuer' ? <p>{event.detail.issuer_name}</p> : null}
      </li>)}
    </ol>
  </div>;
}
