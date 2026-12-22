import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectBillingPanel } from './ProjectBillingPanel';
import type { ProjectBillingData, ProjectBillingDpr, ProjectBillingPeriod, ProjectBillingService, ProjectServiceCatalogEntry } from './projectBilling';
import type { ProjectRecord } from './projectQueries';

const mocks = vi.hoisted(() => ({ data: vi.fn(), catalog: vi.fn(), dprs: vi.fn(), save: vi.fn(), export: vi.fn() }));
vi.mock('./projectBilling', async original => ({
  ...await original<typeof import('./projectBilling')>(),
  fetchProjectBillingData: mocks.data,
  fetchProjectServiceCatalog: mocks.catalog,
  fetchProjectBillingDprs: mocks.dprs,
  saveProjectBillingService: mocks.save,
  generateBillingExportPackage: mocks.export,
}));
vi.mock('./projectBillingReferences', async original => ({
  ...await original<typeof import('./projectBillingReferences')>(), fetchBillingReferences: vi.fn().mockResolvedValue([]),
}));
vi.mock('../serviceProviders/serviceProviders', async original => ({
  ...await original<typeof import('../serviceProviders/serviceProviders')>(), fetchServiceProviders: vi.fn().mockResolvedValue([]),
}));
vi.mock('./ProjectPdfPreview', () => ({ ProjectPdfPreview: () => <div>Aperçu de recette</div> }));

