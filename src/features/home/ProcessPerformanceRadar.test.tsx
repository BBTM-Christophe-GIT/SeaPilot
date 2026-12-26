import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ProcessPerformancePanel, ProcessPerformanceRadar } from './ProcessPerformanceRadar';
import type { ProcessPerformance } from './processPerformance';
import { MARITIME_REFERENCE, withSafetyPerformance } from './safetyPerformance';
import { fetchProcessPerformanceDashboard, type ProcessPerformanceEntity } from './processPerformanceQueries';
import type { MaradSnapshot } from '../marad/maradData';
import { fetchMaradDirectory, fetchMaradSnapshot } from '../marad/maradQueries';

vi.mock('./processPerformanceQueries', () => ({ fetchProcessPerformanceDashboard: vi.fn(), invalidateProcessPerformanceCache: vi.fn() }));
vi.mock('../marad/maradQueries', async (importOriginal) => ({
  ...await importOriginal<typeof import('../marad/maradQueries')>(),
  fetchMaradDirectory: vi.fn(), fetchMaradSnapshot: vi.fn(),
}));

function process(overrides: Partial<ProcessPerformance> = {}): ProcessPerformance {
  return { key: 'humanResources', label: 'Ressources humaines', shortLabel: 'RH', to: '/modules/humanResources', score: 60,
    summary: '1 entretien réalisé · 2 planifiés', unavailableSources: [],
    criteria: [{ id: 'medical', label: 'Conformité médicale', score: 100, weight: 30, detail: 'Visite valide.' }],
    tasks: [{ id: '1', title: 'Certificat sécurité', context: 'ADAM DEBORDEAUX', state: 'unplanned', dueOn: '2026-11-20', scheduledOn: '', location: '', to: '/modules/humanResources?person=32&document=1&actions=1' }], ...overrides };
}

const maradClient = {} as SupabaseClient;
const radarCatalogue: ProcessPerformanceEntity[] = [
  { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [process()] },
  { id: 2, name: 'LANDEMER', assetKind: 'vessel', processes: [process()] },
  { id: 3, name: 'Bureau Cherbourg', assetKind: 'office', processes: [process()] },
];

function maradVessel(id: number) {
  return { id, name: `Navire ${id}`, lengthOverall: null };
}

function maradSnapshot(vesselId: number): MaradSnapshot {
  return {
    status: 'ready', vesselId, checkedAt: '2026-12-07T10:00:00Z',
    jobs: { status: 'ready', summary: { total: 15, overdue: 2, criticalOverdue: 1, onSchedule: 7, aboutToExpire: 1, noInterval: 5 } },
    parts: { status: 'ready', summary: { total: 14, stockKnown: 10, stockCompliant: 4, outOfStock: 3, belowMinimum: 3, criticalShortages: 1 } },
  };
}

function maradRadar(entities = radarCatalogue) {
  return <StrictMode><MemoryRouter><ProcessPerformancePanel processes={[process()]} entities={entities} maradClient={maradClient} /></MemoryRouter></StrictMode>;
}

