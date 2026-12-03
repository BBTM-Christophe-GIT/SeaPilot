// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createDocumentBlobGateway } from '../../api/documents';

const fixture = vi.hoisted(() => ({
  sourceHash: 'a'.repeat(64),
  page: 51,
  bytes: new TextEncoder().encode('%PDF-1.6 test excerpt'),
}));
vi.mock('../../src/features/seaOperations/seaOperationTankStabilitySources.js', async importOriginal => {
  const { tankStabilityExcerptPath } = await importOriginal<typeof import('../../src/features/seaOperations/seaOperationTankStabilitySources')>();
  const { createHash } = await import('node:crypto');
  return { tankStabilityExcerptPath, tankStabilitySources: [{ certificateId: 28, sha256: fixture.sourceHash,
    tanks: [{ page: fixture.page, bytes: fixture.bytes.length, sha256: createHash('sha256').update(fixture.bytes).digest('hex') }] }] };
});

const logicalPath = 'fleet/goury/current.pdf';
const excerptPath = `documents/sea-operation-stability/${fixture.sourceHash}/51.pdf`;
const source = { blob_pathname: 'documents/goury-full.pdf', bytes: 48_000_000, sha256: fixture.sourceHash,
  mime_type: 'application/pdf', file_name: 'Dossier de stabilité.pdf' };

function request(body: Record<string, unknown> = {}) {
  return new Request('https://sea.test/api/documents', { method: 'POST',
    headers: { Authorization: 'Bearer fixture-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation: 'tank-stability-page', page: 51, certificateId: 28, ...body }) });
}

function gateway(bytes = fixture.bytes) {
  const rpc = vi.fn().mockResolvedValue(source);
  const fleetCertificatePath = vi.fn().mockResolvedValue(logicalPath);
  const read = vi.fn().mockImplementation(async () => ({ statusCode: 200,
    stream: new Blob([bytes]).stream(), blob: { pathname: excerptPath, size: bytes.length, contentType: 'application/pdf' } }));
  const handler = createDocumentBlobGateway({
    getEnv: () => 'store_fixture', backend: () => ({ user: async () => 'f2a5dacd-3289-4da1-ae8a-a2095c2a789c', rpc, fleetCertificatePath }),
    read, register: vi.fn(), sign: vi.fn(), presign: vi.fn(), metadata: vi.fn(),
  });
  return { handler, rpc, read, fleetCertificatePath };
}

describe('protected tank stability page', () => {
  it('checks original certificate access and fetches only the pinned private page', async () => {
    const { handler, rpc, read, fleetCertificatePath } = gateway();
    const response = await handler(request({ path: 'caller-supplied.pdf' }));

    expect(fleetCertificatePath).toHaveBeenCalledExactlyOnceWith(28);
    expect(rpc).toHaveBeenCalledExactlyOnceWith('document_blob_lookup', { target_bucket: 'fleet-certificates', target_path: logicalPath });
    expect(read).toHaveBeenCalledExactlyOnceWith(excerptPath, expect.objectContaining({ access: 'private' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(fixture.bytes);
  });

  it('blocks unlisted pages, inaccessible sources, and changed editions before reading any PDF', async () => {
    const { handler, rpc, read, fleetCertificatePath } = gateway();
    expect((await handler(request({ page: 52 }))).status).toBe(404);
    fleetCertificatePath.mockResolvedValueOnce(null);
    expect((await handler(request())).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...source, sha256: 'b'.repeat(64) });
    expect((await handler(request())).status).toBe(404);
    expect((await handler(request())).status).toBe(409);
    expect(read).not.toHaveBeenCalled();
  });

  it('rejects a same-size excerpt if the downloaded bytes have changed', async () => {
    const bytes = fixture.bytes.slice();
    bytes[bytes.length - 1] = 0;
    expect((await gateway(bytes).handler(request())).status).toBe(502);
  });
});
