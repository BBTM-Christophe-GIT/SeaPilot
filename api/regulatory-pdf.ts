import { MARITIME_PDFS } from '../src/features/regulatoryLibrary/regulatoryPdf.js';

// mer.gouv.fr serves public PDFs without cross-origin read access. Never
// accept an arbitrary destination or forward the caller's cookies or headers.
const files = new Map<string, string>(Object.entries(MARITIME_PDFS));

async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const division = new URL(request.url).searchParams.get('division');
  const url = division && files.get(division);
  if (!url) return new Response(null, { status: 404 });

  try {
    const pdf = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
    });
    if (pdf.status !== 200 || !pdf.body || pdf.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/pdf') {
      await pdf.body?.cancel();
      return new Response(null, { status: 502 });
    }

    // Stream the original bytes. Divisions 213 and 222 exceed 6 MB each.
    return new Response(pdf.body, { headers: {
      'Content-Type': 'application/pdf',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "frame-ancestors 'none'",
    } });
  } catch {
    return new Response(null, { status: 502 });
  }
}

export default { fetch: handler };
