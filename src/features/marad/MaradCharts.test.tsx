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

  it('shows January to December, navigates the years dated for each source and keeps monthly totals', async () => {
    const user = userEvent.setup();
    render(<MaradCharts checkedAt={checkedAt} scopeLabel="Flotte" jobsAvailable partsAvailable stock={stock}
      coverage={{ jobs: 1, parts: 2, expected: 2 }}
      jobs={[
        { dueDate: '2026-12-31T23:30:00Z', status: 'Overdue', critical: true },
        { dueDate: '2027-01-03', status: 'OnSchedule' },
        { dueDate: '2025-11-12', status: 'Overdue', critical: false },
        { dueDate: null },
      ]}
      parts={[{ expiryDate: '2027-03-03' }, { expiryDate: null }]}
    />);

    const timeline = screen.getByRole('region', { name: 'Frise des échéances et expirations' });
    expect(timeline).toHaveAttribute('data-marad-timeline-export');
    expect(timeline).toHaveTextContent(/Flotte · 2026 · Dernier relevé le 7 déc\. 2026/);
    expect(timeline).toHaveTextContent('1 / 2 navires relevés');
    const year = screen.getByRole('combobox', { name: 'Année de la frise' });
    expect(year).toHaveValue('2026');
    expect(within(year).getAllByRole('option').map((option) => option.textContent)).toEqual(['2025', '2026', '2027']);
    let chart = screen.getByRole('list', { name: 'Tâches par mois d’échéance' });
    const months = within(chart).getAllByRole('listitem');
    expect(months).toHaveLength(12);
    expect(months[0]).toHaveAccessibleName(/^janvier 2026\. Total 0/);
    expect(months[11]).toHaveAccessibleName(/^décembre 2026\. Total 0/);
    expect(months[11]).toHaveAttribute('aria-current', 'date');
    expect(screen.getByText('Aucune date dans cette période.')).toBeVisible();
    expect(screen.getByText('1 fiche sans date renseignée.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Année suivante' }));
    expect(year).toHaveValue('2027');
    expect(screen.getByRole('button', { name: 'Année suivante' })).toBeDisabled();
    chart = screen.getByRole('list', { name: 'Tâches par mois d’échéance' });
    const january = within(chart).getByRole('listitem', { name: 'janvier 2027. Total 2. Autres tâches 1, En retard 0, Critiques en retard 1' });
    expect(january).toBeVisible();
    expect(january.querySelector('strong')).toHaveTextContent('2');
    expect(january.querySelector('[data-chart-tone="primary"]')?.parentElement).toHaveTextContent('1');
    expect(january.querySelector('[data-chart-tone="danger"]')?.parentElement).toHaveTextContent('1');

    await user.selectOptions(year, '2025');
    chart = screen.getByRole('list', { name: 'Tâches par mois d’échéance' });
    expect(within(chart).getByRole('listitem', { name: 'novembre 2025. Total 1. Autres tâches 0, En retard 1, Critiques en retard 0' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Année précédente' })).toBeDisabled();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Données du graphique' }), 'parts');
    expect(year).toHaveValue('2026');
    expect(within(year).getAllByRole('option').map((option) => option.textContent)).toEqual(['2026', '2027']);
    expect(timeline).not.toHaveTextContent('navires relevés');
    await user.click(screen.getByRole('button', { name: 'Année suivante' }));
    chart = screen.getByRole('list', { name: 'Pièces par mois d’expiration' });
    const march = within(chart).getByRole('listitem', { name: 'mars 2027. Pièces avec expiration 1' });
    expect(march).toBeVisible();
    expect(march.querySelector('strong')).toBeNull();
    expect(march.querySelector('[data-chart-tone="primary"]')?.parentElement).toHaveTextContent('1');
    const distribution = screen.getByRole('region', { name: 'Répartition du stock' });
    expect(within(distribution).getByText('Sous le minimum hors ruptures').parentElement).toHaveTextContent('1');
  });

  it('anchors the default year and current month to the Paris reading date', () => {
    render(<MaradCharts checkedAt={Date.parse('2026-12-31T23:30:00Z')} scopeLabel="Goury" jobsAvailable partsAvailable stock={stock}
      jobs={[{ dueDate: '2026-12-31' }, { dueDate: '2027-01-01' }]} parts={[]} />);
    expect(screen.getByRole('combobox', { name: 'Année de la frise' })).toHaveValue('2027');
    expect(screen.getByRole('listitem', { name: /^janvier 2027\. Total 1/ })).toHaveAttribute('aria-current', 'date');
  });

  it('keeps unavailable data distinct from a successful read without expiry dates', async () => {
    const user = userEvent.setup();
    render(<MaradCharts checkedAt={checkedAt} scopeLabel="Goury" jobsAvailable={false} partsAvailable stock={stock}
      jobs={[]} parts={[{ expiryDate: null }]} />);
    expect(screen.getByText('Aucune date renseignée dans les fiches de ce relevé.')).toBeVisible();
    expect(within(screen.getByRole('list', { name: 'Pièces par mois d’expiration' })).getAllByRole('listitem')).toHaveLength(12);
    expect(screen.getByRole('button', { name: 'Exporter le graphique en PNG' })).toBeEnabled();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Données du graphique' }), 'jobs');
    expect(screen.getByText('Relevé indisponible pour cette source.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Exporter le graphique en PNG' })).toBeDisabled();
    expect(screen.queryByRole('list', { name: 'Tâches par mois d’échéance' })).toBeNull();
  });
});
