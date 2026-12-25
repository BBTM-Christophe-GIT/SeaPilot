import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { blankPharmacyItem, pharmacyToday, type PharmacyCategory, type PharmacyItem, type PharmacyNotification, type PharmacyVessel } from './pharmacyModel';
import { deletePharmacyCategory, fetchPharmacyDotationRequirements, fetchPharmacyNotifications, fetchPharmacyRegister, fetchPharmacyVesselExpiryCounts, fetchPharmacyVessels, savePharmacyCategory, savePharmacyItem, uploadPharmacyControl, validatePharmacyControl } from './pharmacyQueries';
import { createPharmacyPreviewClient } from './pharmacyPreview';

const vessel: PharmacyVessel = { id: 4, company_id: 1, name: 'SUROIT', acronym: 'SUR', can_manage: true };
describe('pharmacy persistence', () => {
  it('sends the expected revision and exact textual stock to the guarded item RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 12, error: null });
    const draft = { ...blankPharmacyItem(), designation: 'Compresses', quantity: '2 Boîtes', required_quantity: '4x5' };
    await savePharmacyItem({ rpc } as unknown as SupabaseClient, 4, draft, { id: 12, revision: 7 } as PharmacyItem);
    expect(rpc).toHaveBeenCalledWith('save_pharmacy_item', { p_vessel_id: 4, p_item: draft, p_id: 12, p_revision: 7 });
  });
  it('rejects unsupported documents and invalid dates before starting an upload', () => {
    expect(() => validatePharmacyControl(new File(['hello'], 'controle.txt', { type: 'text/plain' }), '2027-01-01')).toThrow('PDF');
    const file = new File(['pdf'], 'controle.pdf', { type: 'application/pdf' });
    expect(() => validatePharmacyControl(file, '2026-02-31')).toThrow('date');
    expect(() => validatePharmacyControl(file, '2027-01-01', '2027-01-02')).toThrow('précéder');
  });
  it('stores an immutable vessel-scoped upload and compares the current control before replacement', async () => {
    const upload = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn().mockReturnValue({ upload });
    const rpc = vi.fn().mockResolvedValue({ data: 19, error: null });
    const client = { rpc, storage: { from } } as unknown as SupabaseClient;
    const file = new File(['pdf'], 'Contrôle Pharmacie.pdf', { type: 'application/pdf' });
    expect(await uploadPharmacyControl(client, vessel, file, '2027-01-01', '2026-01-01', 18)).toBe(19);
    expect(from).toHaveBeenCalledWith('pharmacy-controls');
    expect(upload).toHaveBeenCalledWith(expect.stringMatching(/^1\/4\/[\da-f-]+\.pdf$/), file, { contentType: 'application/pdf', upsert: false });
    expect(rpc).toHaveBeenCalledWith('publish_pharmacy_control', expect.objectContaining({ p_vessel_id: 4, p_expected_control_id: 18, p_file_name: file.name, p_file_size: 3, p_expires_on: '2027-01-01' }));
  });
  it('keeps the immutable file when a publication response is ambiguous', async () => {
    const upload = vi.fn().mockResolvedValue({ error: null });
    const remove = vi.fn();
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error('network') });
    const client = { rpc, storage: { from: () => ({ upload, remove }) } } as unknown as SupabaseClient;
    await expect(uploadPharmacyControl(client, vessel, new File(['pdf'], 'a.pdf', { type: 'application/pdf' }), '2027-01-01')).rejects.toThrow('network');
    expect(remove).not.toHaveBeenCalled();
  });
  it('propagates alert failures instead of inventing an empty successful result', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error('not installed') });
    await expect(fetchPharmacyNotifications({ rpc } as unknown as SupabaseClient)).rejects.toThrow('not installed');
  });
  it('reads the next pharmacy page before excluding stocks outside dotation', async () => {
    const rows = Array.from({ length: 1000 }, (_, index) => ({ id: 'stock-' + index, kind: 'stock', item_id: index }));
    rows.push({ id: 'outside-1', kind: 'outside_dotation', item_id: 1 });
    const range = vi.fn(async (start: number, end: number) => ({ data: rows.slice(start, end + 1), error: null }));
    const order = vi.fn().mockReturnThis();
    const rpc = vi.fn(() => ({ range, order }));
    const notifications = await fetchPharmacyNotifications({ rpc } as unknown as SupabaseClient);
    expect(notifications).toHaveLength(999);
    expect(notifications.some(item => item.item_id === 1)).toBe(false);
    expect(range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(order.mock.calls.map(([field]) => field)).toEqual(Array(2).fill(['expires_on', 'vessel_name', 'title', 'id']).flat());
  });
  it('copies the common requirement to a second vessel while retaining each vessel’s stock in preview', async () => {
    const client = createPharmacyPreviewClient();
    const [goury, suroit, hirondelle] = await fetchPharmacyVessels(client);
    const saline = (items: PharmacyItem[]) => items.find((item) => item.designation === 'SÉRUM PHYSIOLOGIQUE')!;
    const suroitStock = saline((await fetchPharmacyRegister(client, suroit.id)).items);
    const hirondelleStock = saline((await fetchPharmacyRegister(client, hirondelle.id)).items);
    const definition = (await fetchPharmacyDotationRequirements(client, suroit.id))[0];
    await savePharmacyItem(client, suroit.id, { ...suroitStock, stock_quantity: 12, required_quantity: '24', required_stock_quantity: 24,
      update_dotation_requirement: true, dotation_requirement_revision: definition.dotation_requirement_revision }, suroitStock);
    expect(saline((await fetchPharmacyRegister(client, suroit.id)).items)).toMatchObject({ stock_quantity: 12, required_stock_quantity: 24 });
    expect(saline((await fetchPharmacyRegister(client, hirondelle.id)).items)).toMatchObject({ stock_quantity: hirondelleStock.stock_quantity, required_stock_quantity: 24 });
    expect(saline((await fetchPharmacyRegister(client, goury.id)).items)).toMatchObject({ required_stock_quantity: 20 });
    expect((await fetchPharmacyDotationRequirements(client, hirondelle.id))[0]).toMatchObject({ required_stock_quantity: 24, dotation_requirement_revision: 2 });
  });
});

