import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { createQhseEventsPreview } from '../../preview/qhseEventsPreview';
import type { ShipHit } from '../../workPermits/vesselPlans';
import { loadWorkPermits } from '../../workPermits/workPermitQueries';
import VesselWorkspace from './VesselWorkspace';
import type { Activity, Layer } from './vesselActivity';

vi.mock('../../lsa/useVesselLsaObjects', () => ({ useVesselLsaObjects: () => undefined }));
vi.mock('./onboardObjects', () => ({ buildOnboardObjects: () => ({
  anchors: new Map([['person-7', { name: 'home/person-7', key: '3d-main', point: { x: .6, y: .5 }, height: 2 }]]),
  modelNames: new Map(),
  modelParts: new Map([['Coursive', new Set(['main'])]]),
}) }));
vi.mock('../../workPermits/shipScene', () => ({
  createShipScene: (canvas: HTMLCanvasElement, _: unknown, onPick: (hit: ShipHit) => void) => {
    const hitTest = (x: number, y: number) => ({ name: x === .7 ? 'Coursive' : 'Treuil arrière', key: '3d-main', point: { x, y }, height: 4.12 });
    const pick = (event: MouseEvent) => onPick(hitTest(event.clientX / 100, event.clientY / 100));
    canvas.addEventListener('click', pick);
    return { hitTest, update: vi.fn(), setEquipment: vi.fn(), setLevel: vi.fn(), setTankLevels: vi.fn(), framePoint: vi.fn(),
      dispose: () => canvas.removeEventListener('click', pick) };
  },
}));

