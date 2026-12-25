import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { ShipHit } from '../workPermits/vesselPlans';
import { LsaPlanDialog } from './LsaPlanDialog';
import { lsaLocations } from './lsaLocations';
import type { LsaItem } from './lsaModel';

vi.mock('../workPermits/VesselPlan', () => ({
  VesselPlan: ({ onInspect, onPoint }: { onInspect?: (hit: ShipHit) => void; onPoint?: (hit: ShipHit) => void }) =>
    ['Zone cuisine', 'Coque', 'Balise de détresse SART'].map((name, index) =>
      <button key={name} onClick={() => (onPoint ?? onInspect)?.({
        name, key: index === 2 ? '3d-main' : '3d-below', point: { x: .5, y: .5 }, height: 1,
      })}>{name}</button>),
}));

it('prévisualise, annule, signale les conflits et exige une confirmation avant retrait', async () => {
  const vessel = { name: 'LANDEMER', id: 8 };
  const item = { id: 1, title: 'SART', vessel_id: vessel.id, vessel_name: vessel.name, designation_id: null } as LsaItem;
  const positions = () => lsaLocations(vessel, [item], { types: [], designations: [] });
  const save = vi.fn().mockRejectedValueOnce(new Error('Fiche modifiée')).mockResolvedValue(undefined);
  const component = () => <LsaPlanDialog vessel={vessel.name} items={[item]} locations={positions()}
    initial={{ id: 1, index: 0 }} onClose={vi.fn()} onOpenItem={vi.fn()} onSave={save} />;
  const { rerender } = render(component());
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Déplacer le repère'); click('Coque'); click('Annuler');
  expect(save).not.toHaveBeenCalled();
  click('Déplacer le repère'); click('Zone cuisine'); click('Enregistrer la position');
  expect(await screen.findByRole('alert')).toHaveTextContent('Fiche modifiée');
  const point = { deck: 'below', part: 'Zone cuisine', x: .5, y: .5, height: 1 };
  expect(save).toHaveBeenCalledWith(item, 'item', point);
  click('Enregistrer la position');
  await screen.findByText('Repère enregistré.');
  item.plan_positions = { item: point };
  rerender(component());
  expect(screen.getByText('Position administrateur · Zone cuisine')).toBeVisible();
  click('Retirer la position manuelle');
  expect(save).toHaveBeenCalledTimes(2);
  click('Confirmer le retrait');
  await screen.findByText('Position manuelle retirée.');
  expect(save).toHaveBeenLastCalledWith(item, 'item', null);
});

it('garde la fiche de la zone et évite d’ouvrir la fiche précédente après un clic sans correspondance', () => {
  const vessel = { name: 'LANDEMER', id: 8 };
  const shared = { vessel_id: vessel.id, vessel_name: vessel.name, designation_id: null };
  const items = [
    { ...shared, id: 1, title: 'Extincteurs', model: 'Poudre 6 kg', notes: 'Extincteur cuisine' },
    { ...shared, id: 2, title: 'SART' },
  ] as LsaItem[];
  const locations = lsaLocations(vessel, items, { types: [], designations: [] });
  const open = vi.fn();
  render(<LsaPlanDialog vessel={vessel.name} items={items} locations={locations}
    initial={{ id: 1, index: 0 }} onClose={vi.fn()} onOpenItem={open} />);
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Coque');
  expect(screen.getByText(/Aucune fiche/)).toBeVisible();
  click('Voir la fiche');
  expect(open).not.toHaveBeenCalled();
  click('Zone cuisine');
  expect(screen.queryByText(/Aucune fiche/)).toBeNull();
  click('Voir la fiche');
  expect(open).toHaveBeenLastCalledWith(1);
  click('Coque');
  click('Balise de détresse SART');
  click('Voir la fiche');
  expect(open).toHaveBeenLastCalledWith(2);
});
