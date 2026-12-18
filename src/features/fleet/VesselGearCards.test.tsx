import type { SupabaseClient } from '@supabase/supabase-js';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppDialog } from '../../components/AppDialog';
import { VesselGearCards } from './VesselGearCards';
import { emptyVesselGearForm, fetchVesselGear, type VesselGearForm } from './vesselGear';

const vessel = { id: 21, name: 'LANDEMER' };
const identifier = '65c471e6-17e8-4865-bead-ec81779396d9';
const pdf = `21/${identifier}.pdf`;
const png = `21/${identifier}.png`;
const manualFile = (name: string) => new File([`%PDF-1.7 ${name}`], name + '.pdf', { type: 'application/pdf' });

function fixture(initial = emptyVesselGearForm()) {
  let current = initial;
  const rpc = vi.fn(async (name: string, args: {
    p_form: VesselGearForm; p_files: { loadChart?: string; profile?: string; manuals?: Record<string, string> };
  }) => {
    if (name === 'read_vessel_gear_file') return { data: null, error: 'indisponible' };
    if (name === 'save_vessel_gear') {
      current = { ...args.p_form, revision: current.revision + 1 };
      if (args.p_files.loadChart) current.loadChartPath = pdf;
      if (args.p_files.profile) current.profilePath = png;
      const { manuals } = args.p_files;
      if (manuals?.davit) current.davitManualPath = `21/${crypto.randomUUID()}.pdf`;
      current.entries = current.entries.map(entry => manuals?.[entry.id]
        ? { ...entry, manualPath: `21/${crypto.randomUUID()}.pdf` } : entry);
    }
    return { data: current, error: null };
  });
  return { client: { rpc } as unknown as SupabaseClient, rpc, read: () => current };
}

const save = async (user: ReturnType<typeof userEvent.setup>) => {
  const submit = screen.getByRole('button', { name: 'Enregistrer' });
  await user.click(submit);
  await waitFor(() => expect(submit).not.toBeInTheDocument());
};

function planFixture(versions: unknown[]) {
  const { client } = fixture();
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), range: vi.fn((start: number, end: number) => ({ data: versions.slice(start, end + 1) })),
  };
  return { admin: { ...client, from: vi.fn(() => query) } as unknown as SupabaseClient, query };
}

