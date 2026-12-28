import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { ModuleFilters } from './VesselCard';
import { layers, type Activity, type Layer } from './vesselActivity';

function Filters({ available, byVessel = [] }: { available: Layer[]; byVessel?: Activity[][] }) {
  const [selected, setSelected] = useState<Layer[]>([]);
  return <ModuleFilters available={available} selected={selected} byVessel={byVessel} onSelect={setSelected} />;
}

it('compte les alertes distinctes de toute la flotte, même pour les modules non cochés', () => {
  const alert = (id: string, layer: Layer, tone: Activity['tone']): Activity =>
    ({ id, layer, tone, title: id, detail: '', to: '/modules/' + layer });
  const available: Layer[] = ['crew', 'pharmacy', 'tanks', 'permits', 'emergencyExercises'];
  const hours = { ...alert('repos', 'crew', 'danger'), crewAction: 'workingTime' as const };
  const first = [alert('stock', 'pharmacy', 'warning'), alert('date', 'pharmacy', 'danger'),
    alert('eau', 'tanks', 'info'), alert('permis', 'permits', 'info'), alert('visite', 'medicalLogbook', 'danger'),
    alert('brevet', 'crew', 'warning'), hours, alert('exercice', 'emergencyExercises', 'danger')];
  const second = [alert('trousse', 'pharmacy', 'danger'), alert('date', 'pharmacy', 'warning'),
    alert('stock', 'tanks', 'warning'), alert('brevet', 'crew', 'danger'), hours, alert('exercice', 'emergencyExercises', 'danger')];
  const { rerender } = render(<Filters available={available} byVessel={[first, second]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Filtre' }));
  const choice = (name: string) => screen.getByRole('button', { name });
  const pharmacy = choice('Pharmacie');
  expect(pharmacy).toHaveAccessibleDescription('2 alertes rouges · 1 alerte orange');
  expect(pharmacy.querySelector('.hv-alarm.is-danger')).toHaveTextContent('2');
  expect(pharmacy.querySelector('.hv-alarm.is-warning')).toHaveTextContent('1');
  expect(choice('Permis de travail').querySelector('.hv-alarm')).toBeNull();
  expect(choice('Soutes')).toHaveAccessibleDescription('1 alerte orange');
  expect(screen.queryByRole('button', { name: 'Registre médical' })).toBeNull();
  const crew = choice('Équipage');
  expect(crew).toHaveAccessibleDescription('1 alerte rouge');
  fireEvent.click(crew);
  expect(crew).toHaveAccessibleDescription('2 alertes rouges');
  expect(choice('Exercices')).toHaveAccessibleDescription('1 alerte rouge');
  expect(pharmacy).toHaveAccessibleDescription('2 alertes rouges · 1 alerte orange');
  fireEvent.click(pharmacy.querySelector('.hv-alarm.is-warning')!);
  expect(pharmacy).toHaveAttribute('aria-pressed', 'true');
  rerender(<Filters available={available} byVessel={[first]} />);
  expect(pharmacy).toHaveAccessibleDescription('1 alerte rouge · 1 alerte orange');
  expect(choice('Soutes').querySelector('.hv-alarm')).toBeNull();
  fireEvent.click(choice('Effacer'));
  expect(crew).toHaveAccessibleDescription('1 alerte orange');
});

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
