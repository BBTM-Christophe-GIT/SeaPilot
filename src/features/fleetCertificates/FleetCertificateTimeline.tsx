import { Download, Layers } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import type { FleetCertificateVessel } from './fleetCertificateCategoryQueries';
import type { FleetCertificateRecord } from './fleetCertificateQueries';
import { FleetCertificateTimelineGlyph } from './FleetCertificateTimelineGlyph';
import {
  buildFleetCertificateTimeline, fleetCertificateTimelineToday, formatFleetCertificateTimelineDate,
  getFleetCertificateTimelineKind, type FleetCertificateTimelineRow,
} from './fleetCertificateTimelineModel';
import './fleetCertificateTimeline.css';

interface FleetCertificateTimelineProps {
  certificates: readonly FleetCertificateRecord[];
  fleetCertificates?: readonly FleetCertificateRecord[];
  vessels: readonly FleetCertificateVessel[];
  selectedCertificateId: number | null;
  selectedVesselName: string;
  onSelectDocument: (certificate: FleetCertificateRecord) => void;
  onSelectVessel: (vesselName: string) => void;
  today?: string;
}

const timelineBackground = 'var(--sp-surface-subtle, #fbfcfe)';
const chartBorder = 'var(--sp-border, #d8e0ea)';
const chartBorderStrong = 'var(--sp-border-strong, #c7d2df)';
const chartTint = 'var(--sp-primary-soft, #eaf3fc)';
const chartText = 'var(--sp-heading, #111827)';
const chartMuted = 'var(--sp-muted, #536276)';
const chartPrimary = 'var(--sp-primary, #0c5598)';

function activateWithKeyboard(event: KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  action();
}

