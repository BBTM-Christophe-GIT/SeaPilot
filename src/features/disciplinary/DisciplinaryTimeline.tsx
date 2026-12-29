import { useRef } from 'react';
import { Field } from './DisciplinaryForm';
import { frenchDate, todayParis } from './disciplinaryModel';
import { EVENT_LABELS, PROCEDURE_STEPS, type FollowUp, type WorkflowEvent } from './disciplinaryWorkflow';

function eventDate(event: WorkflowEvent) {
  return frenchDate(event.detail.date || todayParis(new Date(event.created_at)));
}

function draftTime(event: WorkflowEvent) {
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  return `${eventDate(event)} à ${time.format(new Date(event.created_at))}`;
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
  const target = events.find(event => event.id === value.draft_id);
  const latest = events.find(event => event.kind === 'save' || event.kind === 'create');
  const drafts = new Set(events.filter(event => event.kind === 'create' || event.kind === 'save').map(event => event.id));
  const linked = new Map<string, WorkflowEvent[]>();
  for (const event of events) {
    const id = event.detail.draft_id;
    if (event.kind === 'procedure' && id && drafts.has(id)) {
      linked.set(id, [...(linked.get(id) ?? []), event]);
    }
  }

  function attach(event: WorkflowEvent) {
    onChange({ ...value, step: 'note', draft_id: event.id });
    input.current?.focus();
  }
  return <div>
    <h3>Suivi de la procédure</h3>
    <p className="disciplinary-muted">Ajoutez une note ou consignez une étape réalisée. Pour rattacher une note à un brouillon précis, sélectionnez-le dans l’historique.</p>
    {target ? <div className="disciplinary-actions">
      <strong>Note liée au brouillon du {draftTime(target)}</strong>
      <button className="sp-button sp-button--secondary" onClick={() => onChange({ step: 'note', date: value.date, note: value.note })}>Détacher la note</button>
    </div> : null}
    <div className="disciplinary-form">
      <Field label="Étape réalisée">
        <select value={value.step} disabled={busy || Boolean(target)} onChange={(e) => onChange({ ...value, step: e.target.value })}>
          {Object.entries(PROCEDURE_STEPS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </Field>
      <Field label="Date de réalisation"><input type="date" value={value.date} disabled={busy} onChange={(e) => onChange({ ...value, date: e.target.value })} /></Field>
      <Field label="Note de suivi" wide><textarea ref={input} rows={3} maxLength={5000} disabled={busy} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
    </div>
    <div className="disciplinary-follow-up-actions">
      <button className="sp-button sp-button--primary" disabled={busy || !value.date} onClick={onSubmit}>Ajouter au suivi</button>
    </div>
    <ol className="disciplinary-timeline">
      {events.map((event) => {
        if (event.kind === 'procedure' && drafts.has(event.detail.draft_id)) return null;
        const notes = linked.get(event.id) ?? [];
        return <li key={event.id}>
          <strong>{event.kind === 'procedure' ? PROCEDURE_STEPS[event.detail.step] : EVENT_LABELS[event.kind]}</strong>
          <small>{drafts.has(event.id) ? draftTime(event) : eventDate(event)} · {event.actor_name}</small>
          {event.detail.note ? <p className="disciplinary-preserve-text">{event.detail.note}</p> : null}
          {event.kind === 'issuer' ? <p>{event.detail.issuer_name}</p> : null}
          {drafts.has(event.id) ? <>
            {!event.detail.note && !notes.length ? <p className="disciplinary-muted">Aucune note de suivi enregistrée pour ce brouillon.</p> : null}
            {notes.map(note => <div key={note.id}>
              <small>Note du {eventDate(note)} · {note.actor_name}</small>
              <p className="disciplinary-preserve-text">{note.detail.note}</p>
            </div>)}
            <div className="disciplinary-actions">
              {event === latest && onOpenDraft ? <button className="sp-button sp-button--secondary" onClick={onOpenDraft}>Ouvrir le brouillon actuel</button> : null}
              <button className="sp-button sp-button--secondary" aria-label={`Ajouter une note au brouillon du ${draftTime(event)}`} disabled={busy} onClick={() => attach(event)}>Ajouter une note</button>
            </div>
          </> : null}
        </li>;
      })}
    </ol>
  </div>;
}
