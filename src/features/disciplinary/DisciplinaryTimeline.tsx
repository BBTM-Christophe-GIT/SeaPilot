import { useRef, type ReactNode } from 'react';
import { Field } from './DisciplinaryForm';
import { todayParis } from './disciplinaryModel';
import { EVENT_LABELS, isProcedureStep, PROCEDURE_STEPS, STEP_TABS, type FollowUp, type ProcedureStep, type WorkflowEvent } from './disciplinaryWorkflow';

function isDraft(event: WorkflowEvent) {
  return event.kind === 'save' || event.kind === 'create';
}

function documentLabel({ kind, detail }: WorkflowEvent) {
  if (kind !== 'procedure' || detail.step !== 'note' || !detail.document_id || detail.note?.trim()) return null;
  const step = STEP_TABS.find(tab => tab.key === detail.related_step);
  return step ? `Pièce jointe · ${step.label}` : 'Pièce jointe';
}

function noteTargets(events: WorkflowEvent[]) {
  // Count from the oldest entry so new events never renumber earlier targets.
  const targets = new Map<string, { label: string; suffix: string }>();
  const counts = new Map<string, number>();
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    const draft = isDraft(event);
    if (!draft && !isProcedureStep(event)) continue;
    const key = draft ? 'draft' : event.detail.step;
    const index = (counts.get(key) ?? 0) + 1;
    counts.set(key, index);
    const suffix = draft || index > 1 ? ` n° ${index}` : '';
    const label = draft ? 'au brouillon' : `à l’étape ${PROCEDURE_STEPS[key]}`;
    targets.set(event.id, { label: label + suffix, suffix });
  }
  return targets;
}

export function DisciplinaryTimeline({ events, busy, value, onChange, onSubmit, onOpenDraft, visibleSteps, attachment, renderDocument }: {
  events: WorkflowEvent[];
  busy: boolean;
  value: FollowUp;
  onChange: (value: FollowUp) => void;
  onSubmit: () => void;
  onOpenDraft?: () => void;
  visibleSteps?: readonly ProcedureStep[];
  attachment?: ReactNode;
  renderDocument?: (id: string) => ReactNode;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const choices = visibleSteps ? ['note', ...visibleSteps] : Object.keys(PROCEDURE_STEPS);
  const latest = events.find(isDraft);
  const targets = noteTargets(events);
  const targetId = value.step_id ?? value.draft_id;
  const target = targetId && (targets.get(targetId)?.label ?? (value.step_id ? 'à une étape' : 'à un brouillon'));
  const canAttach = value.step === 'note' && !targetId;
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
  function renderNote({ detail }: WorkflowEvent) {
    return <>
      {detail.note?.trim() ? <p className="disciplinary-preserve-text">{detail.note}</p> : null}
      {detail.document_id ? renderDocument?.(detail.document_id) : null}
    </>;
  }
  return <div>
    <h3>Historique et suivi</h3>
    {target ? <div className="disciplinary-actions">
      <strong id="disciplinary-note-target">Note liée {target}</strong>
      <button className="sp-button sp-button--secondary" disabled={busy} onClick={() => onChange({ step: 'note', date: value.date, note: value.note })}>Détacher la note</button>
    </div> : <p className="disciplinary-muted">Choisissez une étape pour changer le statut du dossier ou « Note de suivi » pour ajouter une observation sans modifier le statut.</p>}
    <div className="disciplinary-form">
      <Field label="Étape réalisée">
        <select id="disciplinary-follow-up-step" value={value.step} disabled={busy || Boolean(target)}
          onChange={({ target: { value: step } }) => onChange({ step, date: step === 'note' ? todayParis() : value.date, note: value.note })}>
          {choices.map(key => <option value={key} key={key}>{PROCEDURE_STEPS[key]}</option>)}
        </select>
      </Field>
      {value.step !== 'note' && <Field label="Date de réalisation"><input type="date" value={value.date} disabled={busy} onChange={(e) => onChange({ ...value, date: e.target.value })} /></Field>}
      <Field label="Note de suivi" wide><textarea ref={input} aria-describedby={target ? 'disciplinary-note-target' : undefined} rows={3} maxLength={5000} disabled={busy} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
      {attachment}
    </div>
    <div className="disciplinary-follow-up-actions">
      <button className="sp-button sp-button--primary" disabled={busy || !value.date} onClick={onSubmit}>Ajouter au suivi</button>
    </div>
    <ol className="disciplinary-timeline" aria-label="Historique du dossier">
      {entries.map(event => <li key={event.id}>
        <strong>{documentLabel(event) ?? (event.kind === 'procedure' ? PROCEDURE_STEPS[event.detail.step] : EVENT_LABELS[event.kind])}{targets.get(event.id)?.suffix}</strong>
        <small>{event.actor_name}</small>
        {renderNote(event)}
        {event.kind === 'issuer' ? <p>{event.detail.issuer_name}</p> : null}
        {linked.get(event.id)?.map(note => {
          const label = documentLabel(note);
          return <div className="disciplinary-linked-note" key={note.id}>
            {label ? <strong>{label}</strong> : null}
            <small>{label ? note.actor_name : `Note de ${note.actor_name}`}</small>
            {renderNote(note)}
          </div>;
        })}
        {targets.has(event.id) ? <div className="disciplinary-actions">
          {event === latest && onOpenDraft ? <button className="sp-button sp-button--secondary" onClick={onOpenDraft}>Ouvrir le brouillon actuel</button> : null}
          <button className="sp-button sp-button--secondary" aria-label={`Ajouter une note ${targets.get(event.id)?.label}`} disabled={busy || !canAttach} onClick={() => attach(event)}>Ajouter une note</button>
        </div> : null}
      </li>)}
    </ol>
  </div>;
}
