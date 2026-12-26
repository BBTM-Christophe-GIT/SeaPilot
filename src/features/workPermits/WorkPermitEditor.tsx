import { useState, type FormEvent } from 'react';
import { planningLocalDateTimeToUtc, utcToPlanningLocalDateTime } from '../planning/planningDates';
import { workPermitChecklistById, workPermitChecklists } from './workPermitChecklists';
import { pointFields, usePlacedValues, usePlanPlacement, type EmbeddedPlan } from './workPermitPlans';
import type { PlanSelection } from './vesselPlans';
import { QhsePlan } from './QhsePlan';
import type { PermitAnswers, PermitLocation, PermitValues, WorkPermit } from './workPermitQueries';

interface Props {
  location: PermitLocation;
  selection?: PlanSelection;
  plan?: EmbeddedPlan;
  permit?: WorkPermit;
  busy: boolean;
  onSave: (location: number, fields: PermitValues) => Promise<void>;
  onCancel: () => void;
}

const checklistChoices = ['Oui', 'Non', 'Sans objet'] as const;

function Checklist({ type, phase, values, onChange }: {
  type: string;
  phase: 'opening' | 'closing';
  values: PermitAnswers;
  onChange?: (values: PermitAnswers) => void;
}) {
  const model = workPermitChecklistById[type];
  if (!model) return null;
  return <>
    {phase === 'opening' && model.notice && <p role="note">{model.notice}</p>}
    {phase === 'opening' && model.intro && <p>{model.intro}</p>}
    {model.sections.map((section, index) => section.phase === phase && (
      <details key={index}>
        <summary>{section.title}</summary>
        <div className="work-permits-check-grid">
          {section.items.map((question, item) => {
            const key = `${index}-${item}`;
            const answer = values[key] ?? '';
            return <div key={key} className="work-permits-check">
              <p>{question}</p>
              {onChange ? <div className="work-permits-check-choices" role="group" aria-label={question}>
                {checklistChoices.map((choice) => <button
                  key={choice}
                  type="button"
                  aria-pressed={answer === choice}
                  onClick={() => onChange({ ...values, [key]: answer === choice ? '' : choice })}
                >{choice}</button>)}
              </div> : <span className="work-permits-check-answer">{answer || 'À renseigner'}</span>}
            </div>;
          })}
        </div>
      </details>
    ))}
    {phase === 'opening' && model.measurements && <details>
      <summary>Mesures d’atmosphère</summary>
      {model.measurementsNote && <p>{model.measurementsNote}</p>}
      <div className="work-permits-check-grid">
        {model.measurements.map((measurement, index) => {
          const key = `mesure-${index}`;
          return <label className="work-permits-check" key={key}>
            {measurement}
            <input disabled={!onChange} value={values[key] ?? ''} onChange={(event) => onChange?.({ ...values, [key]: event.target.value })} />
          </label>;
        })}
      </div>
    </details>}
  </>;
}

