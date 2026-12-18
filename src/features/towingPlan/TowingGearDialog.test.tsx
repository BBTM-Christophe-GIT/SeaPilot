import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { TowingGearTools } from './TowingGearDialog';
import { newTowingPlan, type TowingDraft } from './towingPlanModel';
import type { VesselGear } from './towingDrawingSources';

const winch = { id: 'winch1', name: 'Treuil 1', details: 'Marque A', swl: '4 t' };
const davit = { id: 'davit', name: 'Bossoir', details: 'Marque B', swl: '' };
const source: VesselGear = { planPath: undefined, profilePath: '2/c3ad0a1c-6e62-4b9e-97e3-4365748c46af.jpg', gear: [winch, davit] };
const select = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const open = (label: string) => fireEvent.click(screen.getByText(label));

function mount(initial: Partial<TowingDraft> = {}, initialGear = source, disabled = false) {
  const onSave = vi.fn();
  const onSelect = vi.fn();
  const rpc = vi.fn();
  const client = { rpc } as never;
  function Editor() {
    const [plan, setPlan] = useState({ ...newTowingPlan('SUROIT'), ...initial });
    const [active, setActive] = useState<string>();
    return <TowingGearTools vesselId={2} initialGear={initialGear} client={client} original={new Uint8Array([137])}
      plan={plan} disabled={disabled} onSave={patch => { setPlan({ ...plan, ...patch }); onSave(patch); }}
      activeGear={active} onSelectGear={id => { setActive(id); onSelect(id); }}/>;
  }
  render(<Editor/>);
  return { onSave, onSelect, rpc };
}

it('modifie immédiatement les deux vues et conserve les autres réglages du dessin', () => {
  const layout = { centered: true, tugLengthM: 25 };
  const target = { kind: 'towed', id: 8, name: 'Ponton', path: 'a.png', profilePath: 'b.png', rotation: 0, x: 45, y: 134 } as const;
  const { onSave, rpc } = mount({ layout, target });
  open('Vues');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  select('Orientation du SUROIT', '0');
  expect(onSave).toHaveBeenLastCalledWith({ orientation: 0 });
  select('Vues du remorqueur', 'both');
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'both', profilePath: source.profilePath }));
  select('Vue du remorqué', 'plan');
  expect(onSave).toHaveBeenLastCalledWith({ layout: { ...layout, targetView: 'plan' } });
  select('Vue du remorqué', 'auto');
  expect(onSave).toHaveBeenLastCalledWith({ layout });
  select('Vues du remorqueur', 'profile');
  expect(screen.queryByLabelText('Orientation du SUROIT')).not.toBeInTheDocument();
  expect(rpc).not.toHaveBeenCalled();
});

it('active les lettres pour le placement dans la prévisualisation et renumérote après retrait', () => {
  const { onSave, onSelect } = mount();
  open('Apparaux de levage');
  fireEvent.click(screen.getByRole('checkbox', { name: /Treuil 1/ }));
  expect(onSave).toHaveBeenLastCalledWith({ gear: [{ ...winch, x: 20, y: 50, profileX: 20, profileY: 50 }] });
  expect(onSelect).toHaveBeenLastCalledWith(winch.id);
  fireEvent.click(screen.getByRole('checkbox', { name: /Bossoir/ }));
  expect(screen.getByLabelText('Repère à placer')).toHaveDisplayValue('B · Bossoir');
  select('Repère à placer', winch.id);
  expect(onSelect).toHaveBeenLastCalledWith(winch.id);
  fireEvent.click(screen.getByRole('checkbox', { name: /Treuil 1/ }));
  expect(screen.getByLabelText('Repère à placer')).toHaveDisplayValue('A · Bossoir');
  expect(onSave).toHaveBeenLastCalledWith({ gear: [{ ...davit, x: 26, y: 50, profileX: 26, profileY: 50 }] });
  fireEvent.click(screen.getByRole('checkbox', { name: /Bossoir/ }));
  expect(onSelect).toHaveBeenLastCalledWith(undefined);
  expect(screen.queryByLabelText('Repère à placer')).not.toBeInTheDocument();
});

it('conserve les dessins et les positions historiques jusqu’à la mise à jour explicite de la fiche', () => {
  const positions = { x: 76, y: 36, profileX: 28, profileY: 73 };
  const old = '2/1120c335-0f38-47ad-8283-00efc67481ad.png';
  const { onSave } = mount({ gear: [{ ...winch, swl: '3 t', ...positions }], view: 'both', profilePath: old });
  open('Vues');
  expect(onSave).not.toHaveBeenCalled();
  select('Vues du remorqueur', 'plan');
  select('Vues du remorqueur', 'both');
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'both', profilePath: old }));
  open('Utiliser les dessins actuels');
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ profilePath: source.profilePath }));
  open('Apparaux de levage');
  open('Actualiser les caractéristiques');
  expect(onSave).toHaveBeenLastCalledWith({ gear: [{ ...winch, ...positions }] });
});

it('actualise la fiche sans remplacer ni supprimer un équipement automatiquement', async () => {
  const { onSave, rpc } = mount({ gear: [{ ...winch, x: 10, y: 80, profileX: 12, profileY: 90 }] });
  rpc.mockResolvedValueOnce({ data: { entries: [], davit: '', revision: 1 } });
  open('Apparaux de levage');
  open('Actualiser la fiche');
  await screen.findByText(/Retiré de la fiche/);
  expect(rpc).toHaveBeenCalledWith('get_vessel_gear', { p_vessel_id: 2 });
  expect(onSave).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByRole('checkbox', { name: /Treuil 1/ })).toBeEnabled());
  fireEvent.click(screen.getByRole('checkbox', { name: /Treuil 1/ }));
  expect(onSave).toHaveBeenLastCalledWith({ gear: [] });
});

it('verrouille les vues indisponibles et les contrôles pendant une sauvegarde', () => {
  mount({}, { ...source, profilePath: undefined }, true);
  open('Vues');
  expect(screen.getByLabelText('Vues du remorqueur')).toBeDisabled();
  expect(screen.getByLabelText('Orientation du SUROIT')).toBeDisabled();
  expect(screen.getByRole('option', { name: 'Vue en plan et vue de profil' })).toBeDisabled();
  open('Apparaux de levage');
  expect(screen.getByRole('checkbox', { name: /Treuil 1/ })).toBeDisabled();
});
