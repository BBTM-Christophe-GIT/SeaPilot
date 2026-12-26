import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { combineMaradMaintenance, MARAD_MAINTENANCE_WEIGHTS, type MaradSnapshot } from '../marad/maradData';
import { fetchMaradDirectory, fetchMaradSnapshot, maradSnapshotRetryAt } from '../marad/maradQueries';
import type { ProcessPerformance } from './processPerformance';

const AUTO_READ_DELAY = 300;
// Every snapshot can issue two sequential upstream requests. Seven snapshots leave room under MARAD's 15/minute limit.
const SNAPSHOTS_PER_MINUTE = 7;
const RATE_WINDOW = 60_000;
const clock = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'medium', timeZone: 'Europe/Paris' });
const readingTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' });

type ScopeRead = { status: 'loading'; signal: AbortSignal }
  | { status: 'ready' | 'empty' | 'rate_limited' | 'unconfigured' | 'forbidden' | 'unavailable' };

interface SessionReadings {
  client: SupabaseClient;
  enabledIds: ReadonlySet<number> | null;
  readings: ReadonlyMap<number, MaradSnapshot | null>;
  scopes: ReadonlyMap<string, ScopeRead>;
}

export interface MaintenanceNotice {
  vesselId: number;
  title: string;
  detail: string;
  danger: boolean;
  to: string;
}

// The home API provides counters only. Preserve that granularity and use
// the authorized vessel as the target rather than guessing an equipment ID.
function maintenanceNotices({ vesselId, jobs, parts }: MaradSnapshot): MaintenanceNotice[] {
  const notices: MaintenanceNotice[] = [];
  const to = `/modules/marad?vessel=${vesselId}`;
  if (jobs.status === 'ready') {
    const { overdue, criticalOverdue, aboutToExpire } = jobs.summary;
    if (overdue) notices.push({ vesselId, to, title: 'Maintenance en retard', danger: true,
      detail: `${overdue} tâche${overdue > 1 ? 's' : ''} · ${criticalOverdue} critique${criticalOverdue > 1 ? 's' : ''}` });
    if (aboutToExpire) notices.push({ vesselId, to, title: 'Maintenance à prévoir', danger: false,
      detail: `${aboutToExpire} échéance${aboutToExpire > 1 ? 's proches' : ' proche'}` });
  }
  if (parts.status === 'ready') {
    const { outOfStock, belowMinimum, criticalShortages } = parts.summary;
    if (outOfStock || belowMinimum || criticalShortages) notices.push({ vesselId, to, title: 'Stock de pièces',
      danger: Boolean(outOfStock || criticalShortages),
      detail: `${outOfStock} en rupture · ${belowMinimum} sous le minimum · ${criticalShortages} critique${criticalShortages > 1 ? 's' : ''}` });
  }
  return notices;
}

interface Pause {
  retryAt: number;
  elapsed: boolean;
}

function waitForNextReading(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (milliseconds <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    function finish() {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    const timer = window.setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
  });
}

function settled(readings: ReadonlyMap<number, MaradSnapshot | null>, id: number): boolean {
  const reading = readings.get(id);
  return reading === null || (reading !== undefined && reading.jobs.status !== 'rate_limited' && reading.parts.status !== 'rate_limited');
}

