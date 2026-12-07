import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import { combineMaradMaintenance, MARAD_MAINTENANCE_WEIGHTS, type MaradSnapshot } from '../marad/maradData';
import { fetchMaradDirectory, fetchMaradSnapshot, maradSnapshotRetryAt } from '../marad/maradQueries';
import type { ProcessPerformance } from './processPerformance';

const MAX_UNPACED_VESSELS = 7;
const LARGE_FLEET_INTERVAL = 9_000;
const clock = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'medium', timeZone: 'Europe/Paris' });
const readingTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' });

interface Batch {
  vesselIds: number[];
  readings: MaradSnapshot[];
  nextIndex: number;
}

interface Reading {
  client: SupabaseClient;
  scopeKey: string;
  signal: AbortSignal;
  status: 'loading' | 'ready' | 'empty' | 'rate_limited' | 'unconfigured' | 'forbidden' | 'unavailable';
  batch?: Batch;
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

export function useHomeMaintenance(client: SupabaseClient | undefined, vesselIds: number[]) {
  const [reading, setReading] = useState<Reading>();
  const [holdUntil, setHoldUntil] = useState<number>();
  const pendingRequest = useRef<AbortController>(null);
  const scopeKey = vesselIds.join(',');
  const current = reading?.client === client && reading?.scopeKey === scopeKey ? reading : undefined;
  const batch = current?.batch;
  const result = batch ? combineMaradMaintenance(batch.readings, batch.vesselIds.length) : null;

  useEffect(() => () => {
    pendingRequest.current?.abort();
    pendingRequest.current = null;
  }, [client, scopeKey]);

  useEffect(() => {
    if (holdUntil === undefined) return;
    const timer = window.setTimeout(() => setHoldUntil(undefined), Math.max(0, holdUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [holdUntil]);

  async function load() {
    if (!client || !vesselIds.length || pendingRequest.current || (holdUntil !== undefined && holdUntil > Date.now())) return;
    const controller = new AbortController();
    const { signal } = controller;
    pendingRequest.current = controller;
    const publish = (status: Reading['status'], next?: Batch) => {
      if (!signal.aborted) setReading({ client, scopeKey, signal, status, batch: next });
    };
    const pause = (retryAt: number, next?: Batch) => {
      setHoldUntil(retryAt);
      publish('rate_limited', next);
    };
    publish('loading');
    try {
      const directory = await fetchMaradDirectory(client, signal);
      if (signal.aborted) return;
      if (directory.status === 'rate_limited') {
        pause(directory.retryAt, batch);
        return;
      }
      if (directory.status !== 'ready') {
        publish(directory.status);
        return;
      }
      const enabled = new Set(directory.vessels.map(({ id }) => id));
      const ids = vesselIds.filter((id) => enabled.has(id));
      if (!ids.length) {
        publish('empty');
        return;
      }

      const resume = current?.status === 'rate_limited' && batch?.vesselIds.join(',') === ids.join(',');
      const readings = new Map((resume ? batch?.readings : [])?.map((entry) => [entry.vesselId, entry]));
      let nextStart = 0;
      for (let index = resume ? batch.nextIndex : 0; index < ids.length; index++) {
        if (ids.length > MAX_UNPACED_VESSELS) await waitForNextReading(nextStart - Date.now(), signal);
        if (signal.aborted) return;
        nextStart = Date.now() + LARGE_FLEET_INTERVAL;
        const snapshot = await fetchMaradSnapshot(client, ids[index], signal, 'maintenance');
        if (signal.aborted) return;
        if (snapshot.status === 'forbidden' || snapshot.status === 'unconfigured') {
          publish(snapshot.status);
          return;
        }
        if (snapshot.status === 'ready') readings.set(snapshot.vesselId, snapshot);
        const retryAt = snapshot.status === 'rate_limited' ? snapshot.retryAt
          : snapshot.status === 'ready' ? maradSnapshotRetryAt(snapshot) : null;
        if (retryAt !== null) {
          pause(retryAt, { vesselIds: ids, readings: [...readings.values()], nextIndex: index });
          return;
        }
        publish('loading', { vesselIds: ids, readings: [...readings.values()], nextIndex: index + 1 });
      }
      publish('ready', { vesselIds: ids, readings: [...readings.values()], nextIndex: ids.length });
    } catch {
      publish('unavailable');
    } finally {
      if (pendingRequest.current === controller) pendingRequest.current = null;
      if (signal.aborted) {
        setReading((previous) => previous?.signal === signal && previous.status === 'loading' ? undefined : previous);
      }
    }
  }

  let message = 'Données MARAD à consulter à la demande dans ce périmètre.';
  if (!vesselIds.length || current?.status === 'empty') message = 'N/D · Aucun navire avec un accès MARAD actif dans ce périmètre.';
  else if (holdUntil !== undefined) message = `Lecture suspendue par MARAD jusqu’à ${clock.format(holdUntil)}.`;
  else if (current?.status === 'rate_limited') message = 'Lecture MARAD interrompue. Reprenez pour lire les navires restants.';
  else if (current?.status === 'loading') message = batch
    ? `Lecture MARAD en cours · ${batch.nextIndex} / ${batch.vesselIds.length} navires traités.` : 'Recherche des navires avec un accès MARAD actif…';
  else if (current?.status === 'unconfigured') message = 'N/D · L’accès API MARAD doit être configuré.';
  else if (current?.status === 'forbidden') message = 'N/D · Les données MARAD sont inaccessibles avec ce compte.';
  else if (current?.status === 'unavailable') message = 'N/D · Les données MARAD sont momentanément indisponibles.';
  else if (result && batch) {
    const coverage = `${result.readings} / ${result.expectedVesselCount} ${result.expectedVesselCount === 1 ? 'navire' : 'navires'} avec les deux relevés`;
    if (result.readings !== result.expectedVesselCount) message = `N/D · ${coverage}. Relevé incomplet.`;
    else if (result.score === null) message = `N/D · ${coverage}. Ce périmètre doit contenir des tâches évaluables et des quantités de stock connues.`;
    else message = `${coverage} · ${readingTime.format(Math.max(...batch.readings.map(({ checkedAt }) => Date.parse(checkedAt))))}.`;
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

  const loading = current?.status === 'loading';
  const label = current?.status === 'rate_limited' ? 'Reprendre la lecture MARAD' : result ? 'Actualiser les données MARAD' : 'Charger les données MARAD';
  return { process, load, loading, label, disabled: loading || holdUntil !== undefined || !vesselIds.length };
}
