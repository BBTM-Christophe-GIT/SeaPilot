import { useState, type FormEvent } from 'react';
import { planningLocalDateTimeToUtc, utcToPlanningLocalDateTime } from '../planning/planningDates';
import { pointFields, usePlacedValues, usePlanPlacement, type EmbeddedPlan } from './workPermitPlans';
import type { PlanSelection } from './vesselPlans';
import { QhsePlan } from './QhsePlan';
import type { EventKind, PermitLocation, QhseEventValues } from './workPermitQueries';
import { incidentLabels, mediaTypes, validateIncidentFile } from '../home/vessels/incidents/incidentQueries';

interface Props {
  kind: EventKind;
  site: PermitLocation;
  selection?: PlanSelection;
  plan?: EmbeddedPlan;
  busy: boolean;
  onSave: (values: QhseEventValues, media: File[]) => Promise<void>;
  onCancel: () => void;
}

export function QhseEventEditor({ kind, site, selection, plan, busy, onSave, onCancel }: Props) {
  const [values, setValues] = usePlacedValues<QhseEventValues>(() => ({
    title: '', description: '', kind, occurred_at: utcToPlanningLocalDateTime(new Date().toISOString()),
    ...pointFields(plan?.hit ?? selection?.hit),
  }), plan);
  const { requiresPoint, onUnavailable } = usePlanPlacement(site.name);
  const needsPoint = requiresPoint && values.point_x === null;
  const [error, setError] = useState('');
  const [media, setMedia] = useState<File[]>([]);
  function update(patch: Partial<QhseEventValues>) {
    if (patch.point_x != null) setError('');
    setValues((current) => ({ ...current, ...patch }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (needsPoint) return setError('Cliquez sur la maquette 3D à l’emplacement de l’évènement.');
    setError('');
    try {
      const title = values.title.trim(), zone = values.zone.trim(), description = values.description.trim();
      if (!title || !zone || !description) throw new Error('Précisez l’intitulé, le lieu et les faits observés.');
      for (const file of media) validateIncidentFile('media', file);
      await onSave({ ...values, title, description, zone, occurred_at: planningLocalDateTimeToUtc(values.occurred_at) }, media);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible d’enregistrer la déclaration.');
    }
  }

  return <form className="sp-panel work-permits-panel work-permits-editor" onSubmit={(event) => void submit(event)}>
    <div className="work-permits-heading">
      <h2>{incidentLabels[kind]} · {site.name}</h2>
      <button type="button" disabled={busy} onClick={onCancel}>Annuler</button>
    </div>
    <fieldset disabled={busy}>
      <div className="work-permits-fields">
        <label>Intitulé<input required maxLength={200} value={values.title} onChange={(event) => update({ title: event.target.value })} /></label>
        <label>Date et heure (Paris)<input type="datetime-local" required value={values.occurred_at} onChange={(event) => update({ occurred_at: event.target.value })} /></label>
        <label>Lieu précis<input required maxLength={250} readOnly={needsPoint} placeholder={needsPoint ? 'Cliquez sur la maquette 3D' : undefined} value={values.zone} onChange={(event) => update({ zone: event.target.value })} /></label>
      </div>
      <label className="qhse-description">Faits observés
        <textarea required rows={4} maxLength={5000} value={values.description} onChange={(event) => update({ description: event.target.value })} />
      </label>
      <label className="qhse-description">Photos ou vidéos (facultatif, 50 Mo par fichier)
        <input type="file" multiple accept={mediaTypes.join(',')} onChange={event => setMedia(Array.from(event.target.files ?? []))} />
      </label>
      {plan ? plan.controls : <QhsePlan vesselId={site.id} selection={selection} onUnavailable={onUnavailable} name={site.name} records={[{ ...values, id: 'report' }]} selectedId="report" onChange={update} />}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="sp-button sp-button--primary work-permits-primary">Enregistrer la déclaration</button>
    </fieldset>
  </form>;
}
