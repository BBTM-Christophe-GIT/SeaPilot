import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { TowedDrawing } from '../projects/projectTowedDrawings';
import type { TowTarget } from './towingPlanModel';
import { TowingTargetTools } from './TowingTargetDialog';

const original = { id: 8, name: 'Ponton', path: '8/8315c92e-c216-41da-a294-cecfb5da20d1.png' };
const profilePath = '8/b1bcb99c-1d3d-4c8f-bcb9-9db846e1ac97.jpg';
const historical: TowTarget = { ...original, kind: 'towed', x: 45, y: 134, rotation: 90 };
const automatic = { v: 1, length: 28, breadth: 9.5, draft: null, bow: false, spud: true } as const;
const generated = { ...original, path: '', lengthOverallM: automatic.length, automatic };

const select = (value: string) => fireEvent.change(screen.getByLabelText('Élément à gauche du plan'), { target: { value } });

async function open(drawings: TowedDrawing[], target?: TowTarget) {
  const onSave = vi.fn();
  const rpc = vi.fn().mockResolvedValue({ data: drawings });
  const client = { rpc } as never;
  function Editor() {
    const [current, setCurrent] = useState(target);
    return <TowingTargetTools client={client} companyId={12} target={current} disabled={false}
      onSave={next => { onSave(next); setCurrent(next); }}/>;
  }
  render(<Editor/>);
  await screen.findByRole('option', { name: drawings[0].name });
  expect(rpc).toHaveBeenCalledWith('projects_towed_drawing_sources', { p_company_id: 12 });
  return onSave;
}

it('trie les remorqués par nom et conserve la longueur du profil sélectionné', async () => {
  const profileOnly = { ...original, path: '', profilePath, lengthOverallM: 42.75 };
  const onSave = await open([
    profileOnly,
    { ...generated, id: 10, name: 'Écluse 10' },
    { ...generated, id: 2, name: 'ecluse 2' },
    { id: 7, name: 'Annexe', path: '7/4614e02c-e537-43b4-9ccd-18260d50e49d.png', lengthOverallM: 12 },
  ]);
  expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Aucun', 'Bouée', 'Annexe', 'ecluse 2', 'Écluse 10', 'Ponton']);
  select(profilePath);
  expect(screen.getByText('Vue de profil · Longueur hors tout 42,75 m')).toBeVisible();
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ ...profileOnly, kind: 'towed' }));
});

it('filtre dès les premières lettres sans perdre le tri, la version enregistrée ni les choix spéciaux', async () => {
  const user = userEvent.setup();
  const onSave = await open([
    generated,
    { ...generated, id: 10, name: 'Écluse 10' },
    { ...generated, id: 2, name: 'ecluse 2' },
    { ...generated, id: 3, name: 'Grande écluse' },
  ], historical);
  const search = screen.getByRole('searchbox', { name: 'Rechercher un remorqué' });
  const list = screen.getByLabelText('Élément à gauche du plan') as HTMLSelectElement;
  const names = () => Array.from(list.options, option => option.text);
  await user.type(search, '  é C l ');
  expect(names()).toEqual(['Aucun', 'Bouée', 'Ponton · Dessin enregistré', 'ecluse 2', 'Écluse 10']);
  expect(list).toHaveValue('saved');
  expect(screen.getByRole('status')).toHaveTextContent('2 remorqués trouvés');
  await user.keyboard('{Enter}');
  expect(list).toHaveFocus();
  expect(onSave).not.toHaveBeenCalled();
  await user.keyboard('{Escape}');
  expect(search).toHaveValue('');
  expect(names()).toContain('Grande écluse');
  expect(list).toHaveValue('saved');
});

it('conserve le remorqué choisi même si la recherche ne donne plus de résultat', async () => {
  const user = userEvent.setup();
  const onSave = await open([original, { ...generated, id: 2, name: 'Écluse 2' }]);
  const search = screen.getByRole('searchbox', { name: 'Rechercher un remorqué' });
  const list = screen.getByLabelText('Élément à gauche du plan');
  await user.type(search, 'ecluse2{ArrowDown}');
  expect(list).toHaveFocus();
  expect(screen.getByRole('status')).toHaveTextContent('1 remorqué trouvé');
  select('automatic-2');
  await user.type(search, 'xyz{Enter}');
  expect(screen.getByRole('status')).toHaveTextContent('Aucun remorqué ne correspond');
  expect(list).toHaveValue('automatic-2');
  expect(list).toHaveDisplayValue('Écluse 2 · Sélection actuelle');
  expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'towed', id: 2, name: 'Écluse 2' }));
});

it('permet d’adopter un profil ajouté après la sauvegarde sans modifier l’ancienne paire de dessins', async () => {
  const latest = { ...original, profilePath, lengthOverallM: 27 };
  const onSave = await open([latest], historical);
  expect(screen.getByRole('option', { name: /Dessin enregistré/ })).toHaveProperty('selected', true);
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText(/Longueur hors tout non renseignée/)).toBeVisible();
  select(latest.path);
  expect(onSave).toHaveBeenLastCalledWith({ ...historical, ...latest });
  expect(historical).not.toHaveProperty('profilePath');
});

it('distingue deux révisions de profil sans vue en plan', async () => {
  const snapshot = { ...historical, path: '', profilePath };
  const updated = { ...original, path: '', profilePath: '8/cfe56c3b-5111-4eb6-84ff-b28ae20a6a22.png' };
  const onSave = await open([updated], snapshot);
  expect(onSave).not.toHaveBeenCalled();
  select(updated.profilePath);
  expect(onSave).toHaveBeenLastCalledWith({ ...snapshot, ...updated });
});

