import { render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { APP_MODULES, fleetWorkspaceNavigation, type ModuleKey } from '../permissions/moduleAccess';
import { FleetCertificatesRoute } from './FleetCertificatesRoute';

vi.mock('./FleetCertificatesPage', () => ({
  FleetCertificatesPage: ({ showFleetRegistry, unified }: { showFleetRegistry: boolean; unified: boolean }) =>
    <div>{unified ? 'Documents autorisés' : 'Ancien affichage'} {showFleetRegistry && <span>Référentiel autorisé</span>}</div>,
}));
vi.mock('../fleet/FleetPage', () => ({
  FleetNavigatorPanel: () => <div>Référentiel autorisé</div>,
}));

describe('accès à Certificats flotte', () => {
  it.each([
    [[], false, false],
    [['fleet'], true, false],
    [['certificates'], false, true],
    [['fleet', 'certificates'], true, true],
  ] as [ModuleKey[], boolean, boolean][])('respecte les droits historiques %j', (keys, registry, documents) => {
    const visibleModules = APP_MODULES.filter((module) => keys.includes(module.key));
    const links = fleetWorkspaceNavigation(visibleModules).map((module) => module.key);
    expect(links).toEqual(registry || documents ? ['certificates'] : []);
    render(<MemoryRouter><Routes><Route element={<Outlet context={{ visibleModules }} />}>
      <Route index element={<FleetCertificatesRoute />} />
    </Route></Routes></MemoryRouter>);
    expect(Boolean(screen.queryByText('Référentiel autorisé'))).toBe(registry);
    expect(Boolean(screen.queryByText('Documents autorisés'))).toBe(documents);
  });
});
