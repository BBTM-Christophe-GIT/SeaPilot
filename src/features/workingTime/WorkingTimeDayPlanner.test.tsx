import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkingTimeDayPlanner } from './WorkingTimeDayPlanner';
import { suggestDayPlan } from './workingTimeDayPlan';
import type { WorkingTimePolicyThresholds } from './workingTimeQueries';

vi.mock('./workingTimeDayPlan', () => ({ suggestDayPlan: vi.fn() }));

const policy: WorkingTimePolicyThresholds = {
  id: 1, name: 'Politique fictive', maxWork24h: 12, minRest24h: 10,
  maxWork7d: 84, minRest7d: 77, minConsecutiveRestHours: 6, maxRestPeriods24h: 2,
  maxAmplitudeHours: 14, maxIntervalBetweenRestsHours: 14, maxNightWork24h: 8,
  nightStartsAt: '20:00:00', nightEndsAt: '06:00:00',
};
const intervals = [{ startsAt: '2026-12-14T06:00:00Z', endsAt: '2026-12-14T10:00:00Z' }];
const scenario = {
  status: 'ready',
  reason: 'Un créneau est proposé après la pause.',
  notes: [],
  existing: [{ start: 420, end: 720 }],
  proposed: [{ start: 780, end: 1020 }],
  todayMinutes: 540,
  addedMinutes: 240,
  totalWeekMinutes: 540,
  amplitudeMinutes: 600,
  restUntil: '2026-12-15T02:00:00Z',
} as const;
const mockPlan = vi.mocked(suggestDayPlan);

function open() {
  fireEvent.click(screen.getByRole('button', { name: 'Organiser aujourd’hui' }));
  return screen.getByRole('dialog', { name: 'Organiser aujourd’hui' });
}