describe('pharmacy categories', () => {
  const category: PharmacyCategory = { id: 20, company_id: 1, vessel_id: 4, name: 'SOINS', revision: 7, created_at: '2026-10-22T00:00:00Z', updated_at: '2026-10-22T00:00:00Z' };
  it('creates trimmed categories and sends the displayed category revision for rename and deletion', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 20, error: null });
    const client = { rpc } as unknown as SupabaseClient;
    await expect(savePharmacyCategory(client, 4, '  MATÉRIEL  ')).resolves.toBe(20);
    expect(rpc).toHaveBeenLastCalledWith('save_pharmacy_category', { p_vessel_id: 4, p_name: 'MATÉRIEL', p_id: null, p_revision: null, p_medical_dotation: null, p_medical_section: null });
    await savePharmacyCategory(client, 4, 'NOUVEAUX SOINS', category);
    expect(rpc).toHaveBeenLastCalledWith('save_pharmacy_category', { p_vessel_id: 4, p_name: 'NOUVEAUX SOINS', p_id: 20, p_revision: 7, p_medical_dotation: null, p_medical_section: null });
    await deletePharmacyCategory(client, 4, category);
    expect(rpc).toHaveBeenLastCalledWith('delete_pharmacy_category', { p_vessel_id: 4, p_id: 20, p_revision: 7 });
  });
  it('rejects empty, oversized and cross-vessel requests before calling the server', async () => {
    const rpc = vi.fn(); const client = { rpc } as unknown as SupabaseClient;
    await expect(savePharmacyCategory(client, 4, '  ')).rejects.toThrow('1 et 200');
    await expect(savePharmacyCategory(client, 4, 'x'.repeat(201))).rejects.toThrow('1 et 200');
    await expect(savePharmacyCategory(client, 9, 'SOINS', category)).rejects.toThrow('autre navire');
    await expect(deletePharmacyCategory(client, 9, category)).rejects.toThrow('autre navire');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('propagates mutation and category-read failures without reporting an empty successful catalogue', async () => {
    const failure = new Error('Catégories indisponibles');
    const rpc = vi.fn().mockResolvedValue({ error: failure, data: null });
    await expect(savePharmacyCategory({ rpc } as unknown as SupabaseClient, 4, 'SOINS')).rejects.toThrow(failure);
    await expect(deletePharmacyCategory({ rpc } as unknown as SupabaseClient, 4, category)).rejects.toThrow(failure);
    const from = vi.fn((name: string) => {
      const chain = { select: () => chain, eq: vi.fn(() => chain), order: () => chain, then: (resolve: (result: unknown) => void) => Promise.resolve({ data: [], error: name === 'pharmacy_categories' ? failure : null }).then(resolve) };
      return chain;
    });
    await expect(fetchPharmacyRegister({ from } as unknown as SupabaseClient, 4)).rejects.toThrow(failure);
    expect(from).toHaveBeenCalledWith('pharmacy_categories');
    for (const result of from.mock.results) expect(result.value.eq).toHaveBeenCalledWith('vessel_id', 4);
  });
  it('persists empty categories, renames retired and active articles, then removes only their classification in the preview fixture', async () => {
    const client = createPharmacyPreviewClient();
    const [selected, other] = await fetchPharmacyVessels(client);
    const before = await fetchPharmacyRegister(client, selected.id);
    const otherBefore = await fetchPharmacyRegister(client, other.id);
    const id = await savePharmacyCategory(client, selected.id, 'NOUVELLE CATÉGORIE');
    let loaded = await fetchPharmacyRegister(client, selected.id);
    const empty = loaded.categories.find((candidate) => candidate.id === id)!;
    expect(empty.name).toBe('NOUVELLE CATÉGORIE');
    expect(loaded.items).toEqual(before.items);
    await expect(savePharmacyCategory(client, selected.id, ' nouvelle catégorie ')).rejects.toMatchObject({ message: expect.stringContaining('existe déjà') });
    const target = before.categories.find((candidate) => before.items.filter((item) => item.category_id === candidate.id).length > 1)!;
    const original = before.items.find((item) => item.category_id === target.id)!;
    await savePharmacyItem(client, selected.id, { ...original, active: false }, original);
    const withRetired = await fetchPharmacyRegister(client, selected.id);
    const affected = withRetired.items.filter((item) => item.category_id === target.id);
    await savePharmacyCategory(client, selected.id, 'RENOMMÉE', target);
    loaded = await fetchPharmacyRegister(client, selected.id);
    expect(loaded.items).toHaveLength(before.items.length);
    for (const item of affected) expect(loaded.items.find((candidate) => candidate.id === item.id)).toEqual({ ...item, category: 'RENOMMÉE', revision: item.revision + 1, updated_at: expect.any(String) });
    await expect(savePharmacyItem(client, selected.id, original, original)).rejects.toMatchObject({ message: expect.stringContaining('modifié') });
    await expect(deletePharmacyCategory(client, selected.id, target)).rejects.toMatchObject({ message: expect.stringContaining('modifiée') });
    const renamed = loaded.categories.find((candidate) => candidate.id === target.id)!;
    const beforeDelete = loaded.items;
    const expiryBefore = await fetchPharmacyVesselExpiryCounts(client);
    await deletePharmacyCategory(client, selected.id, renamed);
    loaded = await fetchPharmacyRegister(client, selected.id);
    expect(loaded.categories.some((candidate) => candidate.id === target.id)).toBe(false);
    expect(loaded.categories.some((candidate) => candidate.id === empty.id)).toBe(true);
    expect(loaded.items).toHaveLength(before.items.length);
    for (const item of beforeDelete) expect(loaded.items.find((candidate) => candidate.id === item.id)).toEqual(item.category === 'RENOMMÉE' ? { ...item, category: '', category_id: null, revision: item.revision + 1, updated_at: expect.any(String) } : item);
    expect(await fetchPharmacyVesselExpiryCounts(client)).toEqual(expiryBefore);
    expect(await fetchPharmacyRegister(client, other.id)).toEqual(otherBefore);
  });
  it('registers freeform item categories and reuses the existing category spelling', async () => {
    const client = createPharmacyPreviewClient();
    const [selected] = await fetchPharmacyVessels(client);
    const { items } = await fetchPharmacyRegister(client, selected.id);
    const item = items[0];
    const catId = await savePharmacyCategory(client, selected.id, 'CHOIX CANONIQUE', undefined, selected.medical_dotation || '', item.medical_section);
    await savePharmacyItem(client, selected.id, { ...item, category: ' choix canonique ' }, item);
    let loaded = await fetchPharmacyRegister(client, selected.id);
    expect(loaded.items.find(({ id }) => id === item.id)?.category).toBe('CHOIX CANONIQUE');
    expect(loaded.categories.filter(({ name }) => name === 'CHOIX CANONIQUE')).toEqual([expect.objectContaining({ id: catId })]);
    const updated = loaded.items.find(({ id }) => id === item.id)!;
    await savePharmacyItem(client, selected.id, { ...updated, category: 'CATÉGORIE LIBRE' }, updated);
    loaded = await fetchPharmacyRegister(client, selected.id);
    expect(loaded.categories.some(({ name }) => name === 'CATÉGORIE LIBRE')).toBe(true);
  });
  it('sends the chosen dotation snapshot and rejects an unrelated category parent before writing', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 21, error: null });
    const client = { rpc } as unknown as SupabaseClient;
    const existing = { ...category, medical_dotation: 'Dotation B' };
    await savePharmacyCategory(client, 4, 'SOINS', undefined, 'Dotation C');
    expect(rpc).toHaveBeenLastCalledWith('save_pharmacy_category', expect.objectContaining({ p_medical_dotation: 'Dotation C' }));
    await savePharmacyCategory(client, 4, 'SOINS', existing);
    expect(rpc).toHaveBeenLastCalledWith('save_pharmacy_category', expect.objectContaining({ p_medical_dotation: 'Dotation B', p_id: existing.id, p_revision: existing.revision }));
    await expect(savePharmacyCategory(client, 4, 'SOINS', existing, 'Dotation C')).rejects.toThrow('autre dotation');
    expect(rpc).toHaveBeenCalledTimes(2);
  });
  it('keeps historical types and isolates same-name categories when the assigned fleet dotation changes', async () => {
    const client = createPharmacyPreviewClient(); const [selected] = await fetchPharmacyVessels(client);
    const before = await fetchPharmacyRegister(client, selected.id);
    const oldCategory = before.categories[0]; const oldItem = before.items.find((item) => item.category === oldCategory.name)!;
    selected.medical_dotation = 'Nouvelle dotation C';
    const newId = await savePharmacyCategory(client, selected.id, oldCategory.name);
    let loaded = await fetchPharmacyRegister(client, selected.id);
    const newCategory = loaded.categories.find(({ id }) => id === newId)!;
    expect(newCategory.medical_dotation).toBe('Nouvelle dotation C');
    expect(loaded.items).toEqual(before.items);
    await expect(savePharmacyItem(client, selected.id, { ...blankPharmacyItem(), designation: 'Nouveau', medical_dotation: oldItem.medical_dotation })).rejects.toMatchObject({ message: expect.stringContaining('dotation') });
    const id = await savePharmacyItem(client, selected.id, { ...blankPharmacyItem(), designation: 'Nouveau', category: oldCategory.name, medical_dotation: 'Nouvelle dotation C' });
    await savePharmacyCategory(client, selected.id, 'ANCIENNE CATÉGORIE RENOMMÉE', oldCategory);
    loaded = await fetchPharmacyRegister(client, selected.id);
    expect(loaded.items.find((item) => item.id === oldItem.id)).toMatchObject({ category: 'ANCIENNE CATÉGORIE RENOMMÉE', medical_dotation: oldItem.medical_dotation });
    expect(loaded.items.find((item) => item.id === id)).toMatchObject({ category: oldCategory.name, medical_dotation: 'Nouvelle dotation C' });
    await deletePharmacyCategory(client, selected.id, newCategory);
    loaded = await fetchPharmacyRegister(client, selected.id);
    expect(loaded.items.find((item) => item.id === id)).toMatchObject({ category: '', medical_dotation: 'Nouvelle dotation C' });
    expect(loaded.items.find((item) => item.id === oldItem.id)).toMatchObject({ category: 'ANCIENNE CATÉGORIE RENOMMÉE', medical_dotation: oldItem.medical_dotation });
    const oldSaved = loaded.items.find((item) => item.id === oldItem.id)!;
    await expect(savePharmacyItem(client, selected.id, { ...oldSaved, medical_dotation: 'Nouvelle dotation C' }, oldSaved)).rejects.toMatchObject({ message: expect.stringContaining('dotation') });
    const { medical_dotation: omittedParent, ...legacyDraft } = oldSaved;
    expect(omittedParent).toBe(oldItem.medical_dotation);
    await savePharmacyItem(client, selected.id, legacyDraft, oldSaved);
    expect((await fetchPharmacyRegister(client, selected.id)).items.find((item) => item.id === oldItem.id)?.medical_dotation).toBe(oldItem.medical_dotation);
  });
  it('shares a catalogue between matching vessel types while each stock remains independent', async () => {
    const client = createPharmacyPreviewClient();
    const [different, first, second] = await fetchPharmacyVessels(client);
    second.medical_dotation = 'C Restreint';
    const originalFirst = await fetchPharmacyRegister(client, first.id);
    const originalSecond = await fetchPharmacyRegister(client, second.id);
    const originalDifferent = await fetchPharmacyRegister(client, different.id);
    expect(originalFirst.categories.map(({ id }) => id)).toEqual(originalSecond.categories.map(({ id }) => id));
    const id = await savePharmacyCategory(client, first.id, 'CATALOGUE PARTAGÉ', undefined, first.medical_dotation || '', 'medicines');
    const throughSecond = (await fetchPharmacyRegister(client, second.id)).categories.find((category) => category.id === id)!;
    expect(throughSecond).toMatchObject({ vessel_id: second.id, name: 'CATALOGUE PARTAGÉ', medical_section: 'medicines' });
    expect((await fetchPharmacyRegister(client, second.id)).items).toEqual(originalSecond.items);
    const firstItem = originalFirst.items[0];
    const secondItem = originalSecond.items[0];
    await savePharmacyItem(client, first.id, { ...firstItem, category: throughSecond.name, quantity: '7 boîtes' }, firstItem);
    await savePharmacyItem(client, second.id, { ...secondItem, category: throughSecond.name, quantity: '2 boîtes' }, secondItem);
    await savePharmacyCategory(client, second.id, 'RENOMMAGE COMMUN', throughSecond);
    const stockFirst = (await fetchPharmacyRegister(client, first.id)).items.find(({ id }) => id === firstItem.id)!;
    const stockSecond = (await fetchPharmacyRegister(client, second.id)).items.find(({ id }) => id === secondItem.id)!;
    expect(stockFirst).toMatchObject({ category: 'RENOMMAGE COMMUN', quantity: '7 boîtes', vessel_id: first.id, category_id: id });
    expect(stockSecond).toMatchObject({ category: 'RENOMMAGE COMMUN', quantity: '2 boîtes', vessel_id: second.id, category_id: id });
    const renamed = (await fetchPharmacyRegister(client, first.id)).categories.find((category) => category.id === id)!;
    await deletePharmacyCategory(client, first.id, renamed);
    expect((await fetchPharmacyRegister(client, first.id)).items.find(({ id }) => id === firstItem.id)).toMatchObject({ category: '', category_id: null, quantity: '7 boîtes' });
    expect((await fetchPharmacyRegister(client, second.id)).items.find(({ id }) => id === secondItem.id)).toMatchObject({ category: '', category_id: null, quantity: '2 boîtes' });
    expect(await fetchPharmacyRegister(client, different.id)).toEqual(originalDifferent);
    expect((await fetchPharmacyRegister(client, first.id)).items).toHaveLength(originalFirst.items.length);
    expect((await fetchPharmacyRegister(client, second.id)).items).toHaveLength(originalSecond.items.length);
  });
  it('keeps identical category names in separate medical branches and rejects a stale branch context', async () => {
    const client = createPharmacyPreviewClient(); const [vessel] = await fetchPharmacyVessels(client);
    const medicines = await savePharmacyCategory(client, vessel.id, 'SOINS COMMUNS', undefined, vessel.medical_dotation || '', 'medicines');
    const equipment = await savePharmacyCategory(client, vessel.id, 'SOINS COMMUNS', undefined, vessel.medical_dotation || '', 'equipment');
    expect(medicines).not.toBe(equipment);
    const loaded = await fetchPharmacyRegister(client, vessel.id);
    const target = loaded.categories.find(({ id }) => id === medicines)!;
    await expect(savePharmacyCategory(client, vessel.id, 'INVALIDE', target, vessel.medical_dotation || '', 'equipment')).rejects.toThrow('autre branche');
    await savePharmacyCategory(client, vessel.id, 'SOINS MÉDICAMENTS', target);
    expect((await fetchPharmacyRegister(client, vessel.id)).categories.find(({ id }) => id === equipment)?.name).toBe('SOINS COMMUNS');
  });
});

