import { useOutletContext } from 'react-router-dom';
import type { AppShellOutletContext } from '../shell/AppShell';
import { ManagerHomeDashboard } from './ManagerHomeDashboard';
import { QhsePolicyHomeCard } from '../qhsePolicy/QhsePolicyHomeCard';

export function HomePage() {
  const { roles, client, currentPerson, visibleModules, previewMode, userId } = useOutletContext<AppShellOutletContext>();
  return (
    <ManagerHomeDashboard
      key={userId}
      client={client}
      firstName={currentPerson?.firstName.trim() || ''}
      personId={currentPerson?.id ?? null}
      roles={roles}
      allowLiveMarad={!previewMode}
      moduleKeys={visibleModules?.map((module) => module.key)}
    >
      {(!visibleModules || visibleModules.some((module) => module.key === 'qhsePolicy')) ? <QhsePolicyHomeCard client={client} /> : null}
    </ManagerHomeDashboard>
  );
}