function truncateText(value: string, width: number) {
  const maxLength = Math.max(4, Math.floor((width - 13) / 5.8));
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function TimelineTrack({
  row, graphic, selectedCertificateId, selectedVesselName, onSelectDocument, onSelectVessel,
}: {
  row: FleetCertificateTimelineRow;
  graphic: ReturnType<typeof buildFleetCertificateTimeline>;
} & Pick<FleetCertificateTimelineProps, 'selectedCertificateId' | 'selectedVesselName' | 'onSelectDocument' | 'onSelectVessel'>) {
  const { top, height, markers, name } = row;
  const { left, right, todayX, currentDate, months } = graphic;
  const active = name !== null && normalizeFleetName(name) === normalizeFleetName(selectedVesselName);
  const first = markers.at(0)?.x;
  const last = markers.at(-1)?.x;
  return <g>
    <g aria-hidden="true">
      <rect x={left} y={top} width={right - left} height={height} rx="4" fill={active ? chartTint : 'var(--sp-canvas, #f3f6f9)'} />
      {months.map(({ x, yearLabel }, index) => <line key={index} x1={x} x2={x} y1={top} y2={top + height} stroke={yearLabel ? chartBorderStrong : chartBorder} />)}
      {first != null && last != null ? <rect x={first} y={top + 10} width={Math.max(3, last - first)} height="8" rx="3" fill="var(--sp-category-marine, #087f83)" fillOpacity=".18" /> : null}
    </g>
    <line x1={todayX} x2={todayX} y1={top} y2={top + height} stroke="var(--sp-warning, #b45309)" strokeDasharray="3 2" role="img" aria-label={`Aujourd’hui · ${formatFleetCertificateTimelineDate(currentDate)}`}>
      <title>Aujourd’hui · {formatFleetCertificateTimelineDate(currentDate)}</title>
    </line>
    {name ? <g
      className="fcx-timeline-hit"
      tabIndex={0}
      role="button"
      aria-label={name}
      aria-pressed={active}
      onClick={event => { event.stopPropagation(); onSelectVessel(name); }}
      onKeyDown={event => activateWithKeyboard(event, () => onSelectVessel(name))}
    >
      <title>{name}</title>
      <rect className="fcx-timeline-hit-frame" x="2" y={top + 2} width={left - 9} height={height - 4} rx="4" fill={active ? chartTint : timelineBackground} stroke={active ? chartPrimary : chartBorder} />
      <text x="8" y={top + 19} fill={chartText} fontSize="11" fontWeight="650" aria-hidden="true">{truncateText(name, left)}</text>
    </g> : left > 20 ? <text x="8" y={top + 19} fill={chartMuted} fontSize="11" fontWeight="700">{truncateText(selectedVesselName || 'Toute la flotte', left)}</text> : null}
    {markers.map(({ certificate, time, x, y }) => {
      const kind = getFleetCertificateTimelineKind(`${certificate.categoryLabel} ${certificate.categoryKey}`, certificate.documentTitle || certificate.title);
      const imoRef = kind === 'extinction-fixe' ? 'OMI FES009' : kind === 'radeau' ? 'OMI LSS003' : '';
      const caption = [certificate.documentTitle || certificate.title, certificate.vesselName, certificate.categoryLabel, formatFleetCertificateTimelineDate(time), imoRef].filter(Boolean).join(' · ');
      const selected = certificate.id === selectedCertificateId;
      return <g
        key={certificate.id}
        className="fcx-timeline-hit"
        tabIndex={0}
        role="button"
        aria-label={caption}
        aria-pressed={selected}
        onClick={event => { event.stopPropagation(); onSelectDocument(certificate); }}
        onKeyDown={event => activateWithKeyboard(event, () => onSelectDocument(certificate))}
        transform={`translate(${x} ${y})`}
        data-icon={kind}
      >
        <title>{caption}</title>
        <rect className="fcx-timeline-hit-frame" x="-10" y="-10" width="20" height="20" rx="4" fill={selected ? chartTint : 'var(--sp-surface, #fff)'} stroke={selected ? chartPrimary : chartBorderStrong} />
        <svg x="-8" y="-8" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <FleetCertificateTimelineGlyph kind={kind} />
        </svg>
      </g>;
    })}
  </g>;
}

export function FleetCertificateTimeline({
  certificates, fleetCertificates = certificates, vessels, selectedCertificateId, selectedVesselName,
  onSelectDocument, onSelectVessel, today = fleetCertificateTimelineToday(),
}: FleetCertificateTimelineProps) {
  const titleId = useId();
  const graphicId = useId();
  const canvas = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(640);
  const [expanded, setExpanded] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    function measure() {
      const available = element?.clientWidth;
      if (available) setWidth(Math.max(200, Math.floor(available) - 6));
    }
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const graphic = useMemo(() => buildFleetCertificateTimeline({ certificates, fleetCertificates, vessels, today, width, expanded }),
    [certificates, fleetCertificates, vessels, today, width, expanded]);
  const range = `${graphic.year}–${graphic.year + 1}`;
  const hasDeadlines = graphic.rows.some(row => row.markers.length > 0);

  async function exportPng() {
    const element = svg.current;
    if (!element || exporting) return;
    setExporting(true);
    setError('');
    try {
      const { exportFleetCertificateTimelinePng } = await import('./fleetCertificateTimelineImage');
      await exportFleetCertificateTimelinePng(element, 'Frise des échéances', `${selectedVesselName || 'Toute la flotte'} · ${range}`, `seapilot-frise-echeances-${today}.png`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'L’export de la frise a échoué.');
    } finally {
      setExporting(false);
    }
  }

  const toggle = () => setExpanded(current => !current);
  return <section className="fcx-timeline sp-panel" aria-labelledby={titleId} data-expanded={expanded}>
    <header className="fcx-timeline-header">
      <div className="fcx-timeline-heading">
        <h2 id={titleId}>Frise des échéances</h2>
        <span>{range}{selectedVesselName ? ` · ${selectedVesselName}` : ''}</span>
      </div>
      <div className="fcx-timeline-actions">
        <button type="button" className="sp-button sp-button--secondary" onClick={toggle} aria-expanded={expanded} aria-controls={graphicId}>
          <Layers size={15} aria-hidden="true" /> {expanded ? 'Réduire' : 'Par navire'}
        </button>
        <button type="button" className="sp-button sp-button--secondary" disabled={!hasDeadlines || exporting} onClick={() => void exportPng()}>
          <Download size={15} aria-hidden="true" /> {exporting ? 'Export en cours…' : 'Exporter PNG'}
        </button>
      </div>
    </header>
    <div className="fcx-timeline-canvas" ref={canvas}>
      <svg
        ref={svg} id={graphicId} xmlns="http://www.w3.org/2000/svg" width={width} height={graphic.height}
        className="fcx-timeline-graphic" viewBox={`0 0 ${width} ${graphic.height}`}
        role="group" aria-label={`Échéances de ${graphic.year} à ${graphic.year + 1}`}
        fontFamily="var(--sp-font, sans-serif)"
        onClick={toggle}
      >
        <rect width={width} height={graphic.height} fill={timelineBackground} aria-hidden="true" />
        {graphic.months.map(({ x, yearLabel, quarterLabel }, index) => <g key={index} aria-hidden="true">
          {yearLabel ? <text x={x} y="11" fill={chartText} fontSize="11" fontWeight="700">{yearLabel}</text> : null}
          {quarterLabel ? <text x={x} y="22" fill={chartMuted} fontSize="9">{quarterLabel}</text> : null}
        </g>)}
        {graphic.rows.map(row => <TimelineTrack
          key={row.name ?? 'summary'} row={row} graphic={graphic}
          selectedCertificateId={selectedCertificateId} selectedVesselName={selectedVesselName}
          onSelectDocument={onSelectDocument} onSelectVessel={onSelectVessel}
        />)}
      </svg>
    </div>
    {!graphic.rows[0].markers.length ? <p className="fcx-timeline-message">Aucune échéance datée sur la période pour ce périmètre.</p> : null}
    {error ? <p className="fcx-timeline-message fcx-timeline-error" role="alert">{error}</p> : null}
  </section>;
}
