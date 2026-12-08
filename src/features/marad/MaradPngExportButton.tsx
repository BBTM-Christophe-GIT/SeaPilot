import { Download } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { downloadBlob, renderElementPng } from '../../lib/elementPng';
import type { MaradSnapshot } from './maradData';

const exportDay = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });

function maradFileScope(scopeLabel: string): string {
  return scopeLabel.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'flotte';
}

function MaradImageExportButton({ fileName, target, label, prepare }: {
  fileName: string | null;
  target: string;
  label: string;
  prepare?: (clone: HTMLElement) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const errorId = useId();
  const [state, setState] = useState<'idle' | 'exporting' | 'error'>('idle');
  async function exportImage() {
    if (pending.current || !fileName) return;
    const element = button.current?.closest<HTMLElement>(target);
    if (!element) {
      setState('error');
      return;
    }
    pending.current = true;
    setState('exporting');
    try {
      const blob = await renderElementPng(element, prepare);
      if (button.current?.isConnected && element.isConnected) downloadBlob(blob, fileName);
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
        disabled={!fileName || state === 'exporting'}
        aria-busy={state === 'exporting' || undefined}
        aria-describedby={state === 'error' ? errorId : undefined}
        onClick={() => void exportImage()}
      >
        <Download size={16} aria-hidden="true" />
        {state === 'exporting' ? 'Export en cours…' : label}
      </button>
      {state === 'error' && <p id={errorId} role="alert">Export PNG impossible. Réessayez.</p>}
    </div>
  );
}

function prepareIndicatorsPng(clone: HTMLElement) {
  clone.querySelector('[data-marad-history-export]')?.remove();
}

export function MaradPngExportButton({ scopeLabel, readings, expectedVesselCount }: {
  scopeLabel: string;
  readings: MaradSnapshot[];
  expectedVesselCount: number;
}) {
  const exportedReadings = readings.filter(({ jobs, parts }) => jobs.status === 'ready' || parts.status === 'ready');
  const newestReading = Math.max(...exportedReadings.map(({ checkedAt }) => Date.parse(checkedAt)));
  const fileName = expectedVesselCount > 0 && Number.isFinite(newestReading)
    ? `marad-indicateurs-${maradFileScope(scopeLabel)}-${exportDay.format(new Date(newestReading))}.png`
    : null;
  return <MaradImageExportButton fileName={fileName} target="[data-marad-kpi-summary]" label="Exporter les indicateurs en PNG"
    prepare={prepareIndicatorsPng} />;
}

export function MaradTimelinePngExportButton({ scopeLabel, source, year, disabled }: {
  scopeLabel: string;
  source: 'jobs' | 'parts';
  year: number;
  disabled: boolean;
}) {
  const category = source === 'jobs' ? 'echeances' : 'expirations';
  const fileName = disabled ? null : `marad-frise-${category}-${maradFileScope(scopeLabel)}-${year}.png`;
  return <MaradImageExportButton fileName={fileName} target="[data-marad-timeline-export]" label="Exporter le graphique en PNG" />;
}

export function MaradHistoryPngExportButton({ scopeLabel, metric, year, disabled }: {
  scopeLabel: string;
  metric: string;
  year: number;
  disabled: boolean;
}) {
  const fileName = disabled ? null : `marad-evolution-${maradFileScope(metric)}-${maradFileScope(scopeLabel)}-${year}.png`;
  return <MaradImageExportButton fileName={fileName} target="[data-marad-history-export]" label="Exporter l’évolution en PNG" />;
}
