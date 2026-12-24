import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { defaultKpiMaturity, maturitySummary } from './kpiMaturity';
import { defaultKpiOrganization } from './kpiOrganization';
import { KpiProcessCards } from './KpiProcessCards';
import { KpiMaturityGauge } from './KpiMaturityGauge';

describe('Jauge de maturité des processus', () => {
  it('place l’aiguille selon le niveau validé, indépendamment du score ou du nombre de cases cochées', () => {
    const config = defaultKpiMaturity();
    config.levels[1].label = 'Confirmé';
    const processes = [[], ['level3'], ['level1'], ['level2'], ['level3']].map((done, i) => {
      const id = 'p' + i;
      const goals = i === 1 ? ['level1', 'level3'] : done;
      config.tasks.push({ id, processId: id, section: '', category: '', task: 'Contrôle', pilot: '', goals, done });
      return { id, label: 'Processus ' + i, score: 100, scoreLabel: '1 cible mesurée', objectives: [], indicators: [],
        maturity: maturitySummary(config, id) };
    });
    render(<MemoryRouter><KpiProcessCards client={{} as never} organization={defaultKpiOrganization()}
      currentYear={2026} onSaved={() => {}} report={{ year: 2026, asOf: '', scope: '', warnings: [], processes }} /></MemoryRouter>);
    const cards = screen.getAllByRole('button', { name: /^Processus \d · 100 %/ });
    expect(cards).toHaveLength(5);
    for (const card of cards) expect(card.querySelectorAll('.kpi-process-maturity svg > path')).toHaveLength(3);
    expect(cards[0]).toHaveAccessibleName(/Maturité Non évalué/);
    expect(cards[1]).toHaveAccessibleName(/Maturité Niveau non atteint · 1\/2 réalisés/);
    expect(cards[3]).toHaveAccessibleName(/Maturité Confirmé · 1\/1 réalisés/);
    expect(cards.map((card) => card.querySelector('svg g path')?.getAttribute('transform')))
      .toEqual([undefined, 'rotate(-120)', 'rotate(-80)', 'rotate(0)', 'rotate(80)']);
  });

  it('conserve trois secteurs sur une échelle personnalisée et ne simule pas de mesure en cas d’indisponibilité', () => {
    const { container, rerender } = render(<KpiMaturityGauge />);
    expect(screen.getByText('Indisponible')).toBeVisible();
    expect(container.querySelector('g')).toBeNull();
    for (const levelCount of [1, 5]) {
      rerender(<KpiMaturityGauge maturity={{ level: levelCount, levelCount, done: 1, total: 1, label: 'Acquis' }} />);
      expect(container.querySelectorAll('svg > path')).toHaveLength(3);
      expect(container.querySelector('g path')).toHaveAttribute('transform', 'rotate(80)');
    }
  });
});
