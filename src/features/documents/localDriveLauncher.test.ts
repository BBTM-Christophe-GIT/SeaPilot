import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { launcherOpenUri, localDrivePorts, localDriveRequest, supportsLocalDriveVersion } from './localDriveLauncher';

vi.mock('../../lib/env', () => ({ loadAppEnv: () => ({ supabaseUrl: 'https://szlvyrrmvdvhzixilymh.supabase.co', supabaseAnonKey: 'public-test-key' }) }));
const connection = { url: 'http://127.0.0.1:50000/session', expiresAt: Date.now() + 100000 };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('common Windows launcher', () => {
  it.each([
    ['2.5.0', '2.5.0', true], ['2.5.1', '2.5.0', true], ['2.6.0', '2.5.0', true],
    ['2.10.0', '2.6.0', true], ['2.4.9', '2.5.0', false], ['2.5.0', '2.5.1', false],
    ['3.0.0', '2.5.0', false], ['1.9.0', '2.5.0', false], ['2.6.0-beta', '2.5.0', false],
    ['2.6', '2.5.0', false], [undefined, '2.5.0', false], [260, '2.5.0', false],
  ])('checks API compatibility for %s requiring %s', (version, minimum, supported) => {
    expect(supportsLocalDriveVersion(version, minimum)).toBe(supported);
  });
  it.each(['2.6.1', '2.10.0'])('discovers compatible updates %s using the matching nonce', async version => {
    vi.resetModules();
    const { connectLocalDrive } = await import('./localDriveLauncher');
    let nonce = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nonce = new URL(this.href).pathname.split('/')[2]; });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => ({ ok: true, json: async () => ({ version, nonce }) })));
    expect((await connectLocalDrive()).version).toBe(version);
  });
  it('spreads discovery across bounded distinct ports, including wraparound', () => {
    for (const first of [49152, 50000, 65535]) {
      const ports = localDrivePorts(first);
      expect(ports[0]).toBe(first);
      expect(new Set(ports).size).toBe(16);
      expect(ports.every((port) => port >= 49152 && port <= 65535)).toBe(true);
    }
    expect(localDrivePorts(65535).slice(0, 3)).toEqual([65535, 50170, 51189]);
  });
  it('finds the native fallback when Windows refuses the first ports, reuses it and opens the launcher only once', async () => {
    vi.resetModules();
    const { connectLocalDrive } = await import('./localDriveLauncher');
    let firstPort = 0, nonce = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      const parts = new URL(this.href).pathname.split('/');
      firstPort = Number(parts[1]); nonce = parts[2];
    });
    const fetcher = vi.fn().mockImplementation(async (url: string) => {
      if (new URL(url).port !== String(localDrivePorts(firstPort)[3])) throw new TypeError('Failed to fetch');
      return { ok: true, json: async () => ({ version: '2.1.0', nonce }) };
    });
    vi.stubGlobal('fetch', fetcher);
    const pending = connectLocalDrive();
    expect(connectLocalDrive()).toBe(pending);
    const session = await pending;
    expect(session.url).toBe(`http://127.0.0.1:${localDrivePorts(firstPort)[3]}/${nonce}`);
    expect(await connectLocalDrive()).toEqual(session);
    expect(click).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls.every(([, options]) => !options.method && !options.headers)).toBe(true);
  });
  it.each([{ version: '2.6.0', nonce: 'wrong-session' }, { version: '3.0.0' }])('refuses an incompatible or mismatched health response %j', async health => {
    vi.useFakeTimers(); vi.resetModules();
    const { connectLocalDrive } = await import('./localDriveLauncher');
    let nonce = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nonce = new URL(this.href).pathname.split('/')[2]; });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => ({ ok: true, json: async () => ({ nonce, ...health }) })));
    const result = expect(connectLocalDrive()).rejects.toThrow('le dossier déjà configuré sera conservé');
    await vi.runAllTimersAsync();
    await result;
  });
  it('still connects to an older launcher on the initial port', async () => {
    vi.resetModules();
    const { connectLocalDrive } = await import('./localDriveLauncher');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: '2.0.0' }) }));
    const session = await connectLocalDrive();
    expect(session.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]{32}$/);
  });
  it('detects the current launcher and discards an old cached connection after an update', async () => {
    vi.resetModules();
    const { connectLocalDrive } = await import('./localDriveLauncher');
    let nonce = '', version = '2.5.0';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nonce = new URL(this.href).pathname.split('/')[2]; });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => ({ ok: true, json: async () => ({ version, nonce }) })));
    expect((await connectLocalDrive()).version).toBe('2.5.0');
    version = '2.6.0';
    expect((await connectLocalDrive({ fresh: true })).version).toBe('2.6.0');
    expect(click).toHaveBeenCalledTimes(2);
  });
  it.each([['procedures', 'Procedures'], ['disciplinary', 'Sanctions Disciplinaires'], ['chemicals', 'Produits Chimiques']] as const)('uses the root protocol for %s', (module, directory) => {
    const uri = launcherOpenUri(module, 'Équipe/Courrier.docx');
    expect(uri).toMatch(/^seapilot-drive:\/\/root\/open\/[A-Za-z0-9_-]+$/);
    const payload = uri.split('/').pop()!.replace(/-/g, '+').replace(/_/g, '/');
    expect(new TextDecoder().decode(Uint8Array.from(atob(payload), c => c.charCodeAt(0)))).toBe(`${directory}/Équipe/Courrier.docx`);
  });
  it('requires an authenticated session before contacting the local writer', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    const client = { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }) } } as unknown as SupabaseClient;
    await expect(localDriveRequest(client, connection, { action: 'write' })).rejects.toThrow('Reconnectez-vous');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('transmits a UTF-8 header, LF and exact binary document to the 2.10 launcher', async () => {
    const client = { auth: { getSession: vi.fn().mockResolvedValue({
      data: { session: { access_token: 'test-session' } }, error: null,
    }) } } as unknown as SupabaseClient;
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ bytes: 5 }) });
    vi.stubGlobal('fetch', fetcher);
    const metadata = { action: 'write', module: 'technicalDocuments', vesselId: 7, category: 'Sécurité', fileName: 'Étrave.pdf' };
    const bytes = new Uint8Array([0, 10, 128, 254, 255]);
    const file = new File([bytes], metadata.fileName);
    await localDriveRequest(client, { ...connection, version: '2.10.0' }, { ...metadata, file });
    const [, request] = fetcher.mock.calls[0];
    expect(request.headers).toMatchObject({ 'Content-Type': 'application/octet-stream', Authorization: 'Bearer test-session' });
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = reject;
      reader.readAsArrayBuffer(request.body);
    });
    const data = new Uint8Array(buffer);
    const newline = data.indexOf(10);
    expect(JSON.parse(new TextDecoder().decode(data.slice(0, newline)))).toEqual(metadata);
    expect(data.slice(newline + 1)).toEqual(bytes);
  });

  it('passes authorization to the launcher and surfaces its refusal', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'Profil non autorisé' }) }); vi.stubGlobal('fetch', fetcher);
    const client = { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'test-session' } }, error: null }) } } as unknown as SupabaseClient;
    await expect(localDriveRequest(client, connection, { action: 'write' })).rejects.toThrow('Profil non autorisé');
    expect(fetcher).toHaveBeenCalledWith(`${connection.url}/request`, expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer test-session' }),
    }));
  });

  it('cancels a pending authentication wait before any native POST and removes its abort listener', async () => {
    const authenticated = { data: { session: { access_token: 'test-session' } }, error: null };
    const auth = deferred<typeof authenticated>();
    const getSession = vi.fn().mockReturnValueOnce(auth.promise).mockResolvedValue(authenticated);
    const client = { auth: { getSession } } as unknown as SupabaseClient;
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ bytes: 3 }) });
    vi.stubGlobal('fetch', fetcher);
    const controller = new AbortController();
    const removeListener = vi.spyOn(controller.signal, 'removeEventListener');
    const request = localDriveRequest(client, connection, { action: 'read' }, controller.signal);
    const cancelled = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await cancelled;
    expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function));
    auth.resolve(authenticated);
    expect(await localDriveRequest(client, connection, { action: 'read' })).toEqual({ bytes: 3 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('keeps the shared connection cached when a native fetch is cancelled and allows the next reader', async () => {
    vi.resetModules();
    const { connectLocalDrive, localDriveRequest } = await import('./localDriveLauncher');
    let nonce = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nonce = new URL(this.href).pathname.split('/')[2]; });
    const oldResponse = deferred<{ ok: boolean; json: () => Promise<{ bytes: number }> }>();
    const started = deferred<void>();
    let nativeReads = 0;
    let nativeSignal: AbortSignal | undefined;
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, options?: RequestInit) => {
      if (url.endsWith('/health')) return { ok: true, json: async () => ({ version: '2.7.1', nonce }) };
      nativeReads += 1;
      if (nativeReads === 1) {
        nativeSignal = options?.signal || undefined;
        started.resolve();
        return oldResponse.promise;
      }
      return { ok: true, json: async () => ({ bytes: 3 }) };
    }));
    const client = { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'test-session' } }, error: null }) } } as unknown as SupabaseClient;
    const session = await connectLocalDrive();
    const controller = new AbortController();
    const request = localDriveRequest(client, session, { action: 'read' }, controller.signal);
    const cancelled = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    await started.promise;
    controller.abort();
    await cancelled;
    expect(nativeSignal?.aborted).toBe(true);
    expect(await connectLocalDrive()).toBe(session);
    expect(await localDriveRequest(client, session, { action: 'read' }, new AbortController().signal)).toEqual({ bytes: 3 });
    expect(click).toHaveBeenCalledTimes(1);
    expect(nativeReads).toBe(2);
    oldResponse.resolve({ ok: true, json: async () => ({ bytes: 999 }) });
  });

  it('discards an obsolete JSON response without affecting the next native read', async () => {
    const oldJson = deferred<{ bytes: number }>();
    const started = deferred<void>();
    const json = vi.fn().mockImplementationOnce(() => { started.resolve(); return oldJson.promise; }).mockResolvedValue({ bytes: 3 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json }));
    const client = { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'test-session' } }, error: null }) } } as unknown as SupabaseClient;
    const controller = new AbortController();
    const request = localDriveRequest(client, connection, { action: 'read' }, controller.signal);
    const cancelled = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    await started.promise;
    controller.abort();
    await cancelled;
    oldJson.resolve({ bytes: 999 });
    expect(await localDriveRequest(client, connection, { action: 'read' })).toEqual({ bytes: 3 });
  });
});
