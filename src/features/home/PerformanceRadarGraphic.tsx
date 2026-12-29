import type { CSSProperties } from 'react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import './PerformanceRadarGraphic.css';

export interface RadarAxis {
  key: string;
  label: string;
  shortLabel?: string;
  score: number | null;
  missingLabel?: string;
  /** A quantity with its own unit must never be plotted on the percentage scale. */
  reading?: { label: string; display: string };
}
export interface RadarSeries {
  key: string;
  label: string;
  values: Record<string, number | null>;
}
export interface PerformanceRadarGraphicProps {
  axes: RadarAxis[];
  series?: RadarSeries[];
  selectedKey?: string;
  onSelect?: (key: string) => void;
  title?: string;
}

type Point = [number, number];
type Side = 'top' | 'right' | 'bottom' | 'left';
interface Direction { index: number; x: number; y: number }
interface RadialLabel { center: Point; width: number; leader: Point[]; side: Side }
interface RadialLayout {
  width: number;
  height: number;
  center: Point;
  radius: number;
  labelHeight: number;
  labelLines: number;
  labels: RadialLabel[];
}

const LINEAR_WIDTH = 560;
const LINEAR_HEIGHT = 460;
const LEVELS = [20, 40, 60, 80, 100];
const COLORS = [
  'var(--sp-primary, #0c5598)', 'var(--sp-category-marine, #087f83)', 'var(--sp-category-contract, #7050a2)',
  'var(--sp-category-commercial, #9e4a26)', 'var(--sp-success, #25815f)', 'var(--sp-warning, #b45309)',
];
const DASHES = ['', '7 3', '2 3', '10 3 2 3', '5 2', '12 4'];
const score = (value: number | null | undefined): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
const valueLabel = (value: number | null, missingLabel = 'Non noté') => value === null ? missingLabel : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value)} %`;
const scoreTone = (value: number | null): string => value === null ? 'unknown' : value < 40 ? 'danger' : value < 75 ? 'warning' : 'success';
const pointString = (points: Point[]) => points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

function radialPoint(center: Point, direction: Direction, radius: number): Point {
  return [center[0] + direction.x * radius, center[1] + direction.y * radius];
}

function linearPoint(index: number, count: number, value: number): Point {
  // One or two criteria use shared 0–100 horizontal scales, without invented radar axes.
  return [164 + value * 3.04, count === 1 ? 210 : index === 0 ? 150 : 298];
}

function axisDirection(index: number, count: number): Direction {
  const angle = -Math.PI / 2 + index * Math.PI * 2 / count;
  return { index, x: Math.cos(angle), y: Math.sin(angle) };
}

function radialLayout(width: number, directions: Direction[], axes: RadarAxis[]): RadialLayout {
  const edge = 8;
  const leaderGap = 10;
  const labelLines = axes.some(({ shortLabel, label }) => (shortLabel || label).length > (width < 380 ? 24 : 34)) ? 4 : 3;
  const labelHeight = labelLines === 4 ? 88 : 72;
  const sides: Record<Side, Direction[]> = { top: [], right: [], bottom: [], left: [] };
  for (const direction of directions) {
    const { x, y } = direction;
    const side = Math.abs(x) > Math.abs(y) + 1e-6 ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'bottom' : 'top');
    sides[side].push(direction);
  }

  const sideWidth = Math.min(108, width * .2);
  const radius = Math.max(22, Math.min(156, width / 2 - edge - sideWidth - 10 - leaderGap));
  const top = sides.top.length ? labelHeight + 16 + edge : edge;
  const bottom = sides.bottom.length ? labelHeight + 16 + edge : edge;
  const middle = Math.max(2 * (radius + leaderGap), Math.max(sides.left.length, sides.right.length) * (labelHeight + 4));
  const height = top + middle + bottom;
  const center: Point = [width / 2, top + middle / 2];
  const labels: RadialLabel[] = [];

  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const group = sides[side];
    if (!group.length) continue;
    const vertical = side === 'top' || side === 'bottom';
    const near = side === 'top' || side === 'left';
    const sign = near ? -1 : 1;
    group.sort((a, b) => vertical ? a.x - b.x : a.y - b.y);
    const slotSize = (vertical ? width - 2 * edge : middle) / group.length;

    for (const [slot, direction] of group.entries()) {
      const { x, y, index } = direction;
      const labelWidth = vertical ? Math.min(132, slotSize - 5) : sideWidth;
      const labelX = vertical ? edge + (slot + .5) * slotSize : center[0] + sign * (center[0] - edge - labelWidth / 2 - Math.abs(y) * 12);
      const labelY = vertical ? (near ? edge + labelHeight / 2 + Math.abs(x) * 18 : height - edge - labelHeight / 2 - Math.abs(x) * 18)
        : top + (slot + .5) * slotSize;
      const labelCenter: Point = [labelX, labelY];

      // Route each sector through its own edge in the same angular order as its spokes.
      // The final segments stay in that sector's label space.
      const turn: Point = vertical ? [center[0] + x * (radius + leaderGap), near ? top : height - bottom]
        : [center[0] + sign * (radius + leaderGap), center[1] + y * (radius + leaderGap)];
      const end: Point = vertical ? [labelX, labelY - sign * labelHeight / 2] : [labelX - sign * labelWidth / 2, labelY];
      labels[index] = { center: labelCenter, width: labelWidth, leader: [radialPoint(center, direction, radius), turn, end], side };
    }
  }
  return { width, height, center, radius, labelHeight, labelLines, labels };
}

/** Nulls split the line; a hidden or unavailable value is never replaced by a zero vertex. */
function knownSegments(points: Array<Point | null>, cyclic: boolean): Point[][] {
  const firstGap = points.findIndex((point) => point === null);
  if (firstGap === -1) return [points as Point[]];
  const segments: Point[][] = [];
  let segment: Point[] = [];
  const start = cyclic ? (firstGap + 1) % points.length : 0;
  for (let offset = 0; offset < points.length; offset += 1) {
    const point = points[(start + offset) % points.length];
    if (point) segment.push(point);
    else if (segment.length) { segments.push(segment); segment = []; }
  }
  if (segment.length) segments.push(segment);
  return segments;
}

export function PerformanceRadarGraphic({ axes: inputAxes, series, selectedKey, onSelect, title = 'Performance des processus sur 100' }: PerformanceRadarGraphicProps) {
  const titleId = useId();
  const descriptionId = useId();
  const axes = inputAxes.filter((axis) => axis.key !== 'medicalLogbook');
  const isRadial = axes.length >= 3;
  const canvas = useRef<HTMLDivElement>(null);
  const [canvasWidth, setCanvasWidth] = useState(LINEAR_WIDTH);
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!isRadial || !element) return;
    const measure = () => {
      if (element.clientWidth) setCanvasWidth(Math.max(180, element.clientWidth));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isRadial]);

  const directions = axes.map((_, index) => axisDirection(index, axes.length));
  const layout = isRadial ? radialLayout(canvasWidth, directions, axes) : null;
  const width = layout?.width ?? LINEAR_WIDTH;
  const height = layout?.height ?? LINEAR_HEIGHT;
  const chartSeries = series === undefined ? [{ key: 'performance', label: 'Performance', values: Object.fromEntries(axes.map((axis) => [axis.key, axis.score])) }] : series;
  const values = chartSeries.map((entry) => axes.map((axis) => score(entry.values[axis.key])));
  const readings = axes.map(axis => !series && axis.score === null ? axis.reading : undefined);
  const missingCount = values.reduce((total, entry) => total + entry.filter((value, index) => value === null && !readings[index]).length, 0);
  const description = chartSeries.map((entry, index) => `${entry.label} : ${axes.map((axis, axisIndex) => {
    const reading = readings[axisIndex];
    return `${axis.label} : ${reading ? reading.label + ' ' + reading.display : valueLabel(values[index][axisIndex], 'indisponible (non noté)')}`;
  }).join(' ; ')}`).join('. ');
  if (!axes.length) return <p className="performance-radar-empty">Aucun indicateur accessible pour ce périmètre.</p>;
  return <div className={`performance-radar-graphic${layout ? ' is-radial-axis' : ' is-compact-axis'}`}>
    <div className="performance-radar-canvas" ref={canvas} style={layout ? { '--radar-label-lines': layout.labelLines } as CSSProperties : undefined}>
      <svg aria-describedby={descriptionId} aria-labelledby={titleId} role="img" viewBox={`0 0 ${width} ${height}`}>
        <title id={titleId}>{title}. {description}</title>
        <desc id={descriptionId}>Échelle commune de 0 à 100 pour cent. {axes.length < 3 ? 'Les critères partagent des échelles horizontales identiques.' : 'Chaque axe correspond à un indicateur.'} Les valeurs non notées laissent des lacunes dans le tracé.</desc>
        {layout ? <>
          {LEVELS.map((level) => <g className="performance-radar-grid" key={level}>
            <polygon className={level === 100 ? 'is-target' : ''} points={pointString(directions.map((direction) => radialPoint(layout.center, direction, layout.radius * level / 100)))} />
            {(layout.radius >= 54 || level === 60 || level === 100) && (
              <text x={layout.center[0] + 5} y={layout.center[1] - layout.radius * level / 100 + 10}>{level}</text>
            )}
          </g>)}
          {axes.map((axis, index) => {
            const end = radialPoint(layout.center, directions[index], layout.radius);
            return <line className={`performance-radar-spoke${selectedKey === axis.key ? ' is-selected' : ''}`} key={axis.key} x1={layout.center[0]} x2={end[0]} y1={layout.center[1]} y2={end[1]} />;
          })}
          <g className="performance-radar-label-connectors" aria-hidden="true">
            {axes.map((axis, index) => <polyline className={selectedKey === axis.key ? 'is-selected' : undefined}
              key={axis.key} points={pointString(layout.labels[index].leader)} />)}
          </g>
        </> : axes.map((axis, index) => {
          const y = linearPoint(index, axes.length, 0)[1];
          return <g className="performance-radar-linear-grid" key={axis.key}>
            <line x1="164" x2="468" y1={y} y2={y} />
            {[0, ...LEVELS].map((level) => {
              const [x] = linearPoint(index, axes.length, level);
              return <g key={level}><line x1={x} x2={x} y1={y - 5} y2={y + 5} /><text textAnchor="middle" x={x} y={y + 22}>{level}</text></g>;
            })}
          </g>;
        })}
        {chartSeries.map((entry, seriesIndex) => {
          const points = values[seriesIndex].map((value, index) => {
            if (value === null) return null;
            return layout ? radialPoint(layout.center, directions[index], layout.radius * value / 100) : linearPoint(index, axes.length, value);
          });
          const complete = points.every((point) => point !== null);
          const segments = knownSegments(points, axes.length >= 3);
          const color = COLORS[seriesIndex % COLORS.length];
          return <g className="performance-radar-series" data-series-key={entry.key} key={entry.key} style={{ '--radar-series-color': color } as CSSProperties}>
            {complete && axes.length >= 3 ? <polygon className="performance-radar-area" points={pointString(points as Point[])} /> : null}
            {segments.filter((segment) => segment.length >= 2).map((segment, index) => <polyline className="performance-radar-line" key={index} points={pointString(complete && axes.length >= 3 ? [...segment, segment[0]] : segment)} strokeDasharray={DASHES[seriesIndex % DASHES.length]} />)}
            {points.map((point, index) => point ? <circle className={`performance-radar-point${chartSeries.length === 1 ? ` is-${scoreTone(values[seriesIndex][index])}` : ''}${selectedKey === axes[index].key ? ' is-selected' : ''}`} cx={point[0]} cy={point[1]} data-axis-key={axes[index].key} key={axes[index].key} r={selectedKey === axes[index].key ? 6 : 4.5}>
              <title>{entry.label} · {axes[index].label} : {valueLabel(values[seriesIndex][index])}</title>
            </circle> : null)}
          </g>;
        })}
      </svg>
      <div className="performance-radar-axis-labels">
        {axes.map((axis, index) => {
          const label = layout?.labels[index];
          const [x, y] = label?.center ?? [78, linearPoint(index, axes.length, 0)[1]];
          const position = {
            left: `${x / width * 100}%`, top: `${y / height * 100}%`,
            ...(layout && label ? { width: `${label.width / width * 100}%`, height: `${layout.labelHeight / height * 100}%` } : {}),
          };
          const singleValue = chartSeries.length === 1 ? values[0][index] : undefined;
          const toneClass = readings[index] ? ' is-reading' : singleValue === undefined ? '' : ` is-${scoreTone(singleValue)}`;
          const content = <><strong>{axis.shortLabel || axis.label}</strong>{singleValue !== undefined ? <span>{readings[index]?.display ?? valueLabel(singleValue, axis.missingLabel)}</span> : null}</>;
          return onSelect ? <button aria-label={`Détailler ${axis.label}`} aria-pressed={selectedKey === axis.key} className={`performance-radar-axis-label${toneClass}${selectedKey === axis.key ? ' is-selected' : ''}`} data-side={label?.side} key={axis.key} onClick={() => onSelect(axis.key)} style={position} title={axis.label} type="button">{content}</button>
            : <div className={`performance-radar-axis-label${toneClass}`} data-side={label?.side} key={axis.key} style={position} title={axis.label}>{content}</div>;
        })}
      </div>
    </div>
    <ul aria-label="Légende du radar" className="performance-radar-series-legend">
      {chartSeries.map((entry, index) => <li key={entry.key}><svg aria-hidden="true" viewBox="0 0 28 12"><line stroke={COLORS[index % COLORS.length]} strokeDasharray={DASHES[index % DASHES.length]} x1="1" x2="27" y1="6" y2="6" /><circle cx="14" cy="6" fill="var(--sp-surface, #fff)" r="3" stroke={COLORS[index % COLORS.length]} /></svg><span>{entry.label}</span></li>)}
      <li className="performance-radar-target-legend"><i aria-hidden="true" />Repère 100 %</li>
    </ul>
    {chartSeries.length === 1 ? <ul aria-label="Couleurs des niveaux de performance" className="performance-radar-thresholds"><li className="is-danger"><i aria-hidden="true" />Moins de 40 %</li><li className="is-warning"><i aria-hidden="true" />40 à 74 %</li><li className="is-success"><i aria-hidden="true" />75 à 100 %</li><li className="is-unknown"><i aria-hidden="true" />Non noté</li></ul> : null}
    {readings.some(Boolean) && <p className="performance-radar-note">Les cumuls DPR sans cible sont affichés dans leur unité et exclus du tracé en pourcentage.</p>}
    {!chartSeries.length ? <p className="performance-radar-note">Sélectionnez au moins une entité à comparer.</p> : missingCount ? <p className="performance-radar-note">{missingCount} valeur{missingCount > 1 ? 's' : ''} non notée{missingCount > 1 ? 's' : ''} : les lacunes ne valent pas 0 %.</p> : null}
    {axes.length < 3 ? <p className="performance-radar-note">{axes.length === 1 ? 'Un critère' : 'Deux critères'} : chaque échelle va de 0 à 100 %. {axes.length === 2 ? 'Le segment relie les deux valeurs d’une même entité.' : ''}</p> : null}
    <details className="performance-radar-values"><summary>Consulter les valeurs du graphique</summary><div className="performance-radar-table-scroll"><table><caption>{title} — valeurs</caption><thead><tr><th scope="col">Indicateur</th>{chartSeries.map((entry) => <th key={entry.key} scope="col">{entry.label}</th>)}</tr></thead><tbody>{axes.map((axis, index) => <tr key={axis.key}><th scope="row">{axis.label}{readings[index] && ' · ' + readings[index].label}</th>{chartSeries.map((entry, seriesIndex) => <td key={entry.key}>{readings[index]?.display ?? valueLabel(values[seriesIndex][index], axis.missingLabel)}</td>)}</tr>)}</tbody></table></div></details>
  </div>;
}
