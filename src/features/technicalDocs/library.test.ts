import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';

import { externalPlanUrl, type VesselPlan } from '../home/vessels/plans/vesselPlanQueries';
import { branchKey, fetchLibrary, rowKey, saveDocument, treeRows, type LibraryVessel } from './library';

const token = '03452a22-6503-48ae-be73-a5d19c455a85';
const newKey = 'pl_' + 'a'.repeat(32);
const drive: VesselPlan = {
  plan_key: 'pl_' + 'b'.repeat(64), edit_token: token, title: 'Schéma 10', category: 'Électricité',
  revision: 'RevD', technical_reference: 'ELE-123', file_name: 'Tableau.pdf', drive_file_id: 'abc-XYZ_123',
};
const otherPlan: VesselPlan = { ...drive, plan_key: 'pl_' + 'c'.repeat(64), title: 'Schéma 2',
  drive_file_id: 'new_drive_12345', file_name: 'Notice moteur.pdf' };
const local: VesselPlan = { ...drive, plan_key: 'pl_' + 'd'.repeat(32), title: 'Annexe', category: 'Sans catégorie',
  drive_file_id: null, storage_path: '7/' + token + '.pdf' };
const link = { plan_key: drive.plan_key, section: 'machinery' as const, element_name: 'Génératrice bâbord', element_key: 'M1' };
const vessel: LibraryVessel = { id: 7, name: 'LANDEMER', can_manage: true, plans: [local, drive, otherPlan],
  assignments: [link], schematics: [] };
const other: LibraryVessel = { ...vessel, id: 9, name: 'GOURY', plans: [drive], assignments: [] };
const file = new File(['%PDF-1.6'], 'Nouvelle édition.PDF', { type: 'application/pdf' });
const fields = { title: 'Manuel moteur', category: 'Propulsion', target: vessel.id };
const expected = { p_vessel_id: vessel.id, p_plan_key: local.plan_key, p_expected: token };

function fixture() {
  const download = vi.fn().mockResolvedValue({ data: file, error: null });
  const upload = vi.fn();
  const remove = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn(() => ({ download, upload, remove }));
  const rpc = vi.fn().mockResolvedValue({ data: newKey, error: null, status: 200 });
  return { client: { storage: { from }, rpc } as unknown as SupabaseClient, rpc, download, upload, remove, from };
}

describe('Bibliothèque technique', () => {
  it('charge les plans Drive et les fichiers historiques, en donnant priorité à la longueur déclarée du navire', async () => {
    const { client, rpc } = fixture();
    const longest = { ...vessel, length_overall: '35,10' };
    rpc.mockResolvedValue({ data: [other, longest] });
    expect(await fetchLibrary(client)).toEqual([longest, other]);
    expect(rpc).toHaveBeenCalledExactlyOnceWith('technical_document_library');
    expect(externalPlanUrl(drive)).toBe('https://drive.google.com/file/d/abc-XYZ_123/view');
    expect(externalPlanUrl(local)).toBeUndefined();
  });

  it('refuse les sources ambiguës, les chemins hors navire et les documents sans version', async () => {
    const { client, rpc } = fixture();
    for (const plan of [{ ...drive, storage_path: local.storage_path }, { ...drive, drive_file_id: 'abc/../fichier' },
      { ...local, storage_path: null }, { ...local, storage_path: '9/' + token + '.pdf' }, { ...local, edit_token: undefined }]) {
      rpc.mockResolvedValueOnce({ data: [{ ...vessel, plans: [plan] }] });
      await expect(fetchLibrary(client)).rejects.toThrow();
    }
  });

  it('conserve les trois niveaux, les compteurs, le tri numérique et les homonymes de navires différents', () => {
    const fleet = [vessel, other];
    const closed = treeRows(fleet, '', new Set());
    expect(closed.rows.map(row => row.count)).toEqual([3, 1]);
    expect(closed.total).toBe(4);
    const root = branchKey(7);
    const category = branchKey(7, drive.category);
    const { rows } = treeRows(fleet, '', new Set([root, category]));
    expect(rows.map(row => row.plan?.title ?? row.category ?? row.vessel.name)).toEqual([
      'LANDEMER', 'Électricité', 'Schéma 2', 'Schéma 10', 'Sans catégorie', 'GOURY',
    ]);
    expect(rows[1]).toMatchObject({ parent: root, count: 2 });
    expect(rows[3]).toMatchObject({ parent: category, links: [link] });
    const all = treeRows(fleet, '', new Set(closed.branches)).rows;
    expect(new Set(all.map(rowKey)).size).toBe(all.length);
  });

  it('distingue les titres identiques du même dossier, même après une recherche de révision', () => {
    const duplicate = { ...otherPlan, title: drive.title, file_name: 'Tableau B.pdf' };
    const ship = { ...vessel, plans: [...vessel.plans, duplicate] };
    const open = new Set([branchKey(7), branchKey(7, drive.category)]);
    const labels = (query: string) => treeRows([ship], query, open).rows.filter(row => row.plan).map(row => row.fileLabel);
    expect(labels('')).toEqual([undefined, duplicate.file_name, drive.file_name]);
    expect(labels('Tableau.pdf')).toEqual([drive.file_name]);
    expect(treeRows([vessel, other], '', open).rows.every(row => !row.fileLabel)).toBe(true);
  });

  it('croise navire, catégorie, titre, fichier, référence, révision et équipement sans tenir compte des accents', () => {
    const fleet = [vessel, other];
    const query = '  landemer ELECTRICITE schema Tableau.pdf ELE-123 revd generatrice  babord ';
    const found = treeRows(fleet, query, new Set([branchKey(7), branchKey(7, drive.category)]));
    expect(found.total).toBe(1);
    expect(found.rows.map(rowKey)).toEqual([branchKey(7), branchKey(7, drive.category), rowKey({ vessel, plan: drive })]);
    expect(treeRows(fleet, 'goury generatrice', new Set()).rows).toEqual([]);
  });
});