const client = {} as never;
const project = { id: 144, projectCode: 'P144', title: 'GUARD VESSEL EMDT', primaryVesselName: 'GOURY' } as ProjectRecord;
function period(id = 10, month = '2026-09'): ProjectBillingPeriod {
  return {
    id, projectId: project.id, companyId: 1, periodMonth: `${month}-01`, clientReference: 'REF-GLOBALE',
    invoiceNumber: '', invoiceIssuedOn: '', invoiceSentOn: '', paymentDueOn: '', paidOn: '', amountHt: 0, comments: '',
    includeOperationsInPdf: false, includeExpensesInPdf: false, includeBbtmInPdf: true, includeRawInPdf: false,
    excludedOperationKeys: ['dpr:6'],
  };
}
function service(overrides: Partial<ProjectBillingService> = {}): ProjectBillingService {
  return {
    id: 21, billingPeriodId: 10, serviceCatalogId: 7, category: 'Assistance', descriptionHtml: '', unitAmountHt: 100,
    quantity: 2, quantityMode: 'manual', quantityOperationTypes: [], clientReference: 'REF-PRESTATION', ...overrides,
  };
}
function dpr(id: number, day: number, operation: string, vesselName = 'GOURY'): ProjectBillingDpr {
  return { id, reportDate: `2026-09-${String(day).padStart(2, '0')}`, vesselId: vesselName === 'GOURY' ? 1 : 2,
    vesselName, operation, amountHt: 0, vesselStatus: '', arrivalAt: '', departureAt: '', fuelLiters: null };
}
let stored: ProjectBillingData;
let catalog: ProjectServiceCatalogEntry[];
function line() { return screen.getByRole('group', { name: 'Prestation 1 : Assistance' }); }
function field(label: string) { return within(line()).getByLabelText(label, { exact: true }); }
function quantityButton() { return within(line()).getByRole('button', { name: 'Calcul quantité' }); }
async function openQuantityMenu() {
  await userEvent.click(quantityButton());
  return screen.getByRole('menu');
}
async function mount(isManager = true) {
  let view!: ReturnType<typeof render>;
  await act(async () => { view = render(<ProjectBillingPanel client={client} project={project} operations={[]} isManager={isManager} initialMonth="2026-09" visibleSections={{ services: false, bbtm: true, billingElements: true, raw: false }} />); });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actualiser l’aperçu' })).toBeEnabled(), { timeout: 5000 });
  return view;
}
async function saveLine() {
  const previous = mocks.save.mock.calls.length;
  await userEvent.click(within(line()).getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(previous + 1));
  await waitFor(() => expect(within(line()).getByRole('button', { name: 'Enregistrer' })).toBeEnabled());
}
async function customRange(start: string, end: string) {
  await userEvent.selectOptions(screen.getByLabelText('Période', { exact: true }), 'custom');
  fireEvent.change(screen.getByLabelText('Début', { exact: true }), { target: { value: start } });
  fireEvent.change(screen.getByLabelText('Fin', { exact: true }), { target: { value: end } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Actualiser l’aperçu' })).toBeEnabled());
}

beforeEach(() => {
  Object.values(mocks).forEach(mock => mock.mockReset());
  stored = { periods: [period(), period(11, '2026-10')], services: [service()], expenses: [], documents: [], rawLines: [] };
  catalog = [{ id: 7, companyId: 1, category: 'Assistance', descriptionHtml: '', unitAmountHt: 100,
    active: true, createdAt: '', updatedAt: '', quantityMode: 'manual', quantityOperationTypes: [],
    defaultQuantity: 0, clientReference: 'REF-CATALOGUE' }];
  mocks.data.mockImplementation(async () => structuredClone(stored));
  mocks.catalog.mockImplementation(async () => structuredClone(catalog));
  mocks.dprs.mockResolvedValue([]);
  mocks.save.mockImplementation(async (_client, _projectId, billingPeriodId, draft, id) => {
    const saved = { ...draft, billingPeriodId, id: id ?? 99 };
    stored.services = [saved, ...stored.services.filter(item => item.id !== saved.id)];
    return structuredClone(saved);
  });
  mocks.export.mockResolvedValue({ blob: new Blob(['PDF'], { type: 'application/pdf' }), extension: 'pdf' });
});

describe('editable billing service quantities and client references', () => {
  it('saves, edits and reloads the same manual service including a valid zero quantity', async () => {
    let view = await mount();
    expect(quantityButton()).toHaveAccessibleDescription('Manuel');
    expect(screen.queryByText(/Choisissez le mode de quantité de chaque prestation/)).not.toBeInTheDocument();
    expect(within(line()).queryByRole('button', { name: 'Ajouter une catégorie de prestation' })).not.toBeInTheDocument();
    const menu = await openQuantityMenu();
    await userEvent.click(within(menu).getByRole('menuitem', { name: /^Manuel.*mode sélectionné$/ }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(field('Nombre d’unités')).not.toHaveAttribute('readonly');
    fireEvent.change(field('Nombre d’unités'), { target: { value: '7' } });
    fireEvent.change(field('Référence client de la prestation'), { target: { value: 'REF-MODIFIEE' } });
    await saveLine();
    expect(mocks.save).toHaveBeenLastCalledWith(client, 144, 10, expect.objectContaining({ quantityMode: 'manual', quantity: 7, clientReference: 'REF-MODIFIEE' }), 21);
    fireEvent.change(field('Nombre d’unités'), { target: { value: '0' } });
    await saveLine();
    expect(mocks.save).toHaveBeenLastCalledWith(client, 144, 10, expect.objectContaining({ quantityMode: 'manual', quantity: 0, clientReference: 'REF-MODIFIEE' }), 21);
    expect(stored.services).toHaveLength(1);
    view.unmount();
    view = await mount();
    expect(field('Nombre d’unités')).toHaveValue(0);
    expect(quantityButton()).toHaveAccessibleDescription('Manuel');
    expect(field('Référence client de la prestation')).toHaveValue('REF-MODIFIEE');
    expect(field('Nombre d’unités')).not.toHaveAttribute('readonly');
    view.unmount();
  });

  it('recomputes period and calendar-month modes when the selected range or month changes', async () => {
    stored.services = [service(), service({ id: 22, billingPeriodId: 11, quantityMode: 'period' })];
    await mount();
    const periodMenu = await openQuantityMenu();
    await userEvent.click(within(periodMenu).getByRole('menuitem', { name: /^Jours de la période sélectionnée/ }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(quantityButton()).toHaveAccessibleDescription('Jours de la période sélectionnée');
    expect(field('Nombre d’unités')).toHaveValue(30);
    expect(field('Nombre d’unités')).toHaveAttribute('readonly');
    await customRange('2026-09-15', '2026-09-20');
    await waitFor(() => expect(field('Nombre d’unités')).toHaveValue(6));
    await saveLine();
    expect(mocks.save).toHaveBeenLastCalledWith(client, 144, 10, expect.objectContaining({ quantityMode: 'period', quantity: 6 }), 21);
    const menu = await openQuantityMenu();
    await userEvent.click(within(menu).getByRole('menuitem', { name: /^Jours du mois sélectionné/ }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(quantityButton()).toHaveAccessibleDescription('Jours du mois sélectionné');
    expect(field('Nombre d’unités')).toHaveValue(30);
    await saveLine();
    expect(mocks.save).toHaveBeenLastCalledWith(client, 144, 10, expect.objectContaining({ quantityMode: 'month', quantity: 30 }), 21);
    fireEvent.change(screen.getByLabelText('Mois', { exact: true }), { target: { value: '2026-10' } });
    await waitFor(() => expect(quantityButton()).toHaveAccessibleDescription('Jours de la période sélectionnée'));
    expect(field('Nombre d’unités')).toHaveValue(31);
    await saveLine();
    expect(mocks.save).toHaveBeenLastCalledWith(client, 144, 11, expect.objectContaining({ quantityMode: 'period', quantity: 31 }), 22);
    expect(stored.services).toHaveLength(2);
  });

  it('counts a union of chosen operation types once per vessel/day and exports the persisted rule and reference', async () => {
    stored.services = [service({ quantityMode: 'operations', quantityOperationTypes: ['24/24 Operation'] })];
    mocks.dprs.mockResolvedValue([
      dpr(1, 1, '24/24 Operation'), dpr(2, 1, '24/24 Crew Change'),
      dpr(3, 2, '24/24 Weather Stand-by'), dpr(8, 2, '24/24 Crew Change'),
      dpr(4, 3, ' 24/24   Crew Change '), dpr(5, 3, '24/24 Operation', 'AUTRE NAVIRE'),
      dpr(6, 4, '24/24 Operation'), dpr(0, 4, '24/24 Crew Change'), dpr(7, 12, '24/24 Operation'),
    ]);
    let view = await mount();
    const menu = await openQuantityMenu();
    await userEvent.click(within(menu).getByRole('menuitem', { name: /^Types d’opérations sélectionnés/ }));
    expect(menu).toBeVisible();
    await userEvent.click(within(menu).getByRole('menuitem', { name: /^24\/24 Crew Change/ }));
    expect(within(menu).getByRole('menuitem', { name: /^24\/24 Operation/ })).toHaveAccessibleName(/sélectionné$/);
    expect(within(menu).getByRole('menuitem', { name: /^24\/24 Crew Change/ })).toHaveAccessibleName(/sélectionné$/);
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Terminer' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await customRange('2026-09-01', '2026-09-04');
    await waitFor(() => expect(field('Nombre d’unités')).toHaveValue(4));
    expect(quantityButton()).toHaveAccessibleDescription(/Types d’opérations sélectionnés.*24\/24 Operation.*24\/24 Crew Change/);
    await saveLine();
    expect(mocks.save).toHaveBeenLastCalledWith(client, 144, 10, expect.objectContaining({ quantityMode: 'operations', quantity: 4,
      quantityOperationTypes: expect.arrayContaining(['24/24 Operation', '24/24 Crew Change']), clientReference: 'REF-PRESTATION' }), 21);
    await userEvent.click(screen.getByRole('button', { name: 'Actualiser l’aperçu' }));
    await waitFor(() => expect(mocks.export).toHaveBeenCalledWith(client, expect.objectContaining({
      startDate: '2026-09-01', endDate: '2026-09-04', period: expect.objectContaining({ clientReference: 'REF-GLOBALE' }),
      services: [expect.objectContaining({ id: 21, quantity: 4, quantityMode: 'operations', clientReference: 'REF-PRESTATION' })],
    }), [], 'pdf'));
    view.unmount();
    view = await mount();
    expect(quantityButton()).toHaveAccessibleDescription(/Types d’opérations sélectionnés.*24\/24 Operation.*24\/24 Crew Change/);
    const reloadedMenu = await openQuantityMenu();
    expect(within(reloadedMenu).getByRole('menuitem', { name: /^24\/24 Operation/ })).toHaveAccessibleName(/sélectionné$/);
    expect(within(reloadedMenu).getByRole('menuitem', { name: /^24\/24 Crew Change/ })).toHaveAccessibleName(/sélectionné$/);
    await userEvent.click(within(reloadedMenu).getByRole('menuitem', { name: 'Terminer' }));
    expect(field('Nombre d’unités')).toHaveValue(5);
    view.unmount();
  });

  it('requires at least one operation type while allowing a zero preview', async () => {
    stored.services = [service({ quantityMode: 'operations', quantityOperationTypes: [] })];
    await mount();
    expect(field('Nombre d’unités')).toHaveValue(0);
    await userEvent.click(within(line()).getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText(/au moins un type d’opération/i);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('copies catalogue defaults into a new service and keeps its overridden reference independent of the global reference', async () => {
    stored.services = [];
    catalog[0] = { ...catalog[0], defaultProjectIds: [project.id] };
    await mount();
    expect(quantityButton()).toHaveAccessibleDescription('Manuel');
    expect(field('Nombre d’unités')).toHaveValue(0);
    expect(field('Référence client de la prestation')).toHaveValue('REF-CATALOGUE');
    fireEvent.change(field('Référence client de la prestation'), { target: { value: 'REF-LIGNE' } });
    await saveLine();
    expect(mocks.save).toHaveBeenLastCalledWith(client, 144, 10, expect.objectContaining({ clientReference: 'REF-LIGNE', quantity: 0, quantityMode: 'manual' }), undefined);
    await userEvent.click(screen.getByRole('button', { name: 'Actualiser l’aperçu' }));
    await waitFor(() => expect(mocks.export).toHaveBeenCalledWith(client, expect.objectContaining({
      period: expect.objectContaining({ clientReference: 'REF-GLOBALE' }), services: [expect.objectContaining({ clientReference: 'REF-LIGNE' })],
    }), [], 'pdf'));
  });

  it('starts empty unless this project has assigned defaults and retains saved lines without duplicating a default', async () => {
    const associated = { ...catalog[0], id: 8, category: 'Mobilisation', defaultProjectIds: [project.id] };
    const other = { ...catalog[0], id: 9, category: 'Projet tiers', defaultProjectIds: [999] };
    catalog = [{ ...catalog[0], defaultProjectIds: [project.id] }, associated, other];
    await mount();
    expect(screen.getByRole('group', { name: 'Prestation 1 : Assistance' })).toBeVisible();
    expect(screen.getByRole('group', { name: 'Prestation 2 : Mobilisation' })).toBeVisible();
    expect(screen.queryByRole('group', { name: /Projet tiers/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Supprimer la prestation Mobilisation' }));
    expect(screen.queryByRole('group', { name: /Mobilisation/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Mois', { exact: true }), { target: { value: '2026-10' } });
    expect(screen.getByRole('group', { name: 'Prestation 1 : Assistance' })).toBeVisible();
    expect(screen.getByRole('group', { name: 'Prestation 2 : Mobilisation' })).toBeVisible();
  });

  it('protects edited service rows without treating untouched catalog defaults as changes', async () => {
    catalog[0] = { ...catalog[0], defaultProjectIds: [project.id] };
    const confirmMonthChange = vi.spyOn(window, 'confirm').mockReturnValue(false);
    try {
      await mount();
      const month = screen.getByLabelText('Mois', { exact: true });
      fireEvent.change(field('Référence client de la prestation'), { target: { value: 'REF-A-ENREGISTRER' } });
      fireEvent.change(month, { target: { value: '2026-10' } });
      expect(confirmMonthChange).toHaveBeenCalledTimes(1);
      expect(month).toHaveValue('2026-09');
      expect(field('Référence client de la prestation')).toHaveValue('REF-A-ENREGISTRER');

      await saveLine();
      fireEvent.change(month, { target: { value: '2026-10' } });
      await waitFor(() => expect(field('Référence client de la prestation')).toHaveValue('REF-CATALOGUE'));
      expect(month).toHaveValue('2026-10');
      fireEvent.change(month, { target: { value: '2026-09' } });
      await waitFor(() => expect(field('Référence client de la prestation')).toHaveValue('REF-A-ENREGISTRER'));
      expect(confirmMonthChange).toHaveBeenCalledTimes(1);
    } finally {
      confirmMonthChange.mockRestore();
    }
  });

  it('leaves an unconfigured project empty and still allows an explicit add', async () => {
    stored.services = [];
    catalog[0] = { ...catalog[0], defaultProjectIds: [999] };
    await mount();
    expect(screen.getByText('Aucune prestation BBTM pour cette période.')).toBeVisible();
    expect(screen.queryByLabelText('Catégorie de la prestation 1')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter une prestation' }));
    expect(line()).toBeVisible();
  });

  it('offers manual editing for an explicitly configured P144 Spread line and keeps read-only profiles unable to mutate', async () => {
    stored.services = [service({ category: 'Spread Antipollution', quantityMode: 'manual', quantity: 0 })];
    catalog = [{ ...catalog[0], category: 'Spread Antipollution' }];
    const view = await mount(false);
    const group = screen.getByRole('group', { name: 'Prestation 1 : Spread Antipollution' });
    expect(within(group).getByLabelText('Nombre d’unités')).toHaveValue(0);
    expect(within(group).getByRole('button', { name: 'Calcul quantité' })).toBeDisabled();
    expect(within(group).getByLabelText('Référence client de la prestation')).toBeDisabled();
    expect(within(group).getByLabelText('Nombre d’unités')).toBeDisabled();
    expect(within(group).queryByRole('button', { name: 'Enregistrer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Modifier la prestation/ })).not.toBeInTheDocument();
    expect(mocks.save).not.toHaveBeenCalled();
    view.unmount();
    await mount();
    const editable = screen.getByRole('group', { name: 'Prestation 1 : Spread Antipollution' });
    expect(within(editable).getByRole('button', { name: 'Calcul quantité' })).toHaveAccessibleDescription('Manuel');
    expect(within(editable).getByLabelText('Nombre d’unités')).toBeEnabled();
    expect(within(editable).getByLabelText('Nombre d’unités')).not.toHaveAttribute('readonly');
    expect(within(editable).getByLabelText('Nombre d’unités')).toHaveValue(0);
  });
});
