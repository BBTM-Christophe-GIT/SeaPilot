import { GraduationCap } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../components/AppDialog';
import { formatPlanningDate, rangesOverlap } from './planningDates';
import { dateGridPlacement, type PlanningTimelineDay } from './planningModel';
import type { PlanningHrTraining } from './planningHrTrainings';
import './planningTrainingCells.css';

type Period = { startsOn: string; endsOn: string };

function trainingDates(item: PlanningHrTraining) {
  return item.startsOn === item.endsOn ? `le ${formatPlanningDate(item.startsOn)}`
    : `du ${formatPlanningDate(item.startsOn)} au ${formatPlanningDate(item.endsOn)}`;
}

export function PlanningTrainingCells({ trainings, days, person, occupied, hasDeparture }: {
  trainings: PlanningHrTraining[];
  days: PlanningTimelineDay[];
  person: string;
  occupied: Period[];
  hasDeparture: boolean;
}) {
  const [selectedId, setSelectedId] = useState<number>();
  const selected = trainings.find(item => item.id === selectedId);
  const tracks: Period[][] = [[...occupied]];
  return <>
    {trainings.map(training => {
      const placement = dateGridPlacement(training.startsOn, training.endsOn, days);
      if (!placement) return null;
      // Reuse the day cells if free, otherwise reserve a separate track in the
      // same grid. Do not mask an absence, a manual assignment or a second course.
      const free = tracks.findIndex(periods => !periods.some(item =>
        rangesOverlap(item.startsOn, item.endsOn, training.startsOn, training.endsOn)));
      const track = free < 0 ? tracks.length : free;
      (tracks[track] ??= []).push(training);
      const withTitle = training.title !== training.status;
      const label = `${withTitle ? 'Formation · ' : ''}${training.title} · ${person}, ${trainingDates(training)}`;
      return <button key={training.id} className="planning-hr-training is-training" type="button"
        style={{ gridColumn: `${placement.start + 1} / span ${placement.span}`,
          gridRow: track + 1 + (hasDeparture && track > 0 ? 1 : 0) }}
        aria-label={label} title={label} aria-haspopup="dialog" onClick={() => setSelectedId(training.id)}>
        {placement.span > 1 && withTitle && <small>{training.status}</small>}
        {placement.span === 1 && training.title.length <= 5 && <GraduationCap size={13} aria-hidden="true" />}
        {placement.span > 1 && training.title.length <= 5
          ? <span className="planning-training-days" aria-hidden="true">
            {days.slice(placement.start - 1, placement.start - 1 + placement.span).map(day =>
              <span key={day.date}>{training.title}</span>)}
          </span>
          : <span>{training.title}</span>}
      </button>;
    })}
    {selected && createPortal(
      <AppDialog size="sm" title={selected.status} icon={<GraduationCap aria-hidden="true" size={20} />}
        description={person} onClose={() => setSelectedId(undefined)}>
        <div className="planning-hr-training-detail">
          <strong>{selected.title}</strong>
          <p>Rendez-vous {trainingDates(selected)}</p>
          <p>Ce rendez-vous provient de la section « Actions et rendez-vous » de la fiche RH.</p>
        </div>
      </AppDialog>,
      document.fullscreenElement ?? document.body,
    )}
  </>;
}
