import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob, renderElementPng } from '../../lib/elementPng';
import type { MaradSnapshot } from './maradData';
import { MaradHistoryPngExportButton, MaradPngExportButton, MaradTimelinePngExportButton } from './MaradPngExportButton';

vi.mock('../../lib/elementPng', () => ({ downloadBlob: vi.fn(), renderElementPng: vi.fn() }));

const snapshot: MaradSnapshot = {
  status: 'ready', vesselId: 11, checkedAt: '2026-12-07T23:15:00Z',
  jobs: { status: 'ready', summary: { total: 3, overdue: 2, criticalOverdue: 1, aboutToExpire: 0, onSchedule: 1, noInterval: 0 } },
  parts: { status: 'unavailable' },
};

describe('MARAD PNG export', () => {
  beforeEach(() => vi.resetAllMocks());

  it('exports the current summary, including its visible partial coverage, with the local reading date', async () => {
    const image = new Blob(['image'], { type: 'image/png' });
    vi.mocked(renderElementPng).mockResolvedValue(image);
    render(<section data-marad-kpi-summary aria-label="Synthèse">
      <p>Stock indisponible</p>
      <MaradPngExportButton scopeLabel="L’Île de France" readings={[snapshot]} expectedVesselCount={1} />
    </section>);
    await userEvent.click(screen.getByRole('button', { name: 'Exporter les indicateurs en PNG' }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(image, 'marad-indicateurs-l-ile-de-france-2026-12-08.png'));
    expect(renderElementPng).toHaveBeenCalledWith(screen.getByRole('region', { name: 'Synthèse' }));
  });

  it('disables empty exports and allows retrying after an export error', async () => {
    vi.mocked(renderElementPng).mockRejectedValueOnce(new Error('renderer unavailable'));
    const { rerender } = render(<section data-marad-kpi-summary>
      <MaradPngExportButton scopeLabel="Flotte" readings={[]} expectedVesselCount={4} />
    </section>);
    const button = screen.getByRole('button', { name: 'Exporter les indicateurs en PNG' });
    expect(button).toBeDisabled();
    rerender(<section data-marad-kpi-summary>
      <MaradPngExportButton scopeLabel="Flotte" readings={[snapshot]} expectedVesselCount={4} />
    </section>);
    await userEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Export PNG impossible');
    expect(button).toBeEnabled();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('exports only the chosen timeline with its source, scope and year in the filename', async () => {
    const image = new Blob(['image'], { type: 'image/png' });
    vi.mocked(renderElementPng).mockResolvedValue(image);
    render(<section data-marad-kpi-summary aria-label="Synthèse">
      <p>Répartition du stock</p>
      <section data-marad-timeline-export aria-label="Frise annuelle">
        <MaradTimelinePngExportButton scopeLabel="L’Île de France" source="parts" year={2027} disabled={false} />
      </section>
    </section>);
    await userEvent.click(screen.getByRole('button', { name: 'Exporter le graphique en PNG' }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(image, 'marad-frise-expirations-l-ile-de-france-2027.png'));
    expect(renderElementPng).toHaveBeenCalledWith(screen.getByRole('region', { name: 'Frise annuelle' }));
  });

  it('exports the historical comparison panel independently of the due-date timeline', async () => {
    const image = new Blob(['image'], { type: 'image/png' });
    vi.mocked(renderElementPng).mockResolvedValue(image);
    render(<section data-marad-history-export aria-label="Évolution mensuelle">
      <MaradHistoryPngExportButton scopeLabel="Flotte" metric="score" year={2026} disabled={false} />
    </section>);
    await userEvent.click(screen.getByRole('button', { name: 'Exporter l’évolution en PNG' }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(image, 'marad-evolution-score-flotte-2026.png'));
    expect(renderElementPng).toHaveBeenCalledWith(screen.getByRole('region', { name: 'Évolution mensuelle' }));
  });
});
