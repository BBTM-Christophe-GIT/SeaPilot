import { BadgeCheck, Clock3 } from 'lucide-react';
import { lazy, Suspense, useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppContextMenu, AppContextMenuItem, type AppContextMenuPosition } from '../../../../components/AppContextMenu';
import { AppDialog } from '../../../../components/AppDialog';
import type { ManagerHomeViewer } from '../../managerHomeData';
import { crewAccess, type CrewAction, type OpenCrewAction } from './crewAccess';
import type { HomeCrewMember } from './roster';

const OnboardHr = lazy(() => import('./OnboardHr'));
const OnboardWorkingTime = lazy(() => import('./OnboardWorkingTime'));

interface CrewMenu {
  member: HomeCrewMember;
  position: AppContextMenuPosition;
}

export function useCrewActions(viewer: ManagerHomeViewer) {
  const [menu, setMenu] = useState<CrewMenu>();
  const [panel, setPanel] = useState<{ member: HomeCrewMember; action: CrewAction; target?: string }>();
  const trigger = useRef<HTMLElement | null>(null);
  const closeMenu = useCallback(() => {
    setMenu(undefined);
    if (trigger.current?.isConnected) trigger.current.focus({ preventScroll: true });
    else document.querySelector<HTMLElement>('.hv-workspace .hv-back')?.focus({ preventScroll: true });
    trigger.current = null;
  }, []);
  const closePanel = useCallback(() => setPanel(undefined), []);

  function showMenu(element: HTMLElement, member: HomeCrewMember) {
    const access = crewAccess(member, viewer);
    if (!access.humanResources && !access.workingTime) return;
    trigger.current = element;
    const rect = element.getBoundingClientRect();
    setMenu({ member, position: { x: rect.left, y: rect.bottom + 4 } });
  }
  const open: OpenCrewAction = (member, action, target) => {
    if (menu) closeMenu();
    if (crewAccess(member, viewer)[action]) setPanel({ member, action, target });
  };

  const access = menu && crewAccess(menu.member, viewer);
  const params = panel?.target ? new URL(panel.target, window.location.origin).searchParams : null;
  const overlay = <>
    {menu && access && createPortal(<div onKeyDown={event => {
      if (event.key === 'Tab') closeMenu();
    }}>
      <AppContextMenu label={menu.member.name} position={menu.position} onClose={closeMenu}>
        <span className="app-context-menu__label">{menu.member.name} · {menu.member.functionLabel}</span>
        {access.humanResources && <AppContextMenuItem onSelect={() => open(menu.member, 'humanResources')}>
          <BadgeCheck size={16} aria-hidden="true" />Fiche RH
        </AppContextMenuItem>}
        {access.workingTime && <AppContextMenuItem onSelect={() => open(menu.member, 'workingTime')}>
          <Clock3 size={16} aria-hidden="true" />Suivi du temps de travail
        </AppContextMenuItem>}
      </AppContextMenu>
    </div>, document.body)}
    {panel && createPortal(<Suspense fallback={<AppDialog title={panel.member.name} onClose={closePanel} size="sm">
      <p role="status">Chargement…</p>
    </AppDialog>}>
      {panel.action === 'humanResources'
        ? <OnboardHr personId={panel.member.personId} documentId={Number(params?.get('document')) || undefined} onClose={closePanel} />
        : <OnboardWorkingTime personId={panel.member.personId} date={params?.get('date') || undefined} onClose={closePanel} />}
    </Suspense>, document.body)}
  </>;
  return { showMenu, open, overlay };
}

export type CrewActions = Pick<ReturnType<typeof useCrewActions>, 'showMenu' | 'open'>;
