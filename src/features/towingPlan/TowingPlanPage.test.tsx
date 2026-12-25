import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob } from '../../lib/elementPng';
import type { AppShellOutletContext } from '../shell/AppShell';
import { fetchVesselGear, downloadVesselProfile } from '../fleet/vesselGear';
import { fetchTowedDrawings, downloadTowedDrawing } from '../projects/projectTowedDrawings';
import { fetchSymbols, saveSymbols } from './towingSymbols';
import { fetchSymbolCatalog, saveSymbolCatalog } from './towingSymbolCatalog';
import { TowingLayoutPaper } from './TowingLayoutPaper';
import { TowingPlanPage } from './TowingPlanPage';
import { loadTowingAssets } from './towingPlanAssets';
import { makeTowingDrawing } from './towingPlanDrawing';
import { exportTowingPlan, towingPlanWarnings } from './towingPlanExport';
import { marker, newTowingPlan, todayInParis } from './towingPlanModel';
import { fetchTowingPlanInventory, fetchTowingPlanVessels, type LiftingVessel, type TowingPlanItem } from './towingPlanQueries';
import { loadPlanHistory, managePlanVersion, storePlanVersion, type TowingPlanVersion } from './towingPlanVersions';

vi.mock('../fleet/vesselGear', () => ({ fetchVesselGear: vi.fn(), downloadVesselProfile: vi.fn() }));
vi.mock('../projects/projectTowedDrawings', async importOriginal => ({
  ...await importOriginal<typeof import('../projects/projectTowedDrawings')>(), fetchTowedDrawings: vi.fn(), downloadTowedDrawing: vi.fn(),
}));
vi.mock('./towingSymbols', async importOriginal => ({
  ...await importOriginal<typeof import('./towingSymbols')>(), fetchSymbols: vi.fn(), saveSymbols: vi.fn(),
}));
vi.mock('./towingSymbolCatalog', async importOriginal => ({
  ...await importOriginal<typeof import('./towingSymbolCatalog')>(), fetchSymbolCatalog: vi.fn(), saveSymbolCatalog: vi.fn(),
}));
vi.mock('./towingPlanQueries', async importOriginal => ({
  ...await importOriginal<typeof import('./towingPlanQueries')>(), fetchTowingPlanVessels: vi.fn(), fetchTowingPlanInventory: vi.fn(),
}));
vi.mock('./towingPlanVersions', () => ({ loadPlanHistory: vi.fn(), managePlanVersion: vi.fn(), storePlanVersion: vi.fn() }));
vi.mock('./TowingLayoutPaper', () => ({ TowingLayoutPaper: vi.fn(() => null) }));
vi.mock('./towingPlanAssets', () => ({ loadTowingAssets: vi.fn() }));
vi.mock('./towingPlanExport', () => ({ exportTowingPlan: vi.fn(), towingPlanWarnings: vi.fn() }));
vi.mock('./towingPlanDrawing', () => ({ makeTowingDrawing: vi.fn(async () => new Uint8Array()) }));
vi.mock('../fleetCertificates/FleetCertificatePdfPreview', () => ({ FleetCertificatePdfPreview: () => null }));
vi.mock('../../lib/elementPng', () => ({ downloadBlob: vi.fn() }));

const client = {} as SupabaseClient;
const userId = 'admin-1';
const pixel = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC'), c => c.charCodeAt(0));
const rozel: LiftingVessel = {
  id: 2, company_id: 1, name: 'LE ROZEL', acronym: 'RZL', registration_number: '', call_sign: '', registration_port: '',
};
const suroit = { ...rozel, id: 3, name: 'SUROIT', acronym: 'SUR' };
const landemer = { ...rozel, id: 1, name: 'LANDEMER', acronym: 'LDM' };
const shackle: TowingPlanItem = {
  id: 10, company_id: 1, vessel_id: rozel.id, kind: 'lifting', reference: '101', description: 'Manille de test',
  active: true, material_type: 'Manilles', swl_tonnes: null, serial_number: 'REP-A', service_version: 2, assignment_version: 3,
  location: '', notes: '', source_label: '', updated_at: '', latestEntry: null, certificates: [],
};
const equipment: TowingPlanItem[] = [
  shackle, { ...shackle, id: 11, reference: '102', serial_number: 'REP-B' },
  { ...shackle, id: 12, kind: 'towing', reference: '103', description: 'Cordage de test', serial_number: 'REP-C' },
];

function version(n: number): TowingPlanVersion {
  return {
    id: n, company_id: 1, vessel_id: rozel.id, plan_id: 'plan-rozel', version: n,
    title: 'Plan historique ' + n, created_on: '2026-03-19', saved_at: '2026-04-0' + n + 'T09:00:00Z',
    payload: newTowingPlan(rozel.name), created_by: userId,
  };
}

function mount(overrides: Partial<AppShellOutletContext> = {}, url = '/') {
  const context: AppShellOutletContext = {
    client, userId, roles: ['admin'], previewMode: false, currentPerson: null, ...overrides,
  };
  render(<MemoryRouter initialEntries={[url]}><Routes><Route element={<Outlet context={context}/>}>
    <Route index element={<TowingPlanPage/>}/>
  </Route></Routes></MemoryRouter>);
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const change = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const displayedPlan = () => vi.mocked(TowingLayoutPaper).mock.lastCall?.[0].plan;

function openTool(name: string) {
  const tools = screen.getByRole('region', { name: 'Outils de conception' });
  const summary = within(tools).getByText(name, { selector: 'summary' });
  const section = summary.closest('details')!;
  if (!section.open) fireEvent.click(summary);
  expect(section.open).toBe(true);
  return within(section);
}

async function previewPdf() {
  await waitFor(() => expect(button('Agrandir')).toBeEnabled());
  const drawing = vi.mocked(makeTowingDrawing);
  const count = drawing.mock.calls.length;
  fireEvent.click(button('Agrandir'));
  const dialog = within(screen.getByRole('dialog'));
  await waitFor(() => expect(drawing).toHaveBeenCalledTimes(count + 1));
  fireEvent.click(dialog.getByRole('button', { name: 'Fermer' }));
  return drawing.mock.calls[count];
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchSymbols).mockResolvedValue({});
  vi.mocked(fetchSymbolCatalog).mockResolvedValue({ revision: 0, designs: {} });
  vi.mocked(fetchVesselGear).mockResolvedValue({ gear: [], profilePath: undefined, planPath: undefined });
  vi.mocked(fetchTowedDrawings).mockResolvedValue([]);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:preview');
    static revokeObjectURL = vi.fn();
  });
  vi.mocked(fetchTowingPlanVessels).mockResolvedValue([landemer, rozel, suroit]);
  vi.mocked(fetchTowingPlanInventory).mockImplementation(async (_, vessel) => ({
    vessel, items: vessel.id === rozel.id ? equipment : [], latestInspection: null, entries: [],
  }));
  vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [], local: false });
  vi.mocked(storePlanVersion).mockImplementation(async (_, __, ___, vesselId, planId, expected, title, payload) => ({
    ...version(expected + 1), vessel_id: vesselId, plan_id: planId, title, payload,
  }));
  vi.mocked(loadTowingAssets).mockResolvedValue({});
  vi.mocked(towingPlanWarnings).mockReturnValue([]);
});
afterEach(() => vi.unstubAllGlobals());

