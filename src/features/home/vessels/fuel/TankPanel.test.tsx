import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TankPanel from './TankPanel';
import type { TankChange } from './tankHistoryQuery';
import type { VesselTankStatus } from './vesselTanks';

const tank: VesselTankStatus = {
  key: 'main-1', vesselId: 8, name: 'Avant bâbord', sectionName: null, capacityLiters: 13280,
  liters: 1234.567, alert: 'none', comment: '', version: 'v1', updatedAt: null, individualLevel: false, coversMain: true, levelUpdatedAt: null,
};
const water: VesselTankStatus = {
  ...tank, key: 'capacity-d45d17c3-7830-441e-a959-bb6fbeac867a', name: 'Pic avant', sectionName: 'Eau douce',
  liters: null, capacityLiters: null, alert: 'warning', comment: 'Filtre à vérifier',
};

const note: TankChange = {
  id: 'individual:18', source: 'individual', changedAt: '2026-12-26T14:00:00Z', measuredAt: null, levelChanged: false,
  liters: null, capacityLiters: null, alert: 'warning', comment: 'Filtre à vérifier', author: 'Lina MARIN',
};
const measurement: TankChange = {
  id: 'register:17', source: 'register', changedAt: '2026-12-26T13:26:00Z', measuredAt: '2026-12-26T11:30:00Z',
  levelChanged: true, liters: 0, capacityLiters: 2000, alert: null, comment: null, author: 'Alex DUPONT',
};

function setup(selected?: VesselTankStatus, history = vi.fn().mockResolvedValue({ data: [], error: null })) {
  const rpc = vi.fn(async (_: string, args: Record<string, unknown>) => ({
    data: { ...selected, version: 'v2', liters: args.p_liters, alert: args.p_alert, comment: args.p_comment },
    error: null,
  }));
  const client = { rpc: (name: string, args: Record<string, unknown>) =>
    name === 'home_vessel_tank_history' ? history(args) : rpc(name, args) } as unknown as SupabaseClient;
  const props = { client, onSaved: vi.fn(), onSelect: vi.fn(), tankKey: selected?.key };
  const show = (tanks: VesselTankStatus[]) => <TankPanel {...props} tanks={tanks} />;
  const { rerender } = render(show(selected ? [selected] : [tank, water]));
  return { ...props, rpc, history, update: (tanks: VesselTankStatus[]) => rerender(show(tanks)) };
}
const level = () => screen.getByLabelText('Niveau');
const unit = () => screen.getByLabelText('Unité');
const save = () => screen.getByRole('button', { name: 'Enregistrer' });
const change = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

