import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { defaultKpiMaturity, maturitySummary } from './kpiMaturity';
import { defaultKpiOrganization } from './kpiOrganization';
import { KpiProcessCards } from './KpiProcessCards';
import { KpiMaturityGauge } from './KpiMaturityGauge';

describe('Jauge de maturité des processus', () => {
  it('mesure uniquement le niveau en cours et conserve le pourcentage du dernier niveau terminé', () => {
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
    expect(cards[1]).toHaveAccessibleName(/Maturité Niveau 1 · 0 % · 0 sur 1/);
    expect(cards[3]).toHaveAccessibleName(/Maturité Confirmé · 100 % · 1 sur 1/);
    expect(cards.map((card) => card.querySelector('svg g path')?.getAttribute('transform')))
      .toEqual([undefined, 'rotate(-120)', 'rotate(-40)', 'rotate(40)', 'rotate(120)']);
  });

  it.each([
    { done: 3, total: 5, label: '60 %', angle: -72 },
    { done: 10, total: 17, label: '58,8 %', angle: -72.941176 },
  ])('interpole le secteur du niveau 1 à $label pour $done/$total, sans inclure les autres niveaux', ({ done, total, label, angle }) => {
    const config = defaultKpiMaturity();
    for (let i = 0; i < total; i++) {
      config.tasks.push({ id: String(i), processId: 'p', section: '', category: '', task: 'Contrôle', pilot: '',
        goals: ['level1', 'level2'], done: i < done ? ['level1'] : ['level2'] });
    }
    const { container } = render(<KpiMaturityGauge maturity={maturitySummary(config, 'p')} />);
    expect(screen.getByText('Niveau 1')).toBeVisible();
    expect(screen.getByText(label)).toBeVisible();
    expect(screen.getByText(`(${done}/${total})`)).toBeVisible();
    const transform = container.querySelector('g path')?.getAttribute('transform');
    expect(Number(transform?.match(/rotate\((.+)\)/)?.[1])).toBeCloseTo(angle, 5);
  });

  it('avance au milieu du deuxième secteur si un objectif sur deux du niveau 2 est réalisé', () => {
    const config = defaultKpiMaturity();
    const first = { id: 'a', processId: 'p', section: '', category: '', task: 'Contrôle', pilot: '',
      goals: ['level1', 'level2'], done: ['level1', 'level2'] };
    config.tasks.push(first, { ...first, id: 'b', done: ['level1'] });
    const { container } = render(<KpiMaturityGauge maturity={maturitySummary(config, 'p')} />);
    expect(screen.getByText('Niveau 2')).toBeVisible();
    expect(screen.getByText('50 %')).toBeVisible();
    expect(screen.getByText('(1/2)')).toBeVisible();
    expect(container.querySelector('g path')).toHaveAttribute('transform', 'rotate(0)');
  });

  it('conserve trois secteurs sur une échelle personnalisée et ne simule pas de mesure en cas d’indisponibilité', () => {
    const { container, rerender } = render(<KpiMaturityGauge />);
    expect(screen.getByText('Indisponible')).toBeVisible();
    expect(container.querySelector('g')).toBeNull();
    for (const levelCount of [1, 5]) {
      const current = { label: 'Acquis', level: levelCount, done: 1, total: 1, percent: 100 };
      rerender(<KpiMaturityGauge maturity={{ ...current, levelCount, current }} />);
      expect(container.querySelectorAll('svg > path')).toHaveLength(3);
      expect(container.querySelector('g path')).toHaveAttribute('transform', 'rotate(120)');
    }
  });
});
