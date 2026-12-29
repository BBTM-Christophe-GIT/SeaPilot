import type { SupabaseClient } from '@supabase/supabase-js';
import { render, screen, waitFor, within } from '@testing-library/react';
import { fetchAdditionalMeasurements } from '../kpi/kpiMeasurements';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultKpiOrganization } from '../kpi/kpiOrganization';
import { fetchKpiOrganization } from '../kpi/kpiOrganizationQueries';
import { fetchQhsePolicySnapshot } from '../qhsePolicy/qhsePolicyQueries';
import type { QhsePolicyObjective, QhsePolicySnapshot } from '../qhsePolicy/qhsePolicyModel';
import { ProcessPerformanceRadar } from './ProcessPerformanceRadar';
import type { ProcessPerformance } from './processPerformance';
import { fetchProcessPerformanceDashboard } from './processPerformanceQueries';

vi.mock('./processPerformanceQueries', () => ({ fetchProcessPerformanceDashboard: vi.fn(), invalidateProcessPerformanceCache: vi.fn() }));
vi.mock('../kpi/kpiOrganizationQueries', () => ({ fetchKpiOrganization: vi.fn() }));
vi.mock('../kpi/kpiMeasurements', () => ({ fetchAdditionalMeasurements: vi.fn() }));
vi.mock('../qhsePolicy/qhsePolicyQueries', () => ({ fetchQhsePolicySnapshot: vi.fn() }));

const client = {} as SupabaseClient;
const humanResources: ProcessPerformance = {
  key: 'humanResources', label: 'Gestion RH', shortLabel: 'RH', score: 65, summary: 'Documents',
  to: '/modules/humanResources', tasks: [], unavailableSources: [],
  criteria: [
    { id: 'medical', label: 'Conformité médicale', score: 50, detail: '', weight: 50 },
    { id: 'certificates', label: 'Validité des brevets', score: 80, detail: '', weight: 50 },
  ],
};
const safety: ProcessPerformance = {
  key: 'emergencyExercises', label: 'Registres de sécurité', shortLabel: 'Registres', score: 75, summary: 'Exercices',
  to: '/modules/emergencyExercises', tasks: [], unavailableSources: [],
  criteria: [
    { id: 'pharmacy', label: 'Pharmacie', score: 90, detail: '', weight: 50 },
    { id: 'lsa', label: 'Sauvetage', score: 60, detail: '', weight: 50 },
  ],
  safetyRegisters: [{ key: 'pharmacy', label: 'Pharmacie', to: '/modules/pharmacy', score: 90,
    criteria: [{ id: 'stock', label: 'Stocks', score: 100, detail: '', weight: 100 }] }],
};
const objective: QhsePolicyObjective = {
  id: '30000000-0000-0000-0000-000000000001', title: 'Renouveler les certificats', processId: 'axis', progress: 25,
  archived: false, description: '', ownerKind: null, ownerLabel: '', ownerPersonId: null, ownerVesselId: null,
  dueOn: null, revision: 1, createdAt: '', updatedAt: '',
};
const policy: QhsePolicySnapshot = {
  processes: [{ id: 'axis', name: 'Qualité', description: '', archived: false, revision: 1, position: 0, updatedAt: '' }],
  objectives: [objective, { ...objective, id: '30000000-0000-0000-0000-000000000002', title: 'Former les équipes', progress: 50 },
    { ...objective, id: '30000000-0000-0000-0000-000000000003', title: 'Objectif archivé', archived: true }],
  settings: null, updates: [], attachments: [], canEdit: false,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchKpiOrganization).mockResolvedValue({ config: null, revision: 0, canEdit: false });
  vi.mocked(fetchQhsePolicySnapshot).mockResolvedValue(policy);
  vi.mocked(fetchProcessPerformanceDashboard).mockResolvedValue({
    processes: [humanResources, safety], scopeLabel: 'Compagnie',
    entities: [{ id: 8, name: 'GOURY', assetKind: 'vessel', processes: [safety] }],
  });
});

