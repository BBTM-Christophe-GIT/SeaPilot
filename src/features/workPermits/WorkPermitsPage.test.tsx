import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkPermitsPage } from './WorkPermitsPage';
import type { RoleKey } from '../permissions/roles';
import { workPermitChecklistById } from './workPermitChecklists';
import type { PermitLocation, WorkPermit } from './workPermitQueries';
import * as shipScene from './shipScene';

const queries = vi.hoisted(() => ({
  loadWorkPermits: vi.fn(),
  saveWorkPermit: vi.fn(),
  saveEvent: vi.fn(),
  transitionWorkPermit: vi.fn(),
  deleteWorkPermit: vi.fn(),
}));
vi.mock('./workPermitQueries', () => queries);

// JSDOM ne rend pas WebGL. Seule la projection du clic sur le modèle est simulée.
const setLevel = vi.fn();
function mockScene() {
  vi.spyOn(shipScene, 'createShipScene').mockImplementation((canvas, model, onPick) => {
    let level = 'main';
    const hitTest = (x: number, y: number) => {
      const surface = x === .65 ? 'main' : level;
      return {
        key: '3d-' + surface, name: x === .2 ? 'Treuil' : 'Coursive',
        point: { x, y }, height: surface === 'shelter' ? 7.12 : 4.12,
      };
    };
    const pickAt = (x: number, y: number) => onPick(hitTest(x, y));
    const pick = ({ clientX, clientY }: MouseEvent) => pickAt(clientX / 100, clientY / 100);
    canvas.addEventListener('click', pick);
    return {
      setLevel(key: string) {
        level = model.levels.find((deck) => deck.key === key)?.key ?? 'main';
        setLevel(key);
      },
      setEquipment: vi.fn(), setTankLevels: vi.fn(), frameEquipment: vi.fn(), framePoint: vi.fn(),
      setCoverVisible: vi.fn(), locate: vi.fn(), update: vi.fn(), pickAt, hitTest, view: vi.fn(), zoom: vi.fn(), coveredPart: undefined,
      dispose: () => canvas.removeEventListener('click', pick),
    };
  });
}

async function loadPlan() {
  const decks = await screen.findByRole('combobox', { name: 'Pont' });
  await within(decks).findByRole('option', { name: 'Pont principal' });
  return screen.getByLabelText('Plan 3D interactif de GOURY');
}

const location = { id: 11, name: 'GOURY', asset_kind: 'vessel' as const, can_sign: false, active: true };
const permit: WorkPermit = {
  id: 'permit', vessel_id: 11, status: 'open', title: 'Intervention à bord', permit_type: 'point-chaud',
  zone: 'Salle de travail', plan_key: '3d-main', point_x: .3, point_y: .4, point_height: 4.12, exclusion_zones: [],
  starts_at: '2024-06-14T08:00:00Z', ends_at: null, paused_at: null, paused_seconds: 0, pause_history: [],
  checklist_answers: {}, closing_answers: {}, captain_signed_at: '2024-06-14T07:55:00Z',
  captain_signer_name: 'Capitaine Essai', closed_at: null, updated_at: '2024-06-14T07:55:00Z',
};

function setup(role: RoleKey = 'marin', lsa = false, route: string | { pathname: string; search: string; state: unknown } = '/', client = {}) {
  return render(<MemoryRouter initialEntries={[route]}><Routes>
    <Route element={<Outlet context={{ client, roles: [role], visibleModules: lsa ? [{ key: 'lsa' }] : [] }} />}><Route index element={<WorkPermitsPage />} /></Route>
  </Routes></MemoryRouter>);
}

