import type { SupabaseClient } from '@supabase/supabase-js';
import { ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ModuleRibbon, ModuleRibbonGroup } from '../../components/ModuleRibbon';
import type { AppShellOutletContext } from '../shell/AppShell';
import { fetchMaradPortal, fetchMaradReading, MARAD_METRICS, MARAD_PORTAL, type MaradReading } from './maradQueries';
import './marad.css';

const readingTime = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});

const statuses = {
  idle: 'Chargez les indicateurs du navire pilote depuis MARAD.',
  loading: 'Lecture des indicateurs MARAD…',
  unconfigured: 'Les indicateurs MARAD seront disponibles après configuration de l’accès API.',
  forbidden: 'Les indicateurs du navire pilote ne sont pas accessibles avec votre compte.',
  unavailable: 'Les indicateurs MARAD sont momentanément indisponibles.',
  rate_limited: 'MARAD limite la fréquence des appels. Patientez avant de réessayer.',
};

type ReadingState = MaradReading | { status: 'idle' | 'loading' };

export function MaradPage() {
  const { client, previewMode, userId } = useOutletContext<AppShellOutletContext>();
  return <MaradOverview key={previewMode ? 'preview' : userId} client={client} previewMode={previewMode} />;
}

function MaradOverview({ client, previewMode }: { client: SupabaseClient; previewMode: boolean }) {
  const [portal, setPortal] = useState(MARAD_PORTAL);
  const [reading, setReading] = useState<ReadingState>({ status: 'idle' });
  const pendingReading = useRef<AbortController | null>(null);

  useEffect(() => {
    if (previewMode) return;
    const controller = new AbortController();
    void fetchMaradPortal(client, controller.signal).then((link) => {
      if (!controller.signal.aborted) setPortal(link);
    }).catch(() => undefined);
    return () => {
      controller.abort();
      pendingReading.current?.abort();
    };
  }, [client, previewMode]);

  async function loadReading() {
    if (pendingReading.current) return;
    const controller = new AbortController();
    pendingReading.current = controller;
    setReading({ status: 'loading' });
    try {
      const latest = await fetchMaradReading(client, controller.signal);
      if (!controller.signal.aborted) setReading(latest);
    } catch {
      if (!controller.signal.aborted) setReading({ status: 'unavailable' });
    } finally {
      pendingReading.current = null;
    }
  }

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
      </ModuleRibbon>

      <section className="sp-panel marad-page__panel" aria-labelledby="marad-indicators-heading">
        <div className="marad-page__panel-header">
          <h2 id="marad-indicators-heading">Indicateurs du navire</h2>
          {previewMode ? null : (
            <button type="button" className="sp-button sp-button--secondary" onClick={() => void loadReading()} disabled={reading.status === 'loading'}>
              {reading.status === 'ready' ? 'Actualiser' : 'Charger les indicateurs'}
            </button>
          )}
        </div>
        {previewMode ? <p>Les indicateurs de votre flotte sont accessibles depuis SeaPilot après connexion.</p> : (
          <div role="status" aria-live="polite">
            {reading.status === 'ready' ? (
              <>
                <p><strong>{reading.vesselName}</strong> · Relevé du <time dateTime={reading.checkedAt}>{readingTime.format(new Date(reading.checkedAt))}</time></p>
                <dl className="marad-page__metrics">
                  {Object.entries(MARAD_METRICS).map(([key, label]) => (
                    <div className="marad-page__metric" key={key}>
                      <dt>{label}</dt>
                      <dd>{reading.indicators[key as keyof typeof MARAD_METRICS]}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : <p>{statuses[reading.status]}</p>}
          </div>
        )}
      </section>
    </section>
  );
}