describe('Éditeur du plan de remorquage', () => {
  it('renomme le câble pour la société et ne sauvegarde dans le plan que la révision du catalogue', async () => {
    const designs = { wire: { label: 'Filin acier' } };
    vi.mocked(saveSymbolCatalog).mockResolvedValue({ revision: 1, designs });
    mount();
    await screen.findByLabelText('Remorqueur');
    fireEvent.click(button('Symboles'));
    fireEvent.click(button('Modifier les noms et les images'));
    change(screen.getByLabelText('Nom · Câble acier'), 'Filin acier');
    fireEvent.click(button('Enregistrer les noms et images'));
    await screen.findByText(/Noms et images enregistrés/);
    expect(saveSymbolCatalog).toHaveBeenCalledWith(client, 1, 0, designs);
    const [plan, , , , , images] = await previewPdf();
    expect(plan).toMatchObject({ symbolRevision: 1 });
    expect(images).toEqual(designs);
    fireEvent.click(button(/Enregistrer V01/));
    await waitFor(() => expect(storePlanVersion).toHaveBeenCalledTimes(1));
    const saved = vi.mocked(storePlanVersion).mock.calls[0][7];
    expect(saved).toMatchObject({ symbolRevision: 1 });
    expect(JSON.stringify(saved)).not.toContain('Filin acier');
  });

  it('assemble les trois connexions sur la plaque et conserve les matériels et leurs repères à la réouverture', async () => {
    const items = ['Dyneema', 'Câble', 'Manille 1', 'Manille 2', 'Plaque', 'Manille 3', 'Câble 2'].map((description, i) =>
      ({ ...shackle, id: i + 1, reference: 'R' + (i + 1), swl_tonnes: i + 1, mbl_tonnes: i + 8, description }));
    vi.mocked(fetchTowingPlanInventory).mockResolvedValue({ vessel: rozel, items, latestInspection: null, entries: [] });
    mount();
    await screen.findByLabelText('Remorqueur');
    fireEvent.click(button('Assembler la patte d’oie · Ligne 1'));
    change(screen.getByLabelText('Type du brin bâbord'), 'dyneema');
    change(screen.getByLabelText('Type du brin tribord'), 'wire');
    change(screen.getByLabelText('Matériel du brin bâbord'), '1');
    expect(within(screen.getByLabelText('Matériel du brin tribord')).queryByText(/R1 ·/)).not.toBeInTheDocument();
    change(screen.getByLabelText('Matériel du brin tribord'), '2');
    for (const [label, id] of [['Manille bâbord', '3'], ['Manille tribord', '4'], ['Identifier la plaque', '5'], ['Manille de sortie', '6']]) {
      const box = screen.getByRole('checkbox', { name: label }) as HTMLInputElement;
      if (!box.checked) fireEvent.click(box);
      change(screen.getByLabelText('Matériel · ' + label), id);
    }
    change(screen.getByLabelText('Liaison en sortie'), 'wire');
    change(screen.getByLabelText('Matériel de sortie'), '7');
    fireEvent.click(button('Appliquer l’assemblage'));
    expect(button(/04.*Plaque triangulaire/)).toHaveTextContent('R5');
    const preview = within(screen.getByRole('region', { name: 'Prévisualisation' }));
    expect(await preview.findByLabelText('Longueur des brins (m)')).toBeVisible();
    const composition = preview.getByRole('group', { name: 'Composition de la patte d’oie' });
    expect(composition).toHaveTextContent(/Bâbord.*R1.*Tribord.*R2/);
    expect(composition).toHaveTextContent(/Plaque triangulaire.*R5.*3 × Manille.*R3 \/ R4 \/ R6/);
    fireEvent.click(button('Assembler la patte d’oie · Ligne 1'));
    expect(screen.getByLabelText('Matériel du brin tribord')).toHaveValue('2');
    expect(screen.getByLabelText('Matériel de sortie')).toHaveValue('7');
    fireEvent.click(button('Appliquer l’assemblage'));
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    const { markers } = vi.mocked(storePlanVersion).mock.calls[0][7] as ReturnType<typeof newTowingPlan>;
    expect(markers.map(m => m.symbol)).toEqual(['bridle', 'shackle', 'shackle', 'plate', 'shackle', 'wire', 'line', 'shackle', 'wire', 'winch']);
    expect(markers[0].legSymbols).toEqual(['dyneema', 'wire']);
    expect(markers.flatMap(m => m.items.map(i => i.id))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(markers[3].items[0]).toMatchObject({ swl: '5 t', mbl: '12 tf' });
  });

  it('ouvre le dernier instantané du plan depuis la fiche du navire', async () => {
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [version(2), version(1)], local: false });
    mount({}, '/?navire=2&plan=plan-rozel');
    expect(await screen.findByLabelText('Intitulé du plan')).toHaveValue('Plan historique 2');
    expect(button('Enregistrer V03')).toBeDisabled();
  });

  it('cible le bon navire depuis sa fiche', async () => {
    mount({}, '/?navire=1');
    expect(await screen.findByLabelText('Remorqueur')).toHaveValue('1');
    expect(loadPlanHistory).toHaveBeenCalledWith(client, userId, 1);
  });

  it('partage la correspondance par catégorie et reprend les charges de chaque pièce sur une autre ligne', async () => {
    const item = { ...shackle, mbl_tonnes: 7.5, swl_tonnes: 1.25, accessory_code: 'SH' };
    vi.mocked(fetchTowingPlanInventory).mockResolvedValue({ vessel: rozel, items: [item], latestInspection: null, entries: [] });
    mount();
    await screen.findByLabelText('Remorqueur');
    fireEvent.click(button('Symboles'));
    change(screen.getByLabelText('Manilles'), 'plate');
    fireEvent.click(button('Enregistrer les symboles'));
    await screen.findByText('Symboles enregistrés pour la société.');
    expect(saveSymbols).toHaveBeenCalledWith(client, 1, { 'lifting:SH': 'plate' });
    fireEvent.click(button('Ajouter une ligne'));
    fireEvent.click(screen.getByRole('button', { name: /^101/ }));
    expect(screen.getByLabelText('CMU / SWL')).toHaveValue('≈ 1 t');
    expect(screen.getByLabelText('CMU / SWL')).toHaveAttribute('title', 'Avant arrondi · 1,25 t');
    expect(screen.getByLabelText('CRM / MBL')).toHaveValue('7,5 tf');
    expect(screen.getByLabelText('Nom du repère')).toHaveValue('Plaque triangulaire');
    fireEvent.click(button('Appliquer'));
    expect(button(/07.*Plaque triangulaire/)).toHaveTextContent('101');
    fireEvent.click(button(/02.*Manille lyre/));
    expect(screen.getByRole('button', { name: /^101/ })).toBeDisabled();
    fireEvent.click(button('Annuler'));
    change(screen.getByLabelText('Ligne à régler'), '1');
    expect(screen.queryByLabelText('Angle graphique en degrés')).not.toBeInTheDocument();
    fireEvent.click(button('Supprimer la ligne 2'));
    fireEvent.click(button('Supprimer la ligne'));
    expect(screen.queryByText('Ligne 2')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Ligne à régler')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Angle graphique en degrés')).toBeVisible();
  });

  it('calcule l’angle et permet de placer une bouée sur un deuxième plan renommé sans toucher au premier', async () => {
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [version(2), version(1)], local: false });
    mount();
    change(await screen.findByLabelText('Plans du navire'), 'plan-rozel');
    fireEvent.click(button('Nouveau plan'));
    fireEvent.click(button(/01.*Patte/));
    change(screen.getByLabelText('Longueur de chaque brin (m)'), '12,5');
    expect(button('Appliquer')).toBeDisabled();
    change(screen.getByLabelText('Écartement des points de connexion (m)'), '12,5');
    change(screen.getByLabelText(/Limite du montage/), '55');
    expect(screen.getByText(/60°.*Limite dépassée/)).toBeInTheDocument();
    fireEvent.click(button('Appliquer'));
    const target = openTool('Remorqué');
    await target.findByText(/Ajoutez une vue en plan ou de profil/);
    change(target.getByLabelText('Élément à gauche du plan'), 'buoy');
    change(target.getByLabelText(/Depuis le bord gauche/), '52');
    expect(screen.queryByLabelText('Position du remorqueur')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    const created = await vi.mocked(storePlanVersion).mock.results[0].value;
    vi.mocked(managePlanVersion).mockResolvedValue([{ ...created, plan_name: 'Bouée de travail' }, version(2), version(1)]);
    fireEvent.click(button('Renommer'));
    change(screen.getByLabelText('Nouveau nom'), 'Bouée de travail');
    fireEvent.click(button('Enregistrer le nom'));
    await screen.findByText('Plan renommé.');
    expect(storePlanVersion).toHaveBeenCalledOnce();
    expect(created.plan_id).not.toBe('plan-rozel');
    expect(managePlanVersion).toHaveBeenCalledWith(client, userId, false, rozel.id, created, 'rename_plan', 'Bouée de travail', undefined);
    expect(screen.getByLabelText('Plans du navire')).toHaveTextContent('Bouée de travail');
    const saved = created.payload as ReturnType<typeof newTowingPlan>;
    expect(saved.target).toMatchObject({ x: 52, kind: 'buoy' });
    expect(saved.markers[0].bridle).toEqual({ port: 12.5, starboard: 12.5, spacing: 12.5, limit: 55 });
    expect(within(screen.getByLabelText('Plans du navire')).getAllByRole('option')).toHaveLength(2);
  });

  it('regroupe les outils dans le volet déployable et conserve les déplacements directs sur le schéma', async () => {
    mount();
    const tools = await screen.findByRole('region', { name: 'Outils de conception' });
    const preview = within(screen.getByRole('region', { name: 'Prévisualisation' }));
    const ribbon = screen.getByRole('navigation', { name: 'Commandes du plan de remorquage' });
    expect(ribbon).not.toContainElement(tools);
    const sections = within(tools).getAllByText(/.+/, { selector: '.tp-tool-section > summary' });
    expect(sections.map(s => s.textContent)).toEqual([
      'Train de remorque', 'Vues', 'Apparaux de levage', 'Remorqué', 'Deuxième remorqueur', 'Quai',
    ]);
    expect(sections[0].closest('details')).toHaveAttribute('open');
    const train = openTool('Train de remorque');
    expect(train.getByRole('button', { name: 'Symboles' })).toBeVisible();
    expect(train.getByRole('button', { name: 'Ajouter une ligne' })).toBeEnabled();
    fireEvent.click(sections[0]);
    expect(sections[0].closest('details')).not.toHaveAttribute('open');
    expect(openTool('Vues').getByLabelText('Vues du remorqueur')).toBeVisible();
    expect(openTool('Apparaux de levage').getByText('Équipements à afficher')).toBeVisible();
    expect(fetchTowedDrawings).not.toHaveBeenCalled();
    const target = openTool('Remorqué');
    expect(await target.findByLabelText('Rechercher un remorqué')).toBeVisible();
    expect(target.getByLabelText('Élément à gauche du plan')).toBeVisible();
    expect(openTool('Quai').getByRole('checkbox', { name: 'Afficher le quai' })).not.toBeChecked();
    for (const name of ['Vues et apparaux', 'Remorqué ou bouée']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(preview.queryByRole('button', { name: 'Symboles' })).not.toBeInTheDocument();
    expect(preview.queryByRole('heading', { name: 'Remorqueur · LE ROZEL' })).not.toBeInTheDocument();
    const handle = await preview.findByRole('button', { name: 'Déplacer · Remorqueur · LE ROZEL' });
    expect(handle).toBeVisible();
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(displayedPlan()?.layout?.lines?.[0].tug).toBeDefined();
    fireEvent.click(preview.getByRole('button', { name: 'Rétablir les positions de la ligne' }));
    expect(displayedPlan()?.layout?.lines?.[0].tug).toBeUndefined();
    expect(displayedPlan()?.vessel).toBe(rozel.name);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Disposition|Appliquer|Annuler)$/ })).not.toBeInTheDocument();
  });

  it('applique une seule longueur aux deux brins et recalcule leur ouverture sur le schéma', async () => {
    mount();
    const preview = within(await screen.findByRole('region', { name: 'Prévisualisation' }));
    const length = await preview.findByLabelText('Longueur des brins (m)');
    const spacing = preview.getByLabelText('Écartement (m)');
    change(length, '10');
    fireEvent.blur(length);
    change(spacing, '10');
    fireEvent.blur(spacing);
    expect(displayedPlan()?.markers[0].bridle).toMatchObject({ port: 10, starboard: 10, spacing: 10 });
    expect(preview.getByLabelText('Angle graphique en degrés')).toHaveValue(60);
    change(length, '20');
    fireEvent.blur(length);
    expect(preview.getByLabelText('Angle graphique en degrés')).toHaveValue(28.96);
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    const saved = vi.mocked(storePlanVersion).mock.calls[0][7] as ReturnType<typeof newTowingPlan>;
    expect(saved.markers[0].bridle).toMatchObject({ port: 20, starboard: 20, spacing: 10 });
    expect(saved.layout?.lines?.[0].angle).toBeUndefined();
  });

  it('actualise le brouillon et le dessin dès le déplacement ou le réglage de l’ouverture', async () => {
    mount();
    const handle = await screen.findByRole('button', { name: 'Déplacer · Remorqueur · LE ROZEL' });
    expect(button('Connexions')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
    expect(displayedPlan()?.layout?.lines?.[0].tug).toEqual({ x: 46.88, y: 50 });
    expect(screen.getByText(/Non enregistré/)).toBeInTheDocument();
    const angle = screen.getByLabelText('Angle graphique en degrés');
    const automatic = (angle as HTMLInputElement).valueAsNumber;
    change(angle, '180');
    expect(angle).toBeInvalid();
    expect(displayedPlan()?.layout?.lines?.[0].angle).toBeUndefined();
    fireEvent.blur(angle);
    expect(angle).toBeValid();
    expect(angle).toHaveValue(automatic);
    change(angle, '70');
    fireEvent.blur(angle);
    expect(displayedPlan()?.layout?.lines?.[0].angle).toBe(70);
    expect(storePlanVersion).not.toHaveBeenCalled();
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({
      layout: { lines: [{ angle: 70, tug: { x: 46.88, y: 50 } }] },
    });
    expect(button('Enregistrer V02')).toBeDisabled();
    fireEvent.click(button('Ouverture automatique'));
    // Saving remounts the drawing, whose layout is loaded asynchronously.
    await screen.findByRole('button', { name: 'Déplacer · Remorqueur · LE ROZEL' });
    expect(displayedPlan()?.layout?.lines?.[0].angle).toBeUndefined();
    expect(screen.getByLabelText('Angle graphique en degrés')).toHaveValue(automatic);
    expect(displayedPlan()?.layout?.lines?.[0].tug).toEqual({ x: 46.88, y: 50 });
    expect(button('Enregistrer V02')).toBeEnabled();
  });

  it('centre le train et le navire sans perdre leurs hauteurs manuelles ni les déplacements horizontaux', async () => {
    mount();
    await screen.findByRole('button', { name: 'Déplacer · Remorqueur · LE ROZEL' });
    const center = () => button('Centrer sur le même axe');
    expect(center()).toHaveAttribute('aria-pressed', 'false');
    const tug = () => button('Déplacer · LE ROZEL');
    const plate = () => button('Déplacer · Plaque triangulaire');
    const move = (pin: HTMLElement, key: string) => fireEvent.keyDown(pin, { key, shiftKey: true });
    fireEvent.click(button('Train de remorque'));
    move(plate(), 'ArrowUp');
    const freePlate = plate().style.top;
    fireEvent.click(button('Navires'));
    move(tug(), 'ArrowDown');
    const freeTug = tug().style.top;
    fireEvent.click(center());
    const axis = tug().style.top;
    expect(axis).not.toBe(freeTug);
    move(tug(), 'ArrowDown');
    move(tug(), 'ArrowLeft');
    expect(tug().style.top).toBe(axis);
    fireEvent.click(button('Train de remorque'));
    expect(plate().style.top).toBe(axis);
    move(plate(), 'ArrowRight');
    fireEvent.click(center());
    expect(plate().style.top).toBe(freePlate);
    fireEvent.click(button('Navires'));
    expect(tug().style.top).toBe(freeTug);
    fireEvent.click(center());
    expect(center()).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({
      layout: { centered: true, tugCenter: { x: 308.5, y: 136 }, lines: [{ rise: -2, plateOffset: 2 }] },
    });
    fireEvent.click(button('Réinitialiser la disposition'));
    expect(center()).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(displayedPlan()?.layout?.tugCenter).toBeUndefined());
    expect(displayedPlan()?.layout?.lines).toBeUndefined();
    expect(button('Enregistrer V02')).toBeEnabled();
    expect(storePlanVersion).toHaveBeenCalledOnce();
  });

  it('déplace les deux connexions en plan et la connexion commune de profil indépendamment', async () => {
    const anchors = {
      tug: { x: 42, y: 50 }, tugSide: { x: 32, y: 60 },
      port: { x: 85, y: 20 }, portSide: { x: 65, y: 30 },
      starboard: { x: 75, y: 80 }, starboardSide: { x: 65, y: 30 },
    };
    const payload = {
      ...newTowingPlan(rozel.name), view: 'both', profilePath: '2/c3ad0a1c-6e62-4b9e-97e3-4365748c46af.png',
      target: {
        kind: 'towed', id: 8, name: 'Ponton A', x: 45, y: 134, rotation: 0,
        path: '8/8315c92e-c216-41da-a294-cecfb5da20d1.png', profilePath: '8/cfe56c3b-5111-4eb6-84ff-b28ae20a6a22.png',
      },
      layout: { lines: [anchors] },
    } satisfies ReturnType<typeof newTowingPlan>;
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [{ ...version(2), payload }], local: false });
    vi.mocked(loadTowingAssets).mockResolvedValue({ drawing: pixel });
    vi.mocked(downloadVesselProfile).mockResolvedValue(pixel);
    vi.mocked(downloadTowedDrawing).mockResolvedValue(pixel);
    mount({}, '/?navire=2&plan=plan-rozel');
    const moves = [
      ['tug', 'Vue en plan · Remorqueur · LE ROZEL', 'ArrowLeft'],
      ['tugSide', 'Vue de profil · Remorqueur · LE ROZEL', 'ArrowRight'],
      ['port', 'Vue en plan · Remorqué · Bâbord', 'ArrowLeft'],
      ['starboard', 'Vue en plan · Remorqué · Tribord', 'ArrowLeft'],
      ['portSide', 'Vue de profil · Remorqué · Patte d’oie', 'ArrowRight'],
    ] as const;
    expect(await screen.findAllByRole('button', { name: /^Déplacer · / })).toHaveLength(5);
    expect(screen.getAllByRole('button', { name: /^Déplacer · Vue de profil · Remorqué/ })).toHaveLength(1);
    expect(button('Rétablir les connexions de cette vue')).toBeEnabled();
    const pins = moves.map(([, name]) => button('Déplacer · ' + name));
    const positions = () => pins.map(pin => [pin.style.left, pin.style.top]);
    // The square profile is 36 mm wide and centred at (310.5, 72) before projection.
    const profilePin = pins[1];
    const profileX = 310.5 + 36 * (anchors.tugSide.x / 100 - .5);
    const profileY = 72 + 36 * (anchors.tugSide.y / 100 - .5);
    expect(parseFloat(profilePin.style.left)).toBeCloseTo((285.1 + .29 * profileX - 10) / 4, 4);
    expect(parseFloat(profilePin.style.top)).toBeCloseTo((46.12 + .29 * profileY - 47) / 1.6, 4);
    expect(button('Enregistrer V03')).toBeDisabled();
    moves.forEach(([, , key], i) => {
      const before = positions();
      fireEvent.keyDown(pins[i], { key, shiftKey: true });
      const after = positions();
      expect(after[i]).not.toEqual(before[i]);
      after.forEach((point, j) => { if (j !== i) expect(point).toEqual(before[j]); });
    });
    expect(displayedPlan()?.layout?.lines?.[0].tugSide).toEqual({ x: 37.56, y: 60 });
    fireEvent.keyDown(profilePin, { key: 'ArrowDown' });
    expect(displayedPlan()?.layout?.lines?.[0].tugSide).toEqual({ x: 37.56, y: 60.69 });
    expect(screen.getByLabelText('Ouverture du dessin')).toBeValid();
    expect(button('Enregistrer V03')).toBeEnabled();
    fireEvent.click(button('Enregistrer V03'));
    await screen.findByText('Version 03 enregistrée.');
    const saved = vi.mocked(storePlanVersion).mock.calls[0][7] as ReturnType<typeof newTowingPlan>;
    const line = saved.layout?.lines?.[0];
    expect(line?.starboardSide).toEqual(line?.portSide);
    for (const [field, , key] of moves) {
      expect(line?.[field]?.y).toBe(field === 'tugSide' ? 60.69 : anchors[field].y);
      if (key === 'ArrowLeft') expect(line?.[field]?.x).toBeLessThan(anchors[field].x);
      else expect(line?.[field]?.x).toBeGreaterThan(anchors[field].x);
    }
  });

  it.each(['both', 'profile'] as const)('réunit les anciennes connexions de profil d’une bouée seulement au déplacement (%s)', async view => {
    const anchors = {
      port: { x: 60, y: 12 }, starboard: { x: 64, y: 92 },
      portSide: { x: 72, y: 35 }, starboardSide: { x: 77, y: 61 },
    };
    const payload = {
      ...newTowingPlan(rozel.name), view, profilePath: '2/c3ad0a1c-6e62-4b9e-97e3-4365748c46af.png',
      target: { kind: 'buoy', name: 'Bouée', x: 45, y: 134, rotation: 0 },
      layout: { lines: [anchors] },
    } satisfies ReturnType<typeof newTowingPlan>;
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [{ ...version(2), payload }], local: false });
    vi.mocked(downloadVesselProfile).mockResolvedValue(pixel);
    mount({}, '/?navire=2&plan=plan-rozel');
    const name = view === 'both' ? 'Déplacer · Vue de profil · Bouée · Patte d’oie' : 'Déplacer · Bouée · Patte d’oie';
    await screen.findByRole('button', { name });
    expect(screen.getAllByRole('button', { name: /^Déplacer · (Vue de profil · )?Bouée/ })).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: /^Déplacer · Vue en plan · Bouée/ })).toHaveLength(view === 'both' ? 2 : 0);
    expect(button('Enregistrer V03')).toBeDisabled();
    change(screen.getByLabelText('Intitulé du plan'), 'Bouée de travail');
    fireEvent.click(button('Enregistrer V03'));
    await screen.findByText('Version 03 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({ layout: { lines: [anchors] } });

    fireEvent.keyDown(await screen.findByRole('button', { name }), { key: 'ArrowLeft', shiftKey: true });
    fireEvent.click(button('Enregistrer V04'));
    await screen.findByText('Version 04 enregistrée.');
    const saved = vi.mocked(storePlanVersion).mock.calls[1][7] as ReturnType<typeof newTowingPlan>;
    const line = saved.layout?.lines?.[0];
    expect(line).toMatchObject({ port: anchors.port, starboard: anchors.starboard });
    expect(line?.portSide).toBeDefined();
    expect(line?.starboardSide).toEqual(line?.portSide);
  });

  it('régénère les deux vues depuis chaque version et conserve leur géométrie après un changement de vue', async () => {
    const snapshot = (breadth: number) => ({
      ...newTowingPlan(rozel.name),
      target: {
        kind: 'towed', id: 8, name: 'Chaland', x: 45, y: 134, rotation: 0, path: '', lengthOverallM: 32,
        automatic: { v: 1, length: 32, breadth, draft: null, bow: true, spud: false },
      },
    } satisfies ReturnType<typeof newTowingPlan>);
    const latest = snapshot(10), earlier = snapshot(8);
    vi.mocked(loadPlanHistory).mockResolvedValue({ local: false, versions: [
      { ...version(2), payload: latest }, { ...version(1), payload: earlier },
    ] });
    vi.mocked(downloadTowedDrawing).mockResolvedValue(pixel);
    mount({}, '/?navire=2&plan=plan-rozel');
    await screen.findByRole('button', { name: 'Déplacer · Remorqué · Bâbord' });
    expect(downloadTowedDrawing).toHaveBeenNthCalledWith(1, client, latest.target);
    expect(downloadTowedDrawing).toHaveBeenNthCalledWith(2, client, latest.target, 'profile');
    fireEvent.click(button('Versions (2)'));
    fireEvent.click(button(/V01.*Plan historique 1/));
    await screen.findByRole('button', { name: 'Déplacer · Remorqué · Bâbord' });
    expect(downloadTowedDrawing).toHaveBeenNthCalledWith(3, client, earlier.target);
    expect(downloadTowedDrawing).toHaveBeenNthCalledWith(4, client, earlier.target, 'profile');
    expect(fetchTowedDrawings).not.toHaveBeenCalled();
    const views = await openTool('Vues').findByLabelText('Vue du remorqué');
    expect(within(views).getAllByRole('option').map(o => o.textContent)).toEqual([
      'Suivre le remorqueur', 'Vue en plan', 'Vue de profil', 'Profil et vue en plan',
    ]);
    change(views, 'profile');
    await screen.findByRole('button', { name: 'Déplacer · Remorqué · Patte d’oie' });
    expect(screen.getAllByRole('button', { name: /^Déplacer · Remorqué/ })).toHaveLength(1);
    change(views, 'both');
    expect(button('Déplacer · Vue de profil · Remorqué · Patte d’oie')).toBeVisible();
    expect(button('Déplacer · Vue en plan · Remorqué · Bâbord')).toBeVisible();
    expect(button('Déplacer · Vue en plan · Remorqué · Tribord')).toBeVisible();
    fireEvent.click(button('Enregistrer V03'));
    await screen.findByText('Version 03 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({
      target: earlier.target, layout: { targetView: 'both' },
    });
    expect(downloadTowedDrawing).toHaveBeenCalledTimes(4);
  });

  it('passe en pousseur, conserve la distance entre deux mises au contact et retire ce mode pour une bouée', async () => {
    const payload = {
      ...newTowingPlan(rozel.name),
      target: {
        kind: 'towed', id: 8, name: 'Chaland', x: 45, y: 134, rotation: 180, path: '', lengthOverallM: 32,
        automatic: { v: 1, length: 32, breadth: 10, draft: null, bow: true, spud: false },
      },
      layout: { tugLengthM: 22, alongside: 'port' },
    } satisfies ReturnType<typeof newTowingPlan>;
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [{ ...version(1), payload }], local: false });
    vi.mocked(loadTowingAssets).mockResolvedValue({ drawing: pixel });
    vi.mocked(downloadTowedDrawing).mockResolvedValue(pixel);
    mount({}, '/?navire=2&plan=plan-rozel');
    await screen.findByRole('region', { name: 'Outils de conception' });
    const target = openTool('Remorqué');
    const position = target.getByLabelText('Position du remorqueur');
    await waitFor(() => expect(displayedPlan()?.layout?.alongside).toBe('port'));
    change(position, 'push');
    const contact = target.getByRole('checkbox', { name: 'Coller le remorqueur au remorqué' });
    const distance = 'Distance entre les navires (m)';
    expect(contact).toBeChecked();
    expect(target.queryByLabelText(distance)).not.toBeInTheDocument();
    expect(await target.findByLabelText('Élément à droite du plan')).toBeVisible();
    expect(displayedPlan()?.target?.rotation).toBe(0);
    expect(displayedPlan()?.layout?.alongside).toBeUndefined();
    fireEvent.click(contact);
    change(target.getByLabelText(distance), '7.5');
    expect(displayedPlan()?.layout?.push).toEqual({ contact: false, gapM: 7.5 });
    fireEvent.click(contact);
    expect(displayedPlan()?.layout?.push).toEqual({ contact: true, gapM: 7.5 });
    fireEvent.click(contact);
    expect(target.getByLabelText(distance)).toHaveValue(7.5);
    const [pdf] = await previewPdf();
    expect(pdf.layout?.push).toEqual({ contact: false, gapM: 7.5 });
    fireEvent.click(button('Enregistrer V02'));
    await screen.findByText('Version 02 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({ layout: { push: pdf.layout?.push } });
    change(await screen.findByLabelText('Élément à droite du plan'), 'buoy');
    await waitFor(() => expect(displayedPlan()?.target?.kind).toBe('buoy'));
    expect(displayedPlan()?.layout?.push).toBeUndefined();
    expect(screen.queryByLabelText('Position du remorqueur')).not.toBeInTheDocument();
  });

  it('ajoute un deuxième remorqueur générique renommable et sauvegarde ses dimensions et sa position', async () => {
    mount();
    await screen.findByRole('region', { name: 'Outils de conception' });
    const second = openTool('Deuxième remorqueur');
    const selector = second.getByLabelText('Deuxième remorqueur');
    expect(selector).toHaveValue('');
    expect(within(selector).queryByRole('option', { name: rozel.name })).not.toBeInTheDocument();
    expect(within(selector).getByRole('option', { name: landemer.name })).toBeVisible();
    change(selector, 'generic');
    const name = second.getByLabelText('Nom du deuxième remorqueur');
    change(name, 'Assistant portuaire');
    fireEvent.blur(name);
    change(second.getByLabelText('Longueur du deuxième remorqueur (m)'), '29');
    change(second.getByLabelText('Largeur du deuxième remorqueur (m)'), '10.5');
    change(second.getByLabelText('Côté du deuxième remorqueur'), 'starboard');
    change(second.getByLabelText('Décalage du deuxième remorqueur'), '-18');
    const expected = { kind: 'generic', name: 'Assistant portuaire', lengthM: 29, beamM: 10.5, side: 'starboard', offset: -18 };
    await waitFor(() => expect(displayedPlan()?.secondTug).toMatchObject(expected));
    const [pdf] = await previewPdf();
    expect(pdf.secondTug).toMatchObject(expected);
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({ vessel: rozel.name, secondTug: expected });
    const saved = openTool('Deuxième remorqueur');
    expect(saved.getByLabelText('Nom du deuxième remorqueur')).toHaveValue('Assistant portuaire');
    change(saved.getByLabelText('Deuxième remorqueur'), '');
    await waitFor(() => expect(displayedPlan()?.secondTug).toBeUndefined());
    expect(displayedPlan()?.vessel).toBe(rozel.name);
  });

  it('masque la résistance par défaut et conserve le choix d’affichage dans le dessin et la version', async () => {
    const markers = [{ ...marker('wire'), lengthM: 80, breaking: '12,5 tf' }, marker('winch')];
    const payload = { ...newTowingPlan(rozel.name), markers };
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [{ ...version(1), payload }], local: false });
    mount({}, '/?navire=2&plan=plan-rozel');
    const checkbox = () => screen.getByRole('checkbox', { name: 'Afficher l’estimation sur le plan' });
    await screen.findByLabelText('Afficher l’estimation sur le plan');
    expect(screen.queryByText('Ligne 01 · 12,5 tf')).not.toBeInTheDocument();
    expect(checkbox()).not.toBeChecked();
    fireEvent.click(checkbox());
    expect(screen.getByText('Ligne 01 · 12,5 tf')).toBeVisible();
    fireEvent.click(checkbox());
    await waitFor(() => expect(displayedPlan()?.showStrength).toBe(false));
    const [hidden] = await previewPdf();
    expect(hidden.showStrength).toBe(false);
    fireEvent.click(button('Enregistrer V02'));
    await screen.findByText('Version 02 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({ showStrength: false, markers });
    expect(checkbox()).not.toBeChecked();
    fireEvent.click(checkbox());
    await waitFor(() => expect(displayedPlan()?.showStrength).toBe(true));
    const [shown] = await previewPdf();
    expect(shown.showStrength).toBe(true);
    fireEvent.click(button('Enregistrer V03'));
    await screen.findByText('Version 03 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[1][7]).toMatchObject({ showStrength: true, markers });
  });

  it('conserve les réglages du quai masqué et enregistre sa visibilité et la mise à couple par version', async () => {
    const payload = {
      ...newTowingPlan(rozel.name), view: 'both', profilePath: '2/c3ad0a1c-6e62-4b9e-97e3-4365748c46af.png',
      target: {
        kind: 'towed', id: 8, name: 'Chaland', x: 45, y: 134, rotation: 0, path: '', lengthOverallM: 32,
        automatic: { v: 1, length: 32, breadth: 10, draft: null, bow: true, spud: false },
      },
      layout: { tugLengthM: 22 },
    } satisfies ReturnType<typeof newTowingPlan>;
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [{ ...version(1), payload }], local: false });
    vi.mocked(loadTowingAssets).mockResolvedValue({ drawing: pixel });
    vi.mocked(downloadVesselProfile).mockResolvedValue(pixel);
    vi.mocked(downloadTowedDrawing).mockResolvedValue(pixel);
    mount({}, '/?navire=2&plan=plan-rozel');
    await screen.findByRole('button', { name: 'Déplacer · Vue en plan · Remorqueur · LE ROZEL' });
    openTool('Remorqué');
    const quay = openTool('Quai');
    const position = await screen.findByLabelText('Position du remorqueur');
    const showQuay = () => screen.getByRole('checkbox', { name: 'Afficher le quai' });
    expect(position).toHaveValue('inline');
    expect(showQuay()).not.toBeChecked();
    expect(quay.queryByLabelText('Côté du quai')).not.toBeInTheDocument();
    expect(button('Enregistrer V02')).toBeDisabled();
    change(position, 'port');
    expect(button('Centrer sur le même axe')).toBeDisabled();
    change(screen.getByLabelText('Décalage longitudinal'), '15');
    fireEvent.click(showQuay());
    const side = quay.getByLabelText('Côté du quai');
    expect(side).toHaveValue('port');
    change(side, 'starboard');
    const spacing = quay.getByLabelText('Espacement des bollards (m)');
    change(spacing, '7.5');
    change(spacing, '0');
    expect(spacing).toBeInvalid();
    fireEvent.blur(spacing);
    expect(spacing).toHaveValue(7.5);
    change(quay.getByLabelText('Pont du remorqueur (%)'), '55');
    expect(quay.getByText(/Pont du remorqué.*sur la vue automatique/)).toBeVisible();
    const first = { alongside: 'port', alongsideOffset: 15, quay: { side: 'starboard', spacingM: 7.5, tugDeck: 55 } };
    expect(displayedPlan()?.layout).toMatchObject(first);
    fireEvent.click(showQuay());
    expect(quay.queryByLabelText('Espacement des bollards (m)')).not.toBeInTheDocument();
    expect(displayedPlan()?.layout).toMatchObject({ ...first, quay: { ...first.quay, hidden: true } });
    fireEvent.click(showQuay());
    expect(quay.getByLabelText('Côté du quai')).toHaveValue('starboard');
    expect(quay.getByLabelText('Espacement des bollards (m)')).toHaveValue(7.5);
    expect(quay.getByLabelText('Pont du remorqueur (%)')).toHaveValue(55);
    expect(displayedPlan()?.layout?.quay?.hidden).toBeFalsy();
    const [pdf] = await previewPdf();
    expect(pdf.layout).toMatchObject(first);
    fireEvent.click(button('Enregistrer V02'));
    await screen.findByText('Version 02 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({ layout: first });
    change(screen.getByLabelText('Position du remorqueur'), 'starboard');
    change(screen.getByLabelText('Côté du quai'), 'port');
    await waitFor(() => expect(displayedPlan()?.layout).toMatchObject({
      alongside: 'starboard', quay: { side: 'port', spacingM: 7.5 },
    }));
    change(screen.getByLabelText('Position du remorqueur'), 'inline');
    fireEvent.click(showQuay());
    expect(button('Centrer sur le même axe')).toBeEnabled();
    expect(displayedPlan()?.layout?.alongside).toBeUndefined();
    fireEvent.click(button('Enregistrer V03'));
    await screen.findByText('Version 03 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[1][7]).toMatchObject({
      layout: { quay: { side: 'port', spacingM: 7.5, tugDeck: 55, hidden: true } },
    });
    expect(showQuay()).not.toBeChecked();
    fireEvent.click(button('Versions (3)'));
    fireEvent.click(button(/V02.*Plan historique 1/));
    await waitFor(() => expect(displayedPlan()?.layout).toMatchObject(first));
    expect(showQuay()).toBeChecked();
  });

  it('utilise les révisions du remorqué et du profil, et place les apparaux indépendamment sur chaque vue', async () => {
    const path = '8/c3ad0a1c-6e62-4b9e-97e3-4365748c46af.png';
    const profilePath = '2/c3ad0a1c-6e62-4b9e-97e3-4365748c46af.jpg';
    const gear = [{ id: 'winch1', name: 'Treuil 1', details: 'Marque A', swl: '4 t' }];
    const top = pixel.slice(), side = pixel.slice(), towed = pixel.slice();
    vi.mocked(loadTowingAssets).mockResolvedValue({ drawing: top });
    vi.mocked(fetchVesselGear).mockResolvedValue({ gear, profilePath, planPath: undefined });
    vi.mocked(downloadVesselProfile).mockResolvedValue(side);
    vi.mocked(fetchTowedDrawings).mockResolvedValue([{ id: 8, name: 'Ponton A', path }]);
    vi.mocked(downloadTowedDrawing).mockResolvedValue(towed);
    mount();
    await screen.findByLabelText('Remorqueur');
    const target = openTool('Remorqué');
    change(await target.findByLabelText('Rechercher un remorqué'), 'pon');
    await target.findByRole('option', { name: 'Ponton A' });
    change(target.getByLabelText('Élément à gauche du plan'), path);
    change(target.getByLabelText('Rotation vers la gauche'), '90');
    const views = await openTool('Vues').findByLabelText('Vues du remorqueur');
    await waitFor(() => expect(views).toBeEnabled());
    change(views, 'both');
    const winch = await openTool('Apparaux de levage').findByRole('checkbox', { name: /Treuil 1/ });
    await waitFor(() => expect(winch).toBeEnabled());
    fireEvent.click(winch);
    const preview = within(screen.getByRole('region', { name: 'Prévisualisation' }));
    const profilePin = await preview.findByRole('button', { name: 'Déplacer · Vue de profil · A · Treuil 1' });
    const planPin = preview.getByRole('button', { name: 'Déplacer · Vue en plan · A · Treuil 1' });
    const initial = displayedPlan()!.gear![0];
    fireEvent.keyDown(profilePin, { key: 'ArrowRight' });
    const moved = displayedPlan()!.gear![0];
    expect(moved.profileX).toBeGreaterThan(initial.profileX);
    expect(moved.x).toBe(initial.x);
    fireEvent.keyDown(planPin, { key: 'ArrowDown' });
    const placed = displayedPlan()!.gear![0];
    expect(placed.y).toBeGreaterThan(initial.y);
    expect(placed.profileY).toEqual(initial.profileY);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const [plan, drawing, , targetImage, profileImage] = await previewPdf();
    expect(plan).toMatchObject({
      view: 'both', gear: [placed],
      target: { path, name: 'Ponton A', rotation: 90 },
    });
    expect(drawing).toBe(top);
    expect(targetImage).toBe(towed);
    expect(profileImage).toBe(side);
  });

  it.each(['direction', 'armement', 'capitaine', 'marin'] as const)('refuse le profil %s avant toute lecture', role => {
    mount({ roles: [role] });
    expect(screen.getByRole('alert')).toHaveTextContent('réservé aux administrateurs');
    expect(fetchTowingPlanVessels).not.toHaveBeenCalled();
    expect(loadPlanHistory).not.toHaveBeenCalled();
    expect(loadTowingAssets).not.toHaveBeenCalled();
  });

  it.each([{ previewMode: true }, { userId: undefined }])('refuse une session administrateur simulée ou absente', options => {
    mount(options);
    expect(screen.getByRole('alert')).toHaveTextContent('réservé aux administrateurs');
    expect(fetchTowingPlanVessels).not.toHaveBeenCalled();
    expect(loadTowingAssets).not.toHaveBeenCalled();
  });

  it('charge le dessin du navire et le document APAVE commun pour l’aperçu et les exports sans import manuel', async () => {
    const apave = Uint8Array.of(1, 2);
    const logo = Uint8Array.of(3, 4);
    vi.mocked(fetch).mockImplementation(async () => new Response(logo, { headers: { 'Content-Type': 'image/png' } }));
    const drawings = new Map([[rozel.id, pixel.slice()], [suroit.id, pixel.slice()]]);
    vi.mocked(loadTowingAssets).mockImplementation(async (_, id) => ({ drawing: drawings.get(id), apave }));
    vi.mocked(exportTowingPlan).mockResolvedValue({ fileName: 'Plan.pdf', blob: new Blob() });
    mount();
    for (const vessel of [rozel, suroit]) {
      if (vessel === suroit) change(screen.getByLabelText('Remorqueur'), String(vessel.id));
      expect(await screen.findByLabelText('Remorqueur')).toHaveValue(String(vessel.id));
      expect(loadTowingAssets).toHaveBeenLastCalledWith(client, vessel.id);
      expect(screen.queryByRole('button', { name: /importer/i })).not.toBeInTheDocument();
      expect(screen.getByText('APAVE joint')).toBeInTheDocument();
      expect(screen.getByText('Vue en plan disponible')).toBeInTheDocument();
      const drawing = drawings.get(vessel.id);
      const plan = expect.objectContaining({ vessel: vessel.name });
      const preview = await previewPdf();
      expect(preview).toEqual([plan, drawing, logo, undefined, undefined, undefined, undefined, undefined, undefined]);
      expect(preview[1]).toBe(drawing);
      fireEvent.click(button('PDF unique'));
      await screen.findByText('Fichier préparé · Plan.pdf');
      expect(exportTowingPlan).toHaveBeenLastCalledWith(client, plan, expect.objectContaining({ vessel }), { drawing, apave, logo }, 'pdf', undefined);
    }
    expect(loadTowingAssets).toHaveBeenCalledTimes(2);
  });

  it('signale les pièces indisponibles sans inviter à les importer', async () => {
    mount();
    expect(await screen.findByText('Vue en plan indisponible')).toBeInTheDocument();
    expect(screen.getByText('APAVE indisponible')).toBeInTheDocument();
    expect(screen.queryByText(/importer/i)).not.toBeInTheDocument();
  });

  it('bloque l’éditeur si le chargement des pièces échoue et les demande à nouveau après une relance', async () => {
    vi.mocked(loadTowingAssets)
      .mockRejectedValueOnce(new Error('Impossible de charger les documents partagés du plan. Réessayez.'))
      .mockResolvedValueOnce({ apave: Uint8Array.of(1) });
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger les documents partagés');
    expect(screen.queryByRole('button', { name: 'PDF unique' })).not.toBeInTheDocument();
    expect(makeTowingDrawing).not.toHaveBeenCalled();
    fireEvent.click(button('Réessayer'));
    expect(await screen.findByText('APAVE joint')).toBeInTheDocument();
    expect(screen.getByText('Vue en plan indisponible')).toBeInTheDocument();
    expect(loadTowingAssets).toHaveBeenNthCalledWith(2, client, rozel.id);
  });

  it('réessaie sur le navire sélectionné sans réutiliser les pièces du précédent', async () => {
    vi.mocked(loadTowingAssets)
      .mockResolvedValueOnce({ drawing: pixel, apave: Uint8Array.of(2) })
      .mockRejectedValueOnce(new Error('Accès aux documents de ce remorqueur refusé.'))
      .mockResolvedValueOnce({ drawing: pixel });
    mount();
    change(await screen.findByLabelText('Remorqueur'), String(suroit.id));
    expect(await screen.findByRole('alert')).toHaveTextContent('Accès aux documents de ce remorqueur refusé.');
    expect(screen.queryByText('APAVE joint')).not.toBeInTheDocument();
    fireEvent.click(button('Réessayer'));
    expect(await screen.findByLabelText('Remorqueur')).toHaveValue(String(suroit.id));
    expect(loadTowingAssets).toHaveBeenNthCalledWith(3, client, suroit.id);
    expect(screen.getByText('APAVE indisponible')).toBeInTheDocument();
  });

  it('filtre les matériels, limite chaque repère à deux pièces et empêche leur réutilisation', async () => {
    mount();
    expect(await screen.findByLabelText('Remorqueur')).toHaveValue(String(rozel.id));
    fireEvent.click(button(/02.*Manille lyre/));
    const dialog = within(screen.getByRole('dialog', { name: 'Modifier le repère' }));
    change(dialog.getByLabelText('Inventaire'), 'lifting');
    expect(dialog.queryByRole('button', { name: /^103/ })).not.toBeInTheDocument();
    change(dialog.getByRole('searchbox'), 'rep-a');
    expect(dialog.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(dialog.getAllByRole('button', { name: /^10/ })).toHaveLength(1);
    fireEvent.click(dialog.getByRole('button', { name: /^101/ }));
    change(dialog.getByRole('searchbox'), '');
    fireEvent.click(dialog.getByRole('button', { name: /^102/ }));
    change(dialog.getByLabelText('Inventaire'), '');
    fireEvent.click(dialog.getByRole('button', { name: /Autres remorques/ }));
    expect(dialog.getByRole('button', { name: /^103/ })).toBeDisabled();
    fireEvent.click(button('Appliquer'));
    expect(button(/02.*Manille lyre/)).toHaveTextContent('101 / 102');
    fireEvent.click(button(/04.*Manille lyre/));
    fireEvent.click(button(/Manilles.*Levage/));
    expect(screen.getByRole('button', { name: /^101/ })).toBeDisabled();
    fireEvent.click(button('Annuler'));
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    const payload = vi.mocked(storePlanVersion).mock.calls[0][7];
    expect(payload).toMatchObject({ vessel: rozel.name });
    expect((payload as ReturnType<typeof newTowingPlan>).markers[1].items).toMatchObject([
      { id: 10, reference: '101', service: 2, assignment: 3 }, { id: 11, reference: '102' },
    ]);
  });

  it('regroupe les versions par plan, distingue les homonymes et retrouve les anciens noms', async () => {
    const first = { ...version(1), title: 'Îlot-Nord' };
    const latest = { ...version(2), title: 'Bassin Est' };
    const other = { ...version(1), id: 8, plan_id: 'second-plan', title: latest.title, saved_at: '2026-04-04T08:00:00Z' };
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [first, other, latest], local: false });
    mount({}, '/?navire=2&plan=plan-rozel');
    expect(await screen.findByLabelText('Intitulé du plan')).toHaveValue(latest.title);
    fireEvent.click(button('Versions (3)'));
    const history = within(screen.getByRole('dialog', { name: 'Plans et versions' }));
    const plans = () => within(history.getByRole('region', { name: 'Plans enregistrés' })).getAllByRole('button').filter(b => b.hasAttribute('aria-pressed'));
    const rows = () => within(history.getByRole('region', { name: 'Versions du plan' })).getAllByRole('button', { name: /^V\d/ });
    const [recent, current] = plans();
    expect(recent).toHaveTextContent(/Bassin Est.*1 version.*second/);
    expect(current).toHaveTextContent(/Bassin Est.*2 versions.*En cours.*plan-r/);
    expect(current).toHaveAttribute('aria-pressed', 'true');
    expect(rows()[0]).toHaveTextContent(/V02.*Bassin Est.*Dernière version.*Ouverte/);
    expect(rows()[1]).toHaveTextContent(/V01.*Îlot-Nord/);
    fireEvent.click(recent);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent(/V01.*Bassin Est/);
    const search = history.getByRole('searchbox', { name: 'Rechercher un plan' });
    change(search, 'ilot nord');
    expect(plans()).toHaveLength(1);
    expect(rows()).toHaveLength(2);
    change(search, 'inexistant');
    expect(history.getByText('Aucun plan ne correspond à la recherche.')).toBeVisible();
    change(search, 'bassin');
    expect(plans()).toHaveLength(2);
    expect(plans()[0]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(rows()[0]);
    expect(screen.getByLabelText('Plans du navire')).toHaveValue(other.plan_id);
    expect(storePlanVersion).not.toHaveBeenCalled();
  });

  it('duplique le brouillon en V01 avec sa propre date et conserve intact le plan d’origine', async () => {
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [version(2), version(1)], local: false });
    mount({}, '/?navire=2&plan=plan-rozel');
    const title = await screen.findByLabelText('Intitulé du plan');
    change(title, 'Proposition');
    const angle = screen.getByLabelText('Angle graphique en degrés') as HTMLInputElement;
    const original = angle.valueAsNumber;
    change(angle, '53');
    fireEvent.blur(angle);
    fireEvent.click(button('Dupliquer'));
    const name = screen.getByLabelText('Nom du nouveau plan');
    expect(name).toHaveValue('Copie de Proposition');
    change(name, '   ');
    expect(button('Créer la copie')).toBeDisabled();
    change(name, '  Variante bâbord  ');
    fireEvent.click(button('Créer la copie'));
    await screen.findByText('Version 01 enregistrée.');
    expect(storePlanVersion).toHaveBeenCalledOnce();
    const copyId = vi.mocked(storePlanVersion).mock.calls[0][4];
    expect(copyId).not.toBe('plan-rozel');
    expect(storePlanVersion).toHaveBeenCalledWith(client, userId, false, rozel.id, copyId, 0, 'Variante bâbord',
      expect.objectContaining({ title: 'Variante bâbord', version: 1, date: todayInParis(), layout: { lines: [{ angle: 53 }] } }));
    const plans = screen.getByLabelText('Plans du navire');
    expect(plans).toHaveValue(copyId);
    expect(button('Enregistrer V02')).toBeDisabled();
    change(plans, 'plan-rozel');
    expect(title).toHaveValue('Plan historique 2');
    expect(button('Enregistrer V03')).toBeDisabled();
    expect(screen.getByLabelText('Angle graphique en degrés')).toHaveValue(original);
    change(plans, copyId);
    expect(title).toHaveValue('Variante bâbord');
    expect(screen.getByLabelText('Angle graphique en degrés')).toHaveValue(53);
  });

  it('restaure le contenu historique dans une nouvelle version sous le nom actuel après confirmation', async () => {
    const snapshot = (n: number, angle: number) => ({
      ...version(n), payload: { ...newTowingPlan(rozel.name), layout: { lines: [{ angle }] } },
    });
    vi.mocked(loadPlanHistory).mockResolvedValue({ local: false, versions: [snapshot(2, 84), snapshot(1, 37)] });
    mount({}, '/?navire=2&plan=plan-rozel');
    fireEvent.click(await screen.findByRole('button', { name: 'Versions (2)' }));
    fireEvent.click(button(/V01.*Plan historique 1/));
    expect(screen.getByText('Version ouverte V01 · Dernière version V02')).toBeVisible();
    fireEvent.click(button('Restaurer en V03'));
    expect(screen.getByRole('dialog', { name: 'Restaurer V01 en V03 ?' })).toHaveTextContent('Plan historique 2');
    fireEvent.click(button('Annuler'));
    expect(storePlanVersion).not.toHaveBeenCalled();
    fireEvent.click(button('Restaurer en V03'));
    fireEvent.click(button('Confirmer la restauration'));
    await screen.findByText('Version 03 enregistrée.');
    expect(storePlanVersion).toHaveBeenCalledWith(client, userId, false, rozel.id, 'plan-rozel', 2, 'Plan historique 2',
      expect.objectContaining({ title: 'Plan historique 2', version: 3, date: '2026-03-19', layout: { lines: [{ angle: 37 }] } }));
    expect(screen.getByLabelText('Intitulé du plan')).toHaveValue('Plan historique 2');
    expect(button('Enregistrer V04')).toBeDisabled();
    fireEvent.click(button('Versions (3)'));
    expect(button(/V03.*Plan historique 2/)).toHaveTextContent(/Dernière version.*Ouverte/);
    expect(button(/V01.*Plan historique 1/)).toBeVisible();
    fireEvent.click(button(/V02.*Plan historique 2/));
    expect(screen.getByLabelText('Angle graphique en degrés')).toHaveValue(84);
    fireEvent.click(button('Ouvrir V03'));
    expect(screen.getByLabelText('Angle graphique en degrés')).toHaveValue(37);
  });

  it('actualise les versions partagées et protège le brouillon avant d’ouvrir une nouvelle version', async () => {
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [version(2), version(1)], local: false });
    mount({}, '/?navire=2&plan=plan-rozel');
    const title = await screen.findByLabelText('Intitulé du plan');
    change(title, 'Brouillon');
    vi.mocked(loadPlanHistory)
      .mockResolvedValueOnce({ versions: [], local: true })
      .mockResolvedValueOnce({ versions: [version(3), version(2), version(1)], local: false });
    fireEvent.click(button('Versions (2)'));
    fireEvent.click(button('Actualiser'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le stockage des plans a changé');
    expect(button(/V02.*Plan historique 2/)).toBeVisible();
    fireEvent.click(button('Actualiser'));
    const next = await screen.findByRole('button', { name: /V03.*Plan historique 3/ });
    expect(loadPlanHistory).toHaveBeenLastCalledWith(client, userId, rozel.id);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(next);
    expect(title).toHaveValue('Brouillon');
    fireEvent.click(button('Quitter sans enregistrer'));
    expect(title).toHaveValue('Plan historique 3');
    expect(button('Versions (3)')).toBeEnabled();
    expect(button('Enregistrer V04')).toBeDisabled();
    expect(storePlanVersion).not.toHaveBeenCalled();
  });

  it('ouvre une version antérieure et ajoute une version après la plus récente', async () => {
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [version(2), version(1)], local: false });
    mount();
    await screen.findByLabelText('Remorqueur');
    fireEvent.click(button('Versions (2)'));
    fireEvent.click(button(/V01.*Plan historique 1/));
    const title = screen.getByLabelText('Intitulé du plan');
    expect(title).toHaveValue('Plan historique 1');
    expect(screen.queryByLabelText('Observations')).not.toBeInTheDocument();
    expect(button('Enregistrer V03')).toBeDisabled();
    change(title, 'Proposition corrigée');
    expect(screen.queryByRole('button', { name: 'Restaurer en V03' })).not.toBeInTheDocument();
    fireEvent.click(button('Enregistrer V03'));
    await screen.findByText('Version 03 enregistrée.');
    expect(storePlanVersion).toHaveBeenCalledWith(client, userId, false, rozel.id, 'plan-rozel', 2, 'Proposition corrigée',
      expect.objectContaining({ date: '2026-03-19', version: 3 }));
    fireEvent.click(button('Versions (3)'));
    expect(button(/V03.*Proposition corrigée/)).toBeInTheDocument();
    expect(button(/V01.*Plan historique 1/)).toBeInTheDocument();
  });

  it('conserve le sens du SUROIT par version et le transmet aux deux exports', async () => {
    mount();
    const vessels = await screen.findByLabelText('Remorqueur');
    expect(screen.queryByLabelText('Orientation du SUROIT')).not.toBeInTheDocument();
    change(vessels, String(suroit.id));
    await screen.findByRole('region', { name: 'Outils de conception' });
    const orientation = await openTool('Vues').findByLabelText('Orientation du SUROIT');
    expect(orientation).toHaveValue('180');
    change(orientation, '0');
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    change(orientation, '180');
    fireEvent.click(button('Enregistrer V02'));
    await screen.findByText('Version 02 enregistrée.');
    vi.mocked(exportTowingPlan).mockResolvedValue({ fileName: 'SUROIT.pdf', blob: new Blob() });
    for (const [v, angle, label, mode] of [['01', 0, 'PDF unique', 'pdf'], ['02', 180, 'PDF séparés', 'zip']] as const) {
      fireEvent.click(button('Versions (2)'));
      fireEvent.click(button(new RegExp('V' + v + '.*Plan de remorquage type')));
      expect(orientation).toHaveValue(String(angle));
      fireEvent.click(button(label));
      await screen.findByText('Fichier préparé · SUROIT.pdf');
      expect(exportTowingPlan).toHaveBeenLastCalledWith(client, expect.objectContaining({ vessel: 'SUROIT', orientation: angle }),
        expect.any(Object), expect.any(Object), mode, undefined);
    }
  });

  it('protège les changements non enregistrés et recharge les données du navire choisi', async () => {
    mount();
    const select = await screen.findByLabelText('Remorqueur');
    change(screen.getByLabelText('Intitulé du plan'), 'Brouillon');
    change(select, String(suroit.id));
    fireEvent.click(button('Rester'));
    expect(screen.getByLabelText('Intitulé du plan')).toHaveValue('Brouillon');
    expect(fetchTowingPlanInventory).toHaveBeenCalledOnce();
    change(select, String(suroit.id));
    fireEvent.click(button('Quitter sans enregistrer'));
    expect(await screen.findByLabelText('Remorqueur')).toHaveValue(String(suroit.id));
    expect(loadPlanHistory).toHaveBeenLastCalledWith(client, userId, suroit.id);
    expect(loadTowingAssets).toHaveBeenLastCalledWith(client, suroit.id);
    expect(screen.getByLabelText('Intitulé du plan')).not.toHaveValue('Brouillon');
    fireEvent.click(button('Versions'));
    expect(screen.getByText('Aucun plan enregistré pour ce navire.')).toBeInTheDocument();
    expect(storePlanVersion).not.toHaveBeenCalled();
  });

  it.each([['PDF unique', 'pdf'], ['PDF séparés', 'zip']] as const)('confirme les pièces manquantes avant %s', async (label, format) => {
    const blob = new Blob(['fixture']);
    const fileName = 'Plan.' + format;
    vi.mocked(exportTowingPlan).mockResolvedValue({ blob, fileName });
    vi.mocked(towingPlanWarnings).mockReturnValue(['Document APAVE absent des pièces partagées.']);
    mount();
    await screen.findByLabelText('Remorqueur');
    fireEvent.click(button(label));
    expect(screen.getByRole('dialog', { name: 'Dossier à vérifier' })).toHaveTextContent('Document APAVE absent des pièces partagées.');
    expect(exportTowingPlan).not.toHaveBeenCalled();
    fireEvent.click(button('Exporter la préversion'));
    await screen.findByText('Fichier préparé · ' + fileName);
    expect(exportTowingPlan).toHaveBeenCalledWith(client, expect.objectContaining({ vessel: rozel.name }),
      expect.objectContaining({ vessel: rozel }), expect.any(Object), format, undefined);
    expect(downloadBlob).toHaveBeenCalledWith(blob, fileName);
  });
});