it('ne remplace jamais silencieusement la longueur enregistrée d’une version historique', async () => {
  const snapshot = { ...historical, lengthOverallM: 20 };
  const onSave = await open([{ ...original, lengthOverallM: 23 }], snapshot);
  expect(onSave).not.toHaveBeenCalled();
  select(original.path);
  expect(onSave).toHaveBeenLastCalledWith({ ...snapshot, lengthOverallM: 23 });
});

it('sélectionne et oriente un remorqué sans fichier parmi plusieurs vues automatiques', async () => {
  const second = { ...generated, id: 9, name: 'Chaland' };
  const onSave = await open([generated, second]);
  const item = screen.getByRole('option', { name: second.name }) as HTMLOptionElement;
  select(item.value);
  expect(screen.getByText(/Vues en plan et de profil automatiques · Longueur hors tout 28 m · Largeur 9,5 m/)).toBeVisible();
  expect(screen.getByText(/Tirant d’eau maximal · Non renseigné · Étrave · Non · Spud · Oui/)).toBeVisible();
  fireEvent.change(screen.getByLabelText('Rotation vers la gauche'), { target: { value: '180' } });
  expect(onSave).toHaveBeenLastCalledWith({ ...second, kind: 'towed', x: 45, y: 134, rotation: 180 });
});

it.each([
  { path: original.path, profilePath: undefined, label: 'Vue en plan fournie · Vue de profil automatique' },
  { path: '', profilePath, label: 'Vue en plan automatique · Vue de profil fournie' },
])('distingue la géométrie enregistrée de celle du projet pour « $label »', async ({ path, profilePath, label }) => {
  const snapshot = { ...historical, ...generated, path, profilePath };
  const latest = { ...generated, path, profilePath, automatic: { ...automatic, breadth: 11 } };
  const onSave = await open([latest], snapshot);
  expect(screen.getByRole('option', { name: /Dessin enregistré/ })).toHaveProperty('selected', true);
  expect(screen.getByText(/Largeur 9,5 m/)).toHaveTextContent(label);
  expect(onSave).not.toHaveBeenCalled();
  select(path || profilePath!);
  expect(screen.getByText(/Largeur 11 m/)).toHaveTextContent(label);
  expect(onSave).toHaveBeenLastCalledWith({ ...snapshot, ...latest });
  select('saved');
  expect(onSave).toHaveBeenLastCalledWith(snapshot);
});

it('conserve une ancienne vue seule même si le projet fournit maintenant une deuxième vue automatique', async () => {
  const latest = { ...generated, path: original.path };
  const snapshot = { ...historical, lengthOverallM: automatic.length };
  const onSave = await open([latest], snapshot);
  expect(onSave).not.toHaveBeenCalled();
  select(latest.path);
  expect(onSave).toHaveBeenLastCalledWith({ ...snapshot, automatic });
});

it('applique une bouée, ses réglages et son retrait immédiatement sans compromettre son nom', async () => {
  const onSave = await open([original]);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Appliquer' })).not.toBeInTheDocument();
  select('buoy');
  expect(onSave).toHaveBeenCalledExactlyOnceWith({ kind: 'buoy', name: 'Bouée', rotation: 0, x: 45, y: 134 });
  const name = screen.getByLabelText('Nom de la bouée');
  fireEvent.change(name, { target: { value: '' } });
  expect(onSave).toHaveBeenCalledTimes(1);
  fireEvent.change(name, { target: { value: 'Rade' } });
  fireEvent.change(screen.getByLabelText(/Depuis le bord gauche/), { target: { value: 52 } });
  fireEvent.change(screen.getByLabelText(/Depuis le bord supérieur/), { target: { value: 102 } });
  expect(onSave).toHaveBeenLastCalledWith({ kind: 'buoy', name: 'Rade', rotation: 0, x: 52, y: 102 });
  select('');
  expect(onSave).toHaveBeenLastCalledWith(undefined);
});

it('n’écrase pas un dessin historique quand la première lecture échoue', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ error: {} }).mockResolvedValue({ data: [original] });
  const onSave = vi.fn();
  render(<TowingTargetTools client={{ rpc } as never} companyId={12} target={historical} disabled={false} onSave={onSave}/>);
  await screen.findByRole('alert');
  const list = screen.getByLabelText('Élément à gauche du plan');
  expect(list).toHaveValue('saved');
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
  await screen.findByRole('option', { name: 'Ponton' });
  expect(list).toHaveValue(original.path);
  expect(onSave).not.toHaveBeenCalled();
});

it('désactive les champs pendant l’enregistrement du brouillon', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: [original] });
  render(<TowingTargetTools client={{ rpc } as never} companyId={12} target={historical} disabled onSave={vi.fn()}/>);
  await screen.findByRole('option', { name: 'Ponton' });
  expect(screen.getByRole('searchbox')).toBeDisabled();
  expect(screen.getByLabelText('Élément à gauche du plan')).toBeDisabled();
  expect(screen.getByLabelText('Rotation vers la gauche')).toBeDisabled();
});

it('garde le remorqué parallèle au remorqueur à couple', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: [original] });
  const target = { ...historical, rotation: 0 } as const;
  render(<TowingTargetTools client={{ rpc } as never} companyId={12} target={target} disabled={false} alongside onSave={vi.fn()}/>);
  await screen.findByRole('option', { name: 'Ponton' });
  expect(screen.getByRole('option', { name: '0°' })).toBeEnabled();
  expect(screen.getByRole('option', { name: '90°' })).toBeDisabled();
  expect(screen.getByRole('option', { name: '180°' })).toBeEnabled();
  expect(screen.getByRole('option', { name: '270°' })).toBeDisabled();
});
