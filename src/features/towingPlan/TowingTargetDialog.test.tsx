import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { TowedDrawing } from '../projects/projectTowedDrawings';
import type { TowTarget } from './towingPlanModel';
import { TowingTargetDialog } from './TowingTargetDialog';

const original = { id: 8, name: 'Ponton', path: '8/8315c92e-c216-41da-a294-cecfb5da20d1.png' };
const profilePath = '8/b1bcb99c-1d3d-4c8f-bcb9-9db846e1ac97.jpg';
const historical: TowTarget = { ...original, kind: 'towed', x: 45, y: 134, rotation: 90 };
const apply = () => fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
const select = (value: string) => fireEvent.change(screen.getByLabelText('Élément à gauche du plan'), { target: { value } });

async function open(drawings: TowedDrawing[], target?: TowTarget) {
  const onSave = vi.fn();
  const rpc = vi.fn().mockResolvedValue({ data: drawings });
  render(<TowingTargetDialog client={{ rpc } as never} companyId={12} target={target} onClose={vi.fn()} onSave={onSave}/>);
  await screen.findByRole('option', { name: drawings[0].name });
  expect(rpc).toHaveBeenCalledWith('projects_towed_drawings', { p_company_id: 12 });
  return onSave;
}

it('sélectionne une vue de profil seule, conserve sa longueur et trie les remorqués par longueur', async () => {
  const profileOnly = { ...original, path: '', profilePath, lengthOverallM: 42.75 };
  const onSave = await open([
    { id: 7, name: 'Annexe', path: '7/4614e02c-e537-43b4-9ccd-18260d50e49d.png', lengthOverallM: 12 }, profileOnly,
  ]);
  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Aucun', 'Bouée', 'Ponton', 'Annexe']);
  select(profilePath);
  expect(screen.getByText('Vue de profil · Longueur hors tout 42,75 m')).toBeVisible();
  apply();
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ ...profileOnly, kind: 'towed' }));
});

it('permet d’adopter un profil ajouté après la sauvegarde sans modifier l’ancienne paire de dessins', async () => {
  const latest = { ...original, profilePath, lengthOverallM: 27 };
  const onSave = await open([latest], historical);
  expect(screen.getByRole('option', { name: /Dessin enregistré/ })).toHaveProperty('selected', true);
  apply();
  expect(onSave).toHaveBeenLastCalledWith({ ...historical, lengthOverallM: 27 });
  select(latest.path);
  apply();
  expect(onSave).toHaveBeenLastCalledWith({ ...historical, ...latest });
  expect(historical).not.toHaveProperty('profilePath');
});

it('distingue deux révisions de profil sans vue en plan', async () => {
  const snapshot = { ...historical, path: '', profilePath };
  const updated = { ...original, path: '', profilePath: '8/cfe56c3b-5111-4eb6-84ff-b28ae20a6a22.png' };
  const onSave = await open([updated], snapshot);
  apply();
  expect(onSave).toHaveBeenLastCalledWith(snapshot);
  select(updated.profilePath);
  apply();
  expect(onSave).toHaveBeenLastCalledWith({ ...snapshot, ...updated });
});

it('ne remplace jamais silencieusement la longueur enregistrée d’une version historique', async () => {
  const snapshot = { ...historical, lengthOverallM: 20 };
  const onSave = await open([{ ...original, lengthOverallM: 23 }], snapshot);
  apply();
  expect(onSave).toHaveBeenLastCalledWith(snapshot);
  select(original.path);
  apply();
  expect(onSave).toHaveBeenLastCalledWith({ ...snapshot, lengthOverallM: 23 });
});