describe('interactive process radar', () => {
  it('opens both registers from one keyboard-selectable axis', async () => {
    const user = userEvent.setup();
    const equipment = process({ key: 'lifting', label: 'Levage et remorques', shortLabel: 'Levage et remorques',
      score: 50, to: '/modules/lifting', summary: '1 contrôle échu', tasks: [], criteria: [
        { id: 'lifting-controls', label: 'Accessoires de levage', weight: 50, score: 100, detail: '' },
        { id: 'towing-controls', label: 'Remorques', weight: 50, score: 0, detail: '' },
      ] });
    render(<MemoryRouter><ProcessPerformancePanel processes={[equipment]} /></MemoryRouter>);
    const list = screen.getByRole('group', { name: 'Sélectionner un processus' });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
    within(list).getByRole('button', { name: /Levage et remorques/ }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('progressbar', { name: 'Accessoires de levage' })).toHaveAttribute('value', '100');
    expect(screen.getByRole('progressbar', { name: 'Remorques' })).toHaveAttribute('value', '0');
    expect(screen.getByRole('link', { name: 'Accessoires de levage' })).toHaveAttribute('href', '/modules/lifting/apparaux');
    expect(screen.getByRole('link', { name: 'Remorques' })).toHaveAttribute('href', '/modules/lifting/remorques');
  });

  it('presents the safety sources and component scores by keyboard without losing the exercise link', async () => {
    const user = userEvent.setup();
    const axes = withSafetyPerformance([process({ key: 'emergencyExercises', to: '/modules/emergencyExercises',
      summary: '3/5 obligations closes couvertes', tasks: [], criteria: [] })], MARITIME_REFERENCE);
    render(<MemoryRouter><ProcessPerformancePanel processes={axes} /></MemoryRouter>);
    expect(screen.getByRole('img')).toHaveAccessibleName(/Sécurité.*70/);
    const button = within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Sécurité/ });
    button.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('progressbar', { name: 'Taux de fréquence (TF)' })).toHaveAttribute('value', '80');
    expect(screen.getByRole('progressbar', { name: 'Taux de gravité (TG)' })).toHaveAttribute('value', '80');
    expect(screen.getByRole('link', { name: /Ouvrir le module/ })).toHaveAttribute('href', '/modules/emergencyExercises');
    await user.click(screen.getByText('Comment est calculée la note Sécurité ?'));
    expect(screen.getByRole('link', { name: /Assurance Maladie 2024/ })).toBeVisible();
  });

  it('shows the snapshot time in Paris on every workstation', () => {
    const readAt = '2026-12-14T09:10:33Z';
    render(<MemoryRouter><ProcessPerformancePanel processes={[process({})]} readAt={readAt} /></MemoryRouter>);
    expect(screen.getByText(/14\/12\/2026.*10:10:33/)).toHaveAttribute('datetime', readAt);
  });

  it('shows the specific roster in the ranking and the focused chart, including after selecting a vessel', async () => {
    const user = userEvent.setup();
    const vessel = process({ scopeNote: 'Affectations du jour · 5 personnes' });
    render(<MemoryRouter><ProcessPerformancePanel processes={[process({ scopeNote: 'Compagnie · 17 personnes' })]}
      entities={[{ id: 2, name: 'LE ROZEL', assetKind: 'vessel', processes: [vessel] }]} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /Ressources humaines.*Compagnie · 17 personnes/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Périmètre du radar/ }));
    await user.click(screen.getByRole('menuitem', { name: /LE ROZEL/ }));
    await user.click(screen.getByRole('button', { name: /Ressources humaines.*Affectations du jour · 5 personnes/ }));
    expect(screen.getByText('LE ROZEL · Affectations du jour · 5 personnes')).toBeVisible();
    expect(screen.queryByText('Compagnie · 17 personnes')).not.toBeInTheDocument();
  });

  it('removes previously privileged data immediately when the real profile or permissions change', async () => {
    const client = {} as SupabaseClient;
    const oldProcess = process({ summary: 'SECRET compagnie', tasks: [{ ...process().tasks[0], title: 'SECRET collaborateur' }] });
    vi.mocked(fetchProcessPerformanceDashboard).mockResolvedValueOnce({ processes: [oldProcess], scopeLabel: 'Périmètre compagnie', entities: [{ id: 9, name: 'SECRET navire', assetKind: 'vessel', processes: [oldProcess] }] }).mockImplementationOnce(() => new Promise(() => {}));
    const { rerender } = render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['admin']} personId={1} moduleKeys={['humanResources']} /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: /SECRET collaborateur/ })).toBeVisible();
    rerender(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['marin']} personId={2} moduleKeys={['humanResources']} /></MemoryRouter>);
    expect(screen.queryByRole('link', { name: /SECRET collaborateur/ })).toBeNull();
    expect(screen.queryByText('SECRET compagnie')).toBeNull();
    expect(screen.queryByText('SECRET navire')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Lecture des processus');
  });

  it('selects the priority process then opens a keyboard-accessible breakdown and precise task links', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process(), process({ key: 'internalAudits', label: 'Audits ISM internes', shortLabel: 'Audits ISM', score: 0, summary: 'Aucun audit planifié', to: '/modules/internalAudits', tasks: [] })]} /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Audits ISM internes');
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ }));
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Ressources humaines');
    expect(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('progressbar', { name: 'Conformité médicale' })).toHaveAttribute('value', '100');
    expect(screen.getByRole('link', { name: /Certificat sécurité/ })).toHaveAttribute('href', '/modules/humanResources?person=32&document=1&actions=1');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('group', { name: 'Composition du score Ressources humaines' })).toHaveClass('process-criterion-bars');
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ }));
    expect(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance des processus sur 100/);
  });

  it('shows explicit unknown state and never draws unavailable axes as zero compliance', () => {
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process({ score: null, unavailableSources: ['Planification RH'], tasks: [] })]} /></MemoryRouter>);
    expect(screen.getByRole('status')).toHaveTextContent('Sources indisponibles : Planification RH');
    expect(screen.getByRole('img')).toHaveAccessibleName(/Ressources humaines : indisponible/);
    expect(screen.getByRole('img')).toHaveAccessibleName(/indisponible/);
  });

  it('reveals more tasks without losing the selected process', async () => {
    const user = userEvent.setup();
    const base = process();
    const tasks = Array.from({ length: 12 }, (_, index) => ({ ...base.tasks[0], id: String(index), title: `Certificat ${index}` }));
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process({ tasks })]} /></MemoryRouter>);
    expect(screen.getAllByRole('link', { name: /Certificat/ })).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: /Voir 7 actions de plus/ }));
    expect(screen.getAllByRole('link', { name: /Certificat/ })).toHaveLength(12);
    const details = screen.getByText('Comment lire ces scores ?').closest('details')!;
    await user.click(within(details).getByText('Comment lire ces scores ?'));
    expect(details).toHaveAttribute('open');
  });

  it('filters scores and actions by unit then restores the complete company scope', async () => {
    const user = userEvent.setup();
    const vessel = process({ score: 20, summary: 'Brevet GOURY à traiter', tasks: [{ ...process().tasks[0], title: 'Action GOURY' }] });
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process()]} entities={[
      { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [vessel] },
      { id: 2, name: 'Bureau Cherbourg', assetKind: 'office', processes: [process({ score: null, tasks: [] })] },
    ]} /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /Périmètre compagnie/ }));
    await user.click(screen.getByRole('menuitem', { name: /GOURY/ }));
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('20 %');
    expect(screen.getByRole('link', { name: /Action GOURY/ })).toBeVisible();
    expect(screen.queryByRole('link', { name: /Certificat sécurité/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Périmètre du radar : GOURY' }));
    await user.click(screen.getByRole('menuitem', { name: /Périmètre compagnie/ }));
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('60 %');
    expect(screen.getByRole('link', { name: /Certificat sécurité/ })).toBeVisible();
  });

  it('drills from unit scores into process radar and horizontal criterion bars', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><ProcessPerformancePanel today="2026-11-01" processes={[process()]} scopeLabel="Votre périmètre" entities={[
      { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [process({ score: 20, criteria: [{ id: 'medical', label: 'Conformité médicale', weight: 30, score: 40, detail: 'À traiter' }] })] },
      { id: 2, name: 'Quai Le Havre', assetKind: 'quay', processes: [process({ score: 80 })] },
    ]} /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Comparer les unités' }));
    expect(screen.getByRole('group', { name: 'Sélectionner une unité' })).toBeVisible();
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance globale des unités/);
    expect(screen.getByRole('img')).toHaveAccessibleName(/GOURY/);
    expect(screen.getByRole('img')).toHaveAccessibleName(/Quai Le Havre/);
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner une unité' })).getByRole('button', { name: /GOURY/ }));
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance des processus/);
    expect(screen.getByRole('img')).toHaveAccessibleName(/20 %/);
    await user.click(within(screen.getByRole('group', { name: 'Sélectionner un processus' })).getByRole('button', { name: /Ressources humaines/ }));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('progressbar', { name: 'Conformité médicale' })).toHaveAttribute('value', '40');
    await user.click(screen.getByRole('button', { name: 'Vue globale' }));
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance des processus/);
    await user.click(screen.getByRole('button', { name: 'Toutes les unités' }));
    expect(screen.getByRole('img')).toHaveAccessibleName(/Performance globale des unités/);
    expect(screen.queryByText('Périmètre compagnie')).toBeNull();
  });

  it('does not expose the medical logbook even if an older snapshot still contains it', () => {
    render(<MemoryRouter><ProcessPerformancePanel processes={[process(), process({ key: 'medicalLogbook', label: 'Registre médical', shortLabel: 'Médical' })]} /></MemoryRouter>);
    expect(screen.queryByText('Registre médical')).toBeNull();
    expect(screen.getByRole('img')).not.toHaveAccessibleName(/Registre médical/);
  });

  it('loads only global scores at entry and requests a unit only when selected', async () => {
    const user = userEvent.setup();
    const client = {} as SupabaseClient;
    vi.mocked(fetchProcessPerformanceDashboard).mockResolvedValueOnce({ processes: [process()], scopeLabel: 'Périmètre compagnie', entities: [
      { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [], processesLoaded: false },
    ] }).mockResolvedValueOnce({ processes: [process()], scopeLabel: 'Périmètre compagnie', entities: [
      { id: 1, name: 'GOURY', assetKind: 'vessel', processes: [process({ score: 20 })], processesLoaded: true },
    ] });
    render(<MemoryRouter><ProcessPerformanceRadar client={client} roles={['admin']} personId={1} moduleKeys={['humanResources']} /></MemoryRouter>);
    await screen.findByRole('img');
    expect(vi.mocked(fetchProcessPerformanceDashboard).mock.calls.at(-1)?.[5]).toEqual({ includeEntities: false });
    await user.click(screen.getByRole('button', { name: 'Périmètre du radar : Périmètre compagnie' }));
    await user.click(screen.getByRole('menuitem', { name: 'GOURY' }));
    await screen.findByRole('img', { name: /20 %/ });
    expect(vi.mocked(fetchProcessPerformanceDashboard).mock.calls.at(-1)?.[5]).toEqual({ includeEntities: true, entityIds: [1] });
  });
});

