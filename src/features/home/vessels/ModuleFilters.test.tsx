import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  expect(menu.getAllByRole('group').map(group => [
    group.getAttribute('aria-label'), within(group).getAllByRole('button').map(button => button.textContent),
  ])).toEqual([
    ['Ressources Humaines', ['Équipage']],
    ['Sécurité', ['Permis de travail', 'Accidents', 'Presque accidents', 'Situations dangereuses', 'Sécurité LSA',
      'Pharmacie', 'Registre médical', 'Exercices', 'Produits chimiques']],
    ['Maintenance', ['Équipements', 'Maintenance', 'Soutes', 'Achats', 'Treuils et remorques']],
    ['Documents', ['Certificats / Prescription', 'Procédures QHSE', 'Audits ISM', 'Audits eCMID', 'Audits OVID']],
  ]);
  expect(menu.getAllByRole('button')).toHaveLength(Object.keys(layers).length);
});

it('masque les groupes inaccessibles et conserve les sélections entre catégories', () => {
  render(<Filters available={['certificates', 'pharmacy']} />);
  const toggle = screen.getByRole('button', { name: 'Filtre' });
  fireEvent.click(toggle);
  expect(screen.queryByRole('group', { name: 'Ressources Humaines' })).toBeNull();
  expect(screen.queryByRole('group', { name: 'Maintenance' })).toBeNull();
  expect(screen.queryByRole('button', { name: layers.crew })).toBeNull();
  expect(screen.queryByRole('button', { name: /Audits/ })).toBeNull();
  fireEvent.click(within(screen.getByRole('group', { name: 'Sécurité' })).getByRole('button', { name: 'Pharmacie' }));
  fireEvent.click(within(screen.getByRole('group', { name: 'Documents' })).getByRole('button', { name: 'Certificats / Prescription' }));
  expect(toggle.textContent).toBe('Filtre (2)');
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Effacer' }));
  expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0);
  expect(toggle.textContent).toBe('Filtre');
  expect(toggle).toHaveFocus();
});

it('sélectionne au clavier et rend le focus au filtre sans fermer le navire', async () => {
  const user = userEvent.setup();
  let closed = false;
  render(<div onKeyDown={event => { if (event.key === 'Escape') closed = true; }}>
    <Filters available={['ecmid', 'ovid']} />
  </div>);
  const toggle = screen.getByRole('button', { name: 'Filtre' });
  await user.tab();
  await user.keyboard('{Enter}');
  expect(toggle).toHaveAttribute('aria-controls', screen.getByRole('group', { name: 'Filtres par catégorie' }).id);
  await user.tab();
  expect(screen.getByRole('button', { name: 'Audits eCMID' })).toHaveFocus();
  await user.keyboard(' ');
  await user.tab();
  await user.keyboard('{Enter}');
  expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(2);
  await user.keyboard(' {Escape}');
  expect(closed).toBe(false);
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(toggle).toHaveTextContent('Filtre (1)');
  await user.keyboard('{Escape}');
  expect(closed).toBe(true);
});
