import { Download } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { downloadBlob, renderElementPng } from '../../lib/elementPng';
import type { MaradSnapshot } from './maradData';

const exportDay = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });

export function MaradPngExportButton({ scopeLabel, readings, expectedVesselCount }: {
  scopeLabel: string;
  readings: MaradSnapshot[];
  expectedVesselCount: number;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const errorId = useId();
  const [state, setState] = useState<'idle' | 'exporting' | 'error'>('idle');
  const exportedReadings = readings.filter(({ jobs, parts }) => jobs.status === 'ready' || parts.status === 'ready');

  async function exportIndicators() {
    if (pending.current) return;
    const summary = button.current?.closest<HTMLElement>('[data-marad-kpi-summary]');
    if (!summary) {
      setState('error');
      return;
    }
    const newestReading = Math.max(...exportedReadings.map(({ checkedAt }) => Date.parse(checkedAt)));
    const day = exportDay.format(new Date(newestReading));
    const scope = scopeLabel.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    pending.current = true;
    setState('exporting');
    try {
      const blob = await renderElementPng(summary);
      if (button.current?.isConnected && summary.isConnected) downloadBlob(blob, `marad-indicateurs-${scope || 'flotte'}-${day}.png`);
      setState('idle');
    } catch {
      setState('error');
    } finally {
      pending.current = false;
    }
  }

  return (
    <div data-html2canvas-ignore="true">
      <button
        ref={button}
        className="sp-button sp-button--secondary"
        type="button"
        disabled={!exportedReadings.length || expectedVesselCount === 0 || state === 'exporting'}
        aria-busy={state === 'exporting' || undefined}
        aria-describedby={state === 'error' ? errorId : undefined}
        onClick={() => void exportIndicators()}
      >
        <Download size={16} aria-hidden="true" />
        {state === 'exporting' ? 'Export en cours…' : 'Exporter les indicateurs en PNG'}
      </button>
      {state === 'error' && <p id={errorId} role="alert">Export PNG impossible. Réessayez.</p>}
    </div>
  );
}