it('garde la maquette ouverte en consultant et en liant un plan à une pièce sélectionnée', async () => {
  const vessel = { id: 8, name: 'GOURY', lengthOverall: 30.62, crew: [] };
  const plan = { plan_key: 'pl_1', title: 'Plans des coursives', category: 'Structure',
    file_name: 'Structure.pdf', drive_file_id: 'abcdefg12345' };
  const inventory = { data: { can_manage: true, plans: [plan], assignments: [], schematics: [] }, error: null };
  const rpc = vi.fn().mockResolvedValueOnce(inventory).mockResolvedValueOnce(inventory)
    .mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce(inventory);
  const client = { rpc } as unknown as SupabaseClient;
  const router = createMemoryRouter([{ path: '*', element: <VesselWorkspace client={client} vessel={vessel}
    viewer={{ roles: ['armement'], personId: 3, moduleKeys: ['home', 'fleet'] }}
    filters={{ available: ['machinery'], selected: [], byVessel: [], onSelect: vi.fn() }}
    crewActions={{ showMenu: vi.fn(), open: vi.fn() }} activity={[]} permits={[]} items={[]} incomplete={false} onChange={vi.fn()} /> }]);
  render(<RouterProvider router={router} />);
  await screen.findByLabelText('Pont affiché', {}, { timeout: 8000 });
  const canvas = screen.getByLabelText('Maquette 3D de GOURY');
  const panel = within(screen.getByLabelText('Détail du navire'));
  expect(screen.queryByRole('button', { name: 'Plans du navire' })).toBeNull();
  fireEvent.click(panel.getByRole('button', { name: 'Plans' }));
  expect(await screen.findByRole('link', { name: plan.title }, { timeout: 8000 })).toBeVisible();
  fireEvent.click(panel.getByRole('button', { name: 'Filtres des plans' }));
  expect(panel.getByLabelText('Élément du navire')).toHaveValue('');
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(canvas, { clientX: 70, clientY: 72 });
  fireEvent.click(screen.getByRole('button', { name: /Plans de Coursive/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Affecter ' + plan.title }));
  await screen.findByText(/Plan affecté à Coursive/);
  expect(rpc).toHaveBeenCalledWith('set_vessel_plan_assignment', expect.objectContaining({
    p_vessel_id: 8, p_section: 'part', p_element_key: '3d-main/Coursive', p_assigned: true,
  }));
  expect(screen.getByLabelText('Maquette 3D de GOURY')).toBe(canvas);
});

async function workspace(assigned = true) {
  const vessel = { id: 8, name: 'GOURY', lengthOverall: 30.62, crew: [] };
  const records = createQhseEventsPreview(() => [], [vessel]);
  const client = (assigned ? records : { ...records, rpc: async () => ({ data: [], error: null }) }) as unknown as SupabaseClient;
  const onChange = vi.fn();
  const router = createMemoryRouter([{ path: '*', element: <VesselWorkspace client={client} vessel={vessel}
    viewer={{ roles: ['marin'], personId: 2, moduleKeys: ['workPermits'] }}
    filters={{ available: ['permits', 'accident', 'near_miss', 'hazard'], selected: [], byVessel: [], onSelect: vi.fn() }}
    crewActions={{ showMenu: vi.fn(), open: vi.fn() }} activity={[]} permits={[]} items={[]} incomplete={false} onChange={onChange} /> }],
  { initialEntries: ['/seapilot-beta'] });
  render(<RouterProvider router={router} />);
  await screen.findByLabelText('Pont affiché');
  const canvas = screen.getByLabelText('Maquette 3D de GOURY');
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 100, 100));
  if (assigned) await waitFor(() => expect(canvas).toHaveAttribute('aria-haspopup', 'menu'));
  fireEvent.contextMenu(canvas, { clientX: 30, clientY: 72 });
  const checkView = () => {
    expect(router.state.location.pathname).toBe('/seapilot-beta');
    expect(document.querySelectorAll('canvas')).toHaveLength(1);
    expect(document.querySelector('canvas')).toBe(canvas);
  };
  return { client, onChange, checkView, canvas };
}

it('ouvre le registre individuel depuis Activité et revient à la liste sans changer de vue 3D', async () => {
  const member = { personId: 7, name: 'Lou MARTIN', station: 'aft' as const, functionLabel: 'Matelot' };
  const vessel = { id: 8, name: 'GOURY', lengthOverall: 30.62, crew: [member] };
  const rpc = vi.fn().mockResolvedValue({ data: {
    person: { id: member.personId, name: member.name }, year: 2025, vessel: null,
    counts: [{ exercise_key: 'abandon-ship', exercise_name: 'Évacuation et abandon du navire', month: 3, count: 2 }],
  }, error: null });
  const client = { rpc } as unknown as SupabaseClient;
  const router = createMemoryRouter([{ path: '*', element: <VesselWorkspace client={client} vessel={vessel}
    viewer={{ roles: ['capitaine'], personId: 3, moduleKeys: ['emergencyExercises'] }}
    filters={{ available: ['crew', 'emergencyExercises'], selected: [], byVessel: [], onSelect: vi.fn() }}
    crewActions={{ showMenu: vi.fn(), open: vi.fn() }} permits={[]} items={[]} incomplete={false} onChange={vi.fn()}
    activity={[{ id: '2025-exercise-abandon-ship-7-1', layer: 'emergencyExercises', personId: 7,
      title: 'Évacuation et abandon du navire · 01/2025', detail: 'Lou MARTIN · En retard · 31/01/2025',
      to: '/modules/emergencyExercises?year=2025&person=7', tone: 'danger' }]} /> }],
  { initialEntries: ['/seapilot-beta'] });
  render(<RouterProvider router={router} />);
  await screen.findByLabelText('Pont affiché');
  const canvas = screen.getByLabelText('Maquette 3D de GOURY');
  const location = router.state.location;
  const panel = within(screen.getByLabelText('Détail du navire'));
  const alarm = () => panel.getByRole('button', { name: /Évacuation et abandon du navire/ });
  fireEvent.click(alarm());
  const register = within(await panel.findByRole('region', { name: 'Registre des exercices' }));
  expect(await register.findByText('2 exercices en 2025')).toBeVisible();
  expect(register.getByText('Lou MARTIN')).toBeVisible();
  expect(rpc).toHaveBeenCalledWith('emergency_exercises_report', {
    target_person_id: 7, target_year: 2025, target_vessel_id: null, target_population: 'current',
  });
  expect(router.state.location).toEqual(location);
  expect(screen.getByLabelText('Maquette 3D de GOURY')).toBe(canvas);
  fireEvent.click(panel.getByRole('button', { name: 'Retour au navire' }));
  expect(alarm()).toBeVisible();
  expect(panel.queryByRole('region', { name: 'Registre des exercices' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Alerte d’exercices de Lou MARTIN' }));
  expect(await panel.findByText('2 exercices en 2025')).toBeVisible();
  expect(router.state.location).toEqual(location);
  expect(screen.getByLabelText('Maquette 3D de GOURY')).toBe(canvas);
});

function renderActivities(activity: Activity[], available: Layer[], selected: Layer[] = [],
  rpc = vi.fn().mockResolvedValue({ data: [], error: null })) {
  const vessel = { id: 8, name: 'GOURY', lengthOverall: 30.62, crew: [] };
  const client = { rpc } as unknown as SupabaseClient;
  const router = createMemoryRouter([{ path: '*', element: <VesselWorkspace client={client} vessel={vessel}
    viewer={{ roles: ['capitaine'], personId: 3 }} activity={activity} permits={[]} items={[]}
    filters={{ available, selected, byVessel: [activity], onSelect: vi.fn() }} incomplete={false} onChange={vi.fn()}
    crewActions={{ showMenu: vi.fn(), open: vi.fn() }} /> }], { initialEntries: ['/seapilot-beta'] });
  render(<RouterProvider router={router} />);
  return within(screen.getByLabelText('Détail du navire'));
}

function entry(id: string, layer: Layer, tone: Activity['tone']): Activity {
  return { id, title: id, layer, tone, detail: 'GOURY', to: '/modules/' + layer + '?vessel=8' };
}

it('compte avant pagination et sépare permis et niveaux sans alerte des alarmes de la catégorie', async () => {
  const panel = renderActivities([
    ...Array.from({ length: 36 }, (_, i) => entry('Contrôle ' + i, 'certificates', 'danger')),
    entry('Visite annuelle', 'certificates', 'warning'), entry('Eau', 'tanks', 'warning'),
    entry('Gasoil', 'tanks', 'info'), entry('Soudure', 'permits', 'info'),
  ], ['certificates', 'permits', 'tanks']);
  await screen.findByLabelText('Pont affiché');
  const category = panel.getByRole('button', { name: /Certificats · 37 alertes · 36 alertes rouges · 1 alerte orange/ });
  expect(category).toHaveAttribute('aria-expanded', 'false');
  expect(panel.getByRole('button', { name: 'Soutes · 1 alerte orange · 1 soute sans alerte' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Filtre' }));
  const filters = within(screen.getByRole('group', { name: 'Filtres par catégorie' }));
  expect(filters.getByRole('button', { name: 'Certificats / Prescription' }))
    .toHaveAccessibleDescription('36 alertes rouges · 1 alerte orange');
  expect(filters.getByRole('button', { name: 'Soutes' })).toHaveAccessibleDescription('1 alerte orange');
  expect(filters.getByRole('button', { name: 'Permis de travail' })).not.toHaveAccessibleDescription();
  fireEvent.click(screen.getByRole('button', { name: 'Filtre' }));
  const permits = panel.getByRole('button', { name: 'Permis de travail · 1 permis' });
  fireEvent.click(category);
  expect(panel.getByText('Contrôle 34')).toBeVisible();
  expect(panel.queryByText('Visite annuelle')).toBeNull();
  fireEvent.click(panel.getByRole('button', { name: 'Afficher plus (2)' }));
  expect(panel.getByText('Visite annuelle')).toBeVisible();
  fireEvent.click(permits);
  expect(category).toHaveAttribute('aria-expanded', 'false');
  expect(panel.getByText('Soudure')).toBeVisible();
});

it('déplie les alarmes du registre par couleur, conserve ses liens et revient au détail filtré', async () => {
  const panel = renderActivities([
    entry('Périmé', 'pharmacy', 'danger'), entry('À renouveler', 'pharmacy', 'warning'),
    entry('Élingue', 'machinery', 'warning'), entry('À vérifier', 'certificates', 'danger'),
  ], ['pharmacy', 'machinery', 'certificates', 'medicalLogbook']);
  await screen.findByLabelText('Pont affiché');
  fireEvent.click(panel.getByRole('button', { name: 'Équipements' }));
  fireEvent.click(panel.getByRole('button', { name: 'Équipements · 1 alerte orange' }));
  expect(panel.getByText('Élingue')).toBeVisible();
  expect(panel.queryByRole('link', { name: 'Pharmacie' })).toBeNull();
  fireEvent.click(panel.getByRole('button', { name: 'Registres' }));
  expect(panel.queryByRole('button', { name: 'Équipements · 1 alerte orange' })).toBeNull();
  expect(panel.getByRole('link', { name: 'Pharmacie' })).toHaveAttribute('href', '/modules/pharmacy?vessel=8');
  expect(panel.queryByRole('button', { name: /Registre médical ·/ })).toBeNull();
  fireEvent.click(panel.getByRole('button', { name: 'Pharmacie · 1 alerte rouge' }));
  expect(panel.getByText('Périmé')).toBeVisible();
  expect(panel.queryByText('À renouveler')).toBeNull();
  fireEvent.click(panel.getByRole('button', { name: 'Pharmacie · 1 alerte orange' }));
  expect(panel.queryByText('Périmé')).toBeNull();
  fireEvent.click(panel.getByText('À renouveler'));
  expect(panel.getByRole('link', { name: 'Ouvrir la fiche' })).toHaveAttribute('href', '/modules/pharmacy?vessel=8');
  fireEvent.click(panel.getByRole('button', { name: 'Retour au navire' }));
  expect(panel.getByRole('button', { name: 'Pharmacie · 1 alerte orange' })).toHaveAttribute('aria-expanded', 'true');
  fireEvent.change(panel.getByRole('searchbox'), { target: { value: 'renouveler' } });
  expect(panel.getAllByText('À renouveler')).toHaveLength(1);
  expect(panel.queryByText('Périmé')).toBeNull();
});

it('ouvre une fiche depuis son arborescence et retrouve les branches et le focus au retour', async () => {
  const data = { gear: [], lines: [], documents: [], sfi: [{ equipment: 'Pompe arrière', code: '803.001' }] };
  const rpc = vi.fn().mockResolvedValue({ data, error: null });
  const panel = renderActivities([], ['pharmacy', 'machinery'], [], rpc);
  await screen.findByLabelText('Pont affiché');
  const tabs = within(panel.getByRole('group', { name: 'Vue du navire' }));
  expect(tabs.getAllByRole('button').map(button => button.textContent))
    .toEqual(['Activité', 'Équipage', 'Registres', 'Équipements', 'Plans']);
  fireEvent.click(tabs.getByRole('button', { name: 'Registres' }));
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.click(tabs.getByRole('button', { name: 'Équipements' }));
  const family = await panel.findByRole('button', { name: /Moteurs diesel/ });
  fireEvent.click(family);
  expect(family).toHaveAttribute('aria-expanded', 'false');
  const branch = panel.getByRole('list', { name: '80 · Ballast et assèchement' });
  fireEvent.click(within(branch).getByRole('button', { name: /Pompe arrière/ }));
  expect(await panel.findByRole('heading', { name: 'Pompe arrière' })).toBeVisible();
  const back = panel.getByRole('button', { name: 'Retour au navire' });
  expect(back).toHaveFocus();
  fireEvent.click(back);
  expect(panel.getByRole('button', { name: 'Équipements' })).toHaveAttribute('aria-pressed', 'true');
  expect(panel.getByRole('button', { name: /Moteurs diesel/ })).toHaveAttribute('aria-expanded', 'false');
  expect(panel.getByRole('button', { name: /Pompe arrière/ })).toHaveFocus();
  fireEvent.click(panel.getByRole('button', { name: 'Registres' }));
  expect(panel.queryByRole('list', { name: 'Équipements par famille SFI' })).toBeNull();
  expect(panel.getByRole('link', { name: 'Pharmacie' })).toBeVisible();
});

it('accède directement à l’arborescence filtrée et peut relancer une lecture en erreur', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: null, error: {} })
    .mockResolvedValue({ data: { gear: [], lines: [], documents: [] }, error: null });
  const panel = renderActivities([], ['pharmacy', 'machinery'], ['machinery'], rpc);
  fireEvent.click(await panel.findByRole('button', { name: 'Réessayer' }));
  expect(await panel.findByRole('button', { name: /Moteur principal/ })).toBeVisible();
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(panel.queryByRole('link', { name: 'Pharmacie' })).toBeNull();
});

it('distingue les alarmes des apparaux de celles des remorques sous le filtre de levage', async () => {
  const panel = renderActivities([
    { ...entry('Palan', 'winch', 'danger'), to: '/modules/lifting/apparaux?vessel=8&item=12' },
    { ...entry('Ligne', 'winch', 'warning'), to: '/modules/lifting/remorques?vessel=8&item=20' },
  ], ['winch', 'lsa'], ['winch']);
  expect(panel.queryByRole('button', { name: 'Plans' })).toBeNull();
  expect(panel.queryByRole('button', { name: 'Équipements' })).toBeNull();
  await screen.findByLabelText('Pont affiché');
  expect(panel.queryByText('Sécurité LSA')).toBeNull();
  expect(panel.getByRole('button', { name: 'Treuils et remorques · 1 alerte orange' })).toBeVisible();
  fireEvent.click(panel.getByRole('button', { name: 'Accessoires de levage · 1 alerte rouge' }));
  expect(panel.getByText('Palan')).toBeVisible();
  expect(panel.queryByText('Ligne')).toBeNull();
});

it.each([
  ['Permis de travail', 'permit'], ['Accident', 'accident'],
  ['Quasi-accident', 'near_miss'], ['Situation dangereuse', 'hazard'],
])('saisit et enregistre %s dans le volet du navire', async (action, kind) => {
  const { client, onChange, checkView, canvas } = await workspace();
  fireEvent.click(screen.getByRole('menuitem', { name: action }));
  const panel = within(screen.getByLabelText('Détail du navire'));
  expect(await panel.findByLabelText(/^Lieu précis/)).toHaveValue('Treuil arrière');
  checkView();
  fireEvent.change(panel.getByLabelText('Intitulé'), { target: { value: 'Contrôle du treuil' } });
  if (kind === 'permit') {
    fireEvent.click(panel.getByRole('button', { name: /Tracer une zone/ }));
    expect(panel.getByRole('button', { name: 'Enregistrer le permis' })).toBeDisabled();
    for (const [clientX, clientY] of [[10, 10], [50, 10], [50, 70]]) fireEvent.click(canvas, { clientX, clientY });
    fireEvent.click(panel.getByRole('button', { name: /Fermer la zone/ }));
  } else fireEvent.change(panel.getByLabelText('Faits observés'), { target: { value: 'Câble détendu' } });
  fireEvent.click(panel.getByRole('button', { name: /^Enregistrer (le permis|la déclaration)$/ }));
  await waitFor(() => expect(panel.queryByLabelText('Intitulé')).not.toBeInTheDocument());
  const { permits, events } = await loadWorkPermits(client);
  const point = { vessel_id: 8, title: 'Contrôle du treuil', zone: 'Treuil arrière', plan_key: '3d-main', point_x: .2, point_y: .52, point_height: 4.12 };
  if (kind === 'permit') {
    expect(permits).toMatchObject([{ ...point, status: 'draft', exclusion_zones: [
      { planKey: '3d-main', points: [{ x: .1, y: .1 }, { x: .5, y: .1 }, { x: .5, y: .7 }] },
    ] }]);
  } else {
    expect(events).toMatchObject([{ ...point, kind, description: 'Câble détendu', treatment_status: 'untreated' }]);
    expect(onChange).toHaveBeenCalledWith(events[0]);
  }
  checkView();
});

it('déplace le repère sur la même maquette sans perdre les champs saisis', async () => {
  const { client, checkView, canvas } = await workspace();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Accident' }));
  fireEvent.change(await screen.findByLabelText('Intitulé'), { target: { value: 'Chute' } });
  fireEvent.change(screen.getByLabelText('Faits observés'), { target: { value: 'Sol glissant' } });
  fireEvent.click(canvas, { clientX: 70, clientY: 40 });
  expect(screen.getByLabelText('Lieu précis')).toHaveValue('Coursive');
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la déclaration' }));
  await waitFor(() => expect(screen.queryByLabelText('Intitulé')).not.toBeInTheDocument());
  expect((await loadWorkPermits(client)).events).toMatchObject([{
    title: 'Chute', description: 'Sol glissant', zone: 'Coursive', point_x: .7, point_y: .4, plan_key: '3d-main',
  }]);
  checkView();
});

it('annule une saisie sans quitter la maquette ni écrire dans le registre', async () => {
  const { client, checkView } = await workspace();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Accident' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }));
  expect(screen.queryByLabelText('Intitulé')).not.toBeInTheDocument();
  expect((await loadWorkPermits(client)).events).toEqual([]);
  checkView();
});

it('masque la création lorsque le navire ne fait pas partie des sites QHSE autorisés', async () => {
  await workspace(false);
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});
