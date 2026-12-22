import type { SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FleetCapacityPlans } from './FleetCapacityPlans';
import {
  FLEET_CAPACITY_PLANS_BUCKET, createFleetPlanCategory, saveFleetPlanDetails, uploadFleetCapacityPlan,
} from './fleetCapacityPlanQueries';

const vessel = { companyId: 8, id: 104 };

function storageFixture() {
  const objects = new Map<string, Blob>();
  const list = vi.fn(async (folder: string) => ({
    data: [...objects.keys()].filter(path => path.startsWith(`${folder}/`))
      .map(path => ({ id: path, name: path.slice(folder.length + 1) })),
    error: null,
  }));
  const upload = vi.fn(async (path: string, blob: Blob) => {
    objects.set(path, blob);
    return { error: null };
  });
  const remove = vi.fn(async (paths: string[]) => ({
    data: paths.filter(path => objects.delete(path)).map(name => ({ name })), error: null,
  }));
  const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: 'https://storage.example/signed?token=test' }, error: null }));
  const from = vi.fn(() => ({ list, upload, createSignedUrl, remove }));
  type Row = Record<string, unknown>;
  const categories: Row[] = [];
  const metadata = new Map<string, Row>();
  const upsert = vi.fn(async (row: Row) => {
    metadata.set(String(row.file_key), row);
    return { error: null as { code: string } | null };
  });
  function table(name: string) {
    const filters = new Map<string, number | string>();
    const matches = (row: Row) => [...filters].every(([key, value]) => row[key] === value);
    let update: Row | null = null;
    return {
      select() { return this; },
      order() { return this; },
      eq(column: string, value: number | string) { filters.set(column, value); return this; },
      async range(start: number, end: number) {
        const rows = name === 'fleet_plan_categories' ? categories : [...metadata.values()];
        return { data: rows.filter(matches).slice(start, end + 1).map(row => ({ ...row })), error: null };
      },
      insert(row: Row) {
        const data = { ...row, id: crypto.randomUUID() };
        categories.push(data);
        return { select: () => ({ single: async () => ({ data, error: null }) }) };
      },
      update(changes: Row) { update = changes; return this; },
      delete() { return this; },
      async single() {
        const category = categories.find(matches);
        if (!category) return { data: null, error: { code: 'PGRST116' } };
        if (update) Object.assign(category, update);
        else {
          categories.splice(categories.indexOf(category), 1);
          for (const row of metadata.values()) if (row.category_id === category.id) row.category_id = null;
        }
        return { data: { ...category }, error: null };
      },
      upsert,
    };
  }
  const client = { storage: { from }, from: table } as unknown as SupabaseClient;
  return { client, from, list, upload, createSignedUrl, remove, objects, upsert, categories };
}

