import { afterEach, describe, expect, it, vi } from 'vitest';
import { composeReportPreview, prepareReportPreview, type QhseReportReply } from './qhseReportJobs';
import { QHSE_REPORT_CATALOG } from './qhseReportCatalog';
import type { QhseReportSnapshot } from './qhseReportData';
import * as assembly from './qhseReportAssembly';

const input = { reports: [QHSE_REPORT_CATALOG[0]], snapshot: {} as QhseReportSnapshot, options: {} };
const prepared = { documents: [new Uint8Array([37, 80, 68, 70])], pages: [] };
const workerFixture = () => {
  const postMessage = vi.fn();
  const terminate = vi.fn();
  let reply!: (data: QhseReportReply) => void;
  vi.stubGlobal('Worker', class {
    postMessage = postMessage;
    terminate = terminate;
    onmessage?: (event: { data: QhseReportReply }) => void;
    constructor() { reply = (data) => this.onmessage?.({ data }); }
  });
  return { postMessage, terminate, reply: (data: QhseReportReply) => reply(data) };
};

describe('Aperçu PDF en arrière-plan', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('transmet la progression puis assemble uniquement les pages sélectionnées', async () => {
    const worker = workerFixture();
    const progress = vi.fn();
    const signal = new AbortController().signal;
    const result = prepareReportPreview(input, signal, progress);
    expect(worker.postMessage).toHaveBeenCalledWith({ kind: 'prepare', ...input });
    worker.reply({ kind: 'progress', done: 1, total: 1 });
    expect(progress).toHaveBeenCalledWith(1, 1);
    worker.reply({ kind: 'prepared', value: prepared });
    expect(await result).toBe(prepared);
    expect(worker.terminate).toHaveBeenCalledOnce();
    const composed = composeReportPreview(prepared, ['menu:0'], signal);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ kind: 'compose', prepared, pages: ['menu:0'] });
    const pdf = new Blob(['%PDF']);
    worker.reply({ kind: 'composed', value: pdf });
    expect(await composed).toBe(pdf);
    expect(worker.terminate).toHaveBeenCalledTimes(2);
  });

  it('interrompt le calcul du périmètre précédent sans relancer de préparation', async () => {
    const worker = workerFixture();
    const fallback = vi.spyOn(assembly, 'prepareQhseReport').mockResolvedValue(prepared);
    const controller = new AbortController();
    const result = prepareReportPreview(input, controller.signal, vi.fn());
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminate).toHaveBeenCalledOnce();
    await expect(prepareReportPreview(input, controller.signal, vi.fn())).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.postMessage).toHaveBeenCalledOnce();
    expect(fallback).not.toHaveBeenCalled();
  });

  it('garde le même moteur de rendu si le navigateur bloque le transfert ou le calcul', async () => {
    const worker = workerFixture();
    const fallback = vi.spyOn(assembly, 'prepareQhseReport').mockResolvedValue(prepared);
    const pdf = new Blob(['%PDF']);
    vi.spyOn(assembly, 'composeQhseReport').mockResolvedValue(pdf);
    const signal = new AbortController().signal;
    worker.postMessage.mockImplementationOnce(() => { throw new DOMException('Transfert refusé', 'DataCloneError'); });
    expect(await prepareReportPreview(input, signal, vi.fn())).toBe(prepared);
    expect(fallback).toHaveBeenCalledOnce();
    const assembled = composeReportPreview(prepared, ['menu:0'], signal);
    worker.reply({ kind: 'failed' });
    expect(await assembled).toBe(pdf);
    expect(worker.terminate).toHaveBeenCalledTimes(2);
  });
});
