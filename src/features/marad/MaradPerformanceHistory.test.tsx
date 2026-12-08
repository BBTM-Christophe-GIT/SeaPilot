import type { SupabaseClient } from '@supabase/supabase-js';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MaradSnapshot } from './maradData';
import { MaradPerformanceHistory } from './MaradPerformanceHistory';
import { fetchMaradHistory, type MaradHistoryMonth, type MaradHistoryResult } from './maradQueries';

vi.mock('./maradQueries', () => ({ fetchMaradHistory: vi.fn() }));
const client = {} as SupabaseClient;

function snapshot(vesselId: number, onSchedule: number, total: number, stockCompliant: number, checkedAt: string): MaradSnapshot {
  return {
    vesselId, checkedAt, status: 'ready',
    jobs: { status: 'ready', summary: { total, onSchedule, overdue: total - onSchedule, criticalOverdue: 0, aboutToExpire: 0, noInterval: 0 } },
    parts: { status: 'ready', summary: { total: 5, stockKnown: 5, stockCompliant, outOfStock: 5 - stockCompliant, belowMinimum: 5 - stockCompliant, criticalShortages: 0 } },
  };
}

function batch(month: number, snapshots: MaradSnapshot[]): MaradHistoryMonth {
  return { month, observedOn: snapshots[0].checkedAt.slice(0, 10), expectedVesselCount: 2, snapshots };
}

afterEach(() => {
  vi.mocked(fetchMaradHistory).mockReset();
  vi.useRealTimers();
});

