import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { previewSupabaseClient } from '../../preview/previewSupabaseClient';
import type { ExercisePerformanceSnapshot } from '../exercisePerformance';
import { VesselCard } from './VesselCard';

afterEach(() => vi.useRealTimers());

it('resets the sailor’s exercise badge at Paris midnight without counting it against the vessel', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-31T22:59:59Z'));
  const years: number[] = [];
  const vessels = [{ id: 1, name: 'GOURY' }];
  const crew = [{ personId: 9301, name: 'Arthur DEMO', functionLabel: 'Capitaine' }];
  const client = {
    ...previewSupabaseClient,
    rpc: async (name: string, args?: Record<string, unknown>) => {
      if (name === 'home_vessel_roster') return { data: [{ ...vessels[0], crew }], error: null };
      if (name !== 'emergency_exercises_performance') return previewSupabaseClient.rpc(name, args);
      const year = Number(args?.target_year);
      years.push(year);
      const fireCount = year === 2027 ? 1 : 0;
      const counts = { fireCount, abandonCount: 0, tbtCount: 0, presenceDays: 1,
        counts: { 'fire-protection': fireCount, 'abandon-ship': 0 } };
      const data: ExercisePerformanceSnapshot = {
        schemaVersion: 2, scope: 'fleet', year, asOf: year === 2027 ? '2027-01-01' : '2026-12-31',
        vessels, crewDays: [],
        exerciseTypes: [
          { key: 'fire-protection', label: 'Incendie', cadenceMonths: 1 },
          { key: 'abandon-ship', label: 'Évacuation et abandon du navire', cadenceMonths: 1 },
        ],
        personMonths: [{ personId: crew[0].personId, personName: crew[0].name, month: 1, ...counts, units: [{ vesselId: 1, ...counts }] }],
      };
      return { data, error: null };
    },
  } as unknown as typeof previewSupabaseClient;
  render(<MemoryRouter><VesselCard client={client} roles={['admin']} personId={9301}
    moduleKeys={['emergencyExercises']} allowLiveMarad={false} /></MemoryRouter>);
  const roster = () => within(screen.getByRole('group', { name: 'Équipage de GOURY' }));

  await act(async () => { await vi.advanceTimersByTimeAsync(999); });
  expect(years).toEqual([2026]);
  expect(screen.getByRole('button', { name: 'Ouvrir GOURY en plein écran, 0 alertes' })).toBeVisible();
  expect(roster().getByLabelText('2 alertes d’exercices')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Filtre' }));
  const exercises = screen.getByRole('button', { name: 'Exercices' });
  expect(exercises.querySelector('.hv-alarm.is-danger')).toHaveTextContent('2');
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(years).toEqual([2026, 2027]);
  expect(screen.getByRole('button', { name: 'Ouvrir GOURY en plein écran, 0 alertes' })).toBeVisible();
  expect(roster().getByLabelText('1 alerte d’exercices')).toBeVisible();
  expect(exercises.querySelector('.hv-alarm')).toHaveTextContent('1');
  expect(roster().queryByLabelText('2 alertes d’exercices')).not.toBeInTheDocument();
});
