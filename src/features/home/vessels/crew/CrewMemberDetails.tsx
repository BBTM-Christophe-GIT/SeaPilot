import { BadgeCheck, Clock3, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { UserAvatar } from '../../../../components/UserAvatar';
import { canAccessModule } from '../../../permissions/moduleAccess';
import type { ManagerHomeItem, ManagerHomeViewer } from '../../managerHomeData';
import { performanceToday } from '../../processPerformance';
import { crewMemberAlerts, type HomeCrewMember } from './roster';
import './crew.css';

const stations = { bridge: 'Timonerie', aft: 'Plage arrière', engine: 'Salle des machines' };

interface Props extends ManagerHomeViewer {
  member: HomeCrewMember;
  items: readonly ManagerHomeItem[];
}

export function CrewMemberDetails({ member, roles, personId, moduleKeys, items }: Props) {
  const office = roles.some(role => role === 'admin' || role === 'direction' || role === 'armement');
  const self = member.personId === personId;
  const captain = roles.includes('capitaine');
  const allowed = (key: 'humanResources' | 'workingTime') => moduleKeys?.includes(key) ?? canAccessModule(roles, key);
  const showHr = allowed('humanResources') && (self || office || (captain && member.canOpenHr));
  const showHours = allowed('workingTime') && (self || office || (captain && member.canOpenHours));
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
        <Link className="sp-button sp-button--primary" to={`/modules/workingTime?person=${member.personId}&date=${performanceToday()}`}>
          <Clock3 size={17} aria-hidden="true" />Saisir le temps de travail
        </Link>
      )}
      {showHr && (
        <Link className="sp-button sp-button--secondary" to={`/modules/humanResources?person=${member.personId}`}>
          <BadgeCheck size={17} aria-hidden="true" />Fiche RH et brevets
        </Link>
      )}
      {alerts.length > 0 ? (
        <ul aria-label="Alertes du marin">
          {alerts.map(alert => (
            <li key={alert.id}>
              <Link to={alert.to} data-tone={alert.queueTone}>
                <TriangleAlert size={16} aria-hidden="true" />
                <div><strong>{alert.title}</strong><span>{alert.deadline}</span></div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <span>{showHours || showHr ? 'Aucune alerte visible.' : 'Les données personnelles sont protégées.'}</span>}
    </section>
  );
}
