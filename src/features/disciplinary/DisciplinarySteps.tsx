import { Check } from 'lucide-react';
import { Field } from './DisciplinaryForm';
import { todayParis, type DisciplinaryForm } from './disciplinaryModel';
import { isProcedureStep, PROCEDURE_STEPS, STEP_TABS, type FollowUp, type ProcedureStep, type WorkflowEvent } from './disciplinaryWorkflow';

export function DisciplinarySteps({ step, events, busy, onSelect }: {
  step: ProcedureStep;
  events: WorkflowEvent[];
  busy: boolean;
  onSelect: (target: ProcedureStep) => void;
}) {
  const completed = new Set(events.filter(isProcedureStep).map(event => event.detail.step));
  const count = STEP_TABS.length;
  return <div className="disciplinary-tabs" role="tablist" aria-label="Étapes du dossier">
    {STEP_TABS.map(({ key, label }, index) => <button key={key} type="button" role="tab"
      id={`disciplinary-tab-${key}`} aria-controls="disciplinary-panel" aria-selected={step === key}
      tabIndex={step === key ? 0 : -1} disabled={busy} onClick={() => onSelect(key)}
      aria-description={completed.has(key) ? 'Étape enregistrée' : undefined}
      onKeyDown={event => {
        const next = event.key === 'ArrowRight' ? (index + 1) % count : event.key === 'ArrowLeft' ? (index + count - 1) % count
          : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : null;
        if (next === null) return;
        event.preventDefault();
        const target = STEP_TABS[next].key;
        onSelect(target);
        document.getElementById(`disciplinary-tab-${target}`)?.focus();
      }}>
      <span aria-hidden="true">{completed.has(key) ? <Check size={14} /> : index + 1}</span>{label}
    </button>)}
  </div>;
}

function stepDate(step: ProcedureStep, form: DisciplinaryForm) {
  const dates: Partial<Record<ProcedureStep, string>> = {
    facts: form.factsOn, summons_sent: form.summonsSentOn,
    interview: form.interviewAt?.slice(0, 10), notification_sent: form.notificationOn,
  };
  return dates[step] || todayParis();
}

export function StepFollowUp({ step, form, events, value, onChange, onSubmit, onResume }: {
  step: ProcedureStep;
  form: DisciplinaryForm;
  events: WorkflowEvent[];
  value: FollowUp;
  onChange: (entry: FollowUp) => void;
  onSubmit: (entry: FollowUp) => void;
  onResume: () => void;
}) {
  const recorded = events.filter(event => isProcedureStep(event) && event.detail.step === step);
  const ids = new Set(recorded.map(event => event.id));
  const notes = events.filter(event => event.detail.note?.trim() && (ids.has(event.id)
    || (event.kind === 'procedure' && event.detail.step === 'note' && ids.has(event.detail.step_id))));
  const pending = value.step !== 'note' || Boolean(value.note.trim());
  const editingHere = value.step === step || (value.step_id && ids.has(value.step_id));
  const entry: FollowUp = editingHere ? value : recorded.length
    ? { step: 'note', step_id: recorded[0].id, note: '', date: todayParis() }
    : { step, note: '', date: stepDate(step, form) };
  const addingNote = entry.step === 'note';
  function update(next: FollowUp) {
    onChange(!addingNote && !next.note && next.date === stepDate(step, form)
      ? { step: 'note', note: '', date: todayParis() } : next);
  }
  return <section className="disciplinary-step-follow-up" aria-label="Suivi de l’étape">
    <h3>Suivi de l’étape</h3>
    {notes.length > 0 && <ul aria-label="Notes de l’étape">{notes.map(event => <li key={event.id} className="disciplinary-linked-note">
      <strong>{event.actor_name}</strong>
      <p className="disciplinary-preserve-text">{event.detail.note}</p>
    </li>)}</ul>}
    {pending && !editingHere ? <div className="disciplinary-actions">
      <span>Une autre saisie de suivi est en cours.</span>
      <button type="button" className="sp-button sp-button--secondary" onClick={onResume}>Reprendre le suivi</button>
    </div> : <>
      {!addingNote && <p className="disciplinary-muted">Enregistrer cette étape fera passer le dossier au statut « {PROCEDURE_STEPS[step]} ».</p>}
      <div className="disciplinary-form">
        {!addingNote && <Field label="Date de réalisation"><input type="date" value={entry.date} onChange={event => update({ ...entry, date: event.target.value })} /></Field>}
        <Field label="Note de suivi" wide>
          <textarea rows={3} maxLength={5000} value={entry.note} onChange={event => update({ ...entry, note: event.target.value })} />
        </Field>
      </div>
      <div className="disciplinary-follow-up-actions">
        <button type="button" className="sp-button sp-button--primary" disabled={!entry.date || (addingNote && !entry.note.trim())}
          onClick={() => onSubmit(entry)}>{addingNote ? 'Ajouter une note' : 'Enregistrer l’étape'}</button>
      </div>
    </>}
  </section>;
}