describe('registre opérationnel des permis de travaux', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('WebGLRenderingContext', class {});
    mockScene();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['Permis de travail', 'Lieu précis des travaux'],
    ['Accident', 'Lieu précis'],
    ['Quasi-accident', 'Lieu précis'],
    ['Situation dangereuse', 'Lieu précis'],
  ])('prépare %s au clic droit uniquement sur la surface touchée', async (action, field) => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [], events: [] });
    setup('marin');
    const canvas = await loadPlan();
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 100, 100));
    fireEvent.contextMenu(canvas, { clientX: 30, clientY: 72 });
    const menu = within(screen.getByRole('menu', { name: 'Déclarer à cet emplacement' }));
    expect(menu.getAllByRole('menuitem')).toHaveLength(4);
    expect(menu.getByText('Treuil')).toBeVisible();
    fireEvent.click(menu.getByRole('menuitem', { name: action }));
    expect(screen.getByLabelText(field)).toHaveValue('Treuil');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(queries.saveWorkPermit).not.toHaveBeenCalled();
    expect(queries.saveEvent).not.toHaveBeenCalled();
    if (action === 'Quasi-accident') {
      fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: 'Risque' } });
      fireEvent.change(screen.getByLabelText('Faits observés'), { target: { value: 'Câble' } });
      queries.saveEvent.mockImplementation(async (_, vessel_id, values) => ({ ...values, vessel_id, id: 'report' }));
      fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la déclaration' }));
      expect(await screen.findByRole('region', { name: 'Déclaration sélectionnée' })).toBeVisible();
      expect(queries.saveEvent).toHaveBeenCalledWith(expect.anything(), 11, expect.objectContaining({
        kind: 'near_miss', zone: 'Treuil', point_x: .2, point_y: .52, point_height: 4.12, plan_key: '3d-main',
      }));
    }
  });

  it('réserve le glisser droit au déplacement, ouvre le menu au clavier et rend le focus au plan', async () => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [], events: [] });
    setup('capitaine');
    const canvas = await loadPlan();
    fireEvent.pointerDown(canvas, { button: 2, clientX: 20, clientY: 35 });
    fireEvent.contextMenu(canvas, { clientX: 20, clientY: 35 });
    fireEvent.pointerMove(canvas, { clientX: 66, clientY: 77 });
    fireEvent.pointerUp(canvas, { button: 2, clientX: 66, clientY: 77 });
    expect(screen.queryByRole('menu')).toBeNull();
    canvas.focus();
    fireEvent.keyDown(canvas, { key: 'F10', shiftKey: true });
    const options = screen.getAllByRole('menuitem');
    await waitFor(() => expect(options[0]).toHaveFocus());
    fireEvent.keyDown(options[0], { key: 'ArrowDown' });
    expect(options[1]).toHaveFocus();
    fireEvent.keyDown(options[1], { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(canvas).toHaveFocus();
  });

  it.each([true, false])('vérifie l’affectation du navire avant de reprendre une saisie depuis la carte (%s)', async allowed => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [], events: [] });
    const vesselId = allowed ? 11 : 99;
    setup('marin', false, { pathname: '/', search: '?vessel=' + vesselId, state: {
      shipDraft: { vesselId, kind: 'accident', hit: { key: '3d-main', name: 'Pont arrière', point: { x: .3, y: .4 }, height: 4.12 } },
    } });
    if (allowed) {
      expect(await screen.findByLabelText('Lieu précis')).toHaveValue('Pont arrière');
      expect(screen.getByLabelText('Intitulé')).toHaveFocus();
    } else {
      expect(await screen.findByRole('alert')).toHaveTextContent('affectations autorisées');
      expect(screen.queryByLabelText('Lieu précis')).toBeNull();
    }
    expect(queries.loadWorkPermits).toHaveBeenCalledTimes(1);
    expect(queries.saveEvent).not.toHaveBeenCalled();
  });

  it.each([true, false])('ouvre uniquement un permis du navire demandé depuis l’accueil (%s)', async (matches) => {
    const second = { ...location, id: 22, name: 'SUROIT' };
    queries.loadWorkPermits.mockResolvedValue({
      locations: [location, second], permits: [{ ...permit, vessel_id: matches ? 22 : 11 }], events: [],
    });
    setup('capitaine', false, '/?vessel=22&permit=permit');
    expect(await screen.findByRole('heading', { name: 'SUROIT' })).toBeVisible();
    expect(!!screen.queryByRole('region', { name: 'Permis sélectionné' })).toBe(matches);
  });

  it('ouvre le suivi du signalement demandé et synchronise le registre si le statut a changé', async () => {
    const report = { id: 'report', vessel_id: 11, kind: 'hazard', treatment_status: 'ongoing', occurred_at: permit.starts_at,
      title: 'Risque de glissade', description: 'Sol souillé', zone: 'Pont principal', plan_key: null, point_x: null, point_y: null };
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [], events: [report] });
    const rpc = vi.fn().mockResolvedValue({ data: { treatment_status: 'closed', can_close: false, entries: [] } });
    setup('marin', false, '/?vessel=11&incident=report', { rpc });
    expect(await screen.findByRole('heading', { name: report.title })).toBeVisible();
    expect(await within(screen.getByRole('region', { name: 'Déclarations QHSE' })).findByText(/· Soldé/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Solder' })).toBeNull();
  });

  it('conserve la déclaration et signale uniquement les médias en échec', async () => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [], events: [] });
    queries.saveEvent.mockImplementation(async (_, vessel_id, values) => ({ ...values, vessel_id, id: 'report', treatment_status: 'untreated' }));
    const upload = vi.fn().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'Transfert coupé' } });
    const rpc = vi.fn().mockResolvedValue({ data: { treatment_status: 'untreated', can_close: false, entries: [] } });
    setup('marin', false, '/', { rpc, storage: { from: () => ({ upload }) } });
    fireEvent.click(await loadPlan(), { clientX: 20, clientY: 35 });
    fireEvent.click(screen.getByRole('button', { name: 'Accident' }));
    fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: 'Essai avec pièces' } });
    fireEvent.change(screen.getByLabelText('Faits observés'), { target: { value: 'Chute' } });
    fireEvent.change(screen.getByLabelText(/Photos ou vidéos/), { target: { files: [
      new File(['X'], 'pont.jpg', { type: 'image/jpeg' }), new File(['X'], 'video.mp4', { type: 'video/mp4' }),
    ] } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la déclaration' }));
    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent('video.mp4');
    expect(error).not.toHaveTextContent('pont.jpg');
    expect(queries.saveEvent).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith('append_qhse_event_update', expect.objectContaining({ p_file_name: 'pont.jpg' }));
    expect(screen.getByRole('region', { name: 'Déclaration sélectionnée' })).toHaveTextContent('Essai avec pièces');
  });

  it.each([true, false])('ne propose la recherche dans le registre que si LSA est accessible (%s)', async (allowed) => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [], events: [] });
    setup('marin', allowed);
    fireEvent.click(await loadPlan(), { clientX: 20, clientY: 35 });
    const link = screen.queryByRole('link', { name: /registre LSA/ });
    if (allowed) expect(link).toHaveAttribute('href', '/modules/lsa?vessel=11&pont=3d-main&repere=Treuil&point=0.2%2C0.35%2C4.12');
    else expect(link).not.toBeInTheDocument();
  });

  it('signale les appareils sans position précise uniquement sur la maquette du SUROIT', async () => {
    queries.loadWorkPermits.mockResolvedValue({
      locations: [location, { ...location, id: 12, name: 'Suroît' }], permits: [], events: [],
    });
    setup('marin');
    await loadPlan();
    expect(screen.queryByText(/recense 8 extincteurs/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /suro[iî]t/i }));
    expect(await screen.findByText(/recense 8 extincteurs.*6 sont localisés.*atelier.*reste à confirmer/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'GOURY' }));
    await loadPlan();
    expect(screen.queryByText(/recense 8 extincteurs/)).not.toBeInTheDocument();
  });

  it.each([
    ['Accident', 'accident'], ['Presque accident', 'near_miss'], ['Situation dangereuse', 'hazard'],
  ])('déclare un évènement %s sans déclencher le circuit des permis', async (label, kind) => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [], events: [] });
    queries.saveEvent.mockImplementation(async (_, vessel_id, values) => ({ ...values, vessel_id, id: 'report' }));
    setup('marin');
    fireEvent.click(await loadPlan(), { clientX: 20, clientY: 35 });
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(screen.queryByText('Checklist d’ouverture')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Lieu précis')).toHaveValue('Treuil');
    const plan = await loadPlan();
    expect(screen.getByLabelText('Pont')).toHaveValue('main');
    fireEvent.change(screen.getByLabelText('Pont'), { target: { value: 'shelter' } });
    expect(setLevel).toHaveBeenLastCalledWith('shelter');
    expect(screen.getByText('Coupe 3D · Pont supérieur')).toBeInTheDocument();
    fireEvent.click(plan, { clientX: 40, clientY: 52 });
    expect(screen.getByLabelText('Lieu précis')).toHaveValue('Coursive');
    fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: '  Essai  ' } });
    fireEvent.change(screen.getByLabelText('Date et heure (Paris)'), { target: { value: '2026-07-14T16:30' } });
    fireEvent.change(screen.getByLabelText('Faits observés'), { target: { value: 'Description des faits' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la déclaration' }));
    expect(await screen.findByRole('region', { name: 'Déclaration sélectionnée' })).toHaveTextContent('Description des faits');
    expect(queries.saveEvent).toHaveBeenCalledWith(expect.anything(), location.id, expect.objectContaining({
      kind, title: 'Essai', zone: 'Coursive', description: 'Description des faits', occurred_at: '2026-07-14T14:30:00.000Z',
      plan_key: '3d-shelter', point_x: .4, point_y: .52, point_height: 7.12,
    }));
    expect(queries.saveWorkPermit).not.toHaveBeenCalled();
    expect(queries.transitionWorkPermit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Filtrer les déclarations'), { target: { value: kind === 'hazard' ? 'accident' : 'hazard' } });
    expect(screen.queryByRole('button', { name: 'Essai' })).not.toBeInTheDocument();
  });

  it('ouvre un nouveau permis au point choisi sur la coupe 3D du registre', async () => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [] });
    queries.saveWorkPermit.mockResolvedValue({ ...permit, status: 'draft' });
    setup();
    const plan = await loadPlan();
    fireEvent.change(screen.getByLabelText('Pont'), { target: { value: 'shelter' } });
    fireEvent.click(plan, { clientX: 20, clientY: 55 });
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau permis' }));
    await loadPlan();
    expect(screen.queryByRole('combobox', { name: 'Navire ou site' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Pont')).toHaveValue('shelter');
    expect(screen.getByLabelText('Lieu précis des travaux')).toHaveValue('Treuil');
    fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: permit.title } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le permis' }));
    expect(queries.saveWorkPermit).toHaveBeenCalledWith(expect.anything(), location.id, expect.objectContaining({
      zone: 'Treuil', plan_key: '3d-shelter', point_x: .2, point_y: .55, point_height: 7.12,
    }), undefined);
    await screen.findByRole('region', { name: 'Permis sélectionné' });
  });

  it.each([
    ['Nouveau permis', 'Lieu précis des travaux', 'Enregistrer le permis'],
    ['Accident', 'Lieu précis', 'Enregistrer la déclaration'],
  ])('demande un clic sur la maquette avant d’enregistrer la fiche « %s »', async (action, field, submit) => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [] });
    setup();
    await loadPlan();
    fireEvent.change(screen.getByLabelText('Pont'), { target: { value: 'shelter' } });
    fireEvent.click(screen.getByRole('button', { name: action }));
    const plan = await loadPlan();
    expect(screen.getByLabelText('Pont')).toHaveValue('shelter');
    const zone = screen.getByLabelText(field);
    expect(zone).toHaveAttribute('readonly');
    fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: 'Essai' } });
    if (action === 'Accident') fireEvent.change(screen.getByLabelText('Faits observés'), { target: { value: 'Essai' } });
    fireEvent.click(screen.getByRole('button', { name: submit }));
    expect(screen.getByRole('alert')).toHaveTextContent('Cliquez sur la maquette 3D');
    expect(queries.saveEvent).not.toHaveBeenCalled();
    expect(queries.saveWorkPermit).not.toHaveBeenCalled();
    fireEvent.click(plan, { clientX: 20, clientY: 45 });
    expect(zone).not.toHaveAttribute('readonly');
    expect(zone).toHaveValue('Treuil');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.keyDown(plan, { key: 'ArrowRight' });
    fireEvent.keyDown(plan, { key: 'Enter' });
    expect(zone).toHaveValue('Coursive');
  });

  it('permet de préciser le lieu en texte lorsque la maquette ne peut pas être affichée', async () => {
    vi.stubGlobal('WebGLRenderingContext', undefined);
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [] });
    queries.saveEvent.mockImplementation(async (_, vessel_id, values) => ({ ...values, vessel_id, id: 'report' }));
    setup();
    await screen.findByRole('region', { name: 'Déclarations QHSE' });
    fireEvent.click(screen.getByRole('button', { name: 'Accident' }));
    const zone = screen.getByLabelText('Lieu précis');
    expect(zone).not.toHaveAttribute('readonly');
    fireEvent.change(zone, { target: { value: 'Coursive' } });
    fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: 'Essai' } });
    fireEvent.change(screen.getByLabelText('Faits observés'), { target: { value: 'Description des faits' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la déclaration' }));
    await screen.findByRole('region', { name: 'Déclaration sélectionnée' });
    expect(queries.saveEvent).toHaveBeenCalledWith(expect.anything(), location.id, expect.objectContaining({
      zone: 'Coursive', plan_key: null, point_x: null, point_y: null, point_height: null,
    }));
  });

  it('suit la surface touchée quand un pont inférieur reste visible dans la coupe', async () => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [] });
    setup();
    const plan = await loadPlan();
    fireEvent.change(screen.getByLabelText('Pont'), { target: { value: 'shelter' } });
    fireEvent.click(plan, { clientX: 65, clientY: 43 });
    expect(screen.getByLabelText('Pont')).toHaveValue('main');
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau permis' }));
    await loadPlan();
    expect(screen.getByLabelText('Pont')).toHaveValue('main');
    expect(screen.getByLabelText('Lieu précis des travaux')).toHaveValue('Coursive');
  });

  it('conserve en frise un permis ancien et met à jour les actions après une pause', async () => {
    queries.loadWorkPermits.mockResolvedValueOnce({ locations: [location], permits: [permit] })
      .mockResolvedValueOnce({ locations: [location], permits: [{ ...permit, status: 'paused', paused_at: '2024-06-14T09:10:00Z' }] });
    setup();
    const timeline = await screen.findByRole('region', { name: /permis ouverts/i });
    fireEvent.click(within(timeline).getByRole('button', { name: /intervention à bord/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Mettre en pause' }));
    expect(await screen.findByRole('button', { name: 'Reprendre les travaux' })).toBeInTheDocument();
    expect(queries.transitionWorkPermit).toHaveBeenCalledWith(expect.anything(), permit, 'pause');
    expect(within(timeline).getByText('En pause')).toBeInTheDocument();
  });

  it('présente les navires par longueur puis le site, et sélectionne le plan depuis le bandeau', async () => {
    const yard = { ...location, id: 14, name: 'YARD LE HAVRE', asset_kind: 'quay' as const };
    const longer = { ...location, id: 12, name: 'Navire long', length_overall: '45' };
    const unknown = { ...location, id: 13, name: 'Navire sans longueur' };
    queries.loadWorkPermits.mockResolvedValue({ locations: [yard, unknown, location, longer], permits: [] });
    setup();
    const strip = await screen.findByRole('group', { name: 'Filtrer par navire' });
    expect(within(strip).getAllByRole('button').map((button) => button.getAttribute('aria-label')))
      .toEqual(['Navire long', 'GOURY', 'Navire sans longueur', 'Yard - LE HAVRE']);
    fireEvent.click(within(strip).getByRole('button', { name: 'GOURY' }));
    const map = within(screen.getByRole('region', { name: 'Plan des travaux' }));
    const plan = await loadPlan();
    expect(map.queryByRole('img', { name: 'Pont principal' })).not.toBeInTheDocument();
    expect(map.queryByRole('combobox', { name: /Plan affiché|Équipement/ })).not.toBeInTheDocument();
    fireEvent.click(plan, { clientX: 20, clientY: 45 });
    fireEvent.click(within(strip).getByRole('button', { name: 'Navire sans longueur' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau permis' }));
    expect(screen.getByLabelText('Lieu précis des travaux')).toHaveValue('');
  });

  it('ne propose que les unités actives autorisées et déclare sur la bonne Hirondelle', async () => {
    const hirondelle = { ...location, id: 6, name: 'HIRONDELLE DE LA MANCHE' };
    const sites: PermitLocation[] = [
      { ...hirondelle, id: 57, active: false, can_sign: true },
      { ...hirondelle, id: 48, name: 'Hirondelle  de la Manche' }, hirondelle,
      { ...location, id: 1, active: false },
      { ...location, id: 2, asset_kind: 'quay', name: 'Ancien quai', active: false },
      { ...location, id: 3, asset_kind: 'office', name: 'Bureaux', active: false },
      { ...location, id: 4, name: 'Yard - Le Havre', asset_kind: 'quay' },
      ...['BBTM 2710', 'BR-71', 'Écréhouel', 'TAMARIS', 'BR710'].map((name, i) => ({ ...location, id: 20 + i, name })),
      { ...location, id: 30, name: 'Annexe', acronym: 'BR71' },
    ];
    const { loadWorkPermits } = await vi.importActual<typeof import('./workPermitQueries')>('./workPermitQueries');
    const lookup = vi.fn().mockResolvedValue({ data: sites.map(({ id, active, acronym }) => ({ id, active, acronym })) });
    const rows = { select: () => rows, order: () => rows, range: () => ({ data: [] }) };
    const client = {
      rpc: () => ({ data: sites.map(({ id, name, can_sign, asset_kind }) => ({ id, name, can_sign, asset_kind })) }),
      from: (table: string) => table === 'vessels' ? { select: () => ({ in: lookup }) } : rows,
    };
    const snapshot = await loadWorkPermits(client as never);
    expect(lookup).toHaveBeenCalledWith('id', sites.map(site => site.id));
    queries.loadWorkPermits.mockResolvedValue({ ...snapshot, events: [
      { id: 'old', vessel_id: 57, title: 'Déclaration historique', occurred_at: permit.starts_at },
    ] });
    queries.saveEvent.mockImplementation(async (_, vessel_id, values) => ({ ...values, vessel_id, id: 'new' }));
    setup('admin');
    const strip = await screen.findByRole('group', { name: 'Filtrer par navire' });
    expect(within(strip).getAllByRole('button').map(button => button.getAttribute('aria-label')))
      .toEqual([hirondelle.name, 'BR710', 'Yard - LE HAVRE']);
    expect(screen.getByText('3 unités')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Déclaration historique' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Accident' }));
    fireEvent.change(screen.getByLabelText('Intitulé'), { target: { value: 'Incident' } });
    fireEvent.change(screen.getByLabelText('Lieu précis'), { target: { value: 'Pont' } });
    fireEvent.change(screen.getByLabelText('Faits observés'), { target: { value: 'Faits' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la déclaration' }));
    await screen.findByRole('region', { name: 'Déclaration sélectionnée' });
    expect(queries.saveEvent).toHaveBeenCalledWith(expect.anything(), hirondelle.id, expect.anything());
  });

  it('conserve les archives de la dernière unité désactivée sans permettre de nouvelle saisie', async () => {
    queries.loadWorkPermits.mockResolvedValue({
      locations: [{ ...location, active: false }], permits: [{ ...permit, status: 'closed', closed_at: permit.starts_at }],
    });
    setup('capitaine');
    await screen.findByText('Aucun navire ni site accessible pour votre affectation.');
    expect(screen.queryByRole('group', { name: 'Filtrer par navire' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Archives/ }));
    fireEvent.click(screen.getByRole('button', { name: permit.title }));
    expect(screen.getByRole('button', { name: 'Accident' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Nouveau permis' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Consulter la fiche' }));
    expect(screen.getByRole('heading', { name: 'Permis clôturé · GOURY' })).toBeVisible();
  });

  it('conserve le format des réponses et permet de retirer le choix actif', async () => {
    const model = workPermitChecklistById[permit.permit_type]!;
    const index = model.sections.findIndex((section) => section.phase === 'opening');
    const section = model.sections[index];
    const key = `${index}-0`;
    const record = { ...permit, plan_key: 'pont-principal', point_height: null, checklist_answers: { [key]: 'Sans objet' } };
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [record] });
    queries.saveWorkPermit.mockResolvedValue(record);
    setup();
    await loadPlan();
    const map = screen.getByRole('region', { name: 'Plan des travaux' });
    fireEvent.click(within(map).getByRole('button', { name: permit.title }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la fiche et le plan' }));
    fireEvent.click(screen.getByText(section.title, { selector: 'summary' }));
    const group = screen.getByRole('group', { name: section.items[0] });
    const withoutObject = within(group).getByRole('button', { name: 'Sans objet' });
    expect(withoutObject).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(withoutObject);
    expect(withoutObject).toHaveAttribute('aria-pressed', 'false');
    const no = within(group).getByRole('button', { name: 'Non' });
    fireEvent.click(no);
    expect(no).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le permis' }));
    expect(queries.saveWorkPermit).toHaveBeenCalledWith(expect.anything(), location.id, expect.objectContaining({
      checklist_answers: { [key]: 'Non' }, plan_key: 'pont-principal', point_x: .3, point_y: .4, point_height: null,
    }), record);
    await screen.findByRole('region', { name: 'Permis sélectionné' });
  });

  it('refuse de déplacer un permis en pause sur un autre pont', async () => {
    const paused = { ...permit, status: 'paused', paused_at: '2024-06-14T09:10:00Z' };
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [paused] });
    queries.saveWorkPermit.mockResolvedValue(paused);
    setup();
    const map = within(await screen.findByRole('region', { name: 'Plan des travaux' }));
    fireEvent.click(map.getByRole('button', { name: permit.title }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la fiche et le plan' }));
    const plan = await loadPlan();
    expect(screen.getByLabelText('Lieu précis des travaux')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Tracer une zone d’exclusion' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Pont'), { target: { value: 'shelter' } });
    fireEvent.click(plan, { clientX: 20, clientY: 45 });
    expect(screen.getByRole('alert')).toHaveTextContent('Repère modifiable uniquement sur le pont signé.');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le permis' }));
    expect(queries.saveWorkPermit).toHaveBeenCalledWith(expect.anything(), location.id, expect.objectContaining({
      zone: permit.zone, plan_key: '3d-main', point_x: .3, point_y: .4, point_height: 4.12,
    }), paused);
    await screen.findByRole('region', { name: 'Permis sélectionné' });
  });

  it.each(['marin', 'capitaine', 'direction', 'armement'] as const)('masque la suppression pour le profil %s', async (role) => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [permit] });
    setup(role);
    const timeline = await screen.findByRole('region', { name: /permis ouverts/i });
    fireEvent.click(within(timeline).getByRole('button', { name: /intervention à bord/i }));
    expect(screen.queryByRole('button', { name: 'Supprimer le permis' })).not.toBeInTheDocument();
  });

  it('confirme la suppression du permis par Administration avant d’actualiser la frise', async () => {
    queries.loadWorkPermits.mockResolvedValueOnce({ locations: [location], permits: [permit] })
      .mockResolvedValueOnce({ locations: [location], permits: [] });
    queries.deleteWorkPermit.mockResolvedValue(undefined);
    setup('admin');
    const timeline = await screen.findByRole('region', { name: /permis ouverts/i });
    fireEvent.click(within(timeline).getByRole('button', { name: /intervention à bord/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le permis' }));
    const confirmation = screen.getByRole('dialog');
    expect(queries.deleteWorkPermit).not.toHaveBeenCalled();
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Supprimer définitivement' }));
    expect(queries.deleteWorkPermit).toHaveBeenCalledWith(expect.anything(), permit);
    expect(await within(timeline).findByText('Aucun permis ouvert.')).toBeInTheDocument();
  });

  it('trace plusieurs zones sur des ponts différents et permet de retirer le repère seul', async () => {
    queries.loadWorkPermits.mockResolvedValue({ locations: [location], permits: [permit] });
    queries.saveWorkPermit.mockResolvedValue(permit);
    setup();
    await loadPlan();
    const map = screen.getByRole('region', { name: 'Plan des travaux' });
    fireEvent.click(within(map).getByRole('button', { name: permit.title }));
    fireEvent.click(screen.getByRole('button', { name: 'Modifier la fiche et le plan' }));
    const plan = await loadPlan();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le repère' }));
    function drawTriangle() {
      fireEvent.click(screen.getByRole('button', { name: 'Tracer une zone d’exclusion' }));
      expect(screen.getByLabelText('Pont')).toBeDisabled();
      for (const [clientX, clientY] of [[20, 20], [35, 25], [20, 42]]) {
        fireEvent.click(plan, { clientX, clientY });
      }
      fireEvent.click(screen.getByRole('button', { name: 'Fermer la zone (3)' }));
      expect(screen.getByLabelText('Pont')).toBeEnabled();
    }
    drawTriangle();
    fireEvent.change(screen.getByLabelText('Pont'), { target: { value: 'shelter' } });
    drawTriangle();
    expect(screen.getAllByRole('button', { name: /^Zone d’exclusion [12]/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le permis' }));
    expect(queries.saveWorkPermit).toHaveBeenCalledWith(expect.anything(), location.id, expect.objectContaining({
      point_x: null, point_y: null, point_height: null,
      exclusion_zones: [
        { planKey: '3d-main', points: expect.arrayContaining([{ x: .2, y: .42 }]) },
        { planKey: '3d-shelter', points: expect.arrayContaining([{ x: .2, y: .42 }]) },
      ],
    }), permit);
    await screen.findByRole('region', { name: 'Permis sélectionné' });
  });
});
