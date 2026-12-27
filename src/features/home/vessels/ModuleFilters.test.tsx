import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { ModuleFilters } from './VesselCard';
import { layers, type Layer } from './vesselActivity';

function Filters({ available }: { available: Layer[] }) {
  const [selected, setSelected] = useState<Layer[]>([]);
  return <ModuleFilters available={available} selected={selected} onSelect={setSelected} />;
}

it('présente chaque filtre une seule fois dans les quatre catégories', () => {
  render(<Filters available={Object.keys(layers) as Layer[]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Filtre' }));
  const menu = within(screen.getByRole('group', { name: 'Filtres par catégorie' }));
  expect(menu.getAllByRole('group').map(group => group.getAttribute('aria-label'))).toEqual([
    'Vie à bord', 'Sécurité et prévention', 'Matériel et stocks', 'Documents et contrôles',
  ]);
  expect(menu.getAllByRole('button').map(button => button.textContent).sort()).toEqual(Object.values(layers).sort());
});

it('masque les groupes inaccessibles et conserve les sélections entre catégories', () => {
  render(<Filters available={['certificates', 'pharmacy']} />);
  const toggle = screen.getByRole('button', { name: 'Filtre' });
  fireEvent.click(toggle);
  expect(screen.queryByRole('group', { name: 'Sécurité et prévention' })).toBeNull();
  expect(screen.queryByRole('group', { name: 'Matériel et stocks' })).toBeNull();
  expect(screen.queryByRole('button', { name: layers.crew })).toBeNull();
  fireEvent.click(within(screen.getByRole('group', { name: 'Vie à bord' })).getByRole('button', { name: 'Pharmacie' }));
  fireEvent.click(within(screen.getByRole('group', { name: 'Documents et contrôles' })).getByRole('button', { name: 'Certificats' }));
  expect(toggle.textContent).toBe('Filtre (2)');
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Effacer' }));
  expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0);
  expect(toggle.textContent).toBe('Filtre');
});
