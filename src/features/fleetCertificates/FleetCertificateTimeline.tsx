import { Download, Layers, Pause, Play } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import type { FleetCertificateVessel } from './fleetCertificateCategoryQueries';
import { getFleetCertificateStatusLabel, type FleetCertificateRecord } from './fleetCertificateQueries';
import type { FleetCertificateVisit } from './fleetCertificateVisits';
import { FleetCertificateTimelineGlyph } from './FleetCertificateTimelineGlyph';
import {
  buildFleetCertificateTimeline,
  fleetCertificateTimelineToday, formatFleetCertificateTimelineDate, timelineMarkerBounds, type FleetCertificateTimelineRow,
} from './fleetCertificateTimelineModel';
import './fleetCertificateTimeline.css';

interface FleetCertificateTimelineProps {
  certificates: readonly FleetCertificateRecord[];
  fleetCertificates?: readonly FleetCertificateRecord[];
  vessels: readonly FleetCertificateVessel[];
  visits?: readonly FleetCertificateVisit[];
  openPrescriptionCounts?: ReadonlyMap<number, number>;
  selectedCategoryCertificateIds?: ReadonlySet<number>;
  selectedCertificateId: number | null;
  selectedVesselName: string;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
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
const chartDanger = 'var(--sp-danger, #b42318)';
const calendarTitle = 'Calendrier des Visites';

function activateWithKeyboard(event: KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  action();
}

function truncateText(value: string, width: number) {
  const maxLength = Math.max(4, Math.floor((width - 16) / 6.7));
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

function TimelineTrack({
  row, graphic, selectedCertificateId, selectedVesselName, onSelectDocument, onSelectVessel, onOpenVessels, graphicId,
  selectedCategoryCertificateIds, openPrescriptionCounts,
}: {
  row: FleetCertificateTimelineRow;
  graphic: ReturnType<typeof buildFleetCertificateTimeline>;
  graphicId: string;
  onOpenVessels: () => void;
} & Pick<FleetCertificateTimelineProps, 'selectedCertificateId' | 'selectedVesselName' | 'onSelectDocument' | 'onSelectVessel'
  | 'selectedCategoryCertificateIds' | 'openPrescriptionCounts'>) {
  const { top, height, markers, name, isSummary } = row;
  const { labelWidth, left, right, todayX, currentDate, months } = graphic;
  const centerY = top + timelineMarkerBounds.halfHeight;
  const active = name !== null && normalizeFleetName(name) === normalizeFleetName(selectedVesselName);
  const first = markers.at(0)?.x;
  const last = markers.at(-1)?.x;
  const todayLabel = `Aujourd’hui · ${formatFleetCertificateTimelineDate(currentDate)}`;
  return <g data-timeline-track onClick={name ? event => { event.stopPropagation(); onSelectVessel(name); } : undefined}>
    <g aria-hidden="true">
      <rect data-track-background x={left} y={top} width={right - left} height={height} rx="4" fill={active ? chartTint : 'var(--sp-canvas, #f3f6f9)'} />
      {months.map(({ x, yearLabel }, index) => <line data-track-line key={index} x1={x} x2={x} y1={top} y2={top + height} stroke={yearLabel ? chartBorderStrong : chartBorder} />)}
      {first != null && last != null ? <rect data-track-period x={first} y={centerY - 4} width={Math.max(3, last - first)} height="8" rx="3" fill="var(--sp-category-marine, #087f83)" fillOpacity=".18" /> : null}
    </g>
    <line data-track-line x1={todayX} x2={todayX} y1={top} y2={top + height} stroke="var(--sp-warning, #b45309)" strokeDasharray="3 2" role="img" aria-label={todayLabel}>
      <title>{todayLabel}</title>
    </line>
    {name ? <g
      className="fcx-timeline-hit"
      tabIndex={0}
      role="button"
      aria-label={name}
      aria-pressed={active}
      onKeyDown={event => activateWithKeyboard(event, () => onSelectVessel(name))}
    >
      <title>{name}</title>
      <rect data-track-label-frame className="fcx-timeline-hit-frame" x="2" y={top + 2} width={labelWidth - 4} height={height - 4} rx="4" fill={active ? chartTint : timelineBackground} stroke={active ? chartPrimary : chartBorder} />
      <text data-track-label x="8" y={centerY + 4} fill={chartText} fontSize="11" fontWeight="650" aria-hidden="true">{truncateText(name, labelWidth)}</text>
    </g> : left > 20 ? <text data-track-label x="8" y={top + 19} fill={chartMuted} fontSize="11" fontWeight="700">{truncateText(selectedVesselName || 'Toute la flotte', left)}</text> : null}
    {isSummary && graphic.expiredMonths.map(({ label, x, y, count, width, height }) => {
      const caption = `${label} · ${count} document${count === 1 ? ' échu' : 's échus'}`;
      return <g
        key={label} className="fcx-timeline-hit" role="button" tabIndex={0}
        aria-label={caption} aria-expanded={false} aria-controls={graphicId}
        onClick={event => { event.stopPropagation(); onOpenVessels(); }}
        onKeyDown={event => activateWithKeyboard(event, onOpenVessels)}
        transform={`translate(${x} ${y})`}
        data-expired-month={count}
      >
        <title>{caption}</title>
        <rect className="fcx-timeline-hit-frame" x={-width / 2} width={width} height={height} rx="7"
          fill="var(--sp-surface, #fff)" stroke={`color-mix(in srgb, ${chartDanger} 28%, var(--sp-surface, #fff))`} />
        <svg data-expired-flag aria-hidden="true" x={-width / 2 + 6} y={height / 2 - 7} width="12" height="14" viewBox="0 0 24 24">
          <path d="M4 22V3M4 4c6-6 10 5 16 0v11c-6 5-10-6-16 0Z" fill={chartDanger} stroke={chartDanger} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <text aria-hidden="true" x="8" y={height / 2} dy=".35em" textAnchor="middle" fill={chartDanger} fontSize="13" fontWeight="700">{count}</text>
      </g>;
    })}
    {isSummary && graphic.expiredTotal === 0 ? <text data-expired-summary-empty x={(left + right) / 2} y={top + height / 2 + 4}
      textAnchor="middle" fill={chartMuted} fontSize={graphic.width < 260 ? 10 : 11}>Aucun document échu sur la période</text> : null}
    {markers.map(({ key, certificate, time, x, y, title, kind, status, visitTime }) => {
      const imoRef = kind === 'extinction-fixe' ? 'OMI FES009' : kind === 'radeau' ? 'OMI LSS003' : '';
      const deadline = status === 'renew_due' || status === 'expired' ? status : undefined;
      const prescriptions = openPrescriptionCounts?.get(certificate.id) ?? 0;
      const caption = [
        title, certificate.vesselName, certificate.categoryLabel, `Échéance le ${formatFleetCertificateTimelineDate(time)}`,
        status === 'expired' ? 'Échu' : getFleetCertificateStatusLabel(status),
        visitTime !== null && `Visite planifiée le ${formatFleetCertificateTimelineDate(visitTime)}`,
        prescriptions > 0 && `${prescriptions} ${prescriptions === 1 ? 'prescription non soldée' : 'prescriptions non soldées'}`,
        imoRef,
      ].filter(Boolean).join(' · ');
      const selected = selectedCertificateId !== null
        ? certificate.id === selectedCertificateId : Boolean(selectedCategoryCertificateIds?.has(certificate.id));
      const action = () => onSelectDocument(certificate);
      return <g
        key={key}
        className="fcx-timeline-hit"
        tabIndex={0}
        role="button"
        aria-label={caption}
        aria-pressed={selected}
        onClick={event => { event.stopPropagation(); action(); }}
        onKeyDown={event => activateWithKeyboard(event, action)}
        transform={`translate(${x} ${y})`}
        data-icon={kind}
        data-deadline={deadline}
      >
        <title>{caption}</title>
        <FleetCertificateTimelineGlyph kind={kind} selected={selected} deadline={deadline}
          planned={visitTime !== null} hasPrescription={prescriptions > 0} />
      </g>;
    })}
  </g>;
}

export function FleetCertificateTimeline({
  certificates, fleetCertificates = certificates, vessels, selectedCertificateId, selectedVesselName,
  visits, openPrescriptionCounts, selectedCategoryCertificateIds,
  expanded, onExpandedChange, onSelectDocument, onSelectVessel, today = fleetCertificateTimelineToday(),
}: FleetCertificateTimelineProps) {
  const titleId = useId();
  const graphicId = useId();
  const canvas = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const layoutToggle = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(640);
  const [exporting, setExporting] = useState(false);
  const [paused, setPaused] = useState(false);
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
  const graphic = useMemo(() => buildFleetCertificateTimeline({ certificates, fleetCertificates, vessels, visits, today, width, expanded, selectedVesselName }),
    [certificates, fleetCertificates, vessels, visits, today, width, expanded, selectedVesselName]);
  useLayoutEffect(() => {
    const viewport = canvas.current;
    if (!viewport) return;
    const marker = viewport.querySelector('[data-icon][aria-pressed="true"]');
    if (!marker) {
      viewport.scrollTop = 0;
      return;
    }
    const bounds = viewport.getBoundingClientRect();
    const rect = marker.getBoundingClientRect();
    if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
      viewport.scrollTop += (rect.top + rect.bottom - bounds.top - bounds.bottom) / 2;
    }
  }, [selectedCertificateId, selectedCategoryCertificateIds, selectedVesselName, expanded, width]);
  const range = `${graphic.year}–${graphic.year + 1}`;
  const summaryLabel = 'Documents échus par mois';
  const hasDeadlines = graphic.rows.some(row => row.markers.length > 0);
  const hasAlerts = graphic.rows.some(row => row.markers.some(({ status, visitTime }) =>
    visitTime !== null || status === 'renew_due' || status === 'expired'));
  const pauseLabel = paused ? 'Animer les halos' : 'Suspendre les halos';
  const needsHorizontalScroll = graphic.width > width;
  const expandableLabel = 'Afficher les échéances par navire';

  async function exportPng() {
    const element = svg.current;
    if (!element || exporting) return;
    setExporting(true);
    setError('');
    try {
      const snapshot = element.cloneNode(true) as SVGSVGElement;
      const styles = getComputedStyle(element);
      for (let index = 0; index < styles.length; index += 1) {
        const token = styles.item(index);
        if (token.startsWith('--sp-')) snapshot.style.setProperty(token, styles.getPropertyValue(token));
      }
      const { exportFleetCertificateTimelinePng } = await import('./fleetCertificateTimelineImage');
      const subtitle = [selectedVesselName || 'Toute la flotte', graphic.isSummary ? summaryLabel : '', range].filter(Boolean).join(' · ');
      await exportFleetCertificateTimelinePng(snapshot, calendarTitle, subtitle, `seapilot-calendrier-visites-${today}.png`, graphic.rows);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'L’export du calendrier a échoué.');
    } finally {
      setExporting(false);
    }
  }

