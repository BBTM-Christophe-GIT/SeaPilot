import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PlanningCollectiveStatusDialog } from './PlanningCollectiveStatusDialog';
import { createPlanningPreviewOverview } from './planningPreviewData';

const initialDate = '2026-12-14';
const overview = createPlanningPreviewOverview(initialDate);
const ranges = [
  { personId: 101, startsOn: initialDate, endsOn: '2026-12-15', state: 'available' },
  { personId: 101, startsOn: '2026-12-16', endsOn: '2026-12-16', state: 'work' },
  { personId: 101, startsOn: '2026-12-17', endsOn: '2026-12-18', state: 'available' },
  { personId: 111, startsOn: initialDate, endsOn: '2026-12-18', state: 'occupied' },
];

function setup(preview = false) {
  const rpc = vi.fn().mockResolvedValue({ data: ranges, error: null });
  const props = {
    client: { rpc } as unknown as SupabaseClient, initialDate, overview,
    onApplied: vi.fn(), onClose: vi.fn(), previewAbsences: preview ? [] : undefined,
  };
  render(<PlanningCollectiveStatusDialog {...props} />);
  const user = userEvent.setup();
  const end = screen.getByLabelText('Au inclus');
  fireEvent.change(end, { target: { value: '2026-12-18' } });
  return { ...props, rpc, end, user };
}
const button = (name: string) => screen.getByRole('button', { name });

describe('statut collectif', () => {
  it('restores focus to the ribbon button after closing the preview with Escape', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<button type="button">Statut collectif</button>);
    const trigger = button('Statut collectif');
    trigger.focus();
    const close = () => rerender(<button type="button">Statut collectif</button>);
    rerender(<><button type="button">Statut collectif</button><PlanningCollectiveStatusDialog
      client={{} as SupabaseClient} initialDate={initialDate} overview={overview} previewAbsences={[]}
      onApplied={vi.fn()} onClose={close}
    /></>);
    await user.click(button('Voir l’aperçu'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('sends the exact reviewed days only after confirmation, preserving partial work and prior statuses', async () => {
    const { user, rpc, onApplied } = setup();
    await user.selectOptions(screen.getByRole('combobox'), 'rtt');
    await user.type(screen.getByRole('textbox'), ' Fermeture ');
    await user.click(button('Voir l’aperçu'));
    const parameters = {
      p_starts_on: initialDate, p_ends_on: '2026-12-18', p_absence_type: 'rtt', p_reason: 'Fermeture',
    };
    expect(rpc).toHaveBeenCalledExactlyOnceWith('planning_collective_status', { ...parameters, p_expected: null });
    expect(onApplied).not.toHaveBeenCalled();
    const counts = within(screen.getByRole('status'));
    expect(counts.getByText('1 / 2')).toBeInTheDocument();
    expect(counts.getByText('4')).toBeInTheDocument();
    expect(counts.getByText('6')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Pierre LEPRETRE/ })).toHaveTextContent('Travail · 16/12/2026');
    expect(screen.getByRole('row', { name: /Sophie HAMEL/ })).toHaveTextContent('Déjà réservé');
    await user.click(button('Appliquer à 1 salarié'));
    expect(rpc).toHaveBeenLastCalledWith('planning_collective_status', { ...parameters, p_expected: ranges });
    expect(onApplied).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('RTT'), initialDate, undefined);
  });

  it('requires a new preview after an edit and lets the user close without applying', async () => {
    const { user, rpc, onApplied, onClose } = setup();
    await user.click(button('Voir l’aperçu'));
    await user.click(button('Modifier'));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox'), 'training');
    await user.click(button('Voir l’aperçu'));
    expect(rpc).toHaveBeenLastCalledWith('planning_collective_status', expect.objectContaining({ p_expected: null, p_absence_type: 'training' }));
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it('prevents submission for reversed dates, overlong periods and fully occupied teams', async () => {
    const { end, rpc, user, onApplied } = setup();
    for (const value of ['2026-12-13', '2027-12-15', '']) {
      fireEvent.change(end, { target: { value } });
      expect(button('Voir l’aperçu')).toBeDisabled();
    }
    expect(rpc).not.toHaveBeenCalled();
    fireEvent.change(end, { target: { value: '2026-12-18' } });
    rpc.mockResolvedValueOnce({ data: ranges.slice(-1), error: null });
    await user.click(button('Voir l’aperçu'));
    expect(screen.getByText(/Aucune journée disponible/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Appliquer/ })).not.toBeInTheDocument();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it.each(['PLANNING_COLLECTIVE_STALE', 'PLANNING_COLLECTIVE_BUSY'])('invalidates the preview if the database reports %s', async message => {
    const { rpc, user, onApplied } = setup();
    await user.click(button('Voir l’aperçu'));
    rpc.mockResolvedValueOnce({ data: null, error: { message } });
    await user.click(button('Appliquer à 1 salarié'));
    expect(screen.getByRole('alert')).toHaveTextContent(/disponibilités/);
    expect(button('Voir l’aperçu')).toBeEnabled();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it('runs the complete demo without any remote call', async () => {
    const { rpc, user, onApplied } = setup(true);
    await user.click(button('Voir l’aperçu'));
    await user.click(screen.getByRole('button', { name: /Appliquer à/ }));
    expect(onApplied).toHaveBeenCalledWith(expect.stringContaining('Simulation'), initialDate, expect.arrayContaining([
      expect.objectContaining({ personId: 111, absenceType: 'leave', status: 'approved' }),
    ]));
    expect(rpc).not.toHaveBeenCalled();
  });
});
