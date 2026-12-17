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
import { TowingPlanPage } from './TowingPlanPage';
import { loadTowingAssets } from './towingPlanAssets';
import { makeTowingDrawing } from './towingPlanDrawing';
import { exportTowingPlan, towingPlanWarnings } from './towingPlanExport';
import { newTowingPlan } from './towingPlanModel';
import { fetchTowingPlanInventory, fetchTowingPlanVessels, type LiftingVessel, type TowingPlanItem } from './towingPlanQueries';
import { loadPlanHistory, storePlanVersion, type TowingPlanVersion } from './towingPlanVersions';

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
vi.mock('./towingPlanVersions', () => ({ loadPlanHistory: vi.fn(), storePlanVersion: vi.fn() }));
vi.mock('./TowingLayoutPaper', () => ({ TowingLayoutPaper: () => null }));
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
  vi.mocked(loadPlanHistory).mockImplementation(async (_, __, vesselId) => ({
    versions: vesselId === rozel.id ? [version(2), version(1)] : [], local: false,
  }));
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
    await waitFor(() => expect(makeTowingDrawing).toHaveBeenLastCalledWith(
      expect.objectContaining({ symbolRevision: 1 }), undefined, undefined, undefined, undefined, designs, undefined));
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
    fireEvent.click(screen.getByRole('checkbox', { name: /101/ }));
    expect(screen.getByLabelText('CMU / SWL')).toHaveValue('1,25 t');
    expect(screen.getByLabelText('CRM / MBL')).toHaveValue('7,5 tf');
    expect(screen.getByLabelText('Nom du repère')).toHaveValue('Plaque triangulaire');
    fireEvent.click(button('Appliquer'));
    expect(button(/07.*Plaque triangulaire/)).toHaveTextContent('101');
    fireEvent.click(button(/02.*Manille lyre/));
    expect(screen.getByRole('checkbox', { name: /101/ })).toBeDisabled();
    fireEvent.click(button('Annuler'));
    fireEvent.click(button('Supprimer la ligne 2'));
    fireEvent.click(button('Supprimer la ligne'));
    expect(screen.queryByText('Ligne 2')).not.toBeInTheDocument();
  });

  it('calcule l’angle et permet de placer une bouée sur un deuxième plan renommé sans toucher au premier', async () => {
    mount();
    change(await screen.findByLabelText('Plans du navire'), 'plan-rozel');
    fireEvent.click(button('Nouveau plan'));
    fireEvent.click(button(/01.*Patte/));
    change(screen.getByLabelText('Brin bâbord (m)'), '12,5');
    expect(button('Appliquer')).toBeDisabled();
    change(screen.getByLabelText('Brin tribord (m)'), '12,5');
    change(screen.getByLabelText('Écartement des points de connexion (m)'), '12,5');
    change(screen.getByLabelText(/Limite du montage/), '55');
    expect(screen.getByText(/60°.*Limite dépassée/)).toBeInTheDocument();
    fireEvent.click(button('Appliquer'));
    fireEvent.click(button('Remorqué ou bouée'));
    await screen.findByText(/Ajoutez une vue en plan ou de profil/);
    change(screen.getByLabelText('Élément à gauche du plan'), 'buoy');
    change(screen.getByLabelText(/Depuis le bord gauche/), '52');
    fireEvent.click(button('Appliquer'));
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    fireEvent.click(button('Renommer'));
    change(screen.getByLabelText('Nouveau nom'), 'Bouée de travail');
    fireEvent.click(button('Renommer et enregistrer V02'));
    await screen.findByText('Version 02 enregistrée.');
    const calls = vi.mocked(storePlanVersion).mock.calls;
    expect(calls[0][4]).not.toBe('plan-rozel');
    expect(calls[1][4]).toEqual(calls[0][4]);
    expect(calls[1][7]).toMatchObject({ title: 'Bouée de travail', target: { x: 52, kind: 'buoy' } });
    expect(within(screen.getByLabelText('Plans du navire')).getAllByRole('option')).toHaveLength(2);
  });

  it('enregistre les connexions et l’ouverture graphique uniquement après application', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Disposition' }));
    const handle = await screen.findByRole('button', { name: 'Déplacer · Remorqueur · LE ROZEL' });
    expect(button('Connexions')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true });
    const angle = screen.getByLabelText('Angle graphique en degrés');
    change(angle, '180');
    fireEvent.blur(angle);
    expect(angle).toBeInvalid();
    change(angle, '70');
    fireEvent.click(button('Appliquer'));
    fireEvent.click(button('Disposition'));
    expect(screen.getByLabelText('Angle graphique en degrés')).toHaveValue(70);
    fireEvent.click(button('Ouverture automatique'));
    fireEvent.click(button('Annuler'));
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({
      layout: { lines: [{ angle: 70, tug: { x: 46.88, y: 50 } }] },
    });
  });

  it('centre le train et le navire sans perdre leurs hauteurs manuelles ni les déplacements horizontaux', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Disposition' }));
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
    fireEvent.click(button('Appliquer'));
    fireEvent.click(button('Disposition'));
    expect(center()).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button('Réinitialiser la disposition'));
    expect(center()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button('Annuler'));
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({
      layout: { centered: true, tugCenter: { x: 308.5, y: 136 }, lines: [{ rise: -2, plateOffset: 2 }] },
    });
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
    await waitFor(() => expect(button('Disposition')).toBeEnabled());
    fireEvent.click(button('Disposition'));
    const moves = [
      ['tug', 'Vue en plan · Remorqueur · LE ROZEL', 'ArrowLeft'],
      ['tugSide', 'Vue de profil · Remorqueur · LE ROZEL', 'ArrowRight'],
      ['port', 'Vue en plan · Remorqué · Bâbord', 'ArrowLeft'],
      ['starboard', 'Vue en plan · Remorqué · Tribord', 'ArrowLeft'],
      ['portSide', 'Vue de profil · Remorqué · Patte d’oie', 'ArrowRight'],
    ] as const;
    expect(await screen.findAllByRole('button', { name: /^Déplacer · / })).toHaveLength(5);
    expect(screen.getByText(/En profil, un seul brin/)).toHaveTextContent('le brin bâbord est affiché');
    expect(button('Rétablir les connexions de cette vue')).toBeEnabled();
    const pins = moves.map(([, name]) => button('Déplacer · ' + name));
    const positions = () => pins.map(pin => [pin.style.left, pin.style.top]);
    moves.forEach(([, , key], i) => {
      const before = positions();
      fireEvent.keyDown(pins[i], { key, shiftKey: true });
      const after = positions();
      expect(after[i]).not.toEqual(before[i]);
      after.forEach((point, j) => { if (j !== i) expect(point).toEqual(before[j]); });
    });
    expect(screen.getByLabelText('Ouverture du dessin')).toBeValid();
    fireEvent.click(button('Appliquer'));
    expect(button('Enregistrer V03')).toBeEnabled();
    fireEvent.click(button('Enregistrer V03'));
    await screen.findByText('Version 03 enregistrée.');
    const saved = vi.mocked(storePlanVersion).mock.calls[0][7] as ReturnType<typeof newTowingPlan>;
    const line = saved.layout?.lines?.[0];
    expect(line?.starboardSide).toEqual(line?.portSide);
    for (const [field, , key] of moves) {
      expect(line?.[field]?.y).toBe(anchors[field].y);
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
    await waitFor(() => expect(button('Disposition')).toBeEnabled());
    fireEvent.click(button('Disposition'));
    const name = view === 'both' ? 'Déplacer · Vue de profil · Bouée · Patte d’oie' : 'Déplacer · Bouée · Patte d’oie';
    await screen.findByRole('button', { name });
    expect(screen.getAllByRole('button', { name: /^Déplacer · (Vue de profil · )?Bouée/ })).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: /^Déplacer · Vue en plan · Bouée/ })).toHaveLength(view === 'both' ? 2 : 0);
    fireEvent.click(button('Appliquer'));
    fireEvent.click(button('Enregistrer V03'));
    await screen.findByText('Version 03 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({ layout: { lines: [anchors] } });

    fireEvent.click(button('Disposition'));
    fireEvent.keyDown(await screen.findByRole('button', { name }), { key: 'ArrowLeft', shiftKey: true });
    fireEvent.click(button('Appliquer'));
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
    await waitFor(() => expect(button('Disposition')).toBeEnabled());
    expect(downloadTowedDrawing).toHaveBeenNthCalledWith(1, client, latest.target);
    expect(downloadTowedDrawing).toHaveBeenNthCalledWith(2, client, latest.target, 'profile');
    fireEvent.click(button('Versions (2)'));
    fireEvent.click(button(/V01.*Plan historique 1/));
    await waitFor(() => expect(button('Disposition')).toBeEnabled());
    expect(downloadTowedDrawing).toHaveBeenNthCalledWith(3, client, earlier.target);
    expect(downloadTowedDrawing).toHaveBeenNthCalledWith(4, client, earlier.target, 'profile');
    expect(fetchTowedDrawings).not.toHaveBeenCalled();
    fireEvent.click(button('Disposition'));
    const views = await screen.findByLabelText('Vue du remorqué');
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
    fireEvent.click(button('Appliquer'));
    fireEvent.click(button('Enregistrer V03'));
    await screen.findByText('Version 03 enregistrée.');
    expect(vi.mocked(storePlanVersion).mock.calls[0][7]).toMatchObject({
      target: earlier.target, layout: { targetView: 'both' },
    });
    expect(downloadTowedDrawing).toHaveBeenCalledTimes(4);
  });

  it('utilise les révisions du remorqué et du profil, et place les apparaux indépendamment sur chaque vue', async () => {
    const path = '8/c3ad0a1c-6e62-4b9e-97e3-4365748c46af.png';
    const profilePath = '2/c3ad0a1c-6e62-4b9e-97e3-4365748c46af.jpg';
    const gear = [{ id: 'winch1', name: 'Treuil 1', details: 'Marque A', swl: '4 t' }];
    const top = Uint8Array.of(1), side = Uint8Array.of(2), towed = Uint8Array.of(3);
    vi.mocked(loadTowingAssets).mockResolvedValue({ drawing: top });
    vi.mocked(fetchVesselGear).mockResolvedValue({ gear, profilePath, planPath: undefined });
    vi.mocked(downloadVesselProfile).mockResolvedValue(side);
    vi.mocked(fetchTowedDrawings).mockResolvedValue([{ id: 8, name: 'Ponton A', path }]);
    vi.mocked(downloadTowedDrawing).mockResolvedValue(towed);
    mount();
    await screen.findByLabelText('Remorqueur');
    fireEvent.click(button('Remorqué ou bouée'));
    await screen.findByRole('option', { name: 'Ponton A' });
    change(screen.getByLabelText('Élément à gauche du plan'), path);
    change(screen.getByLabelText('Rotation vers la gauche'), '90');
    fireEvent.click(button('Appliquer'));
    fireEvent.click(button('Vues et apparaux'));
    change(await screen.findByLabelText('Vues du remorqueur'), 'both');
    fireEvent.click(screen.getByRole('checkbox', { name: /Treuil 1/ }));
    fireEvent.keyDown(button('Positionner Treuil 1 · Vue de profil'), { key: 'ArrowRight' });
    fireEvent.click(button('Appliquer'));
    await waitFor(() => expect(makeTowingDrawing).toHaveBeenLastCalledWith(expect.objectContaining({
      view: 'both', gear: [expect.objectContaining({ profileX: 21, x: 20 })],
      target: expect.objectContaining({ path, name: 'Ponton A', rotation: 90 }),
    }), top, undefined, towed, side, undefined, undefined));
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
    vi.mocked(loadTowingAssets).mockImplementation(async (_, id) => ({ drawing: Uint8Array.of(id), apave }));
    vi.mocked(exportTowingPlan).mockResolvedValue({ fileName: 'Plan.pdf', blob: new Blob() });
    mount();
    for (const vessel of [rozel, suroit]) {
      if (vessel === suroit) change(screen.getByLabelText('Remorqueur'), String(vessel.id));
      expect(await screen.findByLabelText('Remorqueur')).toHaveValue(String(vessel.id));
      expect(loadTowingAssets).toHaveBeenLastCalledWith(client, vessel.id);
      expect(screen.queryByRole('button', { name: /importer/i })).not.toBeInTheDocument();
      expect(screen.getByText('APAVE joint')).toBeInTheDocument();
      expect(screen.getByText('Vue en plan disponible')).toBeInTheDocument();
      const drawing = Uint8Array.of(vessel.id);
      const plan = expect.objectContaining({ vessel: vessel.name });
      await waitFor(() => expect(makeTowingDrawing).toHaveBeenLastCalledWith(plan, drawing, logo, undefined, undefined, undefined, undefined));
      fireEvent.click(button('PDF unique'));
      await screen.findByText('Fichier préparé · Plan.pdf');
      expect(exportTowingPlan).toHaveBeenLastCalledWith(client, plan, expect.objectContaining({ vessel }), { drawing, apave, logo }, 'pdf');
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
      .mockResolvedValueOnce({ drawing: Uint8Array.of(1), apave: Uint8Array.of(2) })
      .mockRejectedValueOnce(new Error('Accès aux documents de ce remorqueur refusé.'))
      .mockResolvedValueOnce({ drawing: Uint8Array.of(3) });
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
    expect(dialog.queryByRole('checkbox', { name: /103/ })).not.toBeInTheDocument();
    change(dialog.getByRole('searchbox'), 'rep-a');
    expect(dialog.getAllByRole('checkbox')).toHaveLength(1);
    fireEvent.click(dialog.getByRole('checkbox', { name: /101/ }));
    change(dialog.getByRole('searchbox'), '');
    fireEvent.click(dialog.getByRole('checkbox', { name: /102/ }));
    change(dialog.getByLabelText('Inventaire'), '');
    expect(dialog.getByRole('checkbox', { name: /103/ })).toBeDisabled();
    fireEvent.click(button('Appliquer'));
    expect(button(/02.*Manille lyre/)).toHaveTextContent('101 / 102');
    fireEvent.click(button(/04.*Manille lyre/));
    expect(screen.getByRole('checkbox', { name: /101/ })).toBeDisabled();
    fireEvent.click(button('Annuler'));
    fireEvent.click(button('Enregistrer V01'));
    await screen.findByText('Version 01 enregistrée.');
    const payload = vi.mocked(storePlanVersion).mock.calls[0][7];
    expect(payload).toMatchObject({ vessel: rozel.name });
    expect((payload as ReturnType<typeof newTowingPlan>).markers[1].items).toMatchObject([
      { id: 10, reference: '101', service: 2, assignment: 3 }, { id: 11, reference: '102' },
    ]);
  });

  it('ouvre une version antérieure et ajoute une version après la plus récente', async () => {
    mount();
    await screen.findByLabelText('Remorqueur');
    fireEvent.click(button('Versions (2)'));
    fireEvent.click(button(/V01.*Plan historique 1/));
    const title = screen.getByLabelText('Intitulé du plan');
    expect(title).toHaveValue('Plan historique 1');
    expect(screen.queryByLabelText('Observations')).not.toBeInTheDocument();
    expect(button('Enregistrer V03')).toBeDisabled();
    change(title, 'Proposition corrigée');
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
    const orientation = await screen.findByLabelText('Orientation du SUROIT');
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
        expect.any(Object), expect.any(Object), mode);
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
      expect.objectContaining({ vessel: rozel }), expect.any(Object), format);
    expect(downloadBlob).toHaveBeenCalledWith(blob, fileName);
  });
});
