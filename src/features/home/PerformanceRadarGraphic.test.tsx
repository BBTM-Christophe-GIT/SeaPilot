import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PerformanceRadarGraphic, type RadarAxis } from './PerformanceRadarGraphic';

const axes: RadarAxis[] = [
  { key: 'medical', label: 'Conformité médicale', shortLabel: 'Médical', score: 100 },
  { key: 'certificates', label: 'Brevets et certificats', shortLabel: 'Certificats', score: 75 },
  { key: 'planning', label: 'Réservations de formation et de visites médicales', shortLabel: 'Planification', score: 50 },
  { key: 'interviews', label: 'Entretiens accessibles', shortLabel: 'Entretiens', score: 25 },
];

type Point = [number, number];
type Segment = [Point, Point];

function crosses([a, b]: Segment, [c, d]: Segment) {
  const turn = ([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

describe('generic performance radar graphic', () => {
  it.each([260, 560])('arranges twelve labels and their leaders around the chart at %d px', (width) => {
    const measure = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    try {
      const dense = Array.from({ length: 12 }, (_, index) => ({
        key: `axis-${index}`, label: index === 2 ? 'Centre technique des unités et équipements de remorquage' : `Critère ${index + 1}`,
        score: index % 4 === 1 ? null : index * 8,
      }));
      const { container } = render(<PerformanceRadarGraphic axes={dense} onSelect={vi.fn()} />);
      const [, , canvasWidth, height] = screen.getByRole('img').getAttribute('viewBox')!.split(' ').map(Number);
      expect(canvasWidth).toBe(width);
      const labels = screen.getAllByRole('button', { name: /Détailler/ }).map((label) => {
        const { left, top, width: labelWidth, height: labelHeight } = label.style;
        const w = parseFloat(labelWidth) * canvasWidth / 100;
        const h = parseFloat(labelHeight) * height / 100;
        const x = parseFloat(left) * canvasWidth / 100;
        const y = parseFloat(top) * height / 100;
        return { x, y, left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
      });
      expect(labels).toHaveLength(12);
      expect(labels[0].x).toBeCloseTo(canvasWidth / 2);
      expect(labels[6].x).toBeCloseTo(canvasWidth / 2);
      expect(labels[0].y).toBeLessThan(labels[3].y);
      expect(labels[6].y).toBeGreaterThan(labels[3].y);
      expect(labels[3].left).toBeGreaterThan(canvasWidth / 2);
      expect(labels[9].right).toBeLessThan(canvasWidth / 2);
      expect(screen.getByRole('button', { name: `Détailler ${dense[2].label}` })).toHaveAttribute('title', dense[2].label);

      const leaders = [...container.querySelectorAll('.performance-radar-label-connectors polyline')].map((line) => {
        const [start, turn, end] = line.getAttribute('points')!.split(' ').map((point) => point.split(',').map(Number) as Point);
        return { start, end, segments: [[start, turn], [turn, end]] as Segment[] };
      });
      expect(leaders).toHaveLength(labels.length);
      const spokes = [...container.querySelectorAll('.performance-radar-spoke')];
      for (const [index, a] of labels.entries()) {
        expect(a.left).toBeGreaterThanOrEqual(0);
        expect(a.right).toBeLessThanOrEqual(canvasWidth);
        expect(a.top).toBeGreaterThanOrEqual(0);
        expect(a.bottom).toBeLessThanOrEqual(height);
        const leader = leaders[index];
        expect(leader.start[0]).toBeCloseTo(Number(spokes[index].getAttribute('x2')), 1);
        expect(leader.start[1]).toBeCloseTo(Number(spokes[index].getAttribute('y2')), 1);
        const distances = [Math.abs(a.left - leader.end[0]), Math.abs(a.right - leader.end[0]), Math.abs(a.top - leader.end[1]), Math.abs(a.bottom - leader.end[1])];
        expect(Math.min(...distances)).toBeLessThan(.06);
        for (const [offset, b] of labels.slice(index + 1).entries()) {
          expect(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top).toBe(false);
          const other = leaders[index + offset + 1];
          expect(leader.segments.some((part) => other.segments.some((candidate) => crosses(part, candidate)))).toBe(false);
        }
      }
    } finally {
      measure.mockRestore();
    }
  });

  it('colors titles, displayed scores and points by the measured score including exact thresholds', () => {
    const levels: RadarAxis[] = [
      { key: 'zero', label: 'Mesuré zéro', score: 0 }, { key: 'low', label: 'Faible', score: 39 },
      { key: 'warning', label: 'À renforcer', score: 40 }, { key: 'upper-warning', label: 'Près du seuil', score: 74 },
      { key: 'success', label: 'Sous contrôle', score: 75 }, { key: 'unknown', label: 'Non applicable', score: null },
    ];
    const { container } = render(<PerformanceRadarGraphic axes={levels} onSelect={vi.fn()} />);
    for (const [key, label, tone] of [['zero', 'Mesuré zéro', 'danger'], ['low', 'Faible', 'danger'], ['warning', 'À renforcer', 'warning'],
      ['upper-warning', 'Près du seuil', 'warning'], ['success', 'Sous contrôle', 'success']]) {
      expect(screen.getByRole('button', { name: `Détailler ${label}` })).toHaveClass(`is-${tone}`);
      expect(container.querySelector(`[data-axis-key="${key}"]`)).toHaveClass(`is-${tone}`);
    }
    expect(screen.getByRole('button', { name: 'Détailler Non applicable' })).toHaveClass('is-unknown');
    expect(container.querySelector('[data-axis-key="unknown"]')).toBeNull();
    expect(screen.getByRole('list', { name: 'Couleurs des niveaux de performance' })).toBeVisible();
  });

  it('keeps full long unit names accessible and filters an old cached medical-logbook axis', async () => {
    const user = userEvent.setup();
    const name = 'BUREAUX — ARMEMENT ET CENTRE TECHNIQUE DE CHERBOURG';
    render(<PerformanceRadarGraphic axes={[{ key: 'unit-1', label: name, score: 80 },
      { key: 'medicalLogbook', label: 'REGISTRE MÉDICAL CONFIDENTIEL', score: 0 }]} onSelect={vi.fn()} />);
    expect(screen.getByRole('button', { name: `Détailler ${name}` })).toHaveAttribute('title', name);
    expect(screen.getByRole('img')).toHaveAccessibleName(new RegExp(name));
    expect(screen.queryByText('REGISTRE MÉDICAL CONFIDENTIEL')).toBeNull();
    await user.click(screen.getByText('Consulter les valeurs du graphique'));
    expect(screen.getByRole('row', { name: `${name} 80 %` })).toBeVisible();
  });

  it('draws actual criteria as a polygon, exposes exact text values and supports accessible axis selection', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    const { container } = render(<PerformanceRadarGraphic axes={axes} onSelect={onSelect} selectedKey="medical" title="Détail RH" />);
    expect(screen.getByRole('img')).toHaveAccessibleName(/Détail RH.*Conformité médicale : 100 %/);
    expect(container.querySelector('.performance-radar-area')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Détailler Conformité médicale' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Détailler Réservations de formation et de visites médicales' }));
    expect(onSelect).toHaveBeenCalledWith('planning');
    await user.click(screen.getByText('Consulter les valeurs du graphique'));
    expect(screen.getByRole('table')).toBeVisible();
    expect(screen.getByRole('row', { name: 'Brevets et certificats 75 %' })).toBeVisible();
  });

  it('keeps unknown values as gaps and distinguishes them from a measured zero', () => {
    const { container } = render(<PerformanceRadarGraphic axes={[...axes.slice(0, 2), { ...axes[2], score: null }, { ...axes[3], score: 0 }]} />);
    expect(screen.getByText(/1 valeur non notée/)).toBeVisible();
    expect(container.querySelector('[data-axis-key="planning"]')).toBeNull();
    expect(container.querySelector('[data-axis-key="interviews"]')).not.toBeNull();
    expect(container.querySelector('.performance-radar-area')).toBeNull();
    expect(screen.getByRole('img')).toHaveAccessibleName(/indisponible \(non noté\).*Entretiens accessibles : 0 %/);
  });

  it('aligns distinct comparison series on the same axes and ignores the axes’ default scores', async () => {
    const user = userEvent.setup();
    const { container } = render(<PerformanceRadarGraphic axes={axes} series={[
      { key: 'vessel-a', label: 'Navire A', values: { medical: 40, certificates: 80, planning: null, interviews: 20 } },
      { key: 'vessel-b', label: 'Navire B', values: { medical: 90, certificates: 60, planning: 30, interviews: 70 } },
    ]} />);
    const series = container.querySelectorAll('.performance-radar-series');
    expect(series).toHaveLength(2);
    expect(series[0].getAttribute('style')).not.toBe(series[1].getAttribute('style'));
    expect(series[0].querySelector('[data-axis-key="planning"]')).toBeNull();
    expect(series[1].querySelector('[data-axis-key="planning"]')).not.toBeNull();
    await user.click(screen.getByText('Consulter les valeurs du graphique'));
    expect(screen.getByRole('row', { name: 'Conformité médicale 40 % 90 %' })).toBeVisible();
    expect(screen.getByRole('row', { name: 'Réservations de formation et de visites médicales Non noté 30 %' })).toBeVisible();
    expect(screen.getByRole('list', { name: 'Légende du radar' })).toHaveTextContent('Navire A');
    expect(screen.getByRole('list', { name: 'Légende du radar' })).toHaveTextContent('Navire B');
  });

  it('renders one criterion on a real 0–100 scale without adding dummy axes or a polygon', () => {
    const { container } = render(<PerformanceRadarGraphic axes={[axes[0]]} />);
    expect(container.querySelectorAll('.performance-radar-point')).toHaveLength(1);
    expect(container.querySelector('.performance-radar-line')).toBeNull();
    expect(container.querySelector('.performance-radar-area')).toBeNull();
    expect(screen.getByText(/Un critère : chaque échelle va de 0 à 100/)).toBeVisible();
  });

  it('connects two known criteria per entity and leaves a missing second value disconnected', () => {
    const { container } = render(<PerformanceRadarGraphic axes={axes.slice(0, 2)} series={[
      { key: 'a', label: 'Équipe A', values: { medical: 90, certificates: 20 } },
      { key: 'b', label: 'Équipe B', values: { medical: 40, certificates: null } },
    ]} />);
    const series = container.querySelectorAll('.performance-radar-series');
    expect(series[0].querySelectorAll('.performance-radar-line')).toHaveLength(1);
    expect(series[1].querySelectorAll('.performance-radar-line')).toHaveLength(0);
    expect(container.querySelectorAll('.performance-radar-point')).toHaveLength(3);
    expect(container.querySelector('.performance-radar-area')).toBeNull();
    expect(screen.getByText(/Deux critères : chaque échelle/)).toBeVisible();
  });

  it('shows an explicit empty comparison without falling back to a global score', () => {
    const { container } = render(<PerformanceRadarGraphic axes={axes} series={[]} />);
    expect(screen.getByText('Sélectionnez au moins une entité à comparer.')).toBeVisible();
    expect(container.querySelector('.performance-radar-series')).toBeNull();
  });

  it('handles an empty authorized axis set and invalid numeric evidence without inventing compliance', () => {
    const { rerender, container } = render(<PerformanceRadarGraphic axes={[]} />);
    expect(screen.getByText('Aucun indicateur accessible pour ce périmètre.')).toBeVisible();
    rerender(<PerformanceRadarGraphic axes={[{ ...axes[0], score: Number.NaN }]} />);
    expect(container.querySelector('.performance-radar-point')).toBeNull();
    expect(screen.getByText(/1 valeur non notée/)).toBeVisible();
  });
});