describe('MARAD monthly maintenance history', () => {
  it('applies fleet counters and 75/25 weights, shows an adjacent-month change and preserves gaps and partial coverage', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'));
    const november = '2026-11-30T12:00:00Z';
    const december = '2026-12-07T12:00:00Z';
    vi.mocked(fetchMaradHistory).mockResolvedValue({
      status: 'ready', year: 2026,
      months: [
        batch(10, [snapshot(1, 10, 10, 5, '2026-10-28T12:00:00Z')]),
        batch(11, [snapshot(1, 8, 10, 3, november), snapshot(2, 12, 30, 3, november)]),
        batch(12, [snapshot(1, 9, 10, 5, december), snapshot(2, 23, 30, 3, december)]),
      ],
    });
    render(<MaradPerformanceHistory client={client} scopeLabel="Flotte" vesselId={null} />);
    const chart = within(await screen.findByRole('group', { name: 'Courbes des scores mensuels' }));
    expect(chart.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Score global de maintenance', 'Ponctualité des tâches', 'Conformité du stock',
    ]);
    await userEvent.click(screen.getByText('Valeurs par mois'));
    const monthly = within(screen.getByRole('table', { name: 'Résultats de janvier à décembre' }));
    expect(monthly.getAllByRole('rowheader')).toHaveLength(12);
    expect(monthly.getByRole('row', { name: /janvier 2026 ·?\s*— — — Aucun relevé/ })).toBeVisible();
    expect(monthly.getByRole('row', { name: /octobre 2026 — — — .*1 \/ 2 navires relevés/ })).toBeVisible();
    expect(monthly.getByRole('row', { name: /novembre 2026 52,5 % 50 % 60 % .*2 \/ 2 navires relevés/ })).toBeVisible();
    expect(monthly.getByRole('rowheader', { name: 'décembre 2026 · En cours' })).toHaveAttribute('aria-current', 'date');
    expect(monthly.getByRole('row', { name: /décembre 2026 · En cours 80 % 80 % 80 %/ })).toBeVisible();
    expect(screen.getByText('Écart sur un mois').nextElementSibling).toHaveTextContent('+27,5 pts');
    expect(screen.getByText('Dernier mois relevé').nextElementSibling).toHaveTextContent(/7 déc\. 2026 · 2 \/ 2 navires relevés/);

    const metric = screen.getByRole('combobox', { name: 'Indicateur suivi' });
    await userEvent.selectOptions(metric, 'jobsScore');
    expect(chart.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Ponctualité des tâches']);
    await userEvent.selectOptions(metric, 'outOfStock');
    expect(screen.queryByRole('group', { name: 'Courbes des scores mensuels' })).toBeNull();
    expect(screen.getByText('Écart sur un mois').nextElementSibling).toHaveTextContent(/[−-]2/);
    expect(screen.getByRole('button', { name: 'Exporter l’évolution en PNG' })).toBeEnabled();
    expect(fetchMaradHistory).toHaveBeenCalledOnce();
  });

  it('selects a past year and avoids comparing the latest observation across an unrecorded month', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-01T10:00:00Z'));
    vi.mocked(fetchMaradHistory).mockImplementation(async (_client, year) => ({
      status: 'ready', year, months: year !== 2026 ? [] : [
        batch(10, [snapshot(1, 10, 10, 5, '2026-10-20T12:00:00Z'), snapshot(2, 10, 10, 5, '2026-10-20T12:00:00Z')]),
        batch(12, [snapshot(1, 10, 10, 5, '2026-12-30T12:00:00Z'), snapshot(2, 10, 10, 5, '2026-12-30T12:00:00Z')]),
      ],
    }));
    render(<MaradPerformanceHistory client={client} scopeLabel="Flotte" vesselId={null} />);
    expect(await screen.findByText('Aucun relevé enregistré pour ce périmètre et cette année.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Exporter l’évolution en PNG' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Année de l’historique' }), '2026');
    expect(await screen.findByText('Aucun relevé en novembre 2026')).toBeVisible();
    expect(screen.getByText('Écart sur un mois').nextElementSibling).toHaveTextContent('—');
    expect(fetchMaradHistory).toHaveBeenLastCalledWith(client, 2026, null, expect.any(AbortSignal));
  });

  it('renders January while loading the previous December for the same vessel, without plotting that December', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-03T10:00:00Z'));
    let resolveDecember!: (result: MaradHistoryResult) => void;
    const december = new Promise<MaradHistoryResult>((resolve) => { resolveDecember = resolve; });
    vi.mocked(fetchMaradHistory).mockImplementation(async (_client, year) => year === 2026 ? december : {
      status: 'ready', year,
      months: [{ ...batch(1, [snapshot(1, 10, 10, 5, '2027-01-02T09:00:00Z')]), expectedVesselCount: 1 }],
    });
    render(<MaradPerformanceHistory client={client} scopeLabel="Goury" vesselId={1} />);
    await userEvent.click(await screen.findByText('Valeurs par mois'));
    const monthly = within(screen.getByRole('table', { name: 'Résultats de janvier à décembre' }));
    expect(monthly.getByRole('row', { name: /janvier 2027 · En cours 100 %/ })).toBeVisible();
    expect(screen.getByText('Chargement du relevé de décembre…')).toBeVisible();
    expect(screen.getByText('Écart sur un mois').nextElementSibling).toHaveTextContent('—');
    expect(screen.getByRole('button', { name: 'Exporter l’évolution en PNG' })).toBeDisabled();
    await waitFor(() => expect(fetchMaradHistory).toHaveBeenLastCalledWith(client, 2026, 1, expect.any(AbortSignal)));

    resolveDecember({
      status: 'ready', year: 2026,
      months: [{ ...batch(12, [snapshot(1, 8, 10, 4, '2026-12-30T09:00:00Z')]), expectedVesselCount: 1 }],
    });
    expect(await screen.findByText('+20 pts')).toBeVisible();
    expect(screen.getByText('Mois précédent').nextElementSibling).toHaveTextContent('80 %');
    expect(screen.getByRole('button', { name: 'Exporter l’évolution en PNG' })).toBeEnabled();
    expect(monthly.queryByRole('rowheader', { name: /décembre 2026/ })).toBeNull();
    expect(monthly.getByRole('row', { name: /décembre 2027 — — — Aucun relevé/ })).toBeVisible();
  });

  it('leaves the change unscored when the authorized fleet differs between December and January', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-03T10:00:00Z'));
    vi.mocked(fetchMaradHistory).mockImplementation(async (_client, year) => ({
      status: 'ready', year,
      months: [year === 2027
        ? batch(1, [snapshot(1, 10, 10, 5, '2027-01-02T09:00:00Z'), snapshot(3, 10, 10, 5, '2027-01-02T09:00:00Z')])
        : batch(12, [snapshot(1, 8, 10, 4, '2026-12-30T09:00:00Z'), snapshot(2, 8, 10, 4, '2026-12-30T09:00:00Z')])],
    }));
    render(<MaradPerformanceHistory client={client} scopeLabel="Flotte" vesselId={null} />);
    expect(await screen.findByText('Périmètre différent entre les deux mois.')).toBeVisible();
    expect(screen.getByText('Mois précédent').nextElementSibling).toHaveTextContent('80 %');
    expect(screen.getByText('Écart sur un mois').nextElementSibling).toHaveTextContent('—');
  });
});
