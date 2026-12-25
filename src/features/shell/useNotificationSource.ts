import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useMemo, useRef, useState } from 'react';

interface Snapshot<T> {
  identity: object;
  items: T[];
  updatedAt?: number;
  error: boolean;
  loading: boolean;
}

/** Account-bound memory only. Discard a superseded request or read acknowledgement. */
export function useNotificationSource<T>(
  client: SupabaseClient, scope: string | undefined, label: string, event: string,
  load: (client: SupabaseClient, personId: number) => Promise<T[]>,
  { personId = 0, poll = false, preview }: { personId?: number; poll?: boolean; preview?: T[] } = {},
) {
  const identity = useMemo(() => ({ client, scope, personId, preview }), [client, scope, personId, preview]);
  const [snapshot, setSnapshot] = useState<Snapshot<T>>();
  const controller = useRef<{ identity: object; refresh: () => void } | null>(null);
  const current = snapshot?.identity === identity ? snapshot : undefined;
  useEffect(() => {
    if (!scope) {
      setSnapshot(undefined);
      return;
    }
    let live = true;
    let version = 0;
    function refresh() {
      const request = ++version;
      setSnapshot(previous => ({
        identity, loading: true,
        items: previous?.identity === identity ? previous.items : [],
        updatedAt: previous?.identity === identity ? previous.updatedAt : undefined,
        error: previous?.identity === identity && previous.error,
      }));
      void load(client, personId).then(items => {
        if (live && request === version) setSnapshot({ identity, items, updatedAt: Date.now(), error: false, loading: false });
      }, () => {
        if (live && request === version) setSnapshot(previous => previous?.identity === identity
          ? { ...previous, error: true, loading: false } : previous);
      });
    }
    function visible() { if (document.visibilityState === 'visible') refresh(); }
    controller.current = { identity, refresh };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener(event, refresh);
    const timer = poll ? window.setInterval(visible, 30_000) : undefined;
    if (poll) document.addEventListener('visibilitychange', visible);
    return () => {
      live = false;
      controller.current = null;
      window.removeEventListener('focus', refresh);
      window.removeEventListener(event, refresh);
      window.clearInterval(timer);
      if (poll) document.removeEventListener('visibilitychange', visible);
    };
  }, [client, event, identity, load, personId, poll, scope]);

  return {
    label, items: current?.items ?? preview ?? [], updatedAt: current?.updatedAt,
    loading: current?.loading ?? Boolean(scope), error: Boolean(current?.error),
    refresh: () => { if (controller.current?.identity === identity) controller.current.refresh(); },
    dismiss: (matches: (item: T) => boolean) => {
      setSnapshot(previous => {
        if (previous?.identity === identity) return { ...previous, items: previous.items.filter(item => !matches(item)) };
        if (preview && !previous) return { identity, items: preview.filter(item => !matches(item)), error: false, loading: false };
        return previous;
      });
    },
  };
}