const receipt = { drive_file_id: 'verified_file_1', name: file.name, bytes: 8, sha256: '00'.repeat(32), path: 'LANDEMER/Propulsion/Version - 000000000001.pdf' };
vi.mock('../home/vessels/plans/planFiles', async importOriginal => ({
  ...await importOriginal<typeof import('../home/vessels/plans/planFiles')>(),
  stageVesselPlan: vi.fn(async () => receipt),
}));

describe('Modifications du catalogue QHSE', () => {
  it('renomme, reclasse ou retire un document sans réécrire ni supprimer le fichier original', async () => {
    const { client, rpc, from } = fixture();
    const location = { vessel, plan: local };
    rpc.mockResolvedValue({ data: local.plan_key });
    await saveDocument(client, location, fields);
    await saveDocument(client, location);
    const unchanged = { ...expected, p_file: null };
    expect(rpc).toHaveBeenNthCalledWith(1, 'change_technical_document', {
      ...unchanged, p_target: 7, p_category: fields.category, p_title: fields.title,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, 'change_technical_document', {
      ...unchanged, p_target: null, p_category: null, p_title: null,
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('remplace le document avec le reçu Drive vérifié', async () => {
    const { client, rpc, from } = fixture();
    await saveDocument(client, { vessel, plan: local }, { ...fields, file });
    expect(rpc).toHaveBeenCalledExactlyOnceWith('change_technical_document', {
      ...expected, p_target: 7, p_title: fields.title, p_category: fields.category, p_file: receipt,
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('refuse les écritures sans droits, sans fichier à ajouter ou sans version à modifier', async () => {
    const { client, rpc, from } = fixture();
    await expect(saveDocument(client, { vessel: { ...vessel, can_manage: false }, plan: local })).rejects.toThrow(/lecture seule/);
    await expect(saveDocument(client, { vessel }, fields)).rejects.toThrow(/fichier/);
    await expect(saveDocument(client, { vessel, plan: { ...local, edit_token: undefined } }, { ...fields, file }))
      .rejects.toThrow(/Actualisez/);
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it.each([['23505', /existe déjà/], ['40001', /a changé/]] as const)(
    'signale un conflit %s sans supprimer la copie Drive', async (code, message) => {
      const { client, rpc, remove } = fixture();
      rpc.mockResolvedValue({ error: { code }, status: 409 });
      await expect(saveDocument(client, { vessel, plan: local }, { ...fields, file })).rejects.toThrow(message);
      expect(remove).not.toHaveBeenCalled();
    });

  it('préserve le nouveau fichier si la réponse ne confirme pas le résultat de la modification', async () => {
    const { client, rpc, remove } = fixture();
    rpc.mockResolvedValueOnce({ error: { code: 'TIMEOUT' }, status: 504 }).mockResolvedValueOnce({ data: 'invalide' });
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(saveDocument(client, { vessel, plan: local }, { ...fields, file })).rejects.toThrow(/non confirmée.*Copie Drive déjà créée.*Version/);
    }
    expect(remove).not.toHaveBeenCalled();
  });
});
