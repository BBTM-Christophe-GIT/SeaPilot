import type { ManagerHomeViewer } from '../../managerHomeData';
import { crewAccess } from './crewAccess';
import type { HomeCrewMember } from './roster';
import type { CrewActions } from './useCrewActions';

export interface CrewMenuProps {
  viewer: ManagerHomeViewer;
  crewActions: Pick<CrewActions, 'showMenu'>;
}

export function CrewName({ member, viewer, crewActions }: CrewMenuProps & { member: HomeCrewMember }) {
  const access = crewAccess(member, viewer);
  if (!access.humanResources && !access.workingTime) return <span title={member.functionLabel}>{member.name}</span>;
  return <button type="button" title={member.functionLabel} aria-haspopup="menu"
    onClick={event => crewActions.showMenu(event.currentTarget, member)}>{member.name}</button>;
}
