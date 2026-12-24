import { AlertTriangle, GraduationCap, Trash2 } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../components/AppDialog';
import { formatPlanningDate } from './planningDates';
import type { PlanningCrewEvent } from './planningModel';
import type { PlanningHrTraining } from './planningHrTrainings';
import { PlanningTrainingDetails } from './PlanningTrainingDetails';
import { planningErrorMessage } from './planningErrors';
import { trainingConflictPeriods, type TrainingConflict, type TrainingPlacement } from './planningTrainingLayout';
import './planningTrainingCells.css';

function trainingDates(item: { startsOn: string; endsOn: string }) {
  return item.startsOn === item.endsOn ? `le ${formatPlanningDate(item.startsOn)}`
    : `du ${formatPlanningDate(item.startsOn)} au ${formatPlanningDate(item.endsOn)}`;
}

export interface TrainingSelection {
  training: PlanningHrTraining;
  person: string;
  conflicts: TrainingConflict[];
}

export function PlanningTrainingCells({ cells, person, onShow }: {
  cells: TrainingPlacement[];
  person: string;
  onShow: (selection: TrainingSelection) => void;
}) {
  return <>
    {cells.map(({ training, start, span, gridRow, conflicts, stripes }) => {
      const withTitle = training.title !== training.status;
      const conflict = conflicts.length > 0;
      const label = `${withTitle ? 'Formation · ' : ''}${training.title} · ${person}, ${trainingDates(training)}`;
      const warning = conflict ? ' · Conflit d’affectation en mer' : '';
      return <button key={training.id} className={`planning-hr-training is-training${conflict ? ' has-conflict' : ''}`} type="button"
        style={{ gridColumn: `${start + 1} / span ${span}`, gridRow }}
        aria-label={label + warning} title={label + warning} aria-haspopup="dialog" onClick={() => onShow({ person, training, conflicts })}>
        {stripes.map(stripe => <span key={stripe.start} className="planning-training-conflict" aria-hidden="true"
          style={{ left: `${stripe.start / span * 100}%`, width: `${stripe.span / span * 100}%` }} />)}
        <span className="planning-training-label">
          {(conflict || (span > 1 && withTitle)) && <small>
            {conflict && <AlertTriangle className="planning-grid-conflict-icon" size={13} aria-hidden="true" />}
            {span > 1 && withTitle && training.status}
          </small>}
          {!conflict && span === 1 && training.title.length <= 5 && <GraduationCap size={13} aria-hidden="true" />}
          <span>{training.title}</span>
        </span>
      </button>;
    })}
  </>;
}

export function PlanningTrainingDialog({ selected, client, onClose, onOpen, onEditDay, onRemove, isSaving }: {
  selected: TrainingSelection;
  client?: SupabaseClient | null;
  onClose: () => void;
  onOpen?: (event: PlanningCrewEvent) => void;
  onEditDay?: (event: PlanningCrewEvent, date: string) => void;
  onRemove?: (conflicts: TrainingConflict[]) => Promise<void>;
  isSaving?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const { person, training, conflicts } = selected;
  const periods = trainingConflictPeriods(conflicts);
  const dayCount = new Set(conflicts.map(item => item.date)).size;
  async function remove() {
    if (!onRemove || isSaving) return;
    setError('');
    try {
      await onRemove(conflicts);
      onClose();
    } catch (cause) {
      setError(planningErrorMessage(cause, 'Impossible de supprimer les jours en mer.'));
      setConfirming(false);
    }
  }

  return createPortal(
    <AppDialog size="md" title={training.status} icon={<GraduationCap aria-hidden="true" size={20} />}
      description={person} onClose={onClose} isBusy={isSaving}>
      <div className="planning-hr-training-detail">
        <strong>{training.title}</strong>
        <p>Rendez-vous {trainingDates(training)}</p>
        {conflicts.length > 0 && <div className="planning-training-warning">
          <strong><AlertTriangle aria-hidden="true" size={16} /> Conflit d’affectation</strong>
          {periods.map(period => <p key={`${period.event.id}-${period.startsOn}`}>
            En Mer · {period.event.vessel} {trainingDates(period)}
            {onOpen && !confirming && <button className="sp-button sp-button--secondary" type="button"
              onClick={() => { onClose(); onOpen(period.event); }}>Ouvrir l’affectation</button>}
          </p>)}
          {onRemove && !confirming && <button className="sp-button sp-button--danger" type="button"
            onClick={() => { setError(''); setConfirming(true); }}>
            <Trash2 aria-hidden="true" size={16} /> Supprimer « En Mer »
          </button>}
          {confirming && <div className="planning-training-confirm">
            <p role="alert">Supprimer « En Mer » uniquement pour {dayCount === 1 ? 'la journée indiquée' : `les ${dayCount} journées indiquées`} ci-dessus ?
              La formation et les autres jours du planning seront conservés.</p>
            <div>
              <button type="button" className="sp-button sp-button--secondary" disabled={isSaving}
                onClick={() => setConfirming(false)}>Annuler</button>
              <button type="button" className="sp-button sp-button--danger" disabled={isSaving}
                onClick={() => void remove()}>{isSaving ? 'Suppression…' : 'Confirmer la suppression'}</button>
            </div>
          </div>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {!confirming && onEditDay && conflicts.some(item => item.event.assignmentId) &&
            <label>Modifier le statut d’une journée
              <select value="" onChange={event => {
                const item = conflicts[Number(event.target.value)];
                if (!event.target.value || !item?.event.assignmentId) return;
                onClose();
                onEditDay(item.event, item.date);
              }}>
                <option value="">Choisir la journée</option>
                {conflicts.map(({ event, date }, index) => event.assignmentId
                  ? <option value={index} key={`${event.id}-${date}`}>{formatPlanningDate(date)} · {event.vessel}</option> : null)}
              </select>
            </label>}
        </div>}
        <PlanningTrainingDetails training={training} client={client} />
        <p>Ce rendez-vous provient de la section « Actions et rendez-vous » de la fiche RH.</p>
      </div>
    </AppDialog>,
    document.fullscreenElement ?? document.body,
  );
}
