import { Clock3 } from 'lucide-react';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AppDialog } from '../../../../components/AppDialog';
import { canAccessModule } from '../../../permissions/moduleAccess';
import { isPlanningDate, shiftPlanningMonths } from '../../../planning/planningDates';
import { planningReferenceMonthRange } from '../../../planning/planningModel';
import { getPlanningPermissions } from '../../../planning/planningPermissions';
import type { AppShellOutletContext } from '../../../shell/AppShell';
import { WorkingTimeWorkflowPanel } from '../../../workingTime/WorkingTimeWorkflowPanel';
import { performanceToday } from '../../processPerformance';

interface Props {
  personId: number;
  date?: string;
  onClose: () => void;
}

export default function OnboardWorkingTime({ personId, date, onClose }: Props) {
  const { client, roles, currentPerson, previewMode, visibleModules } = useOutletContext<AppShellOutletContext>();
  const [today] = useState(() => performanceToday());
  const targetDate = isPlanningDate(date) ? date : today;
  const [range, setRange] = useState(() => planningReferenceMonthRange(targetDate));
  const enabled = visibleModules?.some(module => module.key === 'workingTime') ?? canAccessModule(roles, 'workingTime');
  const allowed = enabled && getPlanningPermissions(roles).canViewWorkRest
    && (personId === currentPerson?.id || roles.some(role => ['admin', 'armement', 'direction', 'capitaine'].includes(role)));

  return <AppDialog title="Suivi du temps de travail" size="xl" icon={<Clock3 size={20} />} onClose={onClose}>
    {allowed ? <WorkingTimeWorkflowPanel
      key={personId}
      client={client}
      currentPerson={currentPerson}
      roles={roles}
      previewMode={previewMode}
      focusedPersonId={personId}
      navigationTarget={{ personId, date: targetDate }}
      referenceDate={today}
      range={range}
      onMonthChange={direction => setRange(previous => planningReferenceMonthRange(
        direction === 0 ? today : shiftPlanningMonths(previous.start, direction),
      ))}
      onNavigateDate={day => setRange(planningReferenceMonthRange(day))}
    /> : <p role="alert">Vous n’avez pas accès à ce registre.</p>}
  </AppDialog>;
}
