import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiftingPage } from './LiftingPage';
import { type LiftingInspection } from './liftingModel';
import { createLiftingPreviewClient, demoVessel } from './liftingPreview';
import * as pdf from './liftingPdf';
import * as queries from './liftingQueries';
import { liftingReportHistory } from './liftingReportHistory';

const current: LiftingInspection = {
  id: 281, company_id: 1, vessel_id: demoVessel.id, kind: 'lifting', inspection_year: 2026,
  issued_on: '2026-09-21', expires_on: '2027-09-21', published_at: '2026-09-21T12:00:00Z',
  inspector_name: 'Test', status: 'published', vessel_snapshot: demoVessel, revision: 1,
  certificate_id: 10, storage_path: 'test.pdf', notes: '',
};
const previous = { ...current, id: 2, issued_on: '2026-01-22', expires_on: '2027-01-22', published_at: '2026-12-01T12:00:00Z' };
const old = { ...current, id: 1, inspection_year: 2025, issued_on: '2025-01-22', expires_on: '2026-01-22', published_at: '2025-01-22T13:00:00Z' };
const draft: LiftingInspection = { ...current, id: 301, status: 'draft', issued_on: '2026-12-01', expires_on: '2027-12-01', published_at: null, certificate_id: null, storage_path: null };

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function showReports(inspections: LiftingInspection[]) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 16, 12));
  vi.spyOn(queries, 'fetchLiftingRegister').mockResolvedValue({ inspections, items: [] });
  const user = userEvent.setup();
  render(<MemoryRouter><LiftingPage client={createLiftingPreviewClient()} roles={['admin']} section={inspections[0].kind} /></MemoryRouter>);
  await user.click(screen.getByRole('button', { name: 'Rapports de contrôle' }));
  await screen.findByLabelText('Année');
  return user;
}

