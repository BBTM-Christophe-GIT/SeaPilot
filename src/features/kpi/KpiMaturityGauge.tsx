import type { KpiProcess } from './kpiProcessReport';

// Each of the three sectors spans 80°. Custom scales keep their order and endpoints.
function needleAngle(level: number, levelCount: number) {
  if (!level) return -120;
  if (levelCount === 1) return 80;
  return -80 + 160 * (level - 1) / (levelCount - 1);
}

export function KpiMaturityGauge({ maturity }: Pick<KpiProcess, 'maturity'>) {
  const measured = !!maturity?.total;
  return <span className="kpi-process-maturity" aria-hidden="true"
    title="Niveau de maturation du processus pour l’entreprise sur l’année sélectionnée">
    Maturité
    <svg viewBox="-50 -50 100 74" focusable="false">
      {['--sp-danger', '--sp-map-isolated-point', '--sp-success'].map((token, index) =>
        <path key={token} d="M-26.47 -33.89 A43 43 0 0 1 26.47 -33.89" transform={`rotate(${(index - 1) * 80})`}
          fill="none" strokeWidth="12" stroke={measured ? `var(${token})` : 'var(--sp-border-strong)'} />)}
      {measured && <g fill="currentColor">
        <path d="M-3.5 0 L0 -41 L3.5 0 Z" transform={`rotate(${needleAngle(maturity.level, maturity.levelCount)})`}
          stroke="var(--sp-surface)" strokeWidth="1.5" strokeLinejoin="round" />
        <circle r="5.5" />
        <circle r="2" fill="var(--sp-surface)" />
      </g>}
    </svg>
    <strong>{maturity?.label ?? 'Indisponible'}</strong>
    {measured && <span>{maturity.done}/{maturity.total} réalisés</span>}
  </span>;
}