describe('MARAD on the Home radar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'));
    vi.mocked(fetchMaradDirectory).mockReset();
    vi.mocked(fetchMaradSnapshot).mockReset();
  });

  afterEach(() => vi.useRealTimers());

  async function advance(milliseconds: number) {
    await act(async () => { await vi.advanceTimersByTimeAsync(milliseconds); });
  }

  function chooseMenuItem(scope: string, label: string) {
    fireEvent.click(screen.getByRole('button', { name: `Périmètre du radar : ${scope}` }));
    fireEvent.click(screen.getByRole('menuitem', { name: label }));
  }

  it('shares authorized maintenance summaries with the fleet card without duplicate requests or stale account data', async () => {
    const onMaintenance = vi.fn();
    vi.mocked(fetchProcessPerformanceDashboard).mockReset()
      .mockResolvedValueOnce({ processes: [process()], scopeLabel: 'Bordée A', entities: radarCatalogue, maradAvailable: true })
      .mockResolvedValue({ processes: [process()], scopeLabel: 'Bordée B', entities: radarCatalogue, maradAvailable: false });
    vi.mocked(fetchMaradDirectory).mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(9)] });
    vi.mocked(fetchMaradSnapshot).mockResolvedValue(maradSnapshot(1));
    const view = (personId: number) => <MemoryRouter><ProcessPerformanceRadar client={maradClient} roles={['marin']}
      personId={personId} moduleKeys={['marad']} onMaintenance={onMaintenance} /></MemoryRouter>;
    const { rerender } = render(view(1));
    await advance(0);
    await advance(400);
    expect(onMaintenance).toHaveBeenLastCalledWith([
      { vesselId: 1, title: 'Maintenance en retard', detail: '2 tâches · 1 critique', danger: true, to: '/modules/marad?vessel=1' },
      { vesselId: 1, title: 'Maintenance à prévoir', detail: '1 échéance proche', danger: false, to: '/modules/marad?vessel=1' },
      { vesselId: 1, title: 'Stock de pièces', detail: '3 en rupture · 3 sous le minimum · 1 critique', danger: true, to: '/modules/marad?vessel=1' },
    ]);
    rerender(view(2));
    expect(onMaintenance).toHaveBeenLastCalledWith([]);
    await advance(400);
    expect(onMaintenance).toHaveBeenLastCalledWith([]);
    expect(fetchMaradDirectory).toHaveBeenCalledTimes(1);
    expect(fetchMaradSnapshot).toHaveBeenCalledTimes(1);
  });

  it('keeps only catalogued vessels with available counters and clears their notices on unmount', async () => {
    const report = vi.fn();
    vi.mocked(fetchMaradDirectory).mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(2)] });
    vi.mocked(fetchMaradSnapshot).mockResolvedValueOnce({ ...maradSnapshot(1), parts: { status: 'unavailable' } })
      .mockResolvedValueOnce({ ...maradSnapshot(2), jobs: { status: 'unavailable' } });
    const view = (entities: ProcessPerformanceEntity[]) => <MemoryRouter><ProcessPerformancePanel processes={[process()]}
      entities={entities} maradClient={maradClient} onMaintenance={report} /></MemoryRouter>;
    const { rerender, unmount } = render(view(radarCatalogue));
    await advance(400);
    expect(report.mock.lastCall?.[0]).toHaveLength(3);
    rerender(view([radarCatalogue[1]]));
    expect(report).toHaveBeenLastCalledWith([expect.objectContaining({ vesselId: 2, title: 'Stock de pièces' })]);
    unmount();
    expect(report).toHaveBeenLastCalledWith([]);
  });

  it('only exposes Maintenance to the current account with MARAD module access', async () => {
    vi.mocked(fetchProcessPerformanceDashboard).mockReset().mockResolvedValue({ processes: [process()], scopeLabel: 'Périmètre compagnie', entities: [...radarCatalogue] });
    render(<MemoryRouter><ProcessPerformanceRadar client={maradClient} roles={['marin']} personId={1} moduleKeys={['humanResources']} /></MemoryRouter>);
    await advance(500);
    expect(screen.getByRole('button', { name: 'Détailler Ressources humaines' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Détailler Maintenance' })).toBeNull();
    expect(fetchMaradDirectory).not.toHaveBeenCalled();
  });

  it('does not make automatic MARAD requests from a preview', async () => {
    vi.mocked(fetchProcessPerformanceDashboard).mockReset().mockResolvedValue({ processes: [process()], scopeLabel: 'Périmètre compagnie', entities: [...radarCatalogue], maradAvailable: true });
    render(<MemoryRouter><ProcessPerformanceRadar client={maradClient} roles={['admin']} personId={1} moduleKeys={['marad']} allowLiveMarad={false} /></MemoryRouter>);
    await advance(500);
    expect(screen.queryByRole('button', { name: 'Détailler Maintenance' })).toBeNull();
    expect(fetchMaradDirectory).not.toHaveBeenCalled();
  });

  it('automatically reads only enabled vessels once in StrictMode and keeps manual refresh available', async () => {
    vi.mocked(fetchMaradDirectory).mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(3), maradVessel(9)] });
    const updated = maradSnapshot(1);
    vi.mocked(fetchMaradSnapshot).mockResolvedValueOnce(maradSnapshot(1)).mockResolvedValueOnce({ ...updated, parts: {
      status: 'ready', summary: { total: 14, stockKnown: 10, stockCompliant: 8, outOfStock: 1, belowMinimum: 1, criticalShortages: 1 },
    } });
    const { rerender } = render(maradRadar());

    expect(screen.getByRole('button', { name: 'Détailler Maintenance' })).toHaveTextContent('N/D');
    fireEvent.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));
    expect(screen.getByText('Poids : 75 %')).toBeVisible();
    expect(screen.getByText('Poids : 25 %')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ouvrir le module' })).toHaveAttribute('href', '/modules/marad');
    await advance(299);
    expect(fetchMaradDirectory).not.toHaveBeenCalled();
    await advance(1);

    expect(screen.getByRole('heading', { name: 'Maintenance 70 %' })).toBeVisible();
    expect(screen.getByRole('progressbar', { name: 'Tâches de maintenance' })).toHaveAttribute('value', '80');
    expect(screen.getByRole('progressbar', { name: 'Pièces en stock' })).toHaveAttribute('value', '40');
    expect(fetchMaradSnapshot).toHaveBeenCalledExactlyOnceWith(maradClient, 1, expect.any(AbortSignal), 'maintenance');
    rerender(maradRadar([...radarCatalogue].reverse()));
    await advance(600);
    expect(fetchMaradDirectory).toHaveBeenCalledTimes(1);
    expect(fetchMaradSnapshot).toHaveBeenCalledTimes(1);

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Actualiser les données MARAD' })); });
    expect(screen.getByRole('heading', { name: 'Maintenance 80 %' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Vue globale' }));
    expect(screen.getByRole('button', { name: 'Détailler Maintenance' })).toHaveTextContent('80 %');
    expect(screen.getByRole('button', { name: 'Détailler Ressources humaines' })).toHaveTextContent('60 %');

    chooseMenuItem('Périmètre compagnie', 'GOURY');
    expect(screen.getByRole('button', { name: 'Détailler Maintenance' })).toHaveTextContent('80 %');
    await advance(300);
    expect(fetchMaradSnapshot).toHaveBeenCalledTimes(2);
  });

  it('isolates a selected vessel and never calls MARAD for an office or a vessel with no enabled link', async () => {
    vi.mocked(fetchMaradDirectory).mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(9)] });
    render(maradRadar());

    chooseMenuItem('Périmètre compagnie', 'Bureau Cherbourg');
    fireEvent.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));
    expect(screen.getByRole('button', { name: 'Actualiser les données MARAD' })).toBeDisabled();
    await advance(500);
    expect(fetchMaradDirectory).not.toHaveBeenCalled();

    chooseMenuItem('Bureau Cherbourg', 'LANDEMER');
    fireEvent.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));
    await advance(300);
    expect(screen.getByRole('status')).toHaveTextContent('Aucun navire avec un accès MARAD actif');
    expect(fetchMaradDirectory).toHaveBeenCalledTimes(1);
    expect(fetchMaradSnapshot).not.toHaveBeenCalled();
  });

  it('keeps N/D during a partial read and resumes only at the throttled vessel', async () => {
    vi.mocked(fetchMaradDirectory).mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(2)] });
    vi.mocked(fetchMaradSnapshot)
      .mockResolvedValueOnce(maradSnapshot(1))
      .mockResolvedValueOnce({ ...maradSnapshot(2), parts: { status: 'rate_limited', retryAfter: '2' } })
      .mockResolvedValueOnce(maradSnapshot(2));
    render(maradRadar());
    fireEvent.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));

    await advance(300);
    expect(screen.getByRole('heading', { name: 'Maintenance N/D' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Lecture suspendue par MARAD');
    const resume = screen.getByRole('button', { name: 'Reprendre la lecture MARAD' });
    expect(resume).toBeDisabled();
    await advance(2_000);
    expect(resume).toBeEnabled();
    expect(fetchMaradSnapshot).toHaveBeenCalledTimes(2);
    await act(async () => { fireEvent.click(resume); });
    expect(screen.getByRole('heading', { name: 'Maintenance 70 %' })).toBeVisible();
    expect(vi.mocked(fetchMaradSnapshot).mock.calls.map(([, id]) => id)).toEqual([1, 2, 2]);
  });

  it('cancels the old scope before reading another vessel', async () => {
    vi.mocked(fetchMaradDirectory).mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(2)] });
    let finishFirst!: (result: MaradSnapshot) => void;
    vi.mocked(fetchMaradSnapshot).mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockResolvedValueOnce(maradSnapshot(2));
    render(maradRadar());
    await advance(300);
    const firstSignal = vi.mocked(fetchMaradSnapshot).mock.calls[0][2];
    chooseMenuItem('Périmètre compagnie', 'LANDEMER');
    expect(firstSignal.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Détailler Maintenance' }));
    await advance(300);
    expect(screen.getByRole('heading', { name: 'Maintenance 70 %' })).toBeVisible();
    await act(async () => { finishFirst(maradSnapshot(1)); });
    expect(vi.mocked(fetchMaradSnapshot).mock.calls.map(([, id]) => id)).toEqual([1, 2]);
    expect(screen.getByRole('status')).toHaveTextContent('1 / 1 navire avec les deux relevés');
  });

  it('debounces the fleet scope and goes directly to a quickly selected vessel', async () => {
    vi.mocked(fetchMaradDirectory).mockResolvedValue({ status: 'ready', vessels: [maradVessel(1), maradVessel(2)] });
    vi.mocked(fetchMaradSnapshot).mockResolvedValue(maradSnapshot(2));
    render(maradRadar());
    chooseMenuItem('Périmètre compagnie', 'LANDEMER');
    await advance(300);
    expect(fetchMaradSnapshot).toHaveBeenCalledExactlyOnceWith(maradClient, 2, expect.any(AbortSignal), 'maintenance');
    expect(screen.getByRole('button', { name: 'Détailler Maintenance' })).toHaveTextContent('70 %');
  });

  it('allows at most seven two-request snapshots in the rolling minute even across scope changes', async () => {
    const vessels = Array.from({ length: 8 }, (_, index) => maradVessel(index + 1));
    vi.mocked(fetchMaradDirectory).mockResolvedValue({ status: 'ready', vessels });
    vi.mocked(fetchMaradSnapshot).mockImplementation(async (_client, id) => maradSnapshot(id));
    render(maradRadar(vessels.map(({ id, name }) => ({ id, name, assetKind: 'vessel', processes: [process()] }))));
    await advance(300);
    expect(fetchMaradSnapshot).toHaveBeenCalledTimes(7);
    chooseMenuItem('Périmètre compagnie', 'Navire 8');
    await advance(59_999);
    expect(fetchMaradSnapshot).toHaveBeenCalledTimes(7);
    await advance(1);
    expect(fetchMaradSnapshot).toHaveBeenCalledTimes(8);
    expect(fetchMaradSnapshot).toHaveBeenLastCalledWith(maradClient, 8, expect.any(AbortSignal), 'maintenance');
  });
});