describe('Plans de capacités', () => {
  it('applies the selected category to every uploaded file and persists it for readers', async () => {
    const { client, upsert } = storageFixture();
    const category = await createFleetPlanCategory(client, vessel.companyId, 'Sécurité');
    const view = render(<FleetCapacityPlans client={client} vessel={vessel} canManage />);
    await screen.findByText('Aucun plan enregistré.');
    const select = screen.getByLabelText('Catégorie à l’ajout');
    expect(select).toHaveValue('');
    fireEvent.change(select, { target: { value: category.id } });
    const files = [new File(['pdf'], 'Incendie.pdf'), new File(['png'], 'Évacuation.png')];
    fireEvent.change(screen.getByLabelText('Ajouter des plans'), { target: { files } });
    await screen.findByRole('heading', { name: 'Sécurité' });
    expect(select).toHaveDisplayValue('Sécurité');
    expect(upsert).toHaveBeenCalledTimes(2);
    view.unmount();

    render(<FleetCapacityPlans client={client} vessel={vessel} canManage={false} />);
    await screen.findByRole('heading', { name: 'Sécurité' });
    expect(screen.getByText('Incendie')).toBeVisible();
    expect(screen.getByText('Évacuation')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Sans catégorie' })).toBeNull();
    expect(screen.queryByLabelText('Catégorie à l’ajout')).toBeNull();
  });

  it('keeps the affected plan unclassified and continues the batch if a category write fails', async () => {
    const { client, upload, upsert } = storageFixture();
    const category = await createFleetPlanCategory(client, vessel.companyId, 'Coque');
    render(<FleetCapacityPlans client={client} vessel={vessel} canManage />);
    await screen.findByText('Aucun plan enregistré.');
    fireEvent.change(screen.getByLabelText('Catégorie à l’ajout'), { target: { value: category.id } });
    upsert.mockResolvedValueOnce({ error: { code: '42501' } });
    const files = [new File(['pdf'], 'Coupe.pdf'), new File(['pdf'], 'Profil.pdf')];
    fireEvent.change(screen.getByLabelText('Ajouter des plans'), { target: { files } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Coupe.pdf — Fichier ajouté sans catégorie.');
    expect(upload).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('heading', { name: 'Sans catégorie' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Coque' })).toBeVisible();
    expect(screen.getByText('Profil')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Renommer et classer Coupe' }));
    expect(screen.getByLabelText('Catégorie')).toHaveValue('');
  });

  it('keeps the original downloads when a plan is renamed and grouped, including for readers', async () => {
    const storage = storageFixture();
    const uploadView = render(<FleetCapacityPlans client={storage.client} vessel={vessel} canManage />);
    await screen.findByText('Aucun plan enregistré.');
    const files = [new File(['pdf'], 'Plan côté bâbord.rev.2.PDF'), new File(['png'], 'Plan pont 2.png', { type: 'image/png' })];
    fireEvent.change(screen.getByLabelText('Ajouter des plans'), { target: { files } });
    await screen.findByText('Plan pont 2');
    expect(screen.getByText('Plan côté bâbord.rev.2')).toBeVisible();
    expect(storage.upsert).not.toHaveBeenCalled();
    const paths = [...storage.objects.keys()];
    expect(paths).toHaveLength(2);
    expect(paths.every(path => /^8\/104\/[0-9a-f-]+\.[A-Za-z0-9_-]+$/.test(path))).toBe(true);
    expect(storage.objects.get(paths[0])?.type).toBe('application/pdf');
    expect(storage.from).toHaveBeenCalledWith(FLEET_CAPACITY_PLANS_BUCKET);
    fireEvent.click(screen.getByRole('button', { name: 'Renommer et classer Plan côté bâbord.rev.2' }));
    expect(screen.getByLabelText('Nom du plan')).toHaveValue('Plan côté bâbord.rev.2');
    fireEvent.change(screen.getByLabelText('Nom du plan'), { target: { value: 'Plan général' } });
    fireEvent.change(screen.getByLabelText('Catégorie'), { target: { value: 'new' } });
    fireEvent.change(screen.getByLabelText('Nom de la catégorie'), { target: { value: 'Structure' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('Plan général');
    expect(storage.upload).toHaveBeenCalledTimes(2);
    uploadView.unmount();

    const readerView = render(<FleetCapacityPlans client={storage.client} vessel={vessel} canManage={false} />);
    const download = await screen.findByRole('button', { name: 'Télécharger Plan général' });
    expect(screen.getByRole('heading', { name: 'Structure' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Sans catégorie' })).toBeVisible();
    expect(screen.getByText('Plan pont 2')).toBeVisible();
    expect(screen.queryByLabelText('Ajouter des plans')).toBeNull();
    expect(screen.queryByRole('button', { name: /Supprimer|Renommer|Nouvelle catégorie|Gérer les catégories/ })).toBeNull();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      fireEvent.click(download);
      await waitFor(() => expect(click).toHaveBeenCalledOnce());
      expect(click.mock.instances[0]).toHaveProperty('download', files[0].name);
      expect(storage.createSignedUrl).toHaveBeenCalledWith(paths[0], 300);
      const params = new URLSearchParams({ token: 'test', download: files[0].name });
      expect(click.mock.instances[0]).toHaveProperty('search', `?${params}`);
    } finally {
      click.mockRestore();
    }
    readerView.unmount();

    render(<FleetCapacityPlans client={storage.client} vessel={{ ...vessel, id: 105 }} canManage />);
    await screen.findByText('Aucun plan enregistré.');
    expect(screen.queryByText('Plan général')).toBeNull();
  });

  it('renames a shared category and only unclassifies the plans after confirmation', async () => {
    const { client, objects, remove } = storageFixture();
    const category = await createFleetPlanCategory(client, vessel.companyId, 'Structure');
    const other = { ...vessel, id: 105 };
    for (const ship of [vessel, other]) {
      const file = await uploadFleetCapacityPlan(client, ship, new File(['pdf'], 'GA.pdf'));
      await saveFleetPlanDetails(client, ship, { ...file, name: `Pont ${ship.id}`, categoryId: category.id });
    }
    const files = [...objects.entries()];
    const first = render(<FleetCapacityPlans client={client} vessel={vessel} canManage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Gérer les catégories' }));
    fireEvent.click(screen.getByRole('button', { name: 'Renommer la catégorie Structure' }));
    expect(screen.getByLabelText('Nom de la catégorie')).toHaveValue('Structure');
    fireEvent.change(screen.getByLabelText('Nom de la catégorie'), { target: { value: 'Coque' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByRole('heading', { name: 'Coque' });
    first.unmount();

    const second = render(<FleetCapacityPlans client={client} vessel={other} canManage />);
    await screen.findByRole('heading', { name: 'Coque' });
    fireEvent.change(screen.getByLabelText('Catégorie à l’ajout'), { target: { value: category.id } });
    fireEvent.click(screen.getByRole('button', { name: 'Gérer les catégories' }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer la catégorie Coque' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByRole('heading', { name: 'Coque' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer la catégorie Coque' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    await screen.findByRole('heading', { name: 'Sans catégorie' });
    expect(screen.getByLabelText('Catégorie à l’ajout')).toHaveValue('');
    expect(screen.getByText('Pont 105')).toBeVisible();
    second.unmount();

    render(<FleetCapacityPlans client={client} vessel={vessel} canManage={false} />);
    await screen.findByRole('heading', { name: 'Sans catégorie' });
    expect(screen.getByRole('button', { name: 'Télécharger Pont 104' })).toBeVisible();
    expect(screen.queryByText('Coque')).toBeNull();
    expect(remove).not.toHaveBeenCalled();
    expect([...objects.entries()]).toEqual(files);
  });

  it('does not delete an empty category renamed by someone else during confirmation', async () => {
    const { client, categories } = storageFixture();
    await createFleetPlanCategory(client, vessel.companyId, 'Ponts');
    render(<FleetCapacityPlans client={client} vessel={vessel} canManage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Gérer les catégories' }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer la catégorie Ponts' }));
    categories[0].name = 'Sécurité';
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(categories).toMatchObject([{ name: 'Sécurité' }]);
  });

  it('shares an empty category with other vessels of the same company only', async () => {
    const { client } = storageFixture();
    const first = render(<FleetCapacityPlans client={client} vessel={vessel} canManage />);
    await screen.findByText('Aucun plan enregistré.');
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle catégorie' }));
    fireEvent.change(screen.getByLabelText('Nom de la catégorie'), { target: { value: 'Sécurité' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer' }));
    await waitFor(() => expect(screen.queryByLabelText('Nom de la catégorie')).toBeNull());
    expect(screen.getByLabelText('Catégorie à l’ajout')).toHaveDisplayValue('Sécurité');
    first.unmount();

    for (const companyId of [vessel.companyId, 42]) {
      const view = render(<FleetCapacityPlans client={client} vessel={{ companyId, id: 105 }} canManage />);
      await screen.findByText('Aucun plan enregistré.');
      const files = [new File(['pdf'], 'Pont.pdf')];
      fireEvent.change(screen.getByLabelText('Ajouter des plans'), { target: { files } });
      fireEvent.click(await screen.findByRole('button', { name: 'Renommer et classer Pont' }));
      expect(screen.getByLabelText('Catégorie')).toHaveValue('');
      const options = within(screen.getByLabelText('Catégorie'));
      expect(options.queryByRole('option', { name: 'Sécurité' }) !== null).toBe(companyId === vessel.companyId);
      view.unmount();
    }
  });

  it('keeps the draft on failure and lets the user return to the default name', async () => {
    const { client, upsert } = storageFixture();
    render(<FleetCapacityPlans client={client} vessel={vessel} canManage />);
    await screen.findByText('Aucun plan enregistré.');
    const files = [new File(['pdf'], 'GA.2026.pdf')];
    fireEvent.change(screen.getByLabelText('Ajouter des plans'), { target: { files } });
    fireEvent.click(await screen.findByRole('button', { name: 'Renommer et classer GA.2026' }));
    fireEvent.change(screen.getByLabelText('Nom du plan'), { target: { value: 'Ensemble' } });
    fireEvent.change(screen.getByLabelText('Catégorie'), { target: { value: 'new' } });
    fireEvent.change(screen.getByLabelText('Nom de la catégorie'), { target: { value: 'Général' } });
    upsert.mockResolvedValueOnce({ error: { code: '42501' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Impossible/);
    expect(screen.getByLabelText('Nom du plan')).toHaveValue('Ensemble');
    expect(screen.getByLabelText('Catégorie')).toHaveDisplayValue('Général');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Renommer et classer Ensemble' }));
    expect(within(screen.getByLabelText('Catégorie')).getByRole('option', { name: 'Général' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nom du plan'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Catégorie'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('GA.2026');
    expect(upsert.mock.lastCall?.[0]).toMatchObject({ display_name: null, category_id: null });
  });

  it('reports an unsupported file and removes an uploaded plan', async () => {
    const storage = storageFixture();
    render(<FleetCapacityPlans client={storage.client} vessel={vessel} canManage />);
    await screen.findByText('Aucun plan enregistré.');
    const files = [new File(['invalid'], 'Tableur.xlsx'), new File(['valid'], 'Pont.pdf')];
    fireEvent.change(screen.getByLabelText('Ajouter des plans'), { target: { files } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Tableur.xlsx');
    expect(storage.upload).toHaveBeenCalledOnce();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Supprimer Pont' }));
      await screen.findByText('Aucun plan enregistré.');
      expect(storage.remove).toHaveBeenCalledOnce();
      expect(storage.objects.size).toBe(0);
    } finally {
      confirm.mockRestore();
    }
  });
});
