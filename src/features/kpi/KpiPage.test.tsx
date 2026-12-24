import { render, screen, waitFor as waitForCondition, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KpiPage } from './KpiPage';
import * as maturity from './kpiMaturity';
import * as organization from './kpiOrganizationQueries';
import * as reportData from './qhseReportData';
import * as actionData from '../actionPlan/actionPlanQueries';
import * as policyData from '../qhsePolicy/qhsePolicyQueries';
import * as radarData from './qhseRadarReport';
import * as hrData from '../humanResources/peopleQueries';
import type { QhseReportDefinition } from './qhseReportCatalog';
const waitFor = (assertion: () => void) => waitForCondition(assertion, { timeout: 5000 });
vi.mock('./QhseReportComposer', () => ({ QhseReportComposer: ({ disabled, scopeKey, reports, snapshot }: {
  disabled: boolean; scopeKey: string; reports: QhseReportDefinition[]; snapshot?: reportData.QhseReportSnapshot;
}) => <button disabled={disabled} data-scope={scopeKey} data-reports={reports.map(({ id }) => id).join(',')}
  data-roster={snapshot?.people.length} data-processes={JSON.stringify(snapshot?.kpiProcesses)}>Atelier PDF</button> }));
function snapshot(scope: reportData.QhseReportScope): reportData.QhseReportSnapshot {
  return { scope, actions: [], actionTypes: [], hseDashboard: null, reports: [], metrics: [], hseActions: [], exercises: [], portCalls: [], supplies: [], waste: [], incidents: [], certificates: [], visits: [], people: [], hrDocuments: [], safetyEvents: [], exposureRecords: [], procedures: { procedures: [], publications: [] }, warnings: [] };
}
describe('KPI executive workspace', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(actionData, 'fetchActionPlanData').mockResolvedValue({ actions: [], actionTypes: [], vessels: [{ id: 1, name: 'GOURY' }], hseDashboard: null } as never);
    vi.spyOn(reportData, 'fetchQhseReportProjectOptions').mockResolvedValue([{ id: 144, label: 'P144 · EMDT' }]);
    vi.spyOn(reportData, 'fetchQhseReportSnapshot').mockImplementation(async (_, scope) => snapshot(scope));
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true; }); HTMLDialogElement.prototype.close = vi.fn();
  });
  it.each(['marin', 'capitaine'])('conserve les seuls agrégats autorisés du profil %s dans la carte et son PDF', async (role) => {
    const user = userEvent.setup();
    const year = new Date().getFullYear();
    const client = {};
    const context = { roles: [role], client, currentPerson: { id: 8 },
      visibleModules: [{ key: 'kpi' }, { key: 'humanResources' }, { key: 'qhsePolicy' }] };
    vi.spyOn(hrData, 'fetchHrVisibilityRules').mockResolvedValue([]);
    vi.spyOn(reportData, 'fetchQhseReportSnapshot').mockImplementation(async (_, scope) => ({
      ...snapshot(scope), people: hrData.mapPersonRows([{ id: 7, first_name: 'Privé', function_label: 'Direction', hired_on: '2021-01-01' }] as never),
    }));
    vi.spyOn(radarData, 'fetchRadarReport').mockResolvedValue({ scope: 'Navire affecté', years: [{ year, asOf: year + '-01-01', axes: [
      { key: 'humanResources', label: 'Ressources humaines', score: 73, criteria: [{ id: 'certificates', label: 'Brevets', values: [73] }] },
    ] }] });
    vi.spyOn(policyData, 'fetchQhsePolicySnapshot').mockResolvedValue({
      settings: null, canEdit: false, updates: [], attachments: [],
      processes: [{ id: '1', name: 'RH', description: '', archived: false, position: 0, revision: 1, updatedAt: '' }],
      objectives: [{ id: '2', progress: 10, title: 'Revalider les titres', processId: '1', indicatorId: 'brevet.urgent', archived: false,
        description: '', revision: 1, createdAt: '', updatedAt: '', ownerKind: null, ownerLabel: '', ownerPersonId: null, ownerVesselId: null, dueOn: null }],
    });
    render(<MemoryRouter><Routes><Route element={<Outlet context={context} />}><Route index element={<KpiPage />} /></Route></Routes></MemoryRouter>);
    const pdf = screen.getByRole('button', { name: 'Atelier PDF' });
    await waitFor(() => expect(pdf).toBeEnabled());
    expect(radarData.fetchRadarReport).toHaveBeenCalledWith(client, expect.anything(), [role], 8, ['kpi', 'humanResources', 'qhsePolicy'], true, 'closing');
    expect(hrData.fetchHrVisibilityRules).not.toHaveBeenCalled();
    expect(pdf.dataset.roster).toBe('0');
    expect(pdf.dataset.reports).not.toMatch(/hr-brevets|training-plan|hr-management|hr-age-pyramid/);
    expect(pdf.dataset.processes).not.toContain('Privé');
    expect(pdf.dataset.processes).toContain('"indicatorValue":null');
    const card = screen.getByRole('button', { name: /^Ressources humaines · 73 %/ });
    card.focus();
    await user.keyboard('{Enter}');
    expect(card).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'Brevets et certificats' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Ajouter un objectif|Modifier l’objectif/ })).toBeNull();
    await user.keyboard(' ');
    expect(card).toHaveAttribute('aria-expanded', 'false');
  });
  it('shares multi-select filters with the synthesis and PDF without substituting missing rates', async () => {
    const user = userEvent.setup(); render(<MemoryRouter><KpiPage client={{} as never} /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Pilotage QHSE' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Atelier PDF' })).toBeEnabled());
    expect(screen.getByRole('article', { name: 'TF / LTIFR' })).toHaveTextContent('—');
    await user.click(screen.getByText('Projets', { exact: true }));
    await user.click(screen.getByLabelText('P144 · EMDT'));
    expect(screen.getByRole('button', { name: 'Atelier PDF' })).toBeDisabled();
    await waitFor(() => expect(reportData.fetchQhseReportSnapshot).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ projectIds: [144] }), expect.anything(), { includeHr: false }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Atelier PDF' })).toBeEnabled());
    expect(screen.getByRole('button', { name: 'Atelier PDF' }).getAttribute('data-scope')).toContain('144');
    await user.click(screen.getByText('Années', { exact: true }));
    const years = within(screen.getByRole('group', { name: 'Années des indicateurs et rapports QHSE' }));
    await user.click(years.getByLabelText('2024'));
    await waitFor(() => expect(reportData.fetchQhseReportSnapshot).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ years: expect.arrayContaining([2024, new Date().getFullYear()]) }), expect.anything(), { includeHr: false }));
    await user.click(screen.getByRole('button', { name: 'Définitions' }));
    expect(screen.getByRole('dialog', { name: 'Définitions et formules' })).toHaveTextContent('les taux annuels ne sont jamais moyennés');
  });
  it('partage le filtre entre les cartes, la matrice et les PDF sans recalculer la jauge sur les seules tâches visibles', async () => {
    const user = userEvent.setup();
    const context = { roles: ['direction'], client: {}, visibleModules: [{ key: 'kpi' }, { key: 'qhsePolicy' }] };
    vi.spyOn(organization, 'fetchKpiOrganization').mockResolvedValue({ config: null, canEdit: false, revision: 0 });
    const task = { processId: 'safety', category: '', section: '', goals: ['level1'], done: [], pilot: 'Aline' };
    vi.spyOn(maturity, 'fetchKpiMaturity').mockResolvedValue({
      config: { ...maturity.defaultKpiMaturity(), tasks: [
        { ...task, id: 'a', task: 'Exercice terminé', objectiveId: 'done' },
        { ...task, id: 'b', task: 'Exercice à préparer', objectiveId: 'partial' },
      ] }, revision: 1, canEdit: false,
    });
    vi.spyOn(policyData, 'fetchQhsePolicySnapshot').mockResolvedValue({
      settings: null, canEdit: false, updates: [], attachments: [],
      processes: [{ id: '1', name: 'Sécurité', description: '', archived: false, position: 0, revision: 1, updatedAt: '' }],
      objectives: ['done', 'partial'].map((id, i) => ({ id, progress: i ? 99.99 : 100, title: i ? 'Exercice à préparer' : 'Exercice terminé',
        processId: '1', archived: false, description: '', revision: 1, createdAt: '', updatedAt: '',
        ownerKind: 'office', ownerLabel: i ? 'Bureau qualité' : 'Aline', ownerPersonId: null, ownerVesselId: null, dueOn: null,
        additionalOwners: i ? [{ kind: 'person', id: 47, label: 'Paul' }] : [] })),
    });
    render(<MemoryRouter><Routes><Route element={<Outlet context={context} />}><Route index element={<KpiPage />} /></Route></Routes></MemoryRouter>);
    const pdf = screen.getByRole('button', { name: 'Atelier PDF' });
    await waitFor(() => expect(pdf).toBeEnabled());
    const filterName = 'Masquer les tâches à 100 %';
    const checkbox = screen.getByRole('checkbox', { name: filterName });
    const toggle = screen.getByRole('button', { name: /^Sécurité ·/ });
    expect(checkbox).not.toBeChecked();
    expect(toggle).toHaveAccessibleName(/1 sur 2/);
    await user.click(toggle);
    expect(screen.getByText('99,99 %')).toBeVisible();
    expect(pdf.dataset.processes).toContain('Exercice terminé');
    await user.click(checkbox);
    expect(screen.queryByText('Exercice terminé')).toBeNull();
    expect(screen.getByText('1 tâche à 100 % masquée')).toBeVisible();
    expect(toggle).toHaveAccessibleName(/1 sur 2/);
    expect(pdf.dataset.processes).not.toContain('Exercice terminé');
    expect(pdf.dataset.processes).toContain('Exercice à préparer');
    await user.click(screen.getByRole('button', { name: 'Suivi et PDF · Sécurité' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Maturité des processus' }));
    const filter = dialog.getByRole('checkbox', { name: filterName });
    expect(filter).toBeChecked();
    expect(dialog.queryByText('Exercice terminé')).toBeNull();
    await user.click(filter);
    expect(dialog.getByLabelText('Réalisé · Niveau 1 · Exercice terminé')).toBeChecked();
    await user.click(dialog.getByRole('button', { name: 'Terminer' }));
    expect(checkbox).not.toBeChecked();
    expect(pdf.dataset.processes).toContain('Exercice terminé');
    const bar = within(screen.getByRole('region', { name: 'Périmètre partagé de la synthèse et des rapports' }));
    await user.click(bar.getByText('Pilotes'));
    await user.click(bar.getByLabelText('Paul'));
    expect(screen.queryByText('Exercice terminé')).toBeNull();
    expect(pdf.dataset.processes).not.toContain('Exercice terminé');
    expect(pdf.dataset.processes).toContain('Exercice à préparer');
    expect(pdf.dataset.processes).not.toContain('Paul');
    await user.click(bar.getByLabelText('Bureau qualité'));
    expect(bar.getByText('2 sélectionnés')).toBeVisible();
    expect(screen.getAllByText('Exercice à préparer')).toHaveLength(1);
    await user.click(bar.getByLabelText('Aline'));
    expect(screen.getByText('Exercice terminé')).toBeVisible();
    await user.keyboard('{Escape}');
    expect(bar.getByText('Pilotes').closest('summary')).toHaveFocus();
    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: 'Suivi et PDF · Sécurité' }));
    const shared = within(screen.getByRole('dialog', { name: 'Maturité des processus' }));
    await user.click(shared.getByText('Pilotes'));
    expect(shared.getByLabelText('Paul')).toBeChecked();
    expect(shared.getByLabelText('Aline')).toBeChecked();
    expect(shared.queryByText('Exercice terminé')).toBeNull();
    await user.click(shared.getByLabelText('Tous les pilotes'));
    await user.click(shared.getByRole('button', { name: 'Terminer' }));
    expect(bar.getByLabelText('Tous les pilotes')).toBeChecked();
    expect(toggle).toHaveAccessibleName(/1 sur 2/);
    expect(maturity.fetchKpiMaturity).toHaveBeenCalledOnce();
  });
  it('reflète dans les cartes le navire et l’année choisis pour le rapport', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><KpiPage client={{} as never} /></MemoryRouter>);
    const pdf = screen.getByRole('button', { name: 'Atelier PDF' });
    await waitFor(() => expect(pdf).toBeEnabled());
    const year = new Date().getFullYear() - 1;
    await user.selectOptions(screen.getByLabelText('Année du rapport'), String(year));
    await user.selectOptions(screen.getByLabelText('Navire du rapport'), '1');
    await waitFor(() => expect(pdf).toBeEnabled());
    expect(screen.getByRole('heading', { name: 'Processus · ' + year })).toBeVisible();
    expect(JSON.parse(pdf.dataset.processes!)).toMatchObject({ year, scope: expect.stringContaining('GOURY') });
    expect(reportData.fetchQhseReportSnapshot).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({
      year, years: [year], vesselId: 1, vesselIds: [1],
    }), expect.anything(), { includeHr: false });
  });
  it('allows retry on connection failure and never leaves export enabled', async () => {
    const user = userEvent.setup(); vi.mocked(actionData.fetchActionPlanData).mockRejectedValueOnce(new Error('offline'));
    render(<MemoryRouter><KpiPage client={{} as never} /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger');
    expect(screen.getByRole('button', { name: 'Atelier PDF' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Atelier PDF' })).toBeEnabled());
  });
});
