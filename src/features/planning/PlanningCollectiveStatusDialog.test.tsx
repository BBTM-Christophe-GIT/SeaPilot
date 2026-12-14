import type { SupabaseClient } from '@supabase/supabase-js';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PlanningCollectiveStatusDialog } from './PlanningCollectiveStatusDialog';
import type { PlanningCollectiveBand } from './planningCollectiveStatus';
import { usePlanningCollectiveBands } from './usePlanningCollectiveBands';

const initialDate = '2026-12-14';
const saved: PlanningCollectiveBand = {
  id: 8, revision: 3, label: 'Fermeture annuelle', startsOn: '2026-12-21', endsOn: '2026-12-25',
};
function setup(selected?: PlanningCollectiveBand) {
  const props = { initialDate, preview: false, selected, bands: [saved], onSave: vi.fn(), onRemove: vi.fn(), onClose: vi.fn() };
  render(<PlanningCollectiveStatusDialog {...props} />);
  const user = userEvent.setup();
  return { ...props, user, label: screen.getByLabelText('Texte à afficher'), end: screen.getByLabelText('Au inclus') };
}

const button = (name: string) => screen.getByRole('button', { name });

describe('statut collectif', () => {
  it('creates a labelled band instead of a leave request', async () => {
    const { user, label, end, onSave } = setup();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(button('Ajouter la bande')).toBeDisabled();
    await user.type(label, 'Maintenance');
    fireEvent.change(end, { target: { value: '2026-12-18' } });
    expect(screen.getByText('5 jours')).toBeInTheDocument();
    await user.click(button('Ajouter la bande'));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ label: 'Maintenance', startsOn: initialDate, endsOn: '2026-12-18' }, undefined);
  });

  it('rejects whitespace, invalid periods and inclusive overlaps but allows adjacent bands', async () => {
    const { user, label, end } = setup();
    await user.type(label, '   ');
    expect(button('Ajouter la bande')).toBeDisabled();
    await user.type(label, 'Inventaire');
    for (const value of ['2026-12-13', '2027-12-15', '', '2026-12-21']) {
      fireEvent.change(end, { target: { value } });
      expect(button('Ajouter la bande')).toBeDisabled();
    }
    expect(screen.getByRole('alert')).toHaveTextContent('Fermeture annuelle');
    fireEvent.change(end, { target: { value: '2026-12-20' } });
    expect(button('Ajouter la bande')).toBeEnabled();
  });

  it('edits an existing label using its original revision and shows stale-write errors', async () => {
    const { user, label, onSave } = setup();
    await user.click(screen.getByRole('button', { name: /Fermeture annuelle/ }));
    expect(label).toHaveValue(saved.label);
    await user.clear(label);
    await user.type(label, 'Fermeture des bureaux');
    onSave.mockRejectedValueOnce(new Error('Actualisez le planning.'));
    await user.click(button('Enregistrer'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ label: 'Fermeture des bureaux' }), saved);
    expect(await screen.findByRole('alert')).toHaveTextContent('Actualisez le planning.');
    expect(button('Enregistrer')).toBeEnabled();
  });

  it('requires explicit deletion confirmation and lets the user cancel', async () => {
    const { user, onRemove } = setup(saved);
    await user.click(button('Supprimer la bande'));
    await user.click(button('Annuler'));
    expect(onRemove).not.toHaveBeenCalled();
    await user.click(button('Supprimer la bande'));
    const confirm = screen.getByRole('dialog', { name: 'Supprimer la bande ?' });
    await user.click(within(confirm).getByRole('button', { name: 'Confirmer la suppression' }));
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(saved);
  });

  it('keeps the demonstration local across add, refresh, edit and delete', async () => {
    const client = { rpc: vi.fn(), from: vi.fn() };
    const { result } = renderHook(() => usePlanningCollectiveBands(client as unknown as SupabaseClient, true, true));
    await act(async () => { await result.current.save(saved); });
    await act(async () => { await result.current.reload(); });
    expect(result.current.bands[0]).toMatchObject({ label: saved.label, revision: 1 });
    await act(async () => { await result.current.save({ ...saved, label: 'Formation' }, result.current.bands[0]); });
    expect(result.current.bands[0]).toMatchObject({ label: 'Formation', revision: 2 });
    await act(async () => { await result.current.remove(result.current.bands[0]); });
    expect(result.current.bands).toEqual([]);
    expect(client.rpc).not.toHaveBeenCalled();
    expect(client.from).not.toHaveBeenCalled();
  });
});