it('attribue les matériels et les exports au deuxième navire et confirme son remplacement', async () => {
  const vessel = { ...landemer, length_overall: '24 m' };
  const inventory = { vessel, items: [{ ...shackle, vessel_id: vessel.id, id: 58, reference: 'LDM-58' }], latestInspection: null, entries: [] };
  vi.mocked(fetchTowingPlanVessels).mockResolvedValue([vessel, rozel, suroit]);
  vi.mocked(fetchTowingPlanInventory).mockImplementation(async (_, v) => v.id === vessel.id ? inventory
    : { vessel: v, items: equipment, latestInspection: null, entries: [] });
  vi.mocked(exportTowingPlan).mockResolvedValue({ fileName: 'Double.pdf', blob: new Blob() });
  mount();
  await screen.findByRole('region', { name: 'Outils de conception' });
  const second = openTool('Deuxième remorqueur');
  const select = second.getByLabelText('Deuxième remorqueur');
  await waitFor(() => expect(within(select).getByRole('option', { name: vessel.name })).toBeEnabled());
  change(select, String(vessel.id));
  fireEvent.click(button('Créer le train du deuxième remorqueur'));
  await waitFor(() => expect(button(/Assembler la patte d’oie · Ligne 2/)).toBeEnabled());
  expect(fetchTowingPlanInventory).toHaveBeenLastCalledWith(client, vessel);
  fireEvent.click(button('Placer les connexions · Ligne 2'));
  expect(screen.getByLabelText('Ligne à régler')).toHaveValue('1');
  expect(button('Connexions')).toHaveFocus();
  fireEvent.click(button(/Assembler la patte d’oie · Ligne 2/));
  change(screen.getByLabelText('Connexion entre les brins'), 'shackle');
  const link = screen.getByLabelText('Matériel · Manille de jonction');
  expect(within(link).getByRole('option', { name: /LDM-58/ })).toBeInTheDocument();
  expect(within(link).queryByRole('option', { name: /101/ })).not.toBeInTheDocument();
  change(link, '58');
  fireEvent.click(button('Appliquer l’assemblage'));
  const match = expect.objectContaining({ markers: newTowingPlan(rozel.name).markers,
    secondTrain: expect.arrayContaining([expect.objectContaining({ junction: 'shackle', items: [expect.objectContaining({ id: 58 })] })]) });
  await waitFor(() => expect(displayedPlan()).toEqual(match));
  fireEvent.click(button('PDF unique'));
  await screen.findByText('Fichier préparé · Double.pdf');
  expect(exportTowingPlan).toHaveBeenCalledWith(client, match, expect.objectContaining({ vessel: rozel }), expect.anything(), 'pdf', inventory);
  fireEvent.click(button('Enregistrer V01'));
  await screen.findByText('Version 01 enregistrée.');
  expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toEqual(match);
  const reopened = openTool('Deuxième remorqueur').getByLabelText('Deuxième remorqueur');
  change(reopened, 'generic');
  fireEvent.click(button('Annuler'));
  expect(displayedPlan()).toEqual(match);
  change(reopened, 'generic');
  fireEvent.click(button('Retirer le train'));
  await waitFor(() => expect(displayedPlan()?.secondTug?.kind).toBe('generic'));
  expect(displayedPlan()?.secondTrain).toBeUndefined();
  expect(displayedPlan()?.markers).toEqual(newTowingPlan(rozel.name).markers);
});

