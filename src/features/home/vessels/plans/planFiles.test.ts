import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { afterEach, expect, it, vi } from 'vitest';
import { downloadBlob } from '../../../../lib/elementPng';
import { createSupabaseBrowserClient } from '../../../../lib/supabaseClient';
import { downloadVesselPlan, uploadVesselPlan, validPlanPath } from './planFiles';

vi.mock('../../../../lib/elementPng', () => ({ downloadBlob: vi.fn() }));
afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const uuid = '03452a22-6503-48ae-be73-a5d19c455a85';
const key = 'pl_' + uuid.replaceAll('-', '');
const path = '7/' + uuid + '.pdf';
const file = new File(['%PDF-1.6'], 'Schéma pont B.2.PDF', { type: 'application/octet-stream' });
function fixture() {
  const upload = vi.fn().mockResolvedValue({ error: null });
  const remove = vi.fn().mockResolvedValue({ error: null });
  const download = vi.fn().mockResolvedValue({ data: file, error: null });
  const from = vi.fn(() => ({ upload, remove, download }));
  const rpc = vi.fn().mockResolvedValue({ data: key, error: null });
  const client = { storage: { from }, rpc } as unknown as SupabaseClient;
  return { client, from, rpc, upload, download, remove };
}

it('dépose un fichier privé sans écrasement et référence le nom original et le titre sans extension', async () => {
  const { client, from, upload, rpc, download, remove } = fixture();
  expect(await uploadVesselPlan(client, 7, file, '  Électricité  ')).toBe(key);
  expect(from).toHaveBeenCalledWith('vessel-plan-files');
  const storedPath = upload.mock.calls[0][0];
  expect(validPlanPath(storedPath, 7)).toBe(true);
  expect(storedPath).toMatch(/\.pdf$/);
  expect(upload).toHaveBeenCalledExactlyOnceWith(storedPath, expect.objectContaining({ type: 'application/pdf', size: file.size }),
    { contentType: 'application/pdf', upsert: false });
  expect(rpc).toHaveBeenCalledExactlyOnceWith('add_vessel_plan', {
    p_vessel_id: 7, p_storage_path: storedPath, p_file_name: file.name, p_title: 'Schéma pont B.2', p_category: 'Électricité',
  });
  expect(download).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

it.each([['JPG', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['Png', 'image/png'], ['WEBP', 'image/webp']])(
  'range un fichier %s sans catégorie et attribue une clé de stockage distincte aux homonymes', async (ext, type) => {
    const { client, upload, rpc } = fixture();
    const image = new File(['image'], 'Vues.' + ext);
    await Promise.all([uploadVesselPlan(client, 7, image, ''), uploadVesselPlan(client, 7, image, '  ')]);
    expect(upload.mock.calls[0][0]).not.toBe(upload.mock.calls[1][0]);
    for (const [storedPath, blob] of upload.mock.calls) {
      expect(storedPath.endsWith('.' + ext.toLowerCase())).toBe(true);
      expect(blob.type).toBe(type);
    }
    expect(rpc).toHaveBeenCalledWith('add_vessel_plan', expect.objectContaining({ p_category: 'Sans catégorie' }));
  });

it('refuse fichiers vides, volumineux, noms et catégories incorrects avant tout envoi', async () => {
  const { client, from, rpc } = fixture();
  await expect(uploadVesselPlan(client, 7, new File([], 'vide.pdf'), '')).rejects.toThrow(/vide.pdf.*vide/);
  const large = new File(['data'], 'grand.pdf');
  Object.defineProperty(large, 'size', { value: 25 * 1024 * 1024 + 1 });
  await expect(uploadVesselPlan(client, 7, large, '')).rejects.toThrow(/grand.pdf.*25 Mo/);
  for (const name of ['plan.pdf.exe', 'pdf', '.pdf', '../plan.pdf', 'a\\b.png', 'a\nb.jpg', 'x'.repeat(509) + '.pdf']) {
    await expect(uploadVesselPlan(client, 7, new File(['data'], name), '')).rejects.toThrow();
  }
  await expect(uploadVesselPlan(client, 7, file, 'A'.repeat(121))).rejects.toThrow(/catégorie/);
  await expect(uploadVesselPlan(client, 0, file, '')).rejects.toThrow(/Navire/);
  expect(from).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it('ne référence ni ne supprime un fichier dont l’envoi a échoué', async () => {
  const { client, upload, remove, rpc } = fixture();
  upload.mockResolvedValueOnce({ error: { status: 409 } });
  await expect(uploadVesselPlan(client, 7, file, '')).rejects.toThrow(/Schéma pont B.2.PDF.*envoyer/);
  expect(rpc).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

it('retire uniquement le fichier du plan refusé sans masquer une erreur de référencement', async () => {
  const { client, rpc, upload, remove } = fixture();
  rpc.mockResolvedValueOnce({ error: { code: '42501' }, status: 403 });
  remove.mockRejectedValueOnce(new Error('interne'));
  await expect(uploadVesselPlan(client, 7, file, '')).rejects.toThrow(/Schéma pont B.2.PDF.*non confirmé/);
  expect(remove).toHaveBeenCalledExactlyOnceWith([upload.mock.calls[0][0]]);
});

it('rejoue une fois le référencement sur le même objet après une réponse perdue', async () => {
  const { client, rpc, upload, remove } = fixture();
  rpc.mockRejectedValueOnce(new Error('interne'));
  expect(await uploadVesselPlan(client, 7, file, '')).toBe(key);
  expect(upload).toHaveBeenCalledOnce();
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(rpc.mock.calls[0]).toEqual(rpc.mock.calls[1]);
  expect(remove).not.toHaveBeenCalled();
});

it('préserve le fichier en cas de réponse perdue ou ambiguë du catalogue', async () => {
  const { client, rpc, remove } = fixture();
  rpc.mockRejectedValueOnce(new Error('interne'))
    .mockResolvedValueOnce({ error: { code: '42501' }, status: 403 })
    .mockResolvedValueOnce({ data: null, error: { code: '' }, status: 0 })
    .mockResolvedValueOnce({ data: null, error: { code: '' }, status: 504 })
    .mockResolvedValueOnce({ data: 'invalide', error: null });
  for (let i = 0; i < 3; i++) {
    await expect(uploadVesselPlan(client, 7, file, '')).rejects.toThrow(/Actualisez la liste/);
  }
  expect(remove).not.toHaveBeenCalled();
});

it('refuse les chemins mal formés, les substitutions de navires et les extensions incohérentes', async () => {
  const { client, from } = fixture();
  for (const value of ['1/' + uuid + '.pdf', '7/autre.pdf', path + '?x', path + '/..', path + '.exe', '7/../' + path]) {
    expect(validPlanPath(value, 7)).toBe(false);
    await expect(downloadVesselPlan(client, 7, value, file.name)).rejects.toThrow(/invalide/);
  }
  await expect(downloadVesselPlan(client, 7, path, 'x.jpg')).rejects.toThrow(/invalide/);
  await expect(downloadVesselPlan(client, 7, path, '../x.pdf')).rejects.toThrow(/nom de fichier/);
  expect(from).not.toHaveBeenCalled();
});

it('laisse passer le stockage privé via les adaptateurs Drive et Blob sans publier de lien', async () => {
  vi.stubEnv('VITE_SEAPILOT_DOCUMENT_GATEWAY', 'true');
  const endpoint = 'https://test.supabase.co';
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ Id: uuid, Key: 'vessel-plan-files/' + path }))
    .mockResolvedValueOnce(Response.json(key))
    .mockResolvedValueOnce(Response.json(null))
    .mockResolvedValueOnce(new Response('%PDF-1.6', { headers: { 'Content-Type': 'application/pdf' } }));
  vi.stubGlobal('fetch', send);
  const client = createSupabaseBrowserClient({ VITE_SUPABASE_URL: endpoint,
    VITE_SUPABASE_ANON_KEY: 'test-anon-key', VITE_APP_BASE_URL: 'http://localhost:5173' });
  vi.spyOn(client.auth, 'getSession').mockResolvedValue({ data: { session: { access_token: 'test-token' } as Session }, error: null });
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(uuid);
  try {
    expect(await uploadVesselPlan(client, 7, file, 'Pont')).toBe(key);
    expect(send).toHaveBeenCalledTimes(2);
    await downloadVesselPlan(client, 7, path, file.name);
    expect(send.mock.calls.map(([url]) => String(url))).toEqual([
      endpoint + '/storage/v1/object/vessel-plan-files/' + path, endpoint + '/rest/v1/rpc/add_vessel_plan',
      endpoint + '/rest/v1/rpc/document_drive_lookup', endpoint + '/storage/v1/object/vessel-plan-files/' + path,
    ]);
    for (const [, init] of send.mock.calls) expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-token');
    expect(downloadBlob).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'application/pdf' }), file.name);
  } finally { client.auth.stopAutoRefresh(); }
});

it('ne produit aucun téléchargement en cas de refus du stockage', async () => {
  const { client, download } = fixture();
  download.mockResolvedValueOnce({ data: null, error: { message: 'interne' } });
  await expect(downloadVesselPlan(client, 7, path, file.name)).rejects.toThrow(/Schéma pont B.2.PDF.*télécharger/);
  expect(downloadBlob).not.toHaveBeenCalled();
});