export function useHomeMaintenance(client: SupabaseClient | undefined, vesselIds: number[], catalogue: number[] = vesselIds,
  onMaintenance?: (notices: MaintenanceNotice[]) => void) {
  const [session, setSession] = useState<SessionReadings>();
  const [pause, setPause] = useState<Pause>();
  const pendingRequest = useRef<AbortController>(null);
  const budget = useRef<Array<{ expiresAt: number }>>([]);
  const scopeKey = [...vesselIds].sort((a, b) => a - b).join(',');
  const current = session?.client === client ? session : undefined;
  const scope = current?.scopes.get(scopeKey);
  const enabledIds = current?.enabledIds;
  const scopedIds = enabledIds ? vesselIds.filter((id) => enabledIds.has(id)) : [];
  const declared = scopedIds.flatMap((id) => current?.readings.get(id) ?? []);
  const result = scopedIds.length && scope?.status !== 'unavailable' ? combineMaradMaintenance(declared, scopedIds.length) : null;
  const loading = scope?.status === 'loading' && !scope.signal.aborted;
  const requiredResume = scope?.status === 'rate_limited' && (!current || !enabledIds || scopedIds.some((id) => !settled(current.readings, id)));

  // The vessel card uses the whole authorized catalogue, independent of the
  // current radar selection. Reuse readings without changing the request budget.
  const catalogueKey = catalogue.join(',');
  const readings = current?.readings;
  useLayoutEffect(() => {
    if (!onMaintenance) return;
    const notices = catalogueKey && readings ? catalogueKey.split(',').flatMap(key => {
      const snapshot = readings.get(Number(key));
      return snapshot?.vesselId === Number(key) ? maintenanceNotices(snapshot) : [];
    }) : [];
    onMaintenance(notices);
  }, [catalogueKey, onMaintenance, readings]);
  useLayoutEffect(() => () => { onMaintenance?.([]); }, [onMaintenance]);

  async function load(automatic = false) {
    if (!client || !scopeKey || pendingRequest.current || (pause && (automatic || pause.retryAt > Date.now()))) return;
    if (automatic && current && scope && scope.status !== 'loading') {
      const evaluated = enabledIds && scopedIds.every((id) => settled(current.readings, id));
      if (scope.status === 'ready' || scope.status === 'empty') {
        if (evaluated) return;
      } else if (scope.status !== 'rate_limited' || requiredResume) return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    pendingRequest.current = controller;
    const publish = (next: ScopeRead, changes?: Partial<Pick<SessionReadings, 'enabledIds' | 'readings'>>) => {
      if (signal.aborted) return;
      setSession((previous) => {
        const sameSession = previous?.client === client ? previous : undefined;
        return { client, enabledIds: sameSession?.enabledIds ?? null, readings: sameSession?.readings ?? new Map(),
          ...changes, scopes: new Map(changes?.enabledIds === null ? undefined : sameSession?.scopes).set(scopeKey, next) };
      });
    };
    const pauseAt = (retryAt: number) => {
      setPause({ retryAt, elapsed: false });
      publish({ status: 'rate_limited' });
    };
    const resume = Boolean(pause) || requiredResume;
    const refresh = !automatic && !resume;
    if (pause) setPause(undefined);
    const pending: ScopeRead = { status: 'loading', signal };
    publish(pending);
    try {
      const directory = await fetchMaradDirectory(client, signal);
      if (signal.aborted) return;
      if (directory.status === 'rate_limited') {
        pauseAt(directory.retryAt);
        return;
      }
      if (directory.status !== 'ready') {
        publish({ status: directory.status }, directory.status === 'unavailable' ? undefined : { enabledIds: null, readings: new Map() });
        return;
      }
      const enabledIds = new Set(directory.vessels.map(({ id }) => id));
      const ids = vesselIds.filter((id) => enabledIds.has(id));
      const refreshed = refresh ? new Set(ids) : null;
      const readings = new Map([...(current?.readings ?? [])].filter(([id]) => enabledIds.has(id) && !refreshed?.has(id)));
      publish(pending, { enabledIds, readings: new Map(readings) });

      for (const id of ids) {
        if (settled(readings, id)) continue;
        let reservation: { expiresAt: number } | undefined;
        while (!signal.aborted && reservation === undefined) {
          const now = Date.now();
          budget.current = budget.current.filter(({ expiresAt }) => expiresAt > now);
          if (budget.current.length < SNAPSHOTS_PER_MINUTE) {
            reservation = { expiresAt: now + RATE_WINDOW };
            budget.current.push(reservation);
          } else {
            await waitForNextReading(Math.min(...budget.current.map(({ expiresAt }) => expiresAt)) - now, signal);
          }
        }
        if (!reservation || signal.aborted) return;
        const charged = reservation;
        const snapshot = await fetchMaradSnapshot(client, id, signal, 'maintenance').finally(() => {
          charged.expiresAt = Date.now() + RATE_WINDOW;
        });
        if (signal.aborted) return;
        if (snapshot.status === 'forbidden' || snapshot.status === 'unconfigured') {
          publish({ status: snapshot.status }, { enabledIds: null, readings: new Map() });
          return;
        }
        if (snapshot.status === 'ready') readings.set(id, snapshot);
        else if (snapshot.status !== 'rate_limited') readings.set(id, null);
        publish(pending, { readings: new Map(readings) });
        const retryAt = snapshot.status === 'rate_limited' ? snapshot.retryAt : snapshot.status === 'ready' ? maradSnapshotRetryAt(snapshot) : null;
        if (retryAt !== null) {
          pauseAt(retryAt);
          return;
        }
      }
      publish({ status: ids.length ? 'ready' : 'empty' });
    } catch {
      publish({ status: 'unavailable' });
    } finally {
      if (pendingRequest.current === controller) pendingRequest.current = null;
    }
  }

  const startAutomatically = useEffectEvent((scheduledClient: SupabaseClient, scheduledScope: string) => {
    if (client === scheduledClient && scopeKey === scheduledScope) void load(true);
  });
  useEffect(() => {
    const timer = client && scopeKey ? window.setTimeout(() => startAutomatically(client, scopeKey), AUTO_READ_DELAY) : undefined;
    return () => {
      window.clearTimeout(timer);
      pendingRequest.current?.abort();
      pendingRequest.current = null;
    };
  }, [client, scopeKey]);

  useEffect(() => {
    if (!pause || pause.elapsed) return;
    const timer = window.setTimeout(() => setPause({ ...pause, elapsed: true }), Math.max(0, pause.retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [pause]);

  let message = 'Lecture automatique des données MARAD…';
  if (!vesselIds.length || (!loading && enabledIds && !scopedIds.length)) message = 'N/D · Aucun navire avec un accès MARAD actif dans ce périmètre.';
  else if (pause && !pause.elapsed) message = `Lecture suspendue par MARAD jusqu’à ${clock.format(pause.retryAt)}.`;
  else if (pause || requiredResume) message = 'Lecture MARAD interrompue. Reprenez pour lire les navires restants.';
  else if (loading) message = result ? `Lecture MARAD en cours · ${result.readings} / ${result.expectedVesselCount} navires relevés.` : 'Recherche des navires avec un accès MARAD actif…';
  else if (scope?.status === 'unconfigured') message = 'N/D · L’accès API MARAD doit être configuré.';
  else if (scope?.status === 'forbidden') message = 'N/D · Les données MARAD sont inaccessibles avec ce compte.';
  else if (scope?.status === 'unavailable') message = 'N/D · Les données MARAD sont momentanément indisponibles.';
  else if (result && (scope?.status === 'ready' || result.score !== null)) {
    const coverage = `${result.readings} / ${result.expectedVesselCount} ${result.expectedVesselCount === 1 ? 'navire' : 'navires'} avec les deux relevés`;
    if (result.readings !== result.expectedVesselCount) message = `N/D · ${coverage}. Relevé incomplet.`;
    else if (result.score === null) message = `N/D · ${coverage}. Ce périmètre doit contenir des tâches évaluables et des quantités de stock connues.`;
    else message = `${coverage} · ${readingTime.format(Math.max(...declared.map(({ checkedAt }) => Date.parse(checkedAt))))}.`;
  }

  const process: ProcessPerformance = {
    key: 'maintenance', label: 'Maintenance', shortLabel: 'Maintenance', to: '/modules/marad',
    score: result?.score == null ? null : Math.round(result.score), summary: message, unavailableSources: [], tasks: [],
    criteria: [
      { id: 'jobs', label: 'Tâches de maintenance', weight: MARAD_MAINTENANCE_WEIGHTS.jobs,
        score: result?.jobsScore == null ? null : Math.round(result.jobsScore), detail: 'Part des tâches planifiées qui ne sont pas en retard. Les tâches sans intervalle sont exclues.' },
      { id: 'parts', label: 'Pièces en stock', weight: MARAD_MAINTENANCE_WEIGHTS.parts,
        score: result?.partsScore == null ? null : Math.round(result.partsScore), detail: 'Part des pièces à quantité connue dont le stock est positif et atteint le minimum paramétré.' },
    ],
  };

  const label = pause || requiredResume ? 'Reprendre la lecture MARAD' : 'Actualiser les données MARAD';
  return { process, load, loading, label, needsResume: Boolean(pause || requiredResume), disabled: loading || pause?.elapsed === false || !vesselIds.length };
}
