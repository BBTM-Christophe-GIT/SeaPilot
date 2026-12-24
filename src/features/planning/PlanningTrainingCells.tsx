import { AlertTriangle, GraduationCap } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../components/AppDialog';
import { formatPlanningDate } from './planningDates';
import type { PlanningCrewEvent } from './planningModel';
import { trainingConflictPeriods, type TrainingPlacement } from './planningTrainingLayout';
import './planningTrainingCells.css';

function trainingDates(item: { startsOn: string; endsOn: string }) {
  return item.startsOn === item.endsOn ? `le ${formatPlanningDate(item.startsOn)}`
    : `du ${formatPlanningDate(item.startsOn)} au ${formatPlanningDate(item.endsOn)}`;
}

export function PlanningTrainingCells({ cells, person, onOpen, onEditDay }: {
  cells: TrainingPlacement[];
  person: string;
  onOpen?: (event: PlanningCrewEvent) => void;
  onEditDay?: (event: PlanningCrewEvent, date: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<number>();
  const selected = cells.find(item => item.training.id === selectedId);
  const close = () => setSelectedId(undefined);
  return <>
    {cells.map(({ training, start, span, gridRow, conflicts, stripes }) => {
      const withTitle = training.title !== training.status;
      const conflict = conflicts.length > 0;
      const label = `${withTitle ? 'Formation · ' : ''}${training.title} · ${person}, ${trainingDates(training)}`;
      const warning = conflict ? ' · Conflit d’affectation en mer' : '';
      return <button key={training.id} className={`planning-hr-training is-training${conflict ? ' has-conflict' : ''}`} type="button"
        style={{ gridColumn: `${start + 1} / span ${span}`, gridRow }}
        aria-label={label + warning} title={label + warning} aria-haspopup="dialog" onClick={() => setSelectedId(training.id)}>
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
    {selected && createPortal(
      <AppDialog size="sm" title={selected.training.status} icon={<GraduationCap aria-hidden="true" size={20} />}
        description={person} onClose={close}>
        <div className="planning-hr-training-detail">
          <strong>{selected.training.title}</strong>
          <p>Rendez-vous {trainingDates(selected.training)}</p>
          {selected.conflicts.length > 0 && <div className="planning-training-warning">
            <strong><AlertTriangle aria-hidden="true" size={16} /> Conflit d’affectation</strong>
            {trainingConflictPeriods(selected.conflicts).map(period => <p key={`${period.event.id}-${period.startsOn}`}>
              En Mer · {period.event.vessel} {trainingDates(period)}
              {onOpen && <button className="sp-button sp-button--secondary" type="button"
                onClick={() => { close(); onOpen(period.event); }}>Ouvrir l’affectation</button>}
            </p>)}
            {onEditDay && selected.conflicts.some(item => item.event.assignmentId) &&
              <label>Modifier le statut d’une journée
                <select value="" onChange={event => {
                  const item = selected.conflicts[Number(event.target.value)];
                  if (!event.target.value || !item?.event.assignmentId) return;
                  close();
                  onEditDay(item.event, item.date);
                }}>
                  <option value="">Choisir la journée</option>
                  {selected.conflicts.map(({ event, date }, index) => event.assignmentId
                    ? <option value={index} key={`${event.id}-${date}`}>{formatPlanningDate(date)} · {event.vessel}</option> : null)}
                </select>
              </label>}
          </div>}
          <p>Ce rendez-vous provient de la section « Actions et rendez-vous » de la fiche RH.</p>
        </div>
      </AppDialog>,
      document.fullscreenElement ?? document.body,
    )}
  </>;
}
