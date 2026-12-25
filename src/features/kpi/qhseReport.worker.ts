import { composeQhseReport, prepareQhseReport } from './qhseReportAssembly';
import type { QhseReportJob, QhseReportReply } from './qhseReportJobs';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<QhseReportJob>) => void;
  postMessage: (message: QhseReportReply, transfer?: Transferable[]) => void;
};

scope.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'prepare') {
      const value = await prepareQhseReport(data.reports, data.snapshot, data.options, (done, total) => {
        scope.postMessage({ kind: 'progress', done, total });
      });
      scope.postMessage({ kind: 'prepared', value }, value.documents.map((bytes) => bytes.buffer as ArrayBuffer));
    } else {
      const value = await composeQhseReport(data.prepared, data.pages);
      scope.postMessage({ kind: 'composed', value });
    }
  } catch {
    scope.postMessage({ kind: 'failed' });
  }
};
