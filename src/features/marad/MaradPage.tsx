import type { SupabaseClient } from '@supabase/supabase-js';
import { ExternalLink, Settings2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import type { AppShellOutletContext } from '../shell/AppShell';
import { MaradDashboard, savedMaradVesselReadings, updateMaradVesselReading, type MaradVesselReadings } from './MaradDashboard';
import { MaradPerformanceHistory } from './MaradPerformanceHistory';
import {
  fetchMaradDirectory, fetchMaradPortal, fetchMaradSnapshot, maradSnapshotRetryAt, MARAD_PORTAL, saveMaradVesselSettings,
  type MaradDirectory, type MaradVessel,
} from './maradQueries';
import './marad.css';

const retryTime = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'medium', timeZone: 'Europe/Paris' });

const directoryStatuses = {
  loading: 'Chargement des navires…',
  unconfigured: 'Les indicateurs MARAD seront disponibles après configuration de l’accès API.',
  forbidden: 'Les indicateurs MARAD ne sont pas accessibles avec votre compte.',
  unavailable: 'La liste des navires est momentanément indisponible.',
  rate_limited: 'La liste des navires est momentanément indisponible.',
};

function waitForRetry(retryAt: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    function finish() {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    const timer = window.setTimeout(finish, Math.max(0, retryAt - Date.now()));
    signal.addEventListener('abort', finish, { once: true });
  });
}

export function MaradPage() {
  const { client, previewMode, userId } = useOutletContext<AppShellOutletContext>();
  return <MaradOverview key={previewMode ? 'preview' : userId} client={client} previewMode={previewMode} />;
}

