import { composeQhseReport, prepareQhseReport, type PreparedQhseReport } from './qhseReportAssembly';
import type { QhseReportDefinition } from './qhseReportCatalog';
import type { QhseReportOptions, QhseReportSnapshot } from './qhseReportData';

type Preparation = { kind: 'prepare'; reports: readonly QhseReportDefinition[]; snapshot: QhseReportSnapshot; options: QhseReportOptions };
type Assembly = { kind: 'compose'; prepared: PreparedQhseReport; pages: string[] };
type Progress = (done: number, total: number) => void;
export type QhseReportJob = Preparation | Assembly;
export type QhseReportReply =
  | { kind: 'progress'; done: number; total: number }
  | { kind: 'prepared'; value: PreparedQhseReport }
  | { kind: 'composed'; value: Blob }
  | { kind: 'failed' };

/** One local worker per operation. Closing the workshop or changing the selection
 * releases the copied records and stops obsolete PDF generation immediately. */
async function runWorker(job: QhseReportJob, signal: AbortSignal, progress?: Progress) {
  signal.throwIfAborted();
  if (typeof Worker === 'undefined') return null;
  let worker: Worker | undefined;
  let cancel: (() => void) | undefined;
  try {
    worker = new Worker(new URL('./qhseReport.worker.ts', import.meta.url), { type: 'module' });
    const active = worker;
    return await new Promise<QhseReportReply | null>((resolve) => {
      cancel = () => resolve(null);
      signal.addEventListener('abort', cancel, { once: true });
      active.onerror = (event) => { event.preventDefault(); resolve(null); };
      active.onmessageerror = cancel;
      active.onmessage = ({ data }: MessageEvent<QhseReportReply>) => {
        if (data.kind === 'progress') progress?.(data.done, data.total);
        else resolve(data);
      };
      // Input buffers are retained for re-selection and for browsers without worker support.
      active.postMessage(job);
    });
  } catch {
    // A blocked worker or a non-cloneable callback must not prevent a local export.
    return null;
  } finally {
    if (cancel) signal.removeEventListener('abort', cancel);
    worker?.terminate();
  }
}

export async function prepareReportPreview(input: Omit<Preparation, 'kind'>, signal: AbortSignal, progress: Progress) {
  const reply = await runWorker({ kind: 'prepare', ...input }, signal, progress);
  signal.throwIfAborted();
  if (reply?.kind === 'prepared') return reply.value;
  return prepareQhseReport(input.reports, input.snapshot, input.options, (done, total) => {
    signal.throwIfAborted();
    progress(done, total);
  });
}

export async function composeReportPreview(prepared: PreparedQhseReport, pages: string[], signal: AbortSignal) {
  const reply = await runWorker({ kind: 'compose', prepared, pages }, signal);
  signal.throwIfAborted();
  if (reply?.kind === 'composed') return reply.value;
  return composeQhseReport(prepared, pages);
}
