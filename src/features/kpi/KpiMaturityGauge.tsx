import { qhsePolicyPercent } from '../qhsePolicy/qhsePolicyPresentation';
import type { KpiProcess } from './kpiProcessReport';

export function KpiMaturityGauge({ maturity }: Pick<KpiProcess, 'maturity'>) {
  const current = maturity?.current;
  // The three default levels occupy 80° each. Custom scales share the same 240° sweep.
  const angle = current && -120 + (current.level - 1 + current.percent / 100) * 240 / maturity.levelCount;
  return <span className="kpi-process-maturity" aria-hidden="true"
    title="Avancement du niveau de maturité pour l’entreprise sur l’année sélectionnée">
    Maturité
    <svg viewBox="-50 -50 100 74" focusable="false">
      {['--sp-danger', '--sp-map-isolated-point', '--sp-success'].map((token, index) =>
        <path key={token} d="M-26.47 -33.89 A43 43 0 0 1 26.47 -33.89" transform={`rotate(${(index - 1) * 80})`}
          fill="none" strokeWidth="12" stroke={current ? `var(${token})` : 'var(--sp-border-strong)'} />)}
      {current && <g fill="currentColor">
        <path d="M-3.5 0 L0 -41 L3.5 0 Z" transform={`rotate(${angle})`}
          stroke="var(--sp-surface)" strokeWidth="1.5" strokeLinejoin="round" />
        <circle r="5.5" />
        <circle r="2" fill="var(--sp-surface)" />
      </g>}
    </svg>
    <strong>{current?.label ?? maturity?.label ?? 'Indisponible'}</strong>
    {current && <span className="kpi-process-level-progress">
      <b>{qhsePolicyPercent(current.percent)}</b> <span>({current.done}/{current.total})</span>
    </span>}
  </span>;
}