describe('pharmacy vessel expiry badges', () => {
  const notification = (id: number, vesselId: number, days: number, kind: PharmacyNotification['kind'] = 'item'): PharmacyNotification => ({ id: `${kind}-${id}`, kind, vessel_id: vesselId, vessel_name: `Vessel ${vesselId}`, title: `Article ${id}`, expires_on: '2026-11-19', days_until_expiry: days, item_id: kind === 'item' ? id : null });

  it('counts only article expiries across all vessels in one authorized server snapshot', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [notification(1, 4, -1), notification(2, 4, 0), notification(3, 4, 1),
      notification(4, 4, 30), notification(5, 4, 31), notification(6, 1, -365),
      notification(7, 4, -1, 'control'), notification(8, 1, 30, 'control'), notification(9, 6, 1, 'control')], error: null });
    expect(await fetchPharmacyVesselExpiryCounts({ rpc } as unknown as SupabaseClient)).toEqual({ 4: { due: 3, expired: 1 }, 1: { due: 0, expired: 1 } });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('pharmacy_inventory_notifications');
  });

  it('distinguishes a successful empty snapshot from a failed counter load', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: [], error: null }).mockResolvedValueOnce({ data: null, error: new Error('Access unavailable') });
    const client = { rpc } as unknown as SupabaseClient;
    expect(await fetchPharmacyVesselExpiryCounts(client)).toEqual({});
    await expect(fetchPharmacyVesselExpiryCounts(client)).rejects.toThrow('Access unavailable');
  });

  it('keeps preview alerts aligned with active articles, current controls and the Paris day', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-19T23:00:00Z'));
    try {
      const client = createPharmacyPreviewClient();
      const vessels = await fetchPharmacyVessels(client);
      const selected = vessels[0];
      const { items } = await fetchPharmacyRegister(client, selected.id);
      expect(pharmacyToday()).toBe('2026-10-20');
      expect(items.some(({ category }) => category === '1. CARDIOLOGIE')).toBe(true);
      expect(items.some(({ category }) => category.startsWith('10.'))).toBe(true);
      expect(await fetchPharmacyVesselExpiryCounts(client)).toEqual(Object.fromEntries(vessels.map(({ id }) => [id, { due: 1, expired: 1, low: 1, red: 2 }])));

      const file = new File(['pdf'], 'Démonstration.pdf', { type: 'application/pdf' });
      const controlId = await uploadPharmacyControl(client, selected, file, '2026-11-19', '2026-10-20');
      const notifications = await fetchPharmacyNotifications(client);
      expect(notifications.find(({ id }) => id === `control-${controlId}`)?.days_until_expiry).toBe(30);
      expect((await fetchPharmacyVesselExpiryCounts(client))[selected.id]).toEqual({ due: 1, expired: 1, low: 1, red: 2 });

      await uploadPharmacyControl(client, selected, file, '2026-11-20', '2026-10-20', controlId);
      expect((await fetchPharmacyNotifications(client)).filter(({ kind }) => kind === 'control')).toEqual([]);
      const expired = items.find(({ expires_on }) => expires_on && expires_on < pharmacyToday())!;
      await savePharmacyItem(client, selected.id, { ...expired, active: false }, expired);
      expect((await fetchPharmacyVesselExpiryCounts(client))[selected.id]).toEqual({ due: 1, expired: 0, low: 1, red: 1 });
      expect((await fetchPharmacyVesselExpiryCounts(client))[vessels[1].id]).toEqual({ due: 1, expired: 1, low: 1, red: 2 });
    } finally { vi.useRealTimers(); }
  });
});
