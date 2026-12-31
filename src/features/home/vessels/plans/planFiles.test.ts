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

const bridge = vi.hoisted(() => ({ connectLocalDrive: vi.fn(), localDriveRequest: vi.fn() }));
vi.mock('../../../documents/localDriveLauncher', async importOriginal => ({
  ...await importOriginal<typeof import('../../../documents/localDriveLauncher')>(), ...bridge,
}));
const receipt = { path: 'GOURY/Électricité/Schéma - 123456abc123.pdf',
  bytes: file.size, sha256: '00'.repeat(32), drive_file_id: 'verified_file_1' };

function setupDrive() {
  bridge.connectLocalDrive.mockResolvedValue({ version: '2.9.0' });
  bridge.localDriveRequest.mockResolvedValue(receipt);
  vi.stubGlobal('crypto', { subtle: { digest: vi.fn().mockResolvedValue(new Uint8Array(32)) } });
  Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.resolve(new ArrayBuffer(file.size)), configurable: true });
}

it('vérifie la copie Drive avant de l’associer au catalogue commun', async () => {
  setupDrive();
  const { client, from, rpc } = fixture();
  expect(await uploadVesselPlan(client, 7, file, '  Électricité  ')).toBe(key);
  expect(from).not.toHaveBeenCalled();
  expect(bridge.localDriveRequest).toHaveBeenCalledWith(client, { version: '2.9.0' }, {
    action: 'write', module: 'technicalDocuments', vesselId: 7, fileName: file.name,
    category: 'Électricité', base64: btoa('%PDF-1.6'),
  });
  expect(rpc).toHaveBeenCalledExactlyOnceWith('change_technical_document', {
    p_vessel_id: 7, p_plan_key: null, p_expected: null, p_target: 7, p_title: 'Schéma pont B.2', p_category: 'Électricité',
    p_file: { ...receipt, name: file.name },
  });
});

it.each([{ bytes: 42 }, { path: 'Autre/X/plan.pdf' }, { sha256: 'ab'.repeat(32) },
  { drive_file_id: 'local-1234567' }, { drive_file_id: '../autre' }])('refuse une copie non vérifiée %o', async change => {
  setupDrive();
  const { client, rpc } = fixture();
  bridge.localDriveRequest.mockResolvedValue({ ...receipt, ...change });
  await expect(uploadVesselPlan(client, 7, file, 'Électricité')).rejects.toThrow(/vérifiée/);
  expect(rpc).not.toHaveBeenCalled();
});

it.each([25 * 1024 * 1024 + 1, 80 * 1024 * 1024])('dépose %i octets sans encodage Base64 avec le lanceur 2.10', async size => {
  setupDrive();
  const { client, rpc } = fixture();
  const plan = new File(['%PDF-1.6'], 'Manuel.pdf');
  Object.defineProperties(plan, { size: { value: size }, arrayBuffer: { value: async () => new ArrayBuffer(8) } });
  bridge.connectLocalDrive.mockResolvedValue({ version: '2.10.0' });
  bridge.localDriveRequest.mockResolvedValue({ ...receipt, bytes: size });
  expect(await uploadVesselPlan(client, 7, plan, 'Électricité')).toBe(key);
  expect(bridge.localDriveRequest).toHaveBeenCalledWith(client, { version: '2.10.0' }, {
    action: 'write', module: 'technicalDocuments', vesselId: 7, fileName: plan.name,
    category: 'Électricité', file: plan,
  });
  expect(rpc).toHaveBeenCalledWith('change_technical_document', expect.objectContaining({
    p_file: expect.objectContaining({ bytes: size }),
  }));
});

it('demande la mise à jour de la version 2.9 avant la lecture d’un gros fichier', async () => {
  setupDrive();
  const { client, rpc } = fixture();
  const plan = new File(['%PDF-1.6'], 'Manuel.pdf');
  Object.defineProperty(plan, 'size', { value: 25 * 1024 * 1024 + 1 });
  await expect(uploadVesselPlan(client, 7, plan, 'Électricité')).rejects.toThrow(/2\.10/);
  expect(bridge.localDriveRequest).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it('refuse un lanceur ancien sans basculer sur un autre stockage', async () => {
  setupDrive();
  const { client, rpc, from } = fixture();
  bridge.connectLocalDrive.mockResolvedValue({ version: '2.8.0' });
  await expect(uploadVesselPlan(client, 7, file, '')).rejects.toThrow(/2\.10/);
  expect(bridge.localDriveRequest).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
  expect(from).not.toHaveBeenCalled();
});

it('refuse fichiers vides, volumineux, noms et catégories incorrects avant tout envoi', async () => {
  const { client, from, rpc } = fixture();
  await expect(uploadVesselPlan(client, 7, new File([], 'vide.pdf'), '')).rejects.toThrow(/vide.pdf.*vide/);
  const large = new File(['data'], 'grand.pdf');
  Object.defineProperty(large, 'size', { value: 80 * 1024 * 1024 + 1 });
  await expect(uploadVesselPlan(client, 7, large, '')).rejects.toThrow(/grand.pdf.*80 Mo/);
  expect(bridge.connectLocalDrive).not.toHaveBeenCalled();
  for (const name of ['plan.pdf.exe', 'pdf', '.pdf', '../plan.pdf', 'a\\b.png', 'a\nb.jpg', 'x'.repeat(509) + '.pdf']) {
    await expect(uploadVesselPlan(client, 7, new File(['data'], name), '')).rejects.toThrow();
  }
  await expect(uploadVesselPlan(client, 7, file, 'A'.repeat(121))).rejects.toThrow(/catégorie/);
  await expect(uploadVesselPlan(client, 0, file, '')).rejects.toThrow(/Navire/);
  expect(from).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it('ne réécrit pas le fichier après un refus du catalogue', async () => {
  setupDrive();
  const { client, rpc } = fixture();
  rpc.mockResolvedValue({ error: { code: '42501' } });
  await expect(uploadVesselPlan(client, 7, file, 'Électricité')).rejects.toThrow(/non confirmé/);
  expect(bridge.localDriveRequest).toHaveBeenCalledTimes(1);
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
    .mockResolvedValueOnce(Response.json(null))
    .mockResolvedValueOnce(new Response('%PDF-1.6', { headers: { 'Content-Type': 'application/pdf' } }));
  vi.stubGlobal('fetch', send);
  const client = createSupabaseBrowserClient({ VITE_SUPABASE_URL: endpoint,
    VITE_SUPABASE_ANON_KEY: 'test-anon-key', VITE_APP_BASE_URL: 'http://localhost:5173' });
  vi.spyOn(client.auth, 'getSession').mockResolvedValue({ data: { session: { access_token: 'test-token' } as Session }, error: null });
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(uuid);
  try {
    await downloadVesselPlan(client, 7, path, file.name);
    expect(send.mock.calls.map(([url]) => String(url))).toEqual([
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
