import type { SupabaseClient } from '@supabase/supabase-js';
import { ExternalLink, RefreshCw, Settings2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AppDialog } from '../../components/AppDialog';
import { ModuleRibbon, ModuleRibbonCommand, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import type { AppShellOutletContext } from '../shell/AppShell';
import {
  fetchMaradDirectory, fetchMaradPortal, fetchMaradReading, MARAD_METRICS, MARAD_PORTAL, saveMaradVesselSettings,
  type MaradDirectory, type MaradReading, type MaradVessel,
} from './maradQueries';
import './marad.css';

const readingTime = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});

const retryTime = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'medium', timeZone: 'Europe/Paris' });

const directoryStatuses = {
  loading: 'Chargement des navires…',
  unconfigured: 'Les indicateurs MARAD seront disponibles après configuration de l’accès API.',
  forbidden: 'Les indicateurs MARAD ne sont pas accessibles avec votre compte.',
  unavailable: 'La liste des navires est momentanément indisponible.',
  rate_limited: 'La liste des navires est momentanément indisponible.',
};

const readingStatuses = {
  unconfigured: 'Configuration API requise',
  forbidden: 'Accès refusé',
  unavailable: 'Relevé indisponible',
};

type VesselReading = Exclude<MaradReading, { status: 'rate_limited' }>;
type VesselReadings = Partial<Record<number, VesselReading>>;

export function MaradPage() {
  const { client, previewMode, userId } = useOutletContext<AppShellOutletContext>();
  return <MaradOverview key={previewMode ? 'preview' : userId} client={client} previewMode={previewMode} />;
}

