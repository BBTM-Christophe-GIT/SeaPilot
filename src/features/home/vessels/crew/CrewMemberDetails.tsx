import { BadgeCheck, Clock3, TriangleAlert } from 'lucide-react';
import { UserAvatar } from '../../../../components/UserAvatar';
import type { ManagerHomeItem, ManagerHomeViewer } from '../../managerHomeData';
import type { Activity } from '../vesselActivity';
import { crewAccess, type OpenCrewAction } from './crewAccess';
import { crewMemberAlerts, type HomeCrewMember } from './roster';
import './crew.css';

const stations = { bridge: 'Timonerie', aft: 'Plage arrière', engine: 'Salle des machines' };

interface Props extends ManagerHomeViewer {
  member: HomeCrewMember;
  items: readonly ManagerHomeItem[];
  onOpen: OpenCrewAction;
  exercises?: Activity[];
  onExercise?: (exercise: Activity) => void;
}

export function CrewMemberDetails({ member, items, onOpen, exercises = [], onExercise, ...viewer }: Props) {
  const { humanResources: showHr, workingTime: showHours } = crewAccess(member, viewer);
  const alerts = crewMemberAlerts(member, items).filter(item => item.group === 'humanResources' ? showHr : showHours);
  const initials = member.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  return (
    <section className="home-crew-details" aria-label="Fiche marin">
      <header>
        <UserAvatar initials={initials} />
        <div>
          <strong>{member.name}</strong>
          <span>{member.functionLabel} · {stations[member.station]}</span>
        </div>
      </header>
      {showHours && (
        <button type="button" className="sp-button sp-button--primary" onClick={() => onOpen(member, 'workingTime')}>
          <Clock3 size={17} aria-hidden="true" />Suivi du temps de travail
        </button>
      )}
      {showHr && (
        <button type="button" className="sp-button sp-button--secondary" onClick={() => onOpen(member, 'humanResources')}>
          <BadgeCheck size={17} aria-hidden="true" />Fiche RH
        </button>
      )}
      {alerts.length > 0 || exercises.length > 0 ? (
        <ul aria-label="Alertes du marin">
          {exercises.map(exercise => <li key={exercise.id}>
            <button type="button" data-tone={exercise.tone} onClick={() => onExercise?.(exercise)}>
              <TriangleAlert size={16} aria-hidden="true" />
              <div><strong>{exercise.title}</strong><span>{exercise.detail}</span></div>
            </button>
          </li>)}
          {alerts.map(alert => (
            <li key={alert.id}>
              <button type="button" data-tone={alert.queueTone}
                onClick={() => onOpen(member, alert.group === 'workingTime' ? 'workingTime' : 'humanResources', alert.to)}>
                <TriangleAlert size={16} aria-hidden="true" />
                <div><strong>{alert.title}</strong><span>{alert.deadline}</span></div>
              </button>
            </li>
          ))}
        </ul>
      ) : <span>{showHours || showHr ? 'Aucune alerte visible.' : 'Les données personnelles sont protégées.'}</span>}
    </section>
  );
}
