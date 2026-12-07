import { Download } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { downloadBlob, renderElementPng } from '../../lib/elementPng';
import './hrKpiExport.css';

export { downloadBlob as saveHrBlob };

export function HrKpiExportButton({ label, fileName }: { label: string; fileName: string }) {
  const errorId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const [state, setState] = useState<'idle' | 'exporting' | 'error'>('idle');
  const accessibleLabel = `Exporter ${label} en PNG`;

  async function exportCard() {
    if (pending.current) return;
    const card = button.current?.closest<HTMLElement>('[data-hr-kpi-card]');
    if (!card) {
      setState('error');
      return;
    }

    pending.current = true;
    setState('exporting');
    try {
      const blob = await renderElementPng(card, (clone) => { clone.dataset.hrKpiExporting = ''; });
      if (card.isConnected) downloadBlob(blob, `${fileName}.png`);
      setState('idle');
    } catch {
      setState('error');
    } finally {
      pending.current = false;
    }
  }

  return (
    <span className="hr-kpi-export" data-html2canvas-ignore="true">
      <button
        aria-busy={state === 'exporting' || undefined}
        aria-describedby={state === 'error' ? errorId : undefined}
        aria-label={accessibleLabel}
        className="hr-kpi-export-button"
        disabled={state === 'exporting'}
        onClick={exportCard}
        ref={button}
        title={accessibleLabel}
        type="button"
      >
        <Download aria-hidden="true" size={15} />
      </button>
      {state === 'error' ? <span className="hr-kpi-export-error" id={errorId} role="alert">Export PNG impossible. Réessayez.</span> : null}
    </span>
  );
}
