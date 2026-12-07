import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { MaradCharts } from './MaradCharts';
import { maradMonthIndex } from './maradMonthly';

const checkedAt = Date.parse('2026-12-07T10:00:00Z');
const stock = { total: 5, stockKnown: 4, stockCompliant: 2, outOfStock: 1, belowMinimum: 2, criticalShortages: 1 };

describe('MARAD charts', () => {
  it('uses the Paris month for offset timestamps and leaves invalid dates unbucketed', () => {
    expect(maradMonthIndex('2026-12-31T23:30:00Z')).toBe(maradMonthIndex('2027-01-01'));
    expect(maradMonthIndex('2026-12-31T23:30:00')).toBe(maradMonthIndex('2026-12-31'));
    expect(maradMonthIndex('2026-02-31T00:00:00Z')).toBeNull();
    expect(maradMonthIndex(null)).toBeNull();
  });

  it('shows dated current jobs and references by month and switches the period without making up points', async () => {
    const user = userEvent.setup();
    render(<MaradCharts checkedAt={checkedAt} jobsAvailable partsAvailable stock={stock}
      jobs={[
        { dueDate: '2026-12-31T23:30:00Z', status: 'Overdue', critical: true },
        { dueDate: '2027-01-03', status: 'OnSchedule' },
        { dueDate: '2025-11-12', status: 'Overdue', critical: false },
        { dueDate: null },
      ]}
      parts={[{ expiryDate: '2027-03-03' }, { expiryDate: null }]}
    />);

    let chart = screen.getByRole('list', { name: 'Tâches par mois d’échéance' });
    expect(within(chart).getByRole('listitem', { name: 'janvier 2027. Autres tâches 1, En retard 0, Critiques en retard 1' })).toBeVisible();
    expect(screen.getByText('1 fiche sans date renseignée.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Douze mois précédents' }));
    chart = screen.getByRole('list', { name: 'Tâches par mois d’échéance' });
    expect(within(chart).getByRole('listitem', { name: 'novembre 2025. Autres tâches 0, En retard 1, Critiques en retard 0' })).toBeVisible();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Données du graphique' }), 'parts');
    chart = screen.getByRole('list', { name: 'Pièces par mois d’expiration' });
    expect(within(chart).getByRole('listitem', { name: 'mars 2027. Pièces avec expiration 1' })).toBeVisible();
    const distribution = screen.getByRole('region', { name: 'Répartition du stock' });
    expect(within(distribution).getByText('Sous le minimum hors ruptures').parentElement).toHaveTextContent('1');
  });

  it('keeps unavailable data distinct from a successful read without expiry dates', async () => {
    const user = userEvent.setup();
    render(<MaradCharts checkedAt={checkedAt} jobsAvailable={false} partsAvailable stock={stock}
      jobs={[]} parts={[{ expiryDate: null }]} />);
    expect(screen.getByText('Aucune date renseignée dans les fiches de ce relevé.')).toBeVisible();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Données du graphique' }), 'jobs');
    expect(screen.getByText('Relevé indisponible pour cette source.')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Tâches par mois d’échéance' })).toBeNull();
  });
});