describe('lifting report history', () => {
  it('breaks equal issue dates by publication instant and then id, independently per company, vessel and kind', () => {
    const reports: LiftingInspection[] = [
      { ...current, id: 6, published_at: '2026-09-21T12:00:00.123001Z' },
      { ...current, id: 4, published_at: '2026-09-21T12:00:00.123002Z' },
      { ...current, id: 3, published_at: '2026-09-21T14:00:00.123002+02:00' },
      { ...current, id: 2, kind: 'towing' },
      { ...current, id: 1, vessel_id: 72 },
      { ...current, id: 9, company_id: 2 },
    ];
    const rows = liftingReportHistory(reports, '2026-12-16');
    expect(rows.filter((row) => row.status === 'valid').map((row) => row.report.id).sort()).toEqual([1, 2, 4, 9]);
    expect(rows.filter((row) => row.status === 'archived').map((row) => row.report.id)).toEqual([3, 6]);
  });

  it('keeps the most recent publication valid through its expiry date and ignores newer drafts', () => {
    for (const [day, expected] of [['2027-07-22', 'valid'], ['2027-07-23', 'soon'], ['2027-09-21', 'soon'], ['2027-09-22', 'expired']]) {
      const rows = liftingReportHistory([draft, previous, current], day);
      expect(rows.map((row) => row.status)).toEqual([expected, 'draft', 'archived']);
    }
  });

  it('shows LEV-281 first and never revives older reports or expiry alerts when filtering and opening an archive', async () => {
    const user = await showReports([draft, old, previous, current]);
    const [latest, pending, nearingExpiry, expired] = screen.getAllByRole('article');
    expect(latest).toHaveAccessibleName('Registre des Accessoires de Levage · 2026 · LEV-281');
    expect(latest).toHaveTextContent('Dernier rapport publié');
    expect(latest).toHaveTextContent('Valide');
    expect(pending).toHaveTextContent('Brouillon');
    expect(nearingExpiry).toHaveTextContent('Archivé');
    expect(expired).toHaveTextContent('Archivé');
    expect(screen.queryByText(/Échéance proche|Échu/)).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Année'), '2025');
    const archive = screen.getByRole('article');
    expect(archive).toHaveAttribute('data-report-status', 'archived');
    expect(screen.queryByText('Dernier rapport publié')).not.toBeInTheDocument();
    expect(within(archive).getByRole('button', { name: /Télécharger le rapport LEV-1/ })).toBeEnabled();
    await user.click(within(archive).getByRole('button', { name: 'Consulter' }));
    await screen.findByRole('heading', { name: 'Contrôle annuel 2025 · LEV-1' });
    expect(screen.getByText('Archivé')).toBeVisible();
    expect(screen.queryByText(/Échu|Échéance proche|Voir dans Certificats flotte/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger le PDF' })).toBeEnabled();
  });

  it('distinguishes a current expired report from an overdue draft, including in the detail view', async () => {
    const user = await showReports([old, { ...draft, issued_on: '2026-01-01', expires_on: '2026-12-15' }]);
    const [latest, pending] = screen.getAllByRole('article');
    expect(latest).toHaveAttribute('data-report-status', 'expired');
    expect(latest).toHaveTextContent('Échu');
    expect(latest).toHaveTextContent('Dernier rapport publié');
    expect(pending).toHaveAttribute('data-report-status', 'draft');
    expect(pending).not.toHaveTextContent(/Échu|Échéance proche/);
    await user.click(within(pending).getByRole('button', { name: 'Reprendre' }));
    await screen.findByRole('heading', { name: /LEV-301/ });
    expect(screen.getByText('Brouillon')).toBeVisible();
    expect(screen.queryByText(/Échu|Échéance proche|Dernier rapport publié/)).not.toBeInTheDocument();
  });

  it.each(['lifting', 'towing'] as const)('archives a backdated %s report immediately when published after a more recent visit', async (kind) => {
    const client = createLiftingPreviewClient();
    const id = await queries.startLiftingInspection(client, demoVessel.id, kind, previous.issued_on, previous.expires_on);
    const [entry] = await queries.fetchInspectionEntries(client, id);
    vi.spyOn(queries, 'fetchInspectionEntries').mockResolvedValue([{ ...entry, inspection_id: previous.id, condition: 'good' }]);
    vi.spyOn(queries, 'loadLiftingStamp').mockResolvedValue(new Uint8Array());
    vi.spyOn(pdf, 'buildLiftingPdf').mockResolvedValue({ blob: new Blob(), filename: 'test.pdf' });
    vi.spyOn(queries, 'publishLiftingInspection').mockResolvedValue(10);
    const user = await showReports([{ ...current, kind }, { ...draft, kind, id: previous.id, issued_on: previous.issued_on, expires_on: previous.expires_on }]);
    await user.click(screen.getByRole('button', { name: 'Reprendre' }));
    await user.click(await screen.findByRole('button', { name: 'Finaliser et classer le rapport' }));
    expect(screen.getByRole('dialog')).toHaveTextContent(kind === 'towing' ? '08.5 - Remorques' : '08.3 - Accessoires de levage');
    vi.mocked(queries.fetchLiftingRegister).mockResolvedValue({ inspections: [{ ...previous, kind }, { ...current, kind }], items: [] });
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Finaliser le rapport' }));
    expect(await screen.findByText(/Rapport finalisé et archivé/)).toBeVisible();
    expect(screen.getByText('Archivé')).toBeVisible();
    expect(screen.queryByText(/Dernier rapport publié|Échéance proche|Voir dans Certificats flotte/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rapports' }));
    const [latest, archived] = await screen.findAllByRole('article');
    expect(latest).toHaveTextContent('Dernier rapport publié');
    expect(latest).toHaveTextContent('LEV-281');
    expect(archived).toHaveAttribute('data-report-status', 'archived');
    expect(archived).toHaveTextContent('Archivé');
  });

  it('shows only towing reports and keeps a superseded visit archived across year filters and detail views', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 12));
    const user = userEvent.setup();
    const client = createLiftingPreviewClient({ fleet: true });
    render(<MemoryRouter><LiftingPage client={client} roles={['admin']} section="towing" /></MemoryRouter>);
    await screen.findByText('REMORQUE TEXTILE — 200 M');
    expect(screen.getByRole('button', { name: 'SUROIT' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Rapports de contrôle' }));

    const rows = screen.getAllByRole('article');
    expect(rows).toHaveLength(2);
    const [latest, previousVisit] = rows;
    expect(latest).toHaveAccessibleName(/^Remorques · 2026 · LEV-\d+$/);
    expect(latest).toHaveAttribute('data-report-status', 'valid');
    expect(latest).toHaveTextContent('Dernier rapport publié');
    expect(latest).toHaveTextContent('Valide');
    expect(previousVisit).toHaveAccessibleName(/^Remorques · 2025 · LEV-\d+$/);
    expect(previousVisit).toHaveAttribute('data-report-status', 'archived');
    expect(previousVisit).toHaveTextContent('Archivé');
    expect(previousVisit).not.toHaveTextContent(/Échu|Dernier rapport publié/);

    await user.click(within(latest).getByRole('button', { name: 'Consulter' }));
    await screen.findByText('SUROIT · 29/11/2026');
    expect(screen.getByText('Dernier rapport publié')).toBeVisible();
    expect(screen.getByText('REMORQUE TEXTILE — 200 M')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Rapports' }));
    await user.selectOptions(await screen.findByLabelText('Année'), '2025');
    const archive = screen.getByRole('article');
    expect(archive).toHaveAttribute('data-report-status', 'archived');
    expect(archive).not.toHaveTextContent(/Échu|Dernier rapport publié/);
    await user.click(within(archive).getByRole('button', { name: 'Consulter' }));
    await screen.findByText('SUROIT · 29/11/2025');
    expect(screen.getByText('Archivé')).toBeVisible();
    expect(screen.getByText('REMORQUE TEXTILE — 200 M')).toBeVisible();
    expect(screen.queryByText(/Échu|Dernier rapport publié|Voir dans Certificats flotte/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger le PDF' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Rapports' }));
    expect(await screen.findByLabelText('Année')).toHaveValue('2025');
    expect(screen.getByRole('article')).toHaveTextContent('Archivé');
  });

  it('marks a towing report nearing expiry as still valid in both views', async () => {
    const user = await showReports([{ ...previous, kind: 'towing' }]);
    const row = screen.getByRole('article', { name: 'Remorques · 2026 · LEV-2' });
    expect(row).toHaveAttribute('data-report-status', 'soon');
    expect(row).toHaveTextContent('Valide');
    expect(row).toHaveTextContent('Échéance proche le 22/01/2027');
    await user.click(within(row).getByRole('button', { name: 'Consulter' }));
    await screen.findByRole('heading', { name: /LEV-2/ });
    expect(screen.getByText('Valide')).toBeVisible();
    expect(screen.getByText('Dernier rapport publié')).toBeVisible();
    expect(screen.getByText('Échéance proche le 22/01/2027')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Voir dans Certificats flotte' })).toBeVisible();
  });
});