export function WorkPermitEditor({ location, selection, plan, permit, busy, onSave, onCancel }: Props) {
  const { requiresPoint, onUnavailable } = usePlanPlacement(location.name);
  const [start, setStart] = useState(() => utcToPlanningLocalDateTime(permit?.starts_at ?? new Date().toISOString()));
  const [values, setValues] = usePlacedValues<PermitValues>(() => permit ?? ({
    title: '', permit_type: workPermitChecklists[0].id, ...pointFields(plan?.hit ?? selection?.hit), starts_at: '', checklist_answers: {}, closing_answers: {}, exclusion_zones: [],
  }), plan);
  const [error, setError] = useState('');
  const needsPoint = !permit && requiresPoint && values.point_x === null;
  const readOnly = permit?.status === 'closed';
  const lockedScope = readOnly || permit?.status === 'paused' || (permit?.paused_seconds ?? 0) > 0 || !!permit?.pause_history?.length;
  const date = start.slice(0, 10);

  function update(patch: Partial<PermitValues>) {
    if (patch.point_x != null) setError('');
    setValues((current) => ({ ...current, ...patch }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || plan?.drawing) return;
    if (needsPoint) return setError('Cliquez sur la maquette 3D à l’emplacement des travaux.');
    setError('');
    try {
      const startsAt = permit && start === utcToPlanningLocalDateTime(permit.starts_at)
        ? permit.starts_at : planningLocalDateTimeToUtc(start);
      await onSave(location.id, {
        title: values.title.trim(), permit_type: values.permit_type, zone: values.zone.trim(),
        plan_key: values.plan_key, point_x: values.point_x, point_y: values.point_y, point_height: values.point_height ?? null,
        starts_at: startsAt, checklist_answers: values.checklist_answers, closing_answers: values.closing_answers,
        exclusion_zones: plan?.zones ?? values.exclusion_zones,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible d’enregistrer le permis.');
    }
  }

  return (
    <form className="sp-panel work-permits-panel work-permits-editor" onSubmit={(event) => void submit(event)}>
      <div className="work-permits-heading">
        <h2>{readOnly ? 'Permis clôturé' : permit ? 'Fiche du permis' : 'Nouveau permis'} · {location.name}</h2>
        <button type="button" disabled={busy} onClick={onCancel}>{readOnly ? 'Fermer la fiche' : 'Annuler'}</button>
      </div>
      <fieldset disabled={busy}>
        <div className="work-permits-fields">
          <label>Intitulé<input required maxLength={200} disabled={lockedScope} value={values.title} onChange={(event) => update({ title: event.target.value })} /></label>
          <label>Type de travaux
            <select disabled={lockedScope} value={values.permit_type} onChange={(event) => update({ permit_type: event.target.value, checklist_answers: {}, closing_answers: {} })}>
              {workPermitChecklists.map((model) => <option key={model.id} value={model.id}>{model.title}</option>)}
            </select>
          </label>
          <label>Lieu précis des travaux<input required maxLength={250} disabled={lockedScope} readOnly={needsPoint} placeholder={needsPoint ? 'Cliquez sur la maquette 3D' : undefined} value={values.zone} onChange={(event) => update({ zone: event.target.value })} /></label>
          <label>Date des travaux<input type="date" value={date} readOnly /></label>
          <label>Heure de début (Paris)
            <input required type="time" disabled={lockedScope} value={start.slice(11)} onChange={(event) => setStart(date + 'T' + event.target.value)} />
          </label>
          {permit?.ends_at && <p>Fin enregistrée le {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(permit.ends_at))}</p>}
        </div>
        {plan ? plan.controls : <QhsePlan vesselId={location.id} selection={selection} onUnavailable={onUnavailable} name={location.name} records={[{ ...values, id: 'permit' }]} selectedId="permit"
          zones={values.exclusion_zones} onChange={readOnly ? undefined : update} locked={lockedScope}
          onZones={lockedScope ? undefined : (zones) => update({ exclusion_zones: zones })} />}
        {!readOnly && lockedScope && <p>Le périmètre signé est verrouillé depuis la première pause.</p>}
        {permit?.status === 'open' && !lockedScope && <p>Une modification du périmètre des travaux exige une nouvelle signature du Capitaine.</p>}
        <h3>Checklist d’ouverture</h3>
        <Checklist type={values.permit_type} phase="opening" values={values.checklist_answers}
          onChange={lockedScope ? undefined : (answers) => update({ checklist_answers: answers })} />
        {permit && permit.status !== 'draft' && <>
          <h3>Checklist de fermeture</h3>
          <Checklist type={values.permit_type} phase="closing" values={values.closing_answers}
            onChange={readOnly ? undefined : (answers) => update({ closing_answers: answers })} />
        </>}
        {error && <p role="alert">{error}</p>}
        {!readOnly && <button className="work-permits-primary" type="submit" disabled={plan?.drawing}>Enregistrer le permis</button>}
      </fieldset>
    </form>
  );
}
