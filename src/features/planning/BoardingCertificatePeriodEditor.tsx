import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { BoardingCertificatePeriod } from './boardingCertificatePeriods';
import { formatPlanningDate, inclusivePlanningDayCount, isPlanningDate } from './planningDates';
import type { PlanningVessel } from './planningQueries';
import './BoardingCertificatePeriodEditor.css';

interface PeriodEditorProps {
  periods: BoardingCertificatePeriod[];
  functionLabel: string;
  vessels: PlanningVessel[];
  modified: boolean;
  adding: boolean;
  onAdding: (adding: boolean) => void;
  onReset: () => void;
  onRemove: (period: BoardingCertificatePeriod) => void;
  onAdd: (period: BoardingCertificatePeriod) => string | null;
}

function days(count: number) {
  return count + (count === 1 ? ' jour' : ' jours');
}

function PeriodDraft({ vessels, functionLabel, onAdd, onCancel }: Pick<PeriodEditorProps, 'vessels' | 'functionLabel' | 'onAdd'> & { onCancel: () => void }) {
  const draft = useRef<HTMLDivElement>(null);
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [vesselId, setVesselId] = useState(vessels.length === 1 ? String(vessels[0].id) : '');
  const [role, setRole] = useState(functionLabel);
  const [error, setError] = useState<string | null>(null);

  useLayoutEffect(() => {
    draft.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);

  function save() {
    if (!isPlanningDate(startsOn) || !isPlanningDate(endsOn)) return setError('Renseignez les deux dates.');
    if (endsOn < startsOn) return setError('La date de fin précède la date de début.');
    const vessel = vessels.find(item => String(item.id) === vesselId);
    if (!vessel) return setError('Choisissez un navire.');
    if (!vessel.registrationNumber?.trim()) return setError('L’immatriculation de ce navire est manquante.');
    if (!role.trim()) return setError('Précisez la fonction à bord.');
    const issue = onAdd({
      startsOn, endsOn, dayCount: inclusivePlanningDayCount(startsOn, endsOn), manual: true,
      vesselId: vessel.id, vesselName: vessel.name, registrationNumber: vessel.registrationNumber,
      functionLabel: role.trim(),
    });
    if (issue) setError(issue);
    else onCancel();
  }

  return (
    <div
      aria-label="Nouvelle période"
      className="boarding-period-draft"
      ref={draft}
      onChange={() => setError(null)}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        } else if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) {
          event.preventDefault();
          save();
        }
      }}
      role="group"
    >
      <label>Du<input autoFocus onChange={event => setStartsOn(event.target.value)} required type="date" value={startsOn} /></label>
      <label>Au<input min={startsOn} onChange={event => setEndsOn(event.target.value)} required type="date" value={endsOn} /></label>
      <label>
        Navire
        <select aria-label="Navire" onChange={event => setVesselId(event.target.value)} required value={vesselId}>
          <option value="">Choisir un navire</option>
          {vessels.map(vessel => <option key={vessel.id} value={vessel.id}>{vessel.name}</option>)}
        </select>
      </label>
      <label>
        Fonction à bord
        <input onChange={event => setRole(event.target.value)} readOnly={Boolean(functionLabel)} required type="text" value={role} />
      </label>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="boarding-period-actions">
        <button className="sp-button sp-button--secondary" onClick={onCancel} type="button">Annuler l’ajout</button>
        <button className="sp-button sp-button--primary" onClick={save} type="button">Valider la période</button>
      </div>
    </div>
  );
}

export function BoardingCertificatePeriodEditor({
  periods, vessels, functionLabel, modified, adding, onAdding, onReset, onRemove, onAdd,
}: PeriodEditorProps) {
  const addButton = useRef<HTMLButtonElement>(null);
  const total = periods.reduce((sum, period) => sum + period.dayCount, 0);

  function closeDraft() {
    onAdding(false);
    requestAnimationFrame(() => addButton.current?.focus());
  }

  return (
    <section className="boarding-period-editor" aria-label="Périodes d’embarquement">
      <div className="boarding-period-heading">
        <h3>Périodes d’embarquement</h3>
        <strong aria-live="polite">{days(total)}</strong>
      </div>
      <p>{adding && functionLabel
        ? 'Pour saisir une autre fonction, annulez l’ajout puis choisissez « Toutes les fonctions ».'
        : 'Les modifications concernent uniquement cette attestation.'}</p>
      {periods.length ? (
        <ul>
          {periods.map(period => {
            const range = formatPlanningDate(period.startsOn) + ' au ' + formatPlanningDate(period.endsOn);
            const detail = period.vesselName + ' · ' + period.functionLabel;
            return (
              <li key={period.vesselId + '-' + range + '-' + period.functionLabel}>
                <div>
                  <strong>{range}</strong>
                  <small>{detail}{period.manual ? ' · Ajout manuel' : ''}</small>
                </div>
                <span>{days(period.dayCount)}</span>
                <button aria-label={'Retirer la période du ' + range + ' · ' + detail} onClick={() => onRemove(period)} title="Retirer de l’attestation" type="button">
                  <Trash2 aria-hidden="true" size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p>Aucune période pour cette sélection.</p>}
      {adding ? <PeriodDraft vessels={vessels} functionLabel={functionLabel} onAdd={onAdd} onCancel={closeDraft} /> : (
        <div className="boarding-period-actions">
          <button className="sp-button sp-button--secondary" onClick={() => onAdding(true)} ref={addButton} type="button">
            <Plus aria-hidden="true" size={16} />Ajouter une période
          </button>
          {modified ? (
            <button className="sp-button" onClick={onReset} type="button">
              <RotateCcw aria-hidden="true" size={15} />Rétablir
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