function MaradOverview({ client, previewMode }: { client: SupabaseClient; previewMode: boolean }) {
  const [portal, setPortal] = useState(MARAD_PORTAL);
  const [directory, setDirectory] = useState<MaradDirectory | { status: 'loading' }>({ status: 'loading' });
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [selectedVessel, setSelectedVessel] = useState('fleet');
  const [readings, setReadings] = useState<MaradVesselReadings>({});
  const [loadingVessel, setLoadingVessel] = useState<MaradVessel | null>(null);
  const [pendingVesselIds, setPendingVesselIds] = useState<number[]>([]);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [refreshInterrupted, setRefreshInterrupted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pendingRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    if (previewMode) return;
    const controller = new AbortController();
    void fetchMaradPortal(client, controller.signal).then((link) => {
      if (!controller.signal.aborted) setPortal(link);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [client, previewMode]);

  useEffect(() => {
    if (previewMode) return;
    const controller = new AbortController();
    void fetchMaradDirectory(client, controller.signal, true).then((result) => {
      if (controller.signal.aborted) return;
      if (result.status === 'rate_limited') setRetryAt(result.retryAt);
      if (result.status === 'ready') {
        setReadings(savedMaradVesselReadings(result.snapshots ?? []));
        setPendingVesselIds(result.vessels.map(({ id }) => id));
      }
      setDirectory(result.status === 'ready' ? {
        ...result,
        vessels: [...result.vessels].sort(compareFleetAssets),
        settings: result.settings && { vessels: [...result.settings.vessels].sort(compareFleetAssets) },
      } : result);
    });
    return () => controller.abort();
  }, [client, directoryAttempt, previewMode]);

  useEffect(() => {
    if (directory.status !== 'rate_limited') return;
    const timer = window.setTimeout(() => setRetryAt(null), Math.max(0, directory.retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [directory]);

  useEffect(() => {
    if (directory.status !== 'ready' || !directory.vessels.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    const queue = directory.vessels;
    pendingRequest.current = controller;

    async function refresh() {
      try {
        for (const vessel of queue) {
          for (let attempt = 0; attempt < 2; attempt++) {
            setLoadingVessel(vessel);
            const latest = await fetchMaradSnapshot(client, vessel.id, signal);
            if (signal.aborted) return;
            if (latest.status !== 'rate_limited') {
              setReadings((current) => ({ ...current, [vessel.id]: updateMaradVesselReading(latest, current[vessel.id]) }));
            }
            if (latest.status === 'unconfigured') {
              setRefreshInterrupted(true);
              return;
            }
            const deadline = latest.status === 'rate_limited' ? latest.retryAt
              : latest.status === 'ready' ? maradSnapshotRetryAt(latest) : null;
            if (deadline === null) break;
            if (attempt > 0) {
              setRefreshInterrupted(true);
              return;
            }
            setLoadingVessel(null);
            setRetryAt(deadline);
            await waitForRetry(deadline, signal);
            if (signal.aborted) return;
            setRetryAt(null);
          }
          setPendingVesselIds((current) => current.filter((id) => id !== vessel.id));
        }
      } finally {
        if (!signal.aborted) {
          setPendingVesselIds([]);
          setLoadingVessel(null);
          setRetryAt(null);
        }
      }
    }

    const timer = window.setTimeout(() => void refresh(), 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      if (pendingRequest.current === controller) pendingRequest.current = null;
    };
  }, [client, directory]);

  const vessels = directory.status === 'ready' ? directory.vessels : [];
  const settings = directory.status === 'ready' ? directory.settings : undefined;
  const fleetView = selectedVessel === 'fleet';
  const visibleVessels = useMemo(() => (
    fleetView ? vessels : vessels.filter(({ id }) => String(id) === selectedVessel)
  ), [fleetView, selectedVessel, vessels]);
  const historyScopeKey = visibleVessels.map(({ id }) => id).sort((a, b) => a - b).join(',');
  function reloadDirectory() {
    setRetryAt(null);
    setRefreshInterrupted(false);
    setDirectory({ status: 'loading' });
    setDirectoryAttempt((attempt) => attempt + 1);
  }

  function applySavedSettings() {
    pendingRequest.current?.abort();
    pendingRequest.current = null;
    setSettingsOpen(false);
    setLoadingVessel(null);
    setSelectedVessel('fleet');
    setReadings({});
    setPendingVesselIds([]);
    reloadDirectory();
  }

  let status = '';
  if (directory.status !== 'ready') status = directoryStatuses[directory.status];
  else if (retryAt !== null) status = `Lecture suspendue par MARAD jusqu’à ${retryTime.format(new Date(retryAt))}. Reprise automatique.`;
  else if (loadingVessel) status = `Actualisation des indicateurs de ${loadingVessel.name}…`;
  else if (refreshInterrupted) status = 'Actualisation des indicateurs interrompue.';
  else if (!vessels.length) status = settings
    ? 'Aucun navire sélectionné pour le suivi MARAD.'
    : 'Aucun navire accessible pour le suivi MARAD.';

  return (
    <section className="marad-page">
      <header className="sp-module-header">
        <div>
          <p className="module-family">Maintenance</p>
          <h1>Marad</h1>
        </div>
      </header>

      <ModuleRibbon ariaLabel="Commandes Marad" singleRow>
        <ModuleRibbonGroup label="Portail">
          <a className="planning-ribbon-command marad-page__portal" href={portal} target="_blank" rel="noopener noreferrer" aria-label="Ouvrir MARAD dans un nouvel onglet">
            <span className="planning-ribbon-command-icon"><ExternalLink size={22} aria-hidden="true" /></span>
            <span className="planning-ribbon-command-label">Ouvrir MARAD</span>
          </a>
        </ModuleRibbonGroup>
        {settings && (
          <ModuleRibbonGroup label="Configuration">
            <ModuleRibbonCommand
              aria-haspopup="dialog"
              label="Navires suivis"
              icon={<Settings2 size={22} aria-hidden="true" />}
              onClick={() => setSettingsOpen(true)}
            />
          </ModuleRibbonGroup>
        )}
      </ModuleRibbon>

      {!previewMode && vessels.length > 0 && (
        <div className="sp-filters marad-page__filters">
          <label htmlFor="marad-vessel">Navire</label>
          <select id="marad-vessel" value={selectedVessel} onChange={(event) => setSelectedVessel(event.target.value)}>
            <option value="fleet">Flotte</option>
            {vessels.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      )}

      {previewMode ? (
        <section className="sp-panel marad-page__panel" aria-labelledby="marad-indicators-heading">
          <h2 id="marad-indicators-heading">Indicateurs de maintenance</h2>
          <p>Les indicateurs de votre flotte sont accessibles depuis SeaPilot après connexion.</p>
        </section>
      ) : (
        <>
          <p className="marad-page__status" role="status">{status}</p>
          {(directory.status === 'unavailable' || directory.status === 'rate_limited') && (
            <button type="button" className="sp-button sp-button--secondary" disabled={retryAt !== null} onClick={reloadDirectory}>
              Recharger la liste
            </button>
          )}
          {visibleVessels.length > 0 && (
            <MaradDashboard
              key={selectedVessel}
              vessels={visibleVessels}
              readings={readings}
              pendingVesselIds={pendingVesselIds}
              scopeLabel={fleetView ? 'Flotte' : visibleVessels[0].name}
              history={<MaradPerformanceHistory key={historyScopeKey} client={client} scopeLabel={fleetView ? 'Flotte' : visibleVessels[0].name}
                vesselId={fleetView ? null : visibleVessels[0].id} />}
            />
          )}
        </>
      )}
      {settingsOpen && settings && (
        <MaradVesselSettingsDialog
          client={client}
          candidates={settings.vessels}
          enabledVessels={vessels}
          onClose={() => setSettingsOpen(false)}
          onSaved={applySavedSettings}
        />
      )}
    </section>
  );
}

function MaradVesselSettingsDialog({ client, candidates, enabledVessels, onClose, onSaved }: {
  client: SupabaseClient;
  candidates: MaradVessel[];
  enabledVessels: MaradVessel[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selectedIds, setSelectedIds] = useState(() => new Set(enabledVessels.map(({ id }) => id)));
  const [isSaving, setIsSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const hasChanges = selectedIds.size !== enabledVessels.length || enabledVessels.some(({ id }) => !selectedIds.has(id));

  function selectVessel(id: number, checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function save() {
    if (isSaving || !hasChanges) return;
    setIsSaving(true);
    setSaveFailed(false);
    try {
      await saveMaradVesselSettings(client, candidates.filter(({ id }) => selectedIds.has(id)).map(({ id }) => id));
    } catch {
      setSaveFailed(true);
      setIsSaving(false);
      return;
    }
    onSaved();
  }

  return (
    <AppDialog
      title="Navires suivis"
      description="Ce réglage s’applique à toute la société."
      icon={<Settings2 size={20} aria-hidden="true" />}
      isBusy={isSaving}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      footer={(
        <>
          <button className="sp-button sp-button--secondary" type="button" onClick={onClose} disabled={isSaving}>Annuler</button>
          <button className="sp-button sp-button--primary" type="submit" disabled={isSaving || !hasChanges}>
            {isSaving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </>
      )}
    >
      {candidates.length ? (
        <fieldset className="marad-page__settings-options" aria-label="Navires disponibles" disabled={isSaving}>
          {candidates.map(({ id, name }) => (
            <label key={id}>
              <input type="checkbox" checked={selectedIds.has(id)} onChange={(event) => selectVessel(id, event.target.checked)} />
              <span>{name}</span>
            </label>
          ))}
        </fieldset>
      ) : <p>Aucun navire actif dans la société.</p>}
      {saveFailed && <p className="marad-page__settings-error" role="alert">L’enregistrement a échoué. Réessayez.</p>}
    </AppDialog>
  );
}