describe('Version par défaut et modifications partagées', () => {
  const first = { ...version(1), is_default: true, plan_name: 'Port' };
  const last = { ...version(2), plan_name: 'Port' };
  const removed = { ...version(3), deleted_at: '2026-04-04T08:18:00Z' };

  it('ouvre la version épinglée et modifie uniquement son contenu après confirmation', async () => {
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [removed, last, first], local: false });
    mount();
    const title = await screen.findByLabelText('Intitulé du plan');
    expect(title).toHaveValue(first.title);
    expect(screen.getByLabelText('Plans du navire')).toHaveTextContent('Port · V01');
    expect(button('Enregistrer V04')).toBeDisabled();
    change(title, 'Édition');
    fireEvent.click(button('Mettre à jour V01'));
    fireEvent.click(button('Annuler'));
    expect(managePlanVersion).not.toHaveBeenCalled();
    vi.mocked(managePlanVersion).mockRejectedValueOnce(new Error('Conflit de révision'))
      .mockResolvedValueOnce([removed, last, { ...first, title: 'Édition' }]);
    fireEvent.click(button('Mettre à jour V01'));
    fireEvent.click(button('Confirmer la mise à jour'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Conflit de révision');
    expect(title).toHaveValue('Édition');
    fireEvent.click(button('Mettre à jour V01'));
    fireEvent.click(button('Confirmer la mise à jour'));
    await screen.findByText('Version 01 mise à jour.');
    expect(managePlanVersion).toHaveBeenLastCalledWith(client, userId, false, rozel.id, first,
      'update', 'Édition', expect.objectContaining({ version: 1, title: 'Édition' }));
    expect(button('Enregistrer V04')).toBeDisabled();
    expect(storePlanVersion).not.toHaveBeenCalled();
  });

  it('ouvre par défaut la plus récente, épingle une autre version et revient à celle-ci', async () => {
    const old = { ...first, is_default: false };
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [removed, old, last], local: false });
    vi.mocked(managePlanVersion).mockResolvedValue([removed, first, last]);
    mount();
    const title = await screen.findByLabelText('Intitulé du plan');
    expect(title).toHaveValue(last.title);
    fireEvent.click(button('Versions (2)'));
    expect(screen.queryByText(removed.title)).not.toBeInTheDocument();
    fireEvent.click(button('Définir V01 par défaut'));
    await screen.findByText(/V01 est la version par défaut/);
    expect(managePlanVersion).toHaveBeenCalledWith(client, userId, false, rozel.id, old, 'default', undefined, undefined);
    fireEvent.click(button('Fermer'));
    fireEvent.click(button('Afficher le plan par défaut'));
    expect(title).toHaveValue(first.title);
    change(title, 'Version suivante');
    fireEvent.click(button('Enregistrer V04'));
    await screen.findByText('Version 04 enregistrée.');
    expect(storePlanVersion).toHaveBeenCalledWith(client, userId, false, rozel.id, first.plan_id, 3,
      'Version suivante', expect.objectContaining({ version: 4 }));
  });

  it('renomme une version, confirme sa suppression puis retire le dernier plan', async () => {
    vi.mocked(loadPlanHistory).mockResolvedValue({ versions: [last, first], local: false });
    const renamed = { ...first, title: 'Rade' };
    const deleted = { ...renamed, is_default: false, deleted_at: removed.deleted_at };
    vi.mocked(managePlanVersion).mockResolvedValueOnce([last, renamed])
      .mockResolvedValueOnce([last, deleted]).mockResolvedValueOnce([{ ...last, deleted_at: removed.deleted_at }, deleted]);
    mount();
    const title = await screen.findByLabelText('Intitulé du plan');
    fireEvent.click(button('Versions (2)'));
    fireEvent.click(button('Renommer V01'));
    change(screen.getByLabelText('Nouveau nom'), 'Rade');
    fireEvent.click(button('Enregistrer le nom'));
    await screen.findByText('Nouveau nom enregistré.');
    expect(title).toHaveValue('Rade');
    fireEvent.click(button('Supprimer V01'));
    fireEvent.click(button('Annuler'));
    expect(managePlanVersion).toHaveBeenCalledOnce();
    fireEvent.click(button('Supprimer V01'));
    fireEvent.click(button('Confirmer la suppression'));
    await screen.findByText('Suppression enregistrée.');
    expect(title).toHaveValue(last.title);
    expect(screen.queryByRole('button', { name: 'Supprimer V01' })).not.toBeInTheDocument();
    fireEvent.click(button('Supprimer le plan'));
    fireEvent.click(button('Confirmer la suppression'));
    await screen.findByText('Aucun plan enregistré pour ce navire.');
    expect(title).toHaveValue(newTowingPlan(rozel.name).title);
    expect(managePlanVersion).toHaveBeenLastCalledWith(client, userId, false, rozel.id, last, 'delete_plan', undefined, undefined);
  });
});
