import { useRef } from 'react';
import { Field } from './DisciplinaryForm';
import { frenchDate, todayParis } from './disciplinaryModel';
import { EVENT_LABELS, isProcedureStep, PROCEDURE_STEPS, type FollowUp, type WorkflowEvent } from './disciplinaryWorkflow';

function eventDate(event: WorkflowEvent) {
  return frenchDate(event.detail.date || todayParis(new Date(event.created_at)));
}

function draftTime(event: WorkflowEvent) {
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  return `${eventDate(event)} à ${time.format(new Date(event.created_at))}`;
}

function isDraft(event: WorkflowEvent) {
  return event.kind === 'save' || event.kind === 'create';
}

function noteTarget(event: WorkflowEvent) {
  return isDraft(event) ? `au brouillon du ${draftTime(event)}`
    : `à l’étape ${PROCEDURE_STEPS[event.detail.step]} du ${eventDate(event)}`;
}

export function DisciplinaryTimeline({ events, busy, value, onChange, onSubmit, onOpenDraft }: {
  events: WorkflowEvent[];
  busy: boolean;
  value: FollowUp;
  onChange: (value: FollowUp) => void;
  onSubmit: () => void;
  onOpenDraft?: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const latest = events.find(isDraft);
  const targets = new Map(events.filter(event => isDraft(event) || isProcedureStep(event)).map(event => [event.id, event]));
  const target = targets.get(value.step_id ?? value.draft_id ?? '');
  const entries: WorkflowEvent[] = [];
  const linked = new Map<string, WorkflowEvent[]>();
  for (const event of events) {
    const id = event.detail.step_id ?? event.detail.draft_id;
    if (event.kind === 'procedure' && event.detail.step === 'note' && targets.has(id)) {
      const notes = linked.get(id) ?? [];
      notes.push(event);
      linked.set(id, notes);
    } else {
      entries.push(event);
    }
  }

  function attach(event: WorkflowEvent) {
    const link = isDraft(event) ? { draft_id: event.id } : { step_id: event.id };
    onChange({ step: 'note', date: value.date, note: value.note, ...link });
    input.current?.focus();
  }
  return <div>
    <h3>Suivi de la procédure</h3>
    {target ? <div className="disciplinary-actions">
      <strong id="disciplinary-note-target">Note liée {noteTarget(target)}</strong>
      <button className="sp-button sp-button--secondary" disabled={busy} onClick={() => onChange({ step: 'note', date: value.date, note: value.note })}>Détacher la note</button>
    </div> : <p className="disciplinary-muted">Choisissez une étape pour changer le statut du dossier ou « Note de suivi » pour ajouter une observation sans modifier le statut.</p>}
    <div className="disciplinary-form">
      <Field label="Étape réalisée">
        <select id="disciplinary-follow-up-step" value={value.step} disabled={busy || Boolean(target)} onChange={(e) => onChange({ step: e.target.value, date: value.date, note: value.note })}>
          {Object.entries(PROCEDURE_STEPS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </Field>
      <Field label="Date de réalisation"><input type="date" value={value.date} disabled={busy} onChange={(e) => onChange({ ...value, date: e.target.value })} /></Field>
      <Field label="Note de suivi" wide><textarea ref={input} aria-describedby={target ? 'disciplinary-note-target' : undefined} rows={3} maxLength={5000} disabled={busy} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
    </div>
    <div className="disciplinary-follow-up-actions">
      <button className="sp-button sp-button--primary" disabled={busy || !value.date} onClick={onSubmit}>Ajouter au suivi</button>
    </div>
    <ol className="disciplinary-timeline">
      {entries.map(event => <li key={event.id}>
        <strong>{event.kind === 'procedure' ? PROCEDURE_STEPS[event.detail.step] : EVENT_LABELS[event.kind]}</strong>
        <small>{isDraft(event) ? draftTime(event) : eventDate(event)} · {event.actor_name}</small>
        {event.detail.note ? <p className="disciplinary-preserve-text">{event.detail.note}</p> : null}
        {event.kind === 'issuer' ? <p>{event.detail.issuer_name}</p> : null}
        {linked.get(event.id)?.map(note => <div className="disciplinary-linked-note" key={note.id}>
          <small>Note du {eventDate(note)} · {note.actor_name}</small>
          <p className="disciplinary-preserve-text">{note.detail.note}</p>
        </div>)}
        {targets.has(event.id) ? <div className="disciplinary-actions">
          {event === latest && onOpenDraft ? <button className="sp-button sp-button--secondary" onClick={onOpenDraft}>Ouvrir le brouillon actuel</button> : null}
          <button className="sp-button sp-button--secondary" aria-label={`Ajouter une note ${noteTarget(event)}`} disabled={busy} onClick={() => attach(event)}>Ajouter une note</button>
        </div> : null}
      </li>)}
    </ol>
  </div>;
}
