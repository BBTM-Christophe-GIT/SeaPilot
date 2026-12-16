import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob } from '../../lib/elementPng';
import type { AppShellOutletContext } from '../shell/AppShell';
import { TowingPlanPage } from './TowingPlanPage';
import { loadTowingAssets } from './towingPlanAssets';
import { makeTowingDrawing } from './towingPlanDrawing';
import { exportTowingPlan, towingPlanWarnings } from './towingPlanExport';
import { newTowingPlan } from './towingPlanModel';
import { fetchTowingPlanInventory, fetchTowingPlanVessels, type LiftingVessel, type TowingPlanItem } from './towingPlanQueries';
import { loadPlanHistory, storePlanVersion, type TowingPlanVersion } from './towingPlanVersions';

vi.mock('./towingPlanQueries', () => ({ fetchTowingPlanVessels: vi.fn(), fetchTowingPlanInventory: vi.fn() }));
vi.mock('./towingPlanVersions', () => ({ loadPlanHistory: vi.fn(), storePlanVersion: vi.fn() }));
vi.mock('./towingPlanAssets', () => ({ loadTowingAssets: vi.fn() }));
vi.mock('./towingPlanExport', () => ({ exportTowingPlan: vi.fn(), towingPlanWarnings: vi.fn() }));
vi.mock('./towingPlanDrawing', () => ({ makeTowingDrawing: vi.fn(async () => new Uint8Array()) }));
vi.mock('../fleetCertificates/FleetCertificatePdfPreview', () => ({ FleetCertificatePdfPreview: () => null }));
vi.mock('../../lib/elementPng', () => ({ downloadBlob: vi.fn() }));

const client = {} as SupabaseClient;
const userId = 'admin-1';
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

function mount(overrides: Partial<AppShellOutletContext> = {}) {
  const context: AppShellOutletContext = {
    client, userId, roles: ['admin'], previewMode: false, currentPerson: null, ...overrides,
  };
  render(<MemoryRouter><Routes><Route element={<Outlet context={context}/>}>
    <Route index element={<TowingPlanPage/>}/>
  </Route></Routes></MemoryRouter>);
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const change = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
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
      expect(screen.getByText('Vue de pont disponible')).toBeInTheDocument();
      const drawing = Uint8Array.of(vessel.id);
      const plan = expect.objectContaining({ vessel: vessel.name });
      await waitFor(() => expect(makeTowingDrawing).toHaveBeenLastCalledWith(plan, drawing, logo));
      fireEvent.click(button('PDF unique'));
      await screen.findByText('Fichier préparé · Plan.pdf');
      expect(exportTowingPlan).toHaveBeenLastCalledWith(client, plan, expect.objectContaining({ vessel }), { drawing, apave, logo }, 'pdf');
    }
    expect(loadTowingAssets).toHaveBeenCalledTimes(2);
  });

  it('signale les pièces indisponibles sans inviter à les importer', async () => {
    mount();
    expect(await screen.findByText('Vue de pont indisponible')).toBeInTheDocument();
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
    expect(screen.getByText('Vue de pont indisponible')).toBeInTheDocument();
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
