import { useOutletContext } from 'react-router-dom';
import type { AppShellOutletContext } from '../../shell/AppShell';
import { VesselCard } from './VesselCard';

export default function SeaPilotBetaPage() {
  const { userId, client, currentPerson, roles, visibleModules, previewMode } = useOutletContext<AppShellOutletContext>();
  const moduleKeys = visibleModules?.map(module => module.key);
  const personId = currentPerson?.id ?? null;
  const scope = JSON.stringify([userId, personId, roles, moduleKeys, previewMode]);
  return <section className="hv-page" aria-labelledby="hv-title">
    <header>
      <h1 id="hv-title">SeaPilot - beta</h1>
      <p>Sélectionnez un navire pour consulter les alertes, l’équipage et les registres.</p>
    </header>
    <VesselCard key={scope} client={client} personId={personId} roles={roles} moduleKeys={moduleKeys} allowLiveMarad={!previewMode} preview={previewMode} />
  </section>;
}