describe('Cuves du navire', () => {
  it('classe les cuves configurées par section et ouvre uniquement la cuve sélectionnée', () => {
    const { onSelect, rpc, history } = setup();
    const fuel = within(screen.getByRole('region', { name: 'Carburant' })).getByRole('button', { name: /Avant bâbord/ });
    expect(fuel.querySelector('.so-soutes-tank-visual')).toHaveAttribute('data-known', 'true');
    expect(fuel.querySelector('.hv-tank-level')).toHaveAttribute('data-fluid', 'diesel');
    expect(fuel).toHaveTextContent('9,3 %');
    const card = within(screen.getByRole('region', { name: 'Eau douce' })).getByRole('button', { name: /Pic avant/ });
    expect(card).toHaveTextContent('Non renseigné');
    expect(card.querySelector('.hv-tank-level')).toHaveAttribute('data-fluid', 'water');
    expect(card).toHaveTextContent('Filtre à vérifier');
    expect(within(card).getByRole('img', { name: 'Alerte orange' })).toBeVisible();
    fireEvent.click(card);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(water.key);
    expect(rpc).not.toHaveBeenCalled();
    expect(history).not.toHaveBeenCalled();
  });

  it('affiche dès la sélection les auteurs, dates et heures, alertes et mesures sans transformer une note en relevé', async () => {
    const history = vi.fn().mockResolvedValue({ data: [note, measurement] });
    const { update } = setup(water, history);
    const region = within(screen.getByRole('region', { name: 'Historique de la cuve' }));
    const [annotation, level] = await region.findAllByRole('listitem');
    expect(history).toHaveBeenCalledExactlyOnceWith({ p_vessel_id: 8, p_key: water.key, p_limit: 20, p_offset: 0 });
    expect(annotation).toHaveTextContent('Lina MARIN');
    expect(annotation).toHaveTextContent('26/12/2026 15:00');
    expect(annotation).toHaveTextContent('Alerte orange');
    expect(annotation).toHaveTextContent('Filtre à vérifier');
    expect(annotation).not.toHaveTextContent('0 L');
    expect(level).toHaveTextContent('Alex DUPONT');
    expect(level).toHaveTextContent('26/12/2026 14:26');
    expect(level).toHaveTextContent('0 L sur 2 000 L');
    expect(level).toHaveTextContent('Relevé complet du 26/12/2026 12:30');
    history.mockResolvedValueOnce({ data: [{ ...note, alert: 'none', author: null, comment: 'Filtre changé' }] });
    update([{ ...water, version: 'v2' }]);
    expect(await screen.findByText('Filtre changé')).toBeVisible();
    expect(screen.getByText('Auteur non renseigné')).toBeVisible();
    expect(screen.getByText('Sans alerte')).toBeVisible();
    expect(screen.queryByText('Alex DUPONT')).toBeNull();
  });

  it('charge vingt modifications par page et conserve la saisie lors du chargement des lignes antérieures', async () => {
    const changes = Array.from({ length: 20 }, (_, i) => ({ ...note, id: String(i) }));
    const history = vi.fn().mockResolvedValueOnce({ data: changes }).mockResolvedValueOnce({ data: [changes[19], measurement] });
    setup(tank, history);
    const more = await screen.findByRole('button', { name: /mises à jour précédentes/ });
    expect(screen.getAllByRole('listitem')).toHaveLength(20);
    change(level(), '350');
    fireEvent.click(more);
    expect(await screen.findByText('Alex DUPONT')).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(21);
    expect(history).toHaveBeenLastCalledWith({ p_vessel_id: 8, p_key: tank.key, p_limit: 20, p_offset: 20 });
    expect(level()).toHaveValue('350');
    expect(screen.queryByRole('button', { name: /mises à jour précédentes/ })).toBeNull();
  });

  it('permet de réessayer après un refus, rejette une date invalide et distingue une cuve sans historique', async () => {
    const history = vi.fn().mockResolvedValueOnce({ error: { code: '42501' } })
      .mockResolvedValueOnce({ data: [{ ...note, changedAt: 'invalide' }] }).mockResolvedValueOnce({ data: [] });
    setup(tank, history);
    expect(await screen.findByRole('alert')).toHaveTextContent('plus accès');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('indisponible');
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Aucune mise à jour enregistrée.')).toBeVisible();
    expect(screen.queryByText('Lina MARIN')).toBeNull();
  });

  it('enregistre un pourcentage du volume, une alerte et son commentaire sur la seule clé demandée', async () => {
    const { rpc, onSaved } = setup(tank);
    expect(level()).toHaveFocus();
    expect(save()).toBeDisabled();
    change(unit(), '%');
    change(level(), '100,01');
    expect(save()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('100 %');
    change(level(), '62,5');
    fireEvent.click(screen.getByRole('radio', { name: 'Rouge' }));
    change(screen.getByLabelText('Commentaire'), '  Contrôle de la vanne  ');
    fireEvent.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ liters: 8300, alert: 'danger', version: 'v2' })));
    expect(rpc).toHaveBeenCalledExactlyOnceWith('home_save_vessel_tank', {
      p_vessel_id: 8, p_key: 'main-1', p_expected_version: 'v1', p_liters: 8300, p_alert: 'danger', p_comment: 'Contrôle de la vanne',
    });
  });

  it('conserve le volume exact quand seul le commentaire change après conversion', async () => {
    const { rpc, onSaved } = setup({ ...tank, levelUpdatedAt: '2026-12-25T10:00:00Z', updatedAt: '2026-12-26T14:00:00Z' });
    expect(screen.getByText('Niveau du 25/12/2026 11:00')).toBeVisible();
    expect(screen.getByText('Note du 26/12/2026 15:00')).toBeVisible();
    change(unit(), '%');
    change(unit(), 'm³');
    expect(level()).toHaveValue('1,234567');
    change(screen.getByLabelText('Commentaire'), 'À surveiller');
    fireEvent.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(rpc.mock.calls[0][1].p_liters).toBe(1234.567);
  });

  it('distingue un niveau nul et inconnu, accepte les m³ et refuse une suppression involontaire', async () => {
    const { onSaved } = setup(tank);
    change(unit(), 'm³');
    for (const text of ['13,280001', '-5', '12e3', '', '1,2.4']) {
      change(level(), text);
      expect(save()).toBeDisabled();
    }
    change(level(), '13,28');
    expect(save()).toBeEnabled();
    change(level(), '0');
    fireEvent.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ liters: 0 })));
  });

  it('permet de lever une alerte sans inventer de relevé quand le volume est inconnu', async () => {
    const { onSaved } = setup(water);
    expect(screen.queryByRole('option', { name: /%/ })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Orange' })).toBeChecked();
    expect(screen.getByLabelText('Commentaire')).toHaveAttribute('maxlength', '1000');
    fireEvent.click(screen.getByRole('radio', { name: 'Aucune' }));
    fireEvent.click(save());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ liters: null, alert: 'none' })));
  });

  it('conserve la saisie lors d’une erreur ou d’une modification concurrente et empêche un écrasement', async () => {
    const { update, rpc, onSaved, onSelect } = setup(tank);
    rpc.mockRejectedValueOnce(new Error('Connexion interrompue'));
    change(level(), '500');
    fireEvent.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Connexion interrompue');
    update([{ ...tank, liters: 780, version: 'v2' }]);
    expect(screen.getByRole('alert')).toHaveTextContent('modifiée');
    expect(level()).toHaveValue('500');
    expect(save()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith();
    expect(onSaved).not.toHaveBeenCalled();
    update([water]);
    expect(screen.getByRole('alert')).toHaveTextContent('plus disponible');
    expect(screen.queryByLabelText('Niveau')).toBeNull();
    expect(rpc).toHaveBeenCalledOnce();
  });
});
