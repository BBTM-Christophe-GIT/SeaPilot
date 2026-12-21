import { useState, type FormEvent } from 'react';
import { planningLocalDateTimeToUtc, utcToPlanningLocalDateTime } from '../planning/planningDates';
import { QhsePlan } from './QhsePlan';
import type { EventKind, PermitLocation, QhseEventValues } from './workPermitQueries';

export const eventLabels: Record<EventKind, string> = {
  accident: 'Accident', near_miss: 'Presque accident', hazard: 'Situation dangereuse',
};

interface Props {
  kind: EventKind;
  site: PermitLocation;
  busy: boolean;
  onSave: (values: QhseEventValues) => Promise<void>;
  onCancel: () => void;
}

export function QhseEventEditor({ kind, site, busy, onSave, onCancel }: Props) {
  const [values, setValues] = useState<QhseEventValues>(() => ({
    title: '', zone: '', description: '', kind, occurred_at: utcToPlanningLocalDateTime(new Date().toISOString()),
    plan_key: null, point_x: null, point_y: null, point_height: null,
  }));
  const [error, setError] = useState('');
  function update(patch: Partial<QhseEventValues>) {
    setValues((current) => ({ ...current, ...patch }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    try {
      const title = values.title.trim(), zone = values.zone.trim(), description = values.description.trim();
      if (!title || !zone || !description) throw new Error('Précisez l’intitulé, le lieu et les faits observés.');
      await onSave({ ...values, title, description, zone, occurred_at: planningLocalDateTimeToUtc(values.occurred_at) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossible d’enregistrer la déclaration.');
    }
  }

  return <form className="sp-panel work-permits-panel work-permits-editor" onSubmit={(event) => void submit(event)}>
    <div className="work-permits-heading">
      <h2>{eventLabels[kind]} · {site.name}</h2>
      <button type="button" disabled={busy} onClick={onCancel}>Annuler</button>
    </div>
    <fieldset disabled={busy}>
      <div className="work-permits-fields">
        <label>Intitulé<input required maxLength={200} value={values.title} onChange={(event) => update({ title: event.target.value })} /></label>
        <label>Date et heure (Paris)<input type="datetime-local" required value={values.occurred_at} onChange={(event) => update({ occurred_at: event.target.value })} /></label>
        <label>Lieu précis<input required maxLength={250} value={values.zone} onChange={(event) => update({ zone: event.target.value })} /></label>
      </div>
      <label className="qhse-description">Faits observés
        <textarea required rows={4} maxLength={5000} value={values.description} onChange={(event) => update({ description: event.target.value })} />
      </label>
      <QhsePlan name={site.name} records={[{ ...values, id: 'report' }]} selectedId="report" onChange={update} />
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="sp-button sp-button--primary work-permits-primary">Enregistrer la déclaration</button>
    </fieldset>
  </form>;
}
