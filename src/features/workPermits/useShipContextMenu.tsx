import { Ambulance, CircleAlert, ClipboardCheck, TriangleAlert } from 'lucide-react';
import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { AppContextMenu, AppContextMenuItem, type AppContextMenuPosition } from '../../components/AppContextMenu';
import type { Deck, ShipHit } from './vesselPlans';
import type { EventKind, PlanPoint } from './workPermitQueries';

const actions = [
  { kind: 'permit', label: 'Permis de travail', Icon: ClipboardCheck },
  { kind: 'accident', label: 'Accident', Icon: Ambulance },
  { kind: 'near_miss', label: 'Quasi-accident', Icon: CircleAlert },
  { kind: 'hazard', label: 'Situation dangereuse', Icon: TriangleAlert },
] as const;

export interface ShipDraft {
  kind: EventKind | 'permit';
  hit?: ShipHit;
}

// Keep virtual crew names, equipment IDs and home-only keys out of a report.
export function reportHit(hit: ShipHit | undefined, levels: Deck[]): ShipHit | undefined {
  const deck = levels.find(level => '3d-' + level.key === hit?.key);
  const name = hit?.name.startsWith('home/') ? deck?.label : hit?.name;
  return hit && name ? { name, key: hit.key, height: hit.height, point: hit.point } : undefined;
}

export function readShipDraft(state: unknown, vesselId: number) {
  const draft = (state as { shipDraft?: ShipDraft & { vesselId: number } } | null)?.shipDraft;
  if (!draft || draft.vesselId !== vesselId || !actions.some(action => action.kind === draft.kind)) return;
  const hit = draft.hit;
  if (hit && (typeof hit.name !== 'string' || typeof hit.key !== 'string' || !/^3d-[a-z]+$/.test(hit.key)
    || ![hit.point?.x, hit.point?.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
    || !Number.isFinite(hit.height) || hit.height < -10 || hit.height > 40)) return;
  return draft;
}

interface Menu {
  position: AppContextMenuPosition;
  hit?: ShipHit;
}
interface Gesture {
  x: number;
  y: number;
  dragging?: boolean;
  released?: boolean;
  pending?: () => void;
}

export function useShipContextMenu(
  onCreate: ((draft: ShipDraft) => void) | undefined,
  hitTest: ((x: number, y: number) => ShipHit | undefined) | undefined,
  levels: Deck[],
) {
  const [menu, setMenu] = useState<Menu>();
  const trigger = useRef<HTMLElement | null>(null);
  const gesture = useRef<Gesture | undefined>(undefined);
  const close = useCallback(() => {
    setMenu(undefined);
    trigger.current?.focus({ preventScroll: true });
  }, []);

  function open(element: HTMLElement, position: AppContextMenuPosition, hit?: ShipHit) {
    trigger.current = element;
    setMenu({ position, hit: reportHit(hit, levels) });
  }

  function measure(event: PointerEvent<HTMLElement>) {
    const press = gesture.current;
    if (press && !press.released && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5) press.dragging = true;
  }

  function bindings(pin?: ShipHit, cursor: PlanPoint = { x: .5, y: .5 }) {
    const project = hitTest;
    if (!onCreate || !project) return {};
    return {
      'aria-haspopup': 'menu' as const,
      'aria-keyshortcuts': 'Shift+F10',
      onPointerDownCapture(event: PointerEvent<HTMLElement>) {
        gesture.current = event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined;
      },
      onPointerMoveCapture: measure,
      onPointerCancelCapture() { gesture.current = undefined; },
      onPointerUpCapture(event: PointerEvent<HTMLElement>) {
        measure(event);
        const press = gesture.current;
        if (!press) return;
        press.released = true;
        if (!press.dragging) press.pending?.();
        press.pending = undefined;
      },
      onContextMenu(event: MouseEvent<HTMLElement>) {
        event.preventDefault();
        const element = event.currentTarget;
        const { clientX: x, clientY: y } = event;
        const show = () => {
          const rect = element.getBoundingClientRect();
          const point = pin ?? (rect.width && rect.height ? project((x - rect.left) / rect.width, (y - rect.top) / rect.height) : undefined);
          open(element, { x, y }, point);
        };
        // Depending on the OS, contextmenu may precede the end of a right-button pan.
        const press = gesture.current;
        if (press?.dragging) return;
        if (press && !press.released) press.pending = show;
        else show();
      },
      onKeyDownCapture(event: KeyboardEvent<HTMLElement>) {
        if (!(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        open(event.currentTarget, { x: rect.left + rect.width * cursor.x, y: rect.top + rect.height * cursor.y },
          pin ?? project(cursor.x, cursor.y));
      },
    };
  }

  return { bindings, menu: menu && onCreate && <div onKeyDown={event => {
    // Escape only dismisses this menu inside the fullscreen vessel dialog.
    if (event.key === 'Escape') event.stopPropagation();
    if (event.key === 'Tab') close();
  }}>
    <AppContextMenu label="Déclarer à cet emplacement" position={menu.position} onClose={close}>
      {menu.hit && <span className="app-context-menu__label">{menu.hit.name}</span>}
      {actions.map(({ kind, label, Icon }) => <AppContextMenuItem key={kind} onSelect={() => {
        close();
        onCreate({ kind, hit: menu.hit });
      }}><Icon size={16} aria-hidden="true" />{label}</AppContextMenuItem>)}
    </AppContextMenu>
  </div> };
}