describe('WorkingTimeDayPlanner', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T11:01:00Z'));
    mockPlan.mockReset();
    mockPlan.mockReturnValue({
      ...scenario,
      existing: [...scenario.existing],
      proposed: [...scenario.proposed],
      notes: [],
    });
  });
  afterEach(() => vi.useRealTimers());

  it('starts on the next Paris quarter hour and resets a known-regime simulation when closed', () => {
    render(<WorkingTimeDayPlanner date="2026-12-14" demo={false} intervals={intervals} kind="sea" personName="Marin fictif" policy={policy} />);
    const dialog = within(open());

    expect(dialog.getByText('Régime en mer')).toBeInTheDocument();
    expect(dialog.queryByRole('radio')).toBeNull();
    expect(dialog.getByLabelText('Heure au plus tôt')).toHaveValue('12:15');
    expect(dialog.getByRole('spinbutton', { name: 'Travail à ajouter (en heures)' })).toHaveValue(4);
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: 'sea', intervals, earliestMinute: 735, requestedMinutes: 240,
      historyConfirmed: false, weeklyRestConfirmed: false,
    }));

    fireEvent.change(dialog.getByLabelText('Heure au plus tôt'), { target: { value: '14:30' } });
    fireEvent.change(dialog.getByRole('spinbutton'), { target: { value: '1.5' } });
    fireEvent.click(dialog.getByRole('checkbox', { name: /les 7 derniers jours/i }));
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({
      earliestMinute: 870, requestedMinutes: 90, historyConfirmed: true, weeklyRestConfirmed: false,
    }));
    expect(dialog.getByRole('region', { name: 'Résultat de la simulation' })).toHaveTextContent('03:00');

    fireEvent.keyDown(dialog.getByRole('button', { name: 'Fermer' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(open()).getByRole('checkbox', { name: /les 7 derniers jours/i })).not.toBeChecked();
  });

  it('waits for the regime in real mode and explains a blocked result', () => {
    mockPlan.mockReturnValue({ ...scenario, status: 'blocked', reason: 'La durée de repos est insuffisante.', notes: [], existing: [], proposed: [], restUntil: null });
    render(<WorkingTimeDayPlanner date="2026-12-14" demo={false} intervals={intervals} kind={null} personName="Marin fictif" policy={policy} />);
    const dialog = within(open());

    expect(dialog.getByText(/choisissez le régime/i)).toBeInTheDocument();
    expect(mockPlan).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole('radio', { name: 'À terre' }));

    expect(dialog.getByText('Aucun créneau proposé')).toBeInTheDocument();
    expect(dialog.getByText('La durée de repos est insuffisante.')).toBeInTheDocument();
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'shore' }));
  });

  it('shows a fixed fictitious schedule and lets the demo switch regime', () => {
    render(<WorkingTimeDayPlanner date="2026-12-14" demo intervals={intervals} kind="sea" personName="Marin fictif" policy={policy} />);
    const dialog = within(open());

    expect(dialog.getByText(/exemple fictif/i)).toBeInTheDocument();
    expect(dialog.getByText(/aucun horaire enregistré/i)).toBeInTheDocument();
    expect(dialog.getByLabelText('Heure au plus tôt')).toHaveValue('13:00');
    expect(dialog.getByRole('figure', { name: 'Frise de la journée' })).toHaveTextContent('07:00–12:00');
    expect(dialog.getByRole('figure', { name: 'Frise de la journée' })).toHaveTextContent('13:00–17:00');
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: 'sea', historyConfirmed: true, weeklyRestConfirmed: true,
      intervals: [{ startsAt: '2026-12-14T06:00:00.000Z', endsAt: '2026-12-14T11:00:00.000Z' }],
    }));

    for (const [name, minutes, maximum] of [
      ['Travail du jour', '540', '660'],
      ['Amplitude', '600', '840'],
      ['7 jours glissants', '540', '5040'],
    ]) {
      const meter = dialog.getByRole('meter', { name });
      expect(meter).toHaveAttribute('aria-valuenow', minutes);
      expect(meter).toHaveAttribute('aria-valuemax', maximum);
    }

    const slider = dialog.getByRole('slider', { name: 'Durée à ajouter' });
    const duration = dialog.getByRole('spinbutton', { name: 'Travail à ajouter (en heures)' });
    expect(slider).toHaveAttribute('step', '0.25');
    expect(slider).toHaveValue('4');
    fireEvent.change(slider, { target: { value: '4.25' } });
    expect(duration).toHaveValue(4.25);
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({ requestedMinutes: 255 }));
    fireEvent.change(duration, { target: { value: '3.5' } });
    expect(slider).toHaveValue('3.5');
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({ requestedMinutes: 210 }));

    fireEvent.click(dialog.getByRole('radio', { name: 'À terre' }));
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'shore' }));
  });

  it('requires an explicit cycle confirmation and clears it when the cycle changes', () => {
    render(<WorkingTimeDayPlanner date="2026-12-14" demo intervals={[]} kind="sea" personName="" policy={policy} />);
    const dialog = within(open());
    fireEvent.click(dialog.getByLabelText(/Simuler 66 h/));
    fireEvent.click(dialog.getByLabelText(/Vérifier la moyenne du cycle/));
    expect(dialog.getByLabelText(/Total du cycle/)).toHaveValue(71);
    const confirm = dialog.getByLabelText(/Supposer un cycle autorisé/);
    expect(confirm).not.toBeChecked();
    fireEvent.click(confirm);
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({
      cycle: { startsOn: '2026-12-08', weeks: 2, totalMinutes: 4260, confirmed: true },
    }));
    fireEvent.change(dialog.getByLabelText(/Total du cycle/), { target: { value: '143' } });
    expect(confirm).not.toBeChecked();
    expect(mockPlan).toHaveBeenLastCalledWith(expect.objectContaining({
      cycle: expect.objectContaining({ totalMinutes: 8580, confirmed: false }),
    }));
  });

  it('shows the blocking reason without calling the engine when the day is out of scope', () => {
    render(<WorkingTimeDayPlanner blockedReason="Journée hors périmètre." date="2026-12-14" demo={false} intervals={intervals} kind="sea" personName="Marin fictif" policy={policy} />);
    const dialog = within(open());

    expect(dialog.getByRole('status')).toHaveTextContent('Journée hors périmètre.');
    expect(dialog.queryByRole('spinbutton')).toBeNull();
    expect(mockPlan).not.toHaveBeenCalled();
  });
});