  const toggle = () => onExpandedChange(!expanded);
  function openVessels() {
    onExpandedChange(true);
    layoutToggle.current?.focus({ preventScroll: true });
  }
  return <section className="fcx-timeline sp-panel" aria-labelledby={titleId} data-expanded={expanded} data-summary={graphic.isSummary}>
    <header className="fcx-timeline-header">
      <div className="fcx-timeline-heading">
        <h2 id={titleId}>{calendarTitle}</h2>
        <span>{range}{graphic.isSummary ? ` · ${summaryLabel}` : selectedVesselName ? ` · ${selectedVesselName}` : ''}</span>
      </div>
      <div className="fcx-timeline-actions">
        {hasAlerts && <button className="sp-button sp-button--secondary fcx-timeline-motion" type="button"
          title={pauseLabel} aria-label={pauseLabel} onClick={() => setPaused(!paused)}>
          {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
        </button>}
        <button ref={layoutToggle} type="button" className="sp-button sp-button--secondary" onClick={toggle} aria-expanded={expanded} aria-controls={graphicId}>
          <Layers size={15} aria-hidden="true" /> {expanded ? 'Réduire' : selectedVesselName ? 'Déployer' : 'Par navire'}
        </button>
        <button type="button" className="sp-button sp-button--secondary" disabled={(!graphic.isSummary && !hasDeadlines) || exporting} onClick={() => void exportPng()}>
          <Download size={15} aria-hidden="true" /> {exporting ? 'Export en cours…' : 'Exporter PNG'}
        </button>
      </div>
    </header>
    <div className="fcx-timeline-canvas" ref={canvas}
      role={needsHorizontalScroll ? 'region' : undefined}
      aria-label={needsHorizontalScroll ? 'Défilement du calendrier' : undefined}
      tabIndex={needsHorizontalScroll ? 0 : undefined}>
      <svg
        ref={svg} id={graphicId} xmlns="http://www.w3.org/2000/svg" width={graphic.width} height={graphic.height}
        className="fcx-timeline-graphic" viewBox={`0 0 ${graphic.width} ${graphic.height}`}
        data-halos-paused={paused}
        style={needsHorizontalScroll ? { width: graphic.width } : undefined}
        data-axis-left={graphic.left}
        data-axis-right={graphic.right}
        data-axis-start={Date.UTC(graphic.year, 0, 1)}
        data-axis-end={Date.UTC(graphic.year + 2, 0, 1)}
        data-expired-summary={graphic.isSummary ? 'true' : undefined}
        role="group" aria-label={`Échéances de ${graphic.year} à ${graphic.year + 1}`}
        fontFamily="var(--sp-font, sans-serif)"
        onClick={graphic.isSummary ? openVessels : toggle}
      >
        {graphic.isSummary ? <g
          className="fcx-timeline-hit" role="button" tabIndex={0}
          aria-label={expandableLabel} aria-expanded={false} aria-controls={graphicId}
          onKeyDown={event => activateWithKeyboard(event, openVessels)}
        >
          <rect data-timeline-background width={graphic.width} height={graphic.height} fill={timelineBackground} />
        </g> : <rect data-timeline-background width={graphic.width} height={graphic.height} fill={timelineBackground} aria-hidden="true" />}
        {graphic.months.map(({ x, yearLabel, labelX, monthLabel }, index) => <g key={index} aria-hidden="true">
          {yearLabel ? <text data-axis-label x={x} y="11" fill={chartText} fontSize="11" fontWeight="700">{yearLabel}</text> : null}
          {monthLabel ? <text data-axis-label x={labelX} y="22" textAnchor={graphic.isSummary ? 'middle' : 'start'} fill={chartMuted} fontSize="9">{monthLabel}</text> : null}
        </g>)}
        {graphic.rows.map(row => <TimelineTrack
          key={row.name ?? 'summary'} row={row} graphic={graphic} graphicId={graphicId}
          selectedCertificateId={selectedCertificateId} selectedVesselName={selectedVesselName}
          selectedCategoryCertificateIds={selectedCategoryCertificateIds} openPrescriptionCounts={openPrescriptionCounts}
          onSelectDocument={onSelectDocument} onSelectVessel={onSelectVessel} onOpenVessels={openVessels}
        />)}
      </svg>
    </div>
    {!graphic.isSummary && !hasDeadlines ? <p className="fcx-timeline-message">Aucune échéance datée sur la période pour ce périmètre.</p> : null}
    {error ? <p className="fcx-timeline-message fcx-timeline-error" role="alert">{error}</p> : null}
  </section>;
}
