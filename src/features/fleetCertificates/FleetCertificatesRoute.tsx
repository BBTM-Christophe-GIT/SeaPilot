import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { FleetNavigatorPanel } from '../fleet/FleetPage';
import type { AppShellOutletContext } from '../shell/AppShell';
import { FleetCertificatesPage } from './FleetCertificatesPage';

export function FleetCertificatesRoute() {
  const { visibleModules = [] } = useOutletContext<AppShellOutletContext>();
  const [vessel, setVessel] = useState('');
  const registryAccess = visibleModules.some((module) => module.key === 'fleet');
  if (visibleModules.some((module) => module.key === 'certificates')) {
    return <FleetCertificatesPage unified showFleetRegistry={registryAccess} />;
  }
  if (!registryAccess) return null;
  return <section aria-label="Certificats flotte">
    <h1>Certificats flotte</h1>
    <FleetNavigatorPanel scopeVesselName={vessel} onSelectVessel={setVessel} onClearScope={() => setVessel('')} />
  </section>;
}
