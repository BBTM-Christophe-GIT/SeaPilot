import { canAccessModule } from '../../../permissions/moduleAccess';
import type { ManagerHomeViewer } from '../../managerHomeData';
import type { HomeCrewMember } from './roster';

export type CrewAction = 'humanResources' | 'workingTime';
export type OpenCrewAction = (member: HomeCrewMember, action: CrewAction, target?: string) => void;

export function crewAccess(member: HomeCrewMember, { roles, personId, moduleKeys }: ManagerHomeViewer) {
  const office = roles.some(role => role === 'admin' || role === 'direction' || role === 'armement');
  const self = member.personId === personId;
  const captain = roles.includes('capitaine');
  const allowed = (key: CrewAction) => moduleKeys?.includes(key) ?? canAccessModule(roles, key);
  return {
    humanResources: allowed('humanResources') && (self || office || (captain && member.canOpenHr === true)),
    workingTime: allowed('workingTime') && (self || office || (captain && member.canOpenHours === true)),
  };
}
