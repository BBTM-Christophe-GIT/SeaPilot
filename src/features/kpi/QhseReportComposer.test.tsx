import { act, render, screen, waitFor as waitForCondition, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QhseReportComposer } from './QhseReportComposer';
import { QHSE_REPORT_CATALOG } from './qhseReportCatalog';
import type { QhseReportSnapshot } from './qhseReportData';
import * as assembly from './qhseReportAssembly';
import * as pdf from './qhseReportPdf';
vi.mock('./KpiPdfPreview', () => ({ default: () => <div title="Aperçu du rapport QHSE" /> }));
// Preparation is debounced. Allow a busy CI/Windows event loop to service that timer.
const waitFor = (assertion: () => void) => waitForCondition(assertion, { timeout: 5000 });

function emptySnapshot(): QhseReportSnapshot {
  return {
    scope: { year: 2026, vesselName: '', vesselId: null }, warnings: [],
    actions: [], actionTypes: [], hseDashboard: null, reports: [], metrics: [], hseActions: [],
    exercises: [], portCalls: [], supplies: [], waste: [], incidents: [], certificates: [],
    visits: [], people: [], procedures: { procedures: [], publications: [] },
  };
}

function preparedPages(id: 'consumption' | 'hr-brevets' | 'home-radar' | 'kpi-processes', count: number) {
  const report = QHSE_REPORT_CATALOG.find((r) => r.id === id)!;
  return { documents: [], pages: Array.from({ length: count }, (_, i) => ({
    id: `${id}:${i}`, reportId: id, reportTitle: report.title, sourceIndex: i, documentIndex: 0, number: i + 1,
  })) };
}
const prepared = preparedPages('consumption', 2);
const blob = new Blob(['PDF']);
const props = (id = 'consumption') => ({ reports: [QHSE_REPORT_CATALOG.find((r) => r.id === id)!], options: {}, scopeKey: '2026:all', disabled: false, getSnapshot: vi.fn().mockResolvedValue({} as QhseReportSnapshot) });
describe('QHSE report workshop', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:qa-report'), revokeObjectURL: vi.fn() }));
    vi.spyOn(assembly, 'prepareQhseReport').mockResolvedValue(prepared);
    vi.spyOn(assembly, 'composeQhseReport').mockResolvedValue(blob);
    vi.spyOn(pdf, 'downloadQhseBlob').mockImplementation(() => {});
  });
  it('previews exact physical pages, permits one page and exports the reviewed bytes without rebuilding', async () => {
    const user = userEvent.setup(); render(<QhseReportComposer {...props()} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter 2 pages en PDF' })).toBeEnabled());
    expect(await screen.findByTitle('Aperçu du rapport QHSE')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Pages à exporter/ }));
    await user.click(screen.getByRole('button', { name: 'Aucune page' }));
    expect(screen.getByRole('button', { name: 'Exporter 0 page en PDF' })).toBeDisabled();
    expect(screen.queryByTitle('Aperçu du rapport QHSE')).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Page 2 · .*consommations par projet/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter 1 page en PDF' })).toBeEnabled());
    expect(assembly.composeQhseReport).toHaveBeenLastCalledWith(prepared, ['consumption:1']);
    const count = vi.mocked(assembly.composeQhseReport).mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Exporter 1 page en PDF' }));
    expect(pdf.downloadQhseBlob).toHaveBeenCalledWith(blob, 'Rapport-QHSE-1-page.pdf');
    expect(assembly.composeQhseReport).toHaveBeenCalledTimes(count);
  });
  it('includes the latest annual process chapter by default and lets the editor limit it to selected processes', async () => {
    const user = userEvent.setup();
    const parameters = props('kpi-processes');
    parameters.reports.push(...props('hr-brevets').reports);
    const snapshot = emptySnapshot();
    snapshot.kpiProcesses = {
      year: 2026, asOf: '2026-09-10', scope: 'Flotte', warnings: [], processes: [
        { id: 'ops', label: 'Opérations', score: null, scoreLabel: 'Indisponible', objectives: [], indicators: [] },
        { id: 'rh', label: 'Ressources humaines', score: 82, scoreLabel: 'Radar RH', objectives: [],
          indicators: [{ id: 'm', label: 'Brevets', value: '7', detail: 'Titres maritimes', category: 'Compétences', reportId: 'hr-brevets' }] },
      ],
    };
    vi.mocked(assembly.prepareQhseReport).mockResolvedValue(preparedPages('kpi-processes', 1));
    render(<QhseReportComposer {...parameters} snapshot={snapshot} />);
    const settings = within(screen.getByRole('group', { name: 'Processus à inclure · 2026' }));
    const rh = settings.getByRole('checkbox', { name: 'Ressources humaines' });
    expect(rh).toBeChecked();
    expect(settings.getByText('Compétences')).toBeVisible();
    expect(within(screen.getByRole('group', { name: 'Ressources humaines' })).getByRole('checkbox', { name: /Inclure RH/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Processus seuls' }));
    await user.click(settings.getByRole('checkbox', { name: 'Opérations' }));
    expect(rh).toBeDisabled();
    await waitFor(() => expect(assembly.prepareQhseReport).toHaveBeenLastCalledWith([parameters.reports[0]], {},
      expect.objectContaining({ kpiProcessIds: ['rh'] }), expect.any(Function)));
    expect(parameters.getSnapshot).toHaveBeenLastCalledWith(['kpi-processes']);
  });
  it('choisit les indicateurs et les commentaires du PDF sans les reporter sur un autre navire', async () => {
    const user = userEvent.setup();
    const parameters = props('kpi-processes');
    const snapshot = emptySnapshot();
    snapshot.kpiProcesses = {
      year: 2026, asOf: '2026-09-10', scope: 'Flotte', warnings: [], processes: [
        { id: 'ops', label: 'Opérations', score: 50, scoreLabel: '1/1 cible mesurée',
          objectives: [{ id: 'obj', title: 'Suivre les achats', progress: 5, indicatorLabel: null, indicatorValue: null }],
          indicators: [{ id: 'fuel', label: 'Consommation', value: '12', detail: '', reportId: 'consumption' }] },
      ],
    };
    vi.mocked(assembly.prepareQhseReport).mockResolvedValue(preparedPages('kpi-processes', 1));
    const { rerender } = render(<QhseReportComposer {...parameters} snapshot={snapshot} />);
    await user.click(screen.getByRole('button', { name: 'Indicateurs et commentaires' }));
    await user.click(screen.getByRole('checkbox', { name: /Consommation/ }));
    await user.type(screen.getByLabelText('Commentaire · Suivre les achats'), 'À revoir');
    await user.click(screen.getByRole('button', { name: 'Appliquer au PDF' }));
    await waitFor(() => expect(assembly.prepareQhseReport).toHaveBeenLastCalledWith(parameters.reports, {},
      expect.objectContaining({ kpiIndicatorIds: [], kpiObjectiveComments: { obj: 'À revoir' } }), expect.any(Function)));
    rerender(<QhseReportComposer {...parameters} snapshot={snapshot} scopeKey="GOURY" />);
    await user.click(screen.getByRole('button', { name: 'Indicateurs et commentaires' }));
    expect(screen.getByRole('checkbox', { name: /Consommation/ })).toBeChecked();
    expect(screen.getByLabelText('Commentaire · Suivre les achats')).toHaveValue('');
  });
  it('follows the configured order of processes and categories and offers a shared chapter only once', async () => {
    const snapshot = emptySnapshot();
    const base = { score: 50, scoreLabel: 'Avancement', objectives: [] };
    const metric = { value: '1', detail: 'Titres', label: 'Suivi' };
    snapshot.kpiProcesses = {
      year: 2026, asOf: '2026-09-10', scope: 'Flotte', warnings: [], processes: [
        { ...base, id: 'ops', label: 'Exploitation', indicators: [
          { ...metric, id: 'a', category: 'Déplacements', reportId: 'consumption' },
          { ...metric, id: 'b', category: 'Prévention', reportId: 'social-safety-1' },
          { ...metric, id: 'c', category: 'Prévention', reportId: 'hr-brevets' },
        ] },
        { ...base, id: 'rh', label: 'Compétences', indicators: [
          { ...metric, id: 'd', category: 'Formations', reportId: 'training-plan' },
          { ...metric, id: 'e', category: 'Formations', reportId: 'hr-brevets' },
        ] },
      ],
    };
    const parameters = props('kpi-processes');
    parameters.reports.push(...QHSE_REPORT_CATALOG.filter(({ id }) =>
      ['training-plan', 'hr-brevets', 'social-safety-1', 'consumption'].includes(id)));
    render(<QhseReportComposer {...parameters} snapshot={snapshot} />);
    expect(screen.getByText('Déplacements · Prévention')).toBeVisible();
    expect(screen.getAllByRole('checkbox', { name: /Inclure RH — brevets/ })).toHaveLength(1);
    expect(within(screen.getByRole('group', { name: 'Rapports transversaux' })).getByRole('checkbox', { name: /Inclure RH — brevets/ })).toBeVisible();
    await waitFor(() => expect(parameters.getSnapshot).toHaveBeenLastCalledWith([
      'kpi-processes', 'consumption', 'social-safety-1', 'training-plan', 'hr-brevets',
    ]));
  });
  it('does not offer the medical diagram to a user lacking that permission', () => {
    const snapshot = emptySnapshot();
    snapshot.brevet = { people: [], canReadMedical: false };
    render(<QhseReportComposer {...props('hr-brevets')} snapshot={snapshot} />);
    const choices = within(screen.getByRole('group', { name: /Diagrammes à inclure/ }));
    expect(choices.queryByRole('checkbox', { name: /Conformité médicale/ })).not.toBeInTheDocument();
    expect(choices.getAllByRole('checkbox')).toHaveLength(9);
  });
  it('lets the editor select among ten RH diagrams and add or clear a general comment', async () => {
    const user = userEvent.setup();
    const parameters = props('hr-brevets');
    vi.mocked(assembly.prepareQhseReport).mockResolvedValue(preparedPages('hr-brevets', 1));
    render(<QhseReportComposer {...parameters} />);
    const settings = within(screen.getByRole('group', { name: /Diagrammes à inclure/ }));
    const choices = settings.getAllByRole('checkbox');
    expect(choices).toHaveLength(10);
    for (const choice of choices) expect(choice).toBeChecked();
    const exits = settings.getByRole('checkbox', { name: 'Sorties tous contrats' });
    for (const choice of choices) if (choice !== exits) await user.click(choice);
    expect(exits).toBeChecked();
    expect(exits).toBeDisabled();
    await user.click(settings.getByRole('checkbox', { name: 'Effectif RH' }));
    expect(exits).toBeEnabled();
    const comment = settings.getByRole('textbox', { name: /Commentaire général/ });
    expect(comment).toHaveValue('');
    await user.type(comment, 'Bilan RH');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exporter 1 page en PDF' })).toBeEnabled());
    expect(parameters.getSnapshot).toHaveBeenLastCalledWith(['hr-brevets']);
    expect(assembly.prepareQhseReport).toHaveBeenLastCalledWith(parameters.reports, {},
      expect.objectContaining({ brevetIds: ['sorties', 'effectif'], brevetComment: 'Bilan RH' }), expect.any(Function));
    await user.clear(comment);
    await waitFor(() => expect(assembly.prepareQhseReport).toHaveBeenLastCalledWith(parameters.reports, {},
      expect.objectContaining({ brevetIds: ['sorties', 'effectif'], brevetComment: '' }), expect.any(Function)));
  });
  it('keeps radar comments separate by year and chapter when switching the monthly chart', async () => {
    const user = userEvent.setup();
    const parameters = props('home-radar');
    const years = [2025, 2026].map((year) => ({ year, asOf: `${year}-12-31`, axes: [
      { key: 'emergencyExercises', label: 'Sécurité', score: 80, criteria: [] },
      { key: 'maintenance', label: 'Maintenance', score: null, criteria: [] },
    ] }));
    vi.mocked(assembly.prepareQhseReport).mockResolvedValue({
      ...preparedPages('home-radar', 2), radar: { scope: 'Flotte', years },
    });
    render(<QhseReportComposer {...parameters} scopeKey="2025,2026:all" />);
    await waitFor(() => expect(screen.getByRole('button', { name: /Exporter 2/ })).toBeEnabled());
    const chart = screen.getByRole('combobox', { name: 'Évolution mensuelle' });
    expect(chart).toHaveValue('bar');
    await user.selectOptions(chart, 'line');
    for (const { year } of years) {
      const summary = screen.getByText(`${year} · Commentaires facultatifs`);
      await user.click(summary);
      const chapters = within(summary.closest('details')!);
      const overview = chapters.getByRole('textbox', { name: '1. Radar' });
      const safety = chapters.getByRole('textbox', { name: '2. Sécurité' });
      expect(overview).toHaveValue('');
      expect(safety).toHaveValue('');
      expect(chapters.getByRole('textbox', { name: '3. Maintenance' })).toHaveValue('');
      if (year === 2025) await user.type(overview, 'Premier bilan');
      await user.type(safety, `Suivi ${year}`);
    }
    const radarComments = { '2025:radar': 'Premier bilan', '2025:emergencyExercises': 'Suivi 2025', '2026:emergencyExercises': 'Suivi 2026' };
    await waitFor(() => expect(assembly.prepareQhseReport).toHaveBeenLastCalledWith(parameters.reports, {},
      expect.objectContaining({ radarChart: 'line', radarComments }), expect.any(Function)));
    expect(parameters.getSnapshot).toHaveBeenLastCalledWith(['home-radar']);
    await user.selectOptions(chart, 'bar');
    await waitFor(() => expect(assembly.prepareQhseReport).toHaveBeenLastCalledWith(parameters.reports, {},
      expect.objectContaining({ radarChart: 'bar', radarComments }), expect.any(Function)));
    expect(screen.getByDisplayValue('Suivi 2025')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Suivi 2026')).toBeInTheDocument();
  });
  it('preserves the physical page title and typing focus as the preview refreshes', async () => {
    const user = userEvent.setup();
    const parameters = props();
    render(<QhseReportComposer {...parameters} />);
    await waitFor(() => expect(screen.getByRole('button', { name: /Exporter 2/ })).toBeEnabled());
    await user.click(screen.getByRole('tab', { name: /Pages à exporter/ }));
    const title = screen.getByRole('textbox', { name: 'Titre de la page 2' });
    await user.type(title, 'Eau');
    expect(screen.queryByTitle('Aperçu du rapport QHSE')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /Exporter 2/ })).toBeEnabled());
    expect(title).toHaveFocus();
    await user.keyboard(' et fuel');
    expect(title).toHaveValue('Eau et fuel');
    await user.click(screen.getByRole('button', { name: 'Actualiser l’aperçu' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Exporter 2/ })).toBeEnabled());
    expect(assembly.prepareQhseReport).toHaveBeenLastCalledWith(parameters.reports, {},
      expect.objectContaining({ pageTitles: { 'consumption:1': 'Eau et fuel' } }), expect.any(Function));
    expect(screen.getByRole('textbox', { name: 'Titre de la page 1' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Titre de la page 2' })).toHaveValue('Eau et fuel');
    await user.clear(title);
    await waitFor(() => expect(assembly.prepareQhseReport).toHaveBeenLastCalledWith(parameters.reports, {},
      expect.objectContaining({ pageTitles: { 'consumption:1': '' } }), expect.any(Function)));
  });
  it('keeps trend and forecast independent and invalidates old preview immediately', async () => {
    const user = userEvent.setup(); const parameters = props(); const { rerender } = render(<QhseReportComposer {...parameters} />);
    await waitFor(() => expect(screen.getByRole('button', { name: /Exporter 2/ })).toBeEnabled());
    await user.click(screen.getByRole('switch', { name: 'Tendance Fuel consommé' }));
    expect(screen.getByRole('switch', { name: 'Prévision Fuel consommé' })).not.toBeChecked();
    expect(screen.queryByTitle('Aperçu du rapport QHSE')).not.toBeInTheDocument();
    await waitFor(() => expect(assembly.prepareQhseReport).toHaveBeenLastCalledWith(parameters.reports, {}, expect.objectContaining({ trend: expect.objectContaining({ fuel: true }) }), expect.any(Function)));
    await waitFor(() => expect(screen.getByRole('button', { name: /Exporter 2/ })).toBeEnabled());
    rerender(<QhseReportComposer {...parameters} scopeKey="2025:goury" disabled />);
    expect(screen.queryByTitle('Aperçu du rapport QHSE')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exporter.*en PDF/ })).toBeDisabled();
  });
  it('ignores a slow preparation returned after filters change', async () => {
    let resolve!: (value: typeof prepared) => void;
    vi.mocked(assembly.prepareQhseReport).mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    const parameters = props(); const { rerender } = render(<QhseReportComposer {...parameters} />);
    await waitFor(() => expect(assembly.prepareQhseReport).toHaveBeenCalled());
    rerender(<QhseReportComposer {...parameters} scopeKey="2025:all" disabled />);
    await act(async () => resolve(prepared));
    expect(assembly.composeQhseReport).not.toHaveBeenCalled();
    expect(screen.queryByTitle('Aperçu du rapport QHSE')).not.toBeInTheDocument();
  });
  it('disables generation and export when no reports are selected', async () => {
    const user = userEvent.setup(); render(<QhseReportComposer {...props()} />);
    await user.click(screen.getByRole('button', { name: 'Aucun' }));
    expect(screen.getByRole('button', { name: /Exporter.*en PDF/ })).toBeDisabled();
    expect(screen.getByText('Choisissez un rapport')).toBeInTheDocument();
  });
});
