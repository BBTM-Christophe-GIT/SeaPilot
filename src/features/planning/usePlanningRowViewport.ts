import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

interface RowSubscription {
  near: boolean;
  show: (visible: boolean) => void;
}

// One observer per scroll area, including nested full-screen calendars. Always
// keep row labels, periods and selections mounted for search and navigation.
const calendars = new WeakMap<Element, ReturnType<typeof observeCalendar>>();

function observeCalendar(root: Element) {
  const rows = new Map<Element, RowSubscription>();
  let printing = false;
  let keyboard = false;
  const refresh = (row: Element, state: RowSubscription) => {
    state.show(printing || keyboard || state.near || row.contains(document.activeElement));
  };
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const row = rows.get(entry.target);
      if (!row) continue;
      row.near = entry.isIntersecting;
      refresh(entry.target, row);
    }
  }, { root, rootMargin: '320px 0px' });
  const refreshAll = () => rows.forEach((state, row) => refresh(row, state));
  const beforePrint = () => { printing = true; flushSync(refreshAll); };
  const afterPrint = () => { printing = false; refreshAll(); };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || keyboard) return;
    keyboard = true;
    // Restore every focus target before the browser chooses the next one.
    flushSync(refreshAll);
  };
  const onPointer = () => {
    if (!keyboard) return;
    keyboard = false;
    refreshAll();
  };
  window.addEventListener('beforeprint', beforePrint);
  window.addEventListener('afterprint', afterPrint);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', onPointer, true);

  return (node: Element, show: RowSubscription['show']) => {
    const row = { near: false, show };
    rows.set(node, row);
    observer.observe(node);
    refresh(node, row);
    return () => {
      rows.delete(node);
      observer.unobserve(node);
      if (rows.size) return;
      observer.disconnect();
      calendars.delete(root);
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  };
}

export function usePlanningRowViewport(dayWidth = 0) {
  const rowRef = useRef<HTMLDivElement>(null);
  const latestWidth = useRef(dayWidth);
  const [hiddenWidth, setHiddenWidth] = useState<number | null>(() =>
    typeof IntersectionObserver === 'undefined' ? null : dayWidth);
  useLayoutEffect(() => { latestWidth.current = dayWidth; }, [dayWidth]);
  useLayoutEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const node = rowRef.current;
    const root = node?.closest('.planning-calendar-scroll');
    if (!node || !root) {
      setHiddenWidth(null);
      return;
    }
    const subscribe = calendars.get(root) ?? observeCalendar(root);
    calendars.set(root, subscribe);
    return subscribe(node, (visible) => setHiddenWidth(visible ? null : latestWidth.current));
  }, []);
  // Freeze layout measurements at their last width while away from the screen.
  const width = hiddenWidth ?? dayWidth;
  return useMemo(() => ({ rowRef, visible: hiddenWidth === null, width }), [hiddenWidth, width]);
}
