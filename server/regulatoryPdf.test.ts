// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import endpoint from '../api/regulatory-pdf';
import { MARITIME_PDFS, regulatoryPdfSource } from '../src/features/regulatoryLibrary/regulatoryPdf';

const request = (path: string, method = 'GET') => new Request(new URL(path, 'https://seapilot.test'), {
  method, headers: { Cookie: 'private=1', Authorization: 'Bearer test' },
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('regulatory PDF endpoint', () => {
  it.each([160, 213, 214, 222] as const)('streams only the public source for division %i', async (division) => {
    const url = MARITIME_PDFS[division];
    const path = regulatoryPdfSource(url);
    expect(path).toBe(`/api/regulatory-pdf?division=${division}`);
    const remote = new Response('%PDF-1.7', { headers: { 'Content-Type': 'application/pdf', 'Set-Cookie': 'remote=1' } });
    const get = vi.fn().mockResolvedValue(remote);
    vi.stubGlobal('fetch', get);
    const response = await endpoint.fetch(request(path));
    expect(get).toHaveBeenCalledWith(url, { signal: expect.any(AbortSignal), redirect: 'error' });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.has('set-cookie')).toBe(false);
    expect(response.body).toBe(remote.body);
    expect(await response.text()).toBe('%PDF-1.7');
  });

  it('does not substitute an old version or send custom links through the endpoint', () => {
    const pdf = MARITIME_PDFS[160];
    expect(regulatoryPdfSource(`${pdf}#page=1`)).toBe('/api/regulatory-pdf?division=160');
    for (const url of [`${pdf}?v=2`, pdf.replace('2026-08', '2026-10'), pdf.replace('www.mer.gouv.fr', 'example.org')]) {
      expect(regulatoryPdfSource(url)).toBe(url);
    }
  });

  it('rejects unknown destinations and non-GET requests before fetching', async () => {
    const get = vi.fn();
    vi.stubGlobal('fetch', get);
    for (const key of ['', '1600', '__proto__', 'https://example.org/document.pdf']) {
      expect((await endpoint.fetch(request(`/api/regulatory-pdf?division=${key}`))).status).toBe(404);
    }
    expect((await endpoint.fetch(request('/api/regulatory-pdf?division=160', 'POST'))).status).toBe(405);
    expect(get).not.toHaveBeenCalled();
  });

  it('rejects HTTP errors, HTML and network failures', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response('<html>', { headers: { 'Content-Type': 'text/html' } }))
      .mockRejectedValueOnce(new Error('Unavailable')));
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await endpoint.fetch(request('/api/regulatory-pdf?division=160'));
      expect(response.status).toBe(502);
      expect(response.body).toBeNull();
    }
  });
});