describe('home radar and annual KPI process cards', () => {
  it('affiche les mesures DPR de la compagnie sans les tracer ni les classer comme des pourcentages', async () => {
    const config = defaultKpiOrganization();
    config.categories.find(item => item.id === 'purchases')!.processId = 'maintenance';
    vi.mocked(fetchKpiOrganization).mockResolvedValue({ config, revision: 2, canEdit: true });
    vi.mocked(fetchAdditionalMeasurements).mockResolvedValue([
      { id: 'operations.calls', numericValue: 427 },
      { id: 'environment.fuel', numericValue: 23.45 },
    ]);
    const { container, rerender } = render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['admin']}
      moduleKeys={['kpi', 'dpr', 'purchaseRequests']} /></MemoryRouter>);
    const axis = (name: string) => screen.getByRole('button', { name: 'Détailler ' + name });
    await waitFor(() => expect(axis('Opérations')).toHaveTextContent('427 escales'));
    expect(axis('Environnement')).toHaveTextContent('23,45 m³');
    expect(fetchAdditionalMeasurements).toHaveBeenCalledExactlyOnceWith(client, ['operations.calls', 'environment.fuel'], ['admin'], false, expect.any(String), null);
    expect(container.querySelector('[data-axis-key="kpi:environment"]')).toBeNull();
    expect(screen.getByRole('img')).toHaveAccessibleName(/Carburant consommé 23,45 m³/);
    expect(screen.queryByText(/Priorité : Environnement/)).toBeNull();
    await userEvent.setup().click(axis('Environnement'));
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Environnement 23,45 m³');
    expect(screen.getByText(/Cumul des DPR/)).toBeVisible();
    rerender(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['direction']} moduleKeys={['kpi']} /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Détailler Environnement' })).toHaveTextContent('Non noté');
    expect(axis('Opérations')).toHaveTextContent('Non noté');
    expect(fetchAdditionalMeasurements).toHaveBeenCalledOnce();
  });

  it('respecte les cibles actives, les réaffectations et les relevés absents', async () => {
    const config = defaultKpiOrganization();
    config.targets['environment.water'] = { target: 60, weight: 2, direction: 'max' };
    config.indicatorCategories['operations.calls'] = 'consumption';
    config.categories.find(item => item.id === 'purchases')!.processId = 'maintenance';
    vi.mocked(fetchKpiOrganization).mockResolvedValue({ config, revision: 3, canEdit: true });
    vi.mocked(fetchAdditionalMeasurements).mockResolvedValue([{ id: 'environment.water', numericValue: null }]);
    render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['admin']} moduleKeys={['kpi', 'dpr']} /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Détailler Environnement' })).toHaveTextContent('Non noté');
    expect(screen.getByRole('button', { name: 'Détailler Opérations' })).toHaveTextContent('Non noté');
    expect(fetchAdditionalMeasurements).toHaveBeenCalledExactlyOnceWith(client, ['environment.water'], ['admin'], false, expect.any(String), null);
  });

  it('keeps new processes, manual order, titles and annual objective progress, even without technical sources', async () => {
    const config = defaultKpiOrganization();
    config.processes.unshift({ id: 'custom:2026', label: 'Priorités 2026' });
    config.processes[1].label = 'Équipages';
    for (const item of policy.objectives) config.objectiveProcesses[item.id] = 'custom:2026';
    vi.mocked(fetchKpiOrganization).mockResolvedValue({ config, revision: 1, canEdit: false });
    vi.mocked(fetchProcessPerformanceDashboard).mockResolvedValue({ processes: [], entities: [], scopeLabel: 'Mon périmètre' });
    render(<MemoryRouter initialEntries={['/?preview=1']}><ProcessPerformanceRadar client={client} roles={['admin']} moduleKeys={['kpi', 'qhsePolicy']} /></MemoryRouter>);
    const axes = await screen.findAllByRole('button', { name: /^Détailler / });
    expect(axes.map((item) => item.getAttribute('aria-label'))).toEqual(config.processes.map(({ label }) => `Détailler ${label}`));
    expect(axes.map((item) => item.querySelector('strong')?.textContent)).toEqual(config.processes.map(({ label }) => label));
    expect(axes[0]).toHaveTextContent('Non noté');
    expect(axes[1]).toHaveTextContent('Non noté');
    expect(screen.getByRole('progressbar', { name: objective.title })).toHaveAttribute('value', '25');
    expect(screen.queryByText('Objectif archivé')).toBeNull();
    expect(screen.getByRole('link', { name: 'Voir les indicateurs KPI' })).toHaveAttribute('href', '/modules/kpi?process=custom%3A2026&preview=1');
    expect(screen.queryByRole('button', { name: 'Détails techniques' })).toBeNull();
  });

  it('charge les cibles supplémentaires pour le navire sélectionné et garde le lien vers ce périmètre', async () => {
    const user = userEvent.setup();
    const config = defaultKpiOrganization();
    config.targets['environment.fuel'] = { target: 60, weight: 2, direction: 'max' };
    vi.mocked(fetchKpiOrganization).mockResolvedValue({ config, revision: 1, canEdit: false });
    vi.mocked(fetchAdditionalMeasurements).mockImplementation(async (_, ids, _roles, _hr, _today, vessel) =>
      ids.map((id) => ({ id, numericValue: vessel === 8 ? 50 : 120 })));
    render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['admin']} moduleKeys={['kpi']} /></MemoryRouter>);
    const environment = () => screen.getByRole('button', { name: 'Détailler Environnement' });
    await waitFor(() => expect(environment()).toHaveTextContent('50 %'));
    await user.click(screen.getByRole('button', { name: 'Comparer les unités' }));
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner une unité' })).getByRole('button', { name: /GOURY/ }));
    await waitFor(() => expect(environment()).toHaveTextContent('100 %'));
    await user.click(environment());
    expect(screen.getByRole('link', { name: 'Voir les indicateurs KPI' })).toHaveAttribute('href', '/modules/kpi?process=environment&vessel=8');
  });

  it('combines medical compliance and pharmacy once in Santé and keeps scoped technical drill-downs', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['capitaine']} personId={31}
      moduleKeys={['kpi', 'humanResources', 'emergencyExercises', 'pharmacy']} /></MemoryRouter>);
    const health = await screen.findByRole('button', { name: 'Détailler Santé' });
    expect(health).toHaveTextContent('70 %');
    expect(screen.getByRole('button', { name: 'Détailler Sécurité' })).toHaveTextContent('60 %');
    expect(screen.getByRole('button', { name: 'Détailler Ressources humaines' })).toHaveTextContent('80 %');
    expect(fetchQhsePolicySnapshot).not.toHaveBeenCalled();
    health.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Santé 70 %');
    expect(screen.getByRole('link', { name: 'Voir les indicateurs KPI' })).toHaveAttribute('href', '/modules/kpi?process=health');
    await user.click(screen.getByRole('button', { name: 'Actions · Gestion RH' }));
    expect(screen.getByRole('progressbar', { name: 'Conformité médicale' })).toHaveAttribute('value', '50');
    await user.click(screen.getByRole('button', { name: 'Retour aux processus KPI' }));
    await user.click(screen.getByRole('button', { name: 'Comparer les unités' }));
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner une unité' })).getByRole('button', { name: /GOURY/ }));
    expect(screen.getByRole('button', { name: 'Détailler Santé' })).toHaveTextContent('90 %');
    expect(screen.getByRole('button', { name: 'Détailler Ressources humaines' })).toHaveTextContent('Non noté');
    expect(fetchKpiOrganization).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Toutes les unités' }));
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance globale des unités/);
  });

  it('follows reassigned criteria without exposing medical logbook sources or filling an unrated axis with zero', async () => {
    const config = defaultKpiOrganization();
    config.processes.push({ id: 'custom', label: 'Gestion des diplômes' });
    config.categories.push({ id: 'diplomas', label: 'Diplômes', processId: 'custom' });
    config.indicatorCategories['radar.humanResources.certificates'] = 'diplomas';
    vi.mocked(fetchKpiOrganization).mockResolvedValue({ config, revision: 1, canEdit: false });
    vi.mocked(fetchProcessPerformanceDashboard).mockResolvedValue({
      processes: [humanResources, { ...humanResources, key: 'medicalLogbook', label: 'Journal médical' }],
      entities: [], scopeLabel: 'Compagnie',
    });
    render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['direction']} moduleKeys={['kpi', 'humanResources']} /></MemoryRouter>);
    const custom = await screen.findByRole('button', { name: 'Détailler Gestion des diplômes' });
    expect(custom).toHaveTextContent('80 %');
    expect(screen.getByRole('button', { name: 'Détailler Ressources humaines' })).toHaveTextContent('Non noté');
    await userEvent.setup().click(custom);
    expect(screen.getByText('Validité des brevets · 80 %')).toBeVisible();
    expect(screen.queryByText(/Journal médical/)).toBeNull();
    expect(screen.queryByText(/Conformité médicale/)).toBeNull();
  });

  it('drops all previous KPI data on profile change and uses only the technical radar without KPI access', async () => {
    const { rerender } = render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['admin']} personId={1}
      moduleKeys={['kpi', 'qhsePolicy']} /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Détailler Qualité' })).toHaveTextContent('Non noté');
    vi.mocked(fetchProcessPerformanceDashboard).mockResolvedValue({ processes: [safety], entities: [], scopeLabel: 'Mon navire' });
    rerender(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['marin']} personId={2}
      moduleKeys={['qhsePolicy', 'emergencyExercises']} /></MemoryRouter>);
    expect(screen.queryByText(objective.title)).toBeNull();
    expect(await screen.findByRole('button', { name: 'Détailler Registres de sécurité' })).toHaveTextContent('75 %');
    expect(screen.queryByRole('button', { name: 'Détailler Qualité' })).toBeNull();
    expect(fetchKpiOrganization).toHaveBeenCalledOnce();
    expect(fetchQhsePolicySnapshot).toHaveBeenCalledOnce();
  });

  it('warns when optional sources fail and can refresh the organization and objectives', async () => {
    vi.mocked(fetchKpiOrganization).mockRejectedValueOnce(new Error('Unavailable'));
    vi.mocked(fetchQhsePolicySnapshot).mockRejectedValueOnce(new Error('Unavailable'));
    render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['direction']} moduleKeys={['kpi', 'qhsePolicy']} /></MemoryRouter>);
    expect(await screen.findByRole('button', { name: 'Détailler Qualité' })).toHaveTextContent('Non noté');
    expect(screen.getByText(/Organisation indisponible/)).toHaveTextContent('Les objectifs de la politique sont indisponibles.');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Actualiser la performance des processus' }));
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Détailler Qualité' }));
    expect(await screen.findByRole('progressbar', { name: objective.title })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Détailler Qualité' })).toHaveTextContent('Non noté');
    expect(screen.queryByText(/Organisation indisponible/)).toBeNull();
  });
});