function MaradOverview({ client, previewMode }: { client: SupabaseClient; previewMode: boolean }) {
  const [portal, setPortal] = useState(MARAD_PORTAL);
  const [directory, setDirectory] = useState<MaradDirectory | { status: 'loading' }>({ status: 'loading' });
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const [selectedVessel, setSelectedVessel] = useState('fleet');
  const [readings, setReadings] = useState<VesselReadings>({});
  const [loadingVessel, setLoadingVessel] = useState<MaradVessel | null>(null);
  const [pendingVesselIds, setPendingVesselIds] = useState<number[]>([]);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pendingRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    if (previewMode) return;
    const controller = new AbortController();
    void fetchMaradPortal(client, controller.signal).then((link) => {
      if (!controller.signal.aborted) setPortal(link);
    }).catch(() => undefined);
    return () => {
      controller.abort();
      pendingRequest.current?.abort();
    };
  }, [client, previewMode]);

  useEffect(() => {
    if (previewMode) return;
    const controller = new AbortController();
    void fetchMaradDirectory(client, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.status === 'rate_limited') setRetryAt(result.retryAt);
      setDirectory(result.status === 'ready' ? {
        ...result,
        vessels: [...result.vessels].sort(compareFleetAssets),
        settings: result.settings && { vessels: [...result.settings.vessels].sort(compareFleetAssets) },
      } : result);
    });
    return () => controller.abort();
  }, [client, directoryAttempt, previewMode]);

  useEffect(() => {
    if (retryAt === null) return;
    const timer = window.setTimeout(() => setRetryAt(null), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  const vessels = directory.status === 'ready' ? directory.vessels : [];
  const settings = directory.status === 'ready' ? directory.settings : undefined;
  const fleetView = selectedVessel === 'fleet';
  const visibleVessels = fleetView ? vessels : vessels.filter(({ id }) => String(id) === selectedVessel);
  const pendingVessels = visibleVessels.filter(({ id }) => pendingVesselIds.includes(id) || readings[id]?.status !== 'ready');
  const resumable = visibleVessels.some(({ id }) => readings[id]?.status === 'ready' || pendingVesselIds.includes(id));

  async function loadReadings() {
    if (pendingRequest.current || (retryAt !== null && retryAt > Date.now())) return;
    const queue = pendingVessels.length ? pendingVessels : visibleVessels;
    const controller = new AbortController();
    pendingRequest.current = controller;
    try {
      for (const [index, vessel] of queue.entries()) {
        setLoadingVessel(vessel);
        const latest = await fetchMaradReading(client, vessel.id, controller.signal);
        if (controller.signal.aborted) return;
        if (latest.status === 'rate_limited') {
          setPendingVesselIds((current) => [...new Set([...current, ...queue.slice(index).map(({ id }) => id)])]);
          setRetryAt(latest.retryAt);
          break;
        }
        setPendingVesselIds((current) => current.filter((id) => id !== vessel.id));
        setReadings((current) => ({ ...current, [vessel.id]: latest }));
        if (latest.status === 'unconfigured') break;
      }
    } finally {
      if (pendingRequest.current === controller) {
        pendingRequest.current = null;
        if (!controller.signal.aborted) setLoadingVessel(null);
      }
    }
  }

  function reloadDirectory() {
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

  const canRetryDirectory = directory.status === 'unavailable' || directory.status === 'rate_limited';
  let commandLabel = 'Charger les indicateurs';
  if (canRetryDirectory) commandLabel = 'Recharger la liste';
  else if (loadingVessel) commandLabel = 'Chargement…';
  else if (resumable) commandLabel = pendingVessels.length ? 'Reprendre' : 'Actualiser';

  let status = '';
  if (retryAt !== null) status = `Lecture suspendue par MARAD. Réessayez à partir de ${retryTime.format(new Date(retryAt))}.`;
  else if (loadingVessel) status = `Lecture des indicateurs de ${loadingVessel.name}…`;
  else if (directory.status !== 'ready') status = directoryStatuses[directory.status];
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
        {!previewMode && (
          <ModuleRibbonGroup label="Indicateurs">
            <ModuleRibbonCommand
              label={commandLabel}
              icon={<RefreshCw size={22} aria-hidden="true" />}
              disabled={Boolean(loadingVessel) || retryAt !== null || (!visibleVessels.length && !canRetryDirectory)}
              onClick={canRetryDirectory ? reloadDirectory : () => void loadReadings()}
            />
          </ModuleRibbonGroup>
        )}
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
          <select id="marad-vessel" value={selectedVessel} onChange={(event) => setSelectedVessel(event.target.value)} disabled={Boolean(loadingVessel)}>
            <option value="fleet">Flotte</option>
            {vessels.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      )}

      <section className="sp-panel marad-page__panel" aria-labelledby="marad-indicators-heading">
        <h2 id="marad-indicators-heading">Indicateurs de maintenance</h2>
        {previewMode ? <p>Les indicateurs de votre flotte sont accessibles depuis SeaPilot après connexion.</p> : (
          <>
            <p className="marad-page__status" role="status">{status}</p>
            {Boolean(visibleVessels.length) && (
              <MaradReadingsTable vessels={visibleVessels} readings={readings} pendingVesselIds={pendingVesselIds} fleetView={fleetView} />
            )}
          </>
        )}
      </section>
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

function MaradReadingsTable({ vessels, readings, pendingVesselIds, fleetView }: {
  vessels: MaradVessel[];
  readings: VesselReadings;
  pendingVesselIds: number[];
  fleetView: boolean;
}) {
  const totals = { overdueTasks: 0, overdueCriticalTasks: 0, vesselCount: 0 };
  for (const { id } of vessels) {
    const reading = readings[id];
    if (reading?.status === 'ready') {
      totals.overdueTasks += reading.indicators.overdueTasks;
      totals.overdueCriticalTasks += reading.indicators.overdueCriticalTasks;
      totals.vesselCount += 1;
    }
  }

  return (
    <div className="marad-page__table-wrap" role="region" aria-label="Relevés par navire" tabIndex={0}>
      <table className="marad-page__table" aria-labelledby="marad-indicators-heading">
        <thead>
          <tr>
            <th scope="col">Navire</th>
            <th scope="col" aria-label={MARAD_METRICS.overdueTasks}>Tâches en retard</th>
            <th scope="col" aria-label={MARAD_METRICS.overdueCriticalTasks}>Dont critiques</th>
            <th scope="col">Relevé</th>
          </tr>
        </thead>
        <tbody>
          {vessels.map(({ id, name }) => {
            const reading = readings[id];
            const ready = reading?.status === 'ready';
            const pending = pendingVesselIds.includes(id);
            return (
              <tr key={id}>
                <th scope="row">{name}</th>
                <td>{ready ? reading.indicators.overdueTasks : '—'}</td>
                <td>{ready ? reading.indicators.overdueCriticalTasks : '—'}</td>
                <td>
                  {ready ? (
                    <>
                      <time dateTime={reading.checkedAt}>{readingTime.format(new Date(reading.checkedAt))}</time>
                      {pending && <span className="marad-page__pending">Actualisation en attente</span>}
                    </>
                  ) : pending ? 'Lecture en attente' : reading ? readingStatuses[reading.status] : 'Non relevé'}
                </td>
              </tr>
            );
          })}
        </tbody>
        {fleetView && totals.vesselCount > 0 && (
          <tfoot>
            <tr>
              <th scope="row">{totals.vesselCount === vessels.length ? 'Total flotte' : 'Total partiel'}</th>
              <td>{totals.overdueTasks}</td>
              <td>{totals.overdueCriticalTasks}</td>
              <td>{totals.vesselCount} / {vessels.length} {vessels.length === 1 ? 'navire relevé' : 'navires relevés'}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
