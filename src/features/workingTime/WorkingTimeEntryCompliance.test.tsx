import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WorkingTimeEntryCompliance } from './WorkingTimeEntryCompliance';
import type { WorkingTimeAssignmentCoverage, WorkingTimePolicyThresholds } from './workingTimeQueries';

const policy: WorkingTimePolicyThresholds = {
  id: 1, name: 'Politique de la compagnie', maxWork24h: 12, minRest24h: 10,
  minConsecutiveRestHours: 6, maxWork7d: 84, minRest7d: 77, maxRestPeriods24h: 2,
  maxNightWork24h: 8, maxAmplitudeHours: 14, maxIntervalBetweenRestsHours: 14,
};
const coverage: WorkingTimeAssignmentCoverage = {
  assignmentId: 1, scopeStartsAt: '2026-10-13T04:00:00Z', scopeEndsAt: '2026-10-14T22:00:00Z', status: 'covered',
  windows: [
    { startsAt: '2026-10-12T22:00:00Z', endsAt: '2026-10-13T22:00:00Z' },
    { startsAt: '2026-10-13T22:00:00Z', endsAt: '2026-10-14T22:00:00Z' },
  ], uncoveredRanges: [],
};
const rollingWeek = { startsAt: '2026-10-06T08:00:00Z', endsAt: '2026-10-13T08:00:00Z' };

describe('whole-assignment compatibility panel', () => {
  it('keeps an independent rolling-work warning even if the assignment is covered', () => {
    render(<WorkingTimeEntryCompliance policy={policy} coverages={[coverage]} canManagePolicy={false}
      evidence={[{ limit: 14, hours: 18, startsAt: '2026-10-12T08:00:00Z', endsAt: '2026-10-13T08:00:00Z' }]} />);
    expect(screen.getByRole('status')).toHaveTextContent('Cumul glissant à vérifier');
    expect(screen.getByText('Travail enregistré · 18 h 00 sur 24 h')).toBeInTheDocument();
  });

  it('asks for a cycle review above the 72 h average reference without reporting a deviation', () => {
    render(<WorkingTimeEntryCompliance policy={policy} coverages={[coverage]} canManagePolicy={false}
      evidence={[{ ...rollingWeek, limit: 72, hours: 79 }]} />);

    expect(screen.getByRole('status')).toHaveClass('is-unknown');
    expect(screen.getByRole('status')).toHaveTextContent('Cumul glissant à vérifier');
    expect(screen.getByText(/repère de 72 h en moyenne/i)).toHaveTextContent('Le plafond BBTM est de 84 h sur 7 jours.');
    expect(screen.getByText('Travail enregistré · 79 h 00 sur 7 jours').closest('article')).toHaveClass('is-warning');
  });

  it('marks exactly 84 h as the cap reached without reporting a deviation', () => {
    render(<WorkingTimeEntryCompliance policy={policy} coverages={[coverage]} canManagePolicy={false}
      evidence={[{ ...rollingWeek, limit: 72, hours: 84 }]} />);

    expect(screen.getByRole('status')).toHaveClass('is-unknown');
    expect(screen.getByText('Travail enregistré · 84 h 00 sur 7 jours')).toBeInTheDocument();
    expect(screen.getByText(/plafond BBTM de 84 h atteint/i)).toBeInTheDocument();
    expect(screen.queryByText(/dépassement du plafond BBTM/i)).not.toBeInTheDocument();
  });

  it('reports the recorded weekly deviation even when coverage is still loading', () => {
    render(<WorkingTimeEntryCompliance policy={policy} loading canManagePolicy={false}
      evidence={[{ ...rollingWeek, limit: 84, hours: 85 }]} />);

    expect(screen.getByRole('status')).toHaveClass('is-deviation');
    expect(screen.getByRole('status')).toHaveTextContent('Dépassement du plafond BBTM de 84 h sur 7 jours');
    expect(screen.getByText('Travail enregistré · 85 h 00 sur 7 jours').closest('article')).toHaveClass('is-error');
    expect(screen.getByText('Recherche des combinaisons compatibles…')).toBeInTheDocument();
  });

  it('distinguishes a gap on another day from a gap that actually intersects this day', () => {
    const gap = { startsAt: '2026-10-14T05:00:00Z', endsAt: '2026-10-14T07:00:00Z' };
    const props = { policy, timezone: 'Europe/Paris', canManagePolicy: false,
      coverages: [{ ...coverage, status: 'uncovered' as const, uncoveredRanges: [gap] }] };
    const { rerender } = render(<WorkingTimeEntryCompliance {...props} selectedDay="2026-10-13" />);
    expect(screen.getByRole('status')).toHaveTextContent('autre journée');
    expect(screen.getByRole('status')).not.toHaveClass('is-deviation');
    expect(screen.getByText('Écarts des autres jours')).toBeInTheDocument();
    rerender(<WorkingTimeEntryCompliance {...props} selectedDay="2026-10-14" />);
    expect(screen.getByRole('status')).toHaveClass('is-deviation');
    expect(screen.getByText('Intervalle sans couverture compatible :')).toBeInTheDocument();
  });

  it('shows the continuous chain rather than asserting compatibility from independent work periods', () => {
    const { container } = render(<WorkingTimeEntryCompliance policy={policy} coverages={[coverage]} canManagePolicy={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('Affectation couverte sans interruption');
    expect(screen.getByText('2 fenêtres de 24 h compatibles')).toBeInTheDocument();
    expect(screen.getByText('Travail de nuit sur 24 h')).toBeInTheDocument();
    expect(screen.getByText('Repos total sur 24 h')).toBeInTheDocument();
    expect(container.querySelector('.working-time-live-rule.is-deviation')).toBeNull();
    expect(screen.queryByText(/écart provoqué/i)).not.toBeInTheDocument();
  });

  it.each(['projected', 'unknown'] as const)('keeps %s coverage neutral', (status) => {
    render(<WorkingTimeEntryCompliance policy={policy} coverages={[{ ...coverage, status }]} canManagePolicy={false} />);
    expect(screen.getByRole('status')).toHaveClass('is-unknown');
    expect(screen.getByRole('status')).toHaveTextContent('Couverture à confirmer');
  });

  it('alerts only on an actual uncovered gap and clears the verdict while a new analysis is pending', () => {
    const { rerender } = render(<WorkingTimeEntryCompliance policy={policy} coverages={[{ ...coverage,
      status: 'uncovered', uncoveredRanges: [{ startsAt: '2026-10-13T20:00:00Z', endsAt: '2026-10-13T22:00:00Z' }],
    }]} canManagePolicy={false} />);
    expect(screen.getByRole('status')).toHaveClass('is-deviation');
    expect(screen.getByText('Intervalle sans couverture compatible :')).toBeInTheDocument();
    rerender(<WorkingTimeEntryCompliance policy={policy} loading canManagePolicy={false} />);
    expect(screen.getByRole('status')).toHaveClass('is-unknown');
    expect(screen.queryByText('Intervalle sans couverture compatible :')).not.toBeInTheDocument();
  });

  it('does not invent amplitude and interval limits when the policy omits them', () => {
    render(<WorkingTimeEntryCompliance policy={{ ...policy, maxAmplitudeHours: null, maxIntervalBetweenRestsHours: undefined }} canManagePolicy={false} />);
    expect(screen.getAllByText('Non paramétré')).toHaveLength(2);
  });
});