describe('Fiche navire', () => {
  it('donne accès aux dessins et à chaque dernier plan depuis la fiche du remorqueur pour un administrateur autorisé', async () => {
    const { admin, query } = planFixture([
      { id: 8, plan_id: 'p1', version: 3, title: 'Supprimée', deleted_at: '2026-03-03', saved_at: '2026-03-02' },
      { id: 7, plan_id: 'p2', version: 1, title: 'Autre port', saved_at: '2026-03-01' },
      { id: 6, plan_id: 'p1', version: 1, title: 'Ancien nom', saved_at: '2026-02-01' },
      { id: 5, plan_id: 'p1', version: 2, title: 'Port', saved_at: '2026-01-01' },
    ]);
    const { rerender } = render(<VesselGearCards client={admin} vessel={vessel} canManage towingPlans/>);
    expect(await screen.findByRole('link', { name: 'Port · V02' })).toHaveAttribute('href', '/modules/towingPlan?navire=21&plan=p1');
    expect(query.eq).toHaveBeenCalledWith('vessel_id', vessel.id);
    expect(query.is).toHaveBeenCalledWith('deleted_at', null);
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual([
      'Plans de remorquage', 'Autre port · V01', 'Port · V02',
    ]);
    expect(screen.queryByText(/Ancien nom/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Télécharger · Vue en plan' })).toBeVisible();
    rerender(<VesselGearCards client={admin} vessel={vessel} canManage={false} towingPlans/>);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('place en tête la version par défaut du navire, y compris si elle est plus ancienne', async () => {
    const { admin, query } = planFixture([
      ...Array.from({ length: 100 }, (_, i) => ({
        id: 110 - i, plan_id: 'p2', version: 100 - i, title: 'Quai', saved_at: '2026-05-01',
      })),
      { id: 6, plan_id: 'p1', version: 3, title: 'Essai', plan_name: 'Assistance', saved_at: '2026-04-01' },
      { id: 5, plan_id: 'p3', version: 1, title: 'Retiré', saved_at: '2026-03-02', deleted_at: '2026-03-03' },
      { id: 4, plan_id: 'p1', version: 2, title: 'Essai initial', is_default: true, saved_at: '2026-03-01' },
    ]);
    render(<VesselGearCards client={admin} vessel={vessel} canManage towingPlans/>);
    const preferred = await screen.findByRole('link', { name: /Assistance · V02.*Par défaut/ });
    expect(query.range).toHaveBeenCalledTimes(2);
    expect(preferred).toHaveAttribute('href', '/modules/towingPlan?navire=21&plan=p1');
    expect(screen.getAllByRole('link')).toEqual([
      screen.getByRole('link', { name: 'Plans de remorquage' }), preferred, screen.getByRole('link', { name: 'Quai · V100' }),
    ]);
  });

  it('conserve les ID de plusieurs treuils, du cabestan et de la grue, et associe le Load Chart à la grue', async () => {
    const { client, read } = fixture();
    const user = userEvent.setup();
    render(<VesselGearCards client={client} vessel={vessel} canManage />);
    await user.click(await screen.findByRole('button', { name: 'Modifier · Apparaux de levage' }));
    for (const name of ['un treuil', 'un treuil', 'un cabestan', 'une grue']) {
      await user.click(screen.getByRole('button', { name: `Ajouter ${name}` }));
    }
    const first = within(screen.getByRole('group', { name: 'Treuil 1' }));
    await user.type(first.getByLabelText('Marque'), 'Fabricant');
    await user.type(first.getByLabelText('Type'), 'Hydraulique');
    await user.type(first.getByLabelText('CMU (t)'), '15.5');
    await user.type(within(screen.getByRole('group', { name: 'Cabestan' })).getByLabelText('CMU (t)'), '2');
    const crane = within(screen.getByRole('group', { name: 'Grue' }));
    await user.type(crane.getByLabelText('Modèle'), 'Grue test');
    await user.upload(screen.getByLabelText('Load Chart de la grue'), new File(['%PDF-1.7 fixture'], 'Grue.pdf', { type: 'application/pdf' }));
    await save(user);
    expect(screen.getByText('Fabricant · Hydraulique · CMU 15,5 t')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Télécharger · Load Chart de la grue' })).toBeVisible();
    const snapshot = await fetchVesselGear(client, vessel.id);
    expect(snapshot.gear.map(row => row.name)).toEqual(['Treuil 1', 'Treuil 2', 'Cabestan', 'Grue']);
    expect(snapshot.gear[0]).toMatchObject({ swl: '15,5 t', details: 'Fabricant · Hydraulique' });
    expect(snapshot.gear[2].swl).toBe('2 t');
    await user.click(screen.getByRole('button', { name: 'Modifier · Apparaux de levage' }));
    await user.click(screen.getByRole('button', { name: 'Retirer · Treuil 1' }));
    await user.click(screen.getByRole('button', { name: 'Retirer · Grue' }));
    await save(user);
    expect(read().entries[0].id).toBe(snapshot.gear[1].id);
    expect(read().loadChartPath).toBeUndefined();
  });

  it('lie les manuels à chaque appareil, même après renumérotation, et garde le Load Chart séparé', async () => {
    const names = ['Treuil 1', 'Treuil 2', 'Cabestan', 'Grue'];
    const kinds = ['winch', 'winch', 'capstan', 'crane'] as const;
    const entries = kinds.map(kind => ({ id: crypto.randomUUID(), kind, brand: '', model: '', swlTonnes: null }));
    const { client, read, rpc } = fixture({ ...emptyVesselGearForm(), entries, loadChartPath: pdf });
    const user = userEvent.setup();
    render(<VesselGearCards client={client} vessel={vessel} canManage />);
    await user.click(await screen.findByRole('button', { name: 'Modifier · Apparaux de levage' }));
    for (const name of names) {
      await user.upload(screen.getByLabelText(`Manuel · ${name}`), manualFile(name));
    }
    await save(user);
    expect(rpc.mock.calls.at(-1)?.[1].p_files.manuals).toEqual(Object.fromEntries(
      entries.map((entry, index) => [entry.id, btoa(`%PDF-1.7 ${names[index]}`)]),
    ));
    for (const name of names) {
      expect(screen.getByRole('button', { name: `Télécharger · Manuel · ${name}` })).toBeVisible();
    }
    const previous = read().entries;
    await user.click(screen.getByRole('button', { name: 'Modifier · Apparaux de levage' }));
    await user.upload(screen.getByLabelText('Manuel · Treuil 1'), manualFile('Abandon'));
    await user.click(screen.getByRole('button', { name: 'Retirer · Treuil 1' }));
    await user.click(screen.getByRole('button', { name: 'Retirer · Manuel · Cabestan' }));
    await user.upload(screen.getByLabelText('Manuel · Grue'), manualFile('Remplacement'));
    await save(user);
    expect(rpc.mock.calls.at(-1)?.[1].p_files.manuals).toEqual({ [entries[3].id]: btoa('%PDF-1.7 Remplacement') });
    expect(read().entries[0]).toEqual(previous[1]);
    expect(read().entries[1].manualPath).toBeUndefined();
    expect(read().entries[2].manualPath).not.toBe(previous[3].manualPath);
    expect(read().loadChartPath).toBe(pdf);
    expect(screen.getByRole('button', { name: 'Télécharger · Load Chart de la grue' })).toBeVisible();
  });

  it('joint un manuel LSA sans description, le rend accessible en lecture seule et permet d’annuler son retrait', async () => {
    const { client, read, rpc } = fixture();
    const user = userEvent.setup();
    const { rerender } = render(<VesselGearCards client={client} vessel={vessel} canManage />);
    await user.click(await screen.findByRole('button', { name: 'Modifier · LSA' }));
    await user.upload(screen.getByLabelText('Manuel · Bossoir'), manualFile('Bossoir'));
    await save(user);
    const path = read().davitManualPath;
    expect(path).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Modifier · LSA' }));
    await user.click(screen.getByRole('button', { name: 'Retirer · Manuel · Bossoir' }));
    await user.click(screen.getByRole('button', { name: 'Annuler la modification · Manuel · Bossoir' }));
    await save(user);
    expect(read().davitManualPath).toBe(path);
    rerender(<VesselGearCards client={client} vessel={vessel} canManage={false} compact />);
    expect(screen.queryByRole('button', { name: /Modifier/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Télécharger · Manuel · Bossoir' }));
    expect(rpc).toHaveBeenCalledWith('read_vessel_gear_file', { p_vessel_id: vessel.id, p_path: path });
    expect(await screen.findByRole('alert')).toHaveTextContent(/Manuel · Bossoir/);
  });

  it('préserve la fiche parente et la vue en plan lors de la modification du profil et du bossoir', async () => {
    const { client, read } = fixture({ ...emptyVesselGearForm(), planPath: png });
    const close = vi.fn();
    const user = userEvent.setup();
    render(<AppDialog title="Navire" onClose={close}><VesselGearCards client={client} vessel={vessel} canManage /></AppDialog>);
    await user.click(await screen.findByRole('button', { name: 'Modifier · LSA' }));
    await user.click(screen.getByLabelText('Bossoir'));
    await user.keyboard('{Escape}');
    expect(close).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Modifier · LSA' }));
    await user.type(screen.getByLabelText('Bossoir'), 'Tribord');
    await save(user);
    await user.click(screen.getByRole('button', { name: 'Modifier · Dessins du navire' }));
    const input = screen.getByLabelText('Vue de profil');
    await user.upload(input, new File(['faux'], 'erreur.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/PNG ou JPEG/);
    await user.upload(input, new File([new Uint8Array([137,80,78,71,13,10,26,10,0])], 'Profil.png', { type: 'image/png' }));
    await save(user);
    expect(read()).toMatchObject({ davit: 'Tribord', profilePath: png, planPath: png });
  });

  it('présente les données en lecture seule et limite les dessins aux remorqueurs', async () => {
    const { client } = fixture({ ...emptyVesselGearForm(), davit: 'Bâbord', profilePath: png });
    render(<VesselGearCards client={client} vessel={{ ...vessel, name: 'GOURY' }} canManage={false} />);
    expect(await screen.findByText('Bâbord')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Modifier/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Dessins du navire')).not.toBeInTheDocument();
  });
});
