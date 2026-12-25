import { formatPlanningCrewBalance, type PlanningCrewBalanceDays } from './planningCrewBalance';
import { PlanningTrainingCells, type TrainingSelection } from './PlanningTrainingCells';
import { PlanningOfficeHolidayCells } from './PlanningOfficeHolidayCells';
import { planningTrainingLayout } from './planningTrainingLayout';
import { AlertTriangle, CalendarCheck2, CalendarOff, ChevronDown, ChevronRight, FileText, FileWarning, Flag, Plus, Trash2, UserRoundPlus } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import billedIcon from './assets/icone_a_facturer.svg';
import plannedIcon from './assets/icone_a_planifier.svg';
import validIcon from './assets/icone_valide.svg';
import { addPlanningDays, daysBetween, formatPlanningDate, todayPlanningDate } from './planningDates';
import {
  dateGridPlacement,
  planningExpiredDocumentsForDate,
  planningStatusDisplayLabel,
  planningStatusTone,
  normalizePlanningStatus,
  isSedentaryPlanningFunction,
  projectStatusTone,
  type PlanningCrewEvent,
  type PlanningTimelineDay,
} from './planningModel';
import type { PlanningHrDocumentRecord, PlanningProjectRecord } from './planningQueries';
import { planningVesselVisitDateRange, planningVisitTypeLabel, type PlanningVesselVisit } from './planningVisitQueries';
import { PLANNING_AUDIT_LABELS, planningAuditKey, type PlanningAudit } from './planningAudits';
import type { PlanningCertificateVisit } from './planningCertificateVisits';
import { planningAbsenceTypeLabel, planningAbsenceUsesPluralLabel, type PlanningAbsenceRecord } from './planningP12';
import {
  planningGridCellKey,
  planningGridCellsShareSegment,
  planningGridDefaultStatus,
  normalizePlanningGridStatus,
  type PlanningGridCell,
} from './planningGrid';
import {
  planningConfirmationLabel,
  planningFleetEventTypeLabel,
  type PlanningCrewLane,
  type PlanningFleetLane,
} from './planningViews';
import { planningStaffingBoardKey } from './planningStaffingQueries';
import { planningEventFunctionOnDate, planningShortFunctionLabel, planningTemporaryFunctionSegments } from './planningFunctions';
import { samePlanningLaneSelection, shallowPlanningEqual, withStablePlanningHandlers } from './planningRendering';
import { usePlanningRowViewport } from './usePlanningRowViewport';
import { planningCrewContextsByDate, planningTimelineDateLabels, planningTimelineDocumentsByPerson } from './planningTimelineData';
import {
  isPlanningOutOfProject,
  PLANNING_OUT_OF_PROJECT_CODE,
  planningOutOfProjectName,
} from './planningOutOfProject';
import './planningContractDepartures.css';

const FleetRow = withStablePlanningHandlers(PlanningFleetTimelineRowContent);
export const PlanningFleetBoardTimelineRow = withStablePlanningHandlers(PlanningFleetBoardTimelineRowContent);
const CrewRow = withStablePlanningHandlers(PlanningCrewTimelineRowContent, (previous, next) => {
  if (!shallowPlanningEqual(previous.lane, next.lane)) return false;
  if (!samePlanningLaneSelection(previous.selectedGridCells, next.selectedGridCells, next.lane.key)) return false;
  const selectionInLane = (id: string | null, lane: PlanningCrewLane) => id && (
    lane.events.some((event) => event.id === id) || id.startsWith(`empty-${lane.key}-`)
  ) ? id : null;
  if (selectionInLane(previous.selectedId, previous.lane) !== selectionInLane(next.selectedId, next.lane)) return false;
  return shallowPlanningEqual(
    { ...previous, lane: null, selectedGridCells: null, selectedId: null },
    { ...next, lane: null, selectedGridCells: null, selectedId: null },
  );
});

type RowViewport = ReturnType<typeof usePlanningRowViewport>;

export function PlanningFleetTimelineRow(props: Omit<Parameters<typeof PlanningFleetTimelineRowContent>[0], 'viewport'>) {
  const viewport = usePlanningRowViewport(props.dayWidth);
  return <FleetRow {...props} dayWidth={viewport.width} viewport={viewport} />;
}

export function PlanningCrewTimelineRow(props: Omit<Parameters<typeof PlanningCrewTimelineRowContent>[0], 'viewport'>) {
  const viewport = usePlanningRowViewport(props.dayWidth);
  return <CrewRow {...props} dayWidth={viewport.width} viewport={viewport} />;
}

interface TimelineBaseProps {
  days: PlanningTimelineDay[];
  editable: boolean;
  pendingId: string | null;
}

const EMPTY_SELECTED_GRID_CELLS: ReadonlyMap<string, PlanningGridCell> = new Map();
const EMPTY_CUT_GRID_CELL_KEYS: ReadonlySet<string> = new Set();
const EMPTY_CONFLICT_DATES: ReadonlySet<string> = new Set();
const EMPTY_ABSENCES: PlanningAbsenceRecord[] = [];
const EMPTY_HR_DOCUMENTS: PlanningHrDocumentRecord[] = [];
const EMPTY_STAFFING_ALERT_KEYS: ReadonlySet<string> = new Set();
const EMPTY_AUDITS: readonly PlanningAudit[] = [];

function expiredDocumentsLabel(documents: readonly PlanningHrDocumentRecord[]): string {
  const prefix = documents.length > 1 ? `${documents.length} documents échus` : 'Document échu';
  return `${prefix} : ${documents.map((document) => (
    `${document.title}${document.expiresOn ? ` depuis le ${formatPlanningDate(document.expiresOn)}` : ''}`
  )).join(' ; ')}`;
}

function projectStatusIcon(project: PlanningProjectRecord): string {
  const tone = projectStatusTone(project.status);
  return tone === 'valid' ? validIcon : tone === 'billed' ? billedIcon : plannedIcon;
}

function cellClass(day: PlanningTimelineDay, options: { create: boolean; dragOver: boolean; drop: boolean }, today: string): string {
  return `planning-day-cell${day.isWeekend ? ' is-weekend' : ''}${day.date === today ? ' is-today' : ''}${options.drop ? ' is-drop-target' : ''}${options.create ? ' is-quick-create' : ''}${options.dragOver ? ' is-drag-over' : ''}`;
}

type ProjectTimelineItem = Pick<PlanningProjectRecord, 'id' | 'startsOn' | 'endsOn'>;

const captionAngle = 25;
const captionSine = Math.sin(captionAngle * Math.PI / 180);
const captionCosine = Math.cos(captionAngle * Math.PI / 180);
const captionInset = 6;

function splitProjectTitle(title: string) {
  const match = /^(P\d+)(?=\s|[·•:–—-]|$)[\s·•:–—-]*(.*)$/iu.exec(title.trim());
  return { code: match?.[1] ?? '', name: match ? match[2] : title.trim() };
}

interface ProjectCaption {
  left: number;
  width: number;
  height: number;
  shift: number;
}

function projectCaption(width: number, height: number, start: number, dayWidth: number, timelineWidth: number): ProjectCaption {
  const barLeft = (start - 1) * dayWidth;
  const left = Math.max(captionInset, Math.min(barLeft + captionInset, timelineWidth - width * captionCosine - captionInset));
  return { left, width, height, shift: left - barLeft };
}

function captionsOverlap(left: ProjectCaption, right: ProjectCaption): boolean {
  const [first, second] = left.left <= right.left ? [left, right] : [right, left];
  const separation = second.left - first.left;
  // Check the two axes of the rotated labels, not their axis-aligned bounding boxes.
  return separation * captionCosine < first.width + 2 && separation * captionSine < second.height + 2;
}

export function buildPlanningProjectStack(
  projects: ProjectTimelineItem[],
  days: PlanningTimelineDay[],
  captions?: ReadonlyMap<number, ProjectCaption>,
): { count: number; stackById: Map<number, number> } {
  const visibleProjects = projects
    .flatMap((project) => {
      const placement = dateGridPlacement(project.startsOn, project.endsOn, days);
      return placement ? [{ id: project.id, start: placement.start, end: placement.start + placement.span - 1 }] : [];
    })
    .sort((left, right) => left.start - right.start || left.end - right.end || left.id - right.id);
  const stackById = new Map<number, number>();
  const stacks: { end: number; captions: ProjectCaption[] }[] = [];
  for (const project of visibleProjects) {
    const caption = captions?.get(project.id);
    const reusableStack = stacks.findIndex((item) => item.end < project.start
      && (!caption || !item.captions.some((previous) => captionsOverlap(previous, caption))));
    const stack = reusableStack === -1 ? stacks.length : reusableStack;
    if (!stacks[stack]) stacks.push({ end: project.end, captions: [] });
    stacks[stack].end = project.end;
    if (caption) stacks[stack].captions.push(caption);
    stackById.set(project.id, stack);
  }

  return { count: stacks.length, stackById };
}

function buildPlanningVisitStack(
  items: Array<{ key: string; startsOn: string; endsOn: string }>,
  days: PlanningTimelineDay[],
): { count: number; stackByKey: Map<string, number> } {
  const visibleItems = items
    .flatMap((item) => {
      const placement = dateGridPlacement(item.startsOn, item.endsOn, days);
      return placement ? [{ key: item.key, start: placement.start, end: placement.start + placement.span - 1 }] : [];
    })
    .sort((left, right) => left.start - right.start || left.end - right.end || left.key.localeCompare(right.key));
  const stackEnds: number[] = [];
  const stackByKey = new Map<string, number>();

  visibleItems.forEach((item) => {
    const reusableStack = stackEnds.findIndex((end) => end < item.start);
    const stack = reusableStack === -1 ? stackEnds.length : reusableStack;
    stackEnds[stack] = item.end;
    stackByKey.set(item.key, stack);
  });

  return { count: stackEnds.length, stackByKey };
}

function PlanningFleetTimelineRowContent({
  viewport: { rowRef, visible },
  projectsOnly = false,
  referenceDate,
  lane,
  days,
  editable,
  pendingId,
  dayWidth,
  expanded,
  crewCount,
  hasBoards,
  touchDropTarget,
  onAssignPerson,
  onOpenCell,
  onMove,
  onOpen,
  onOpenContextMenu = () => {},
  onResize,
  onAddBoard,
  onOpenVessel,
  visits,
  certificateVisits = [],
  onOpenCertificateVisit,
  audits = EMPTY_AUDITS,
  onOpenAudit,
  onCreateVisit,
  onOpenVisit,
  onMoveVisit,
  onResizeVisit,
  selectedId,
  onSelect,
  onToggle,
}: TimelineBaseProps & {
  viewport: RowViewport;
  projectsOnly?: boolean;
  referenceDate?: string;
  lane: PlanningFleetLane;
  dayWidth: number;
  expanded: boolean;
  crewCount: number;
  hasBoards: boolean;
  touchDropTarget: { vesselId: number; watchGroup: string } | null;
  onAssignPerson: (personId: number, lane: PlanningFleetLane, watchGroup: string) => void;
  onOpenCell: (lane: PlanningFleetLane, date: string) => void;
  onMove: (projectId: number, sourceVesselId: number | null, lane: PlanningFleetLane, date: string) => void;
  onOpen: (project: PlanningProjectRecord) => void;
  onOpenContextMenu?: (project: PlanningProjectRecord, position: { x: number; y: number }) => void;
  onResize: (project: PlanningProjectRecord, edge: 'start' | 'end', delta: number) => void;
  onAddBoard: (lane: PlanningFleetLane) => void;
  onOpenVessel: (lane: PlanningFleetLane) => void;
  visits: PlanningVesselVisit[];
  certificateVisits?: readonly PlanningCertificateVisit[];
  onOpenCertificateVisit?: (visit: PlanningCertificateVisit, day: string) => void;
  audits?: readonly PlanningAudit[];
  onOpenAudit?: (audit: PlanningAudit) => void;
  onCreateVisit: (lane: PlanningFleetLane) => void;
  onOpenVisit: (visit: PlanningVesselVisit, day: string) => void;
  onMoveVisit: (visitId: number, lane: PlanningFleetLane, startsOn: string) => void;
  onResizeVisit: (visit: PlanningVesselVisit, edge: 'start' | 'end', delta: number) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggle: () => void;
}) {
  const [resizePreview, setResizePreview] = useState<{ id: number; startsOn: string; endsOn: string } | null>(null);
  const today = todayPlanningDate();
  const dateLabels = planningTimelineDateLabels(days);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [personDropOver, setPersonDropOver] = useState(false);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [movePreview, setMovePreview] = useState<{ startsOn: string; endsOn: string; outOfProject: boolean } | null>(null);
  const [visitResizePreview, setVisitResizePreview] = useState<{ id: number; startsOn: string; endsOn: string } | null>(null);
  const [draggingVisitId, setDraggingVisitId] = useState<number | null>(null);
  const [visitMovePreview, setVisitMovePreview] = useState<{ startsOn: string; endsOn: string } | null>(null);
  const suppressClickRef = useRef(false);
  const [projectCaptions, setProjectCaptions] = useState<ReadonlyMap<number, ProjectCaption>>(() => new Map());
  const watchGroup = 'Bordée 1';
  const canDropPerson = !projectsOnly && editable && !hasBoards && lane.vesselId !== null;
  const touchPersonOver = canDropPerson && touchDropTarget?.vesselId === lane.vesselId && touchDropTarget.watchGroup === watchGroup;
  const projectItems = useMemo(() => lane.projects.map((project) => {
    if (resizePreview?.id === project.id) return { ...project, ...resizePreview };
    return project.endsOn ? project : { ...project, endsOn: project.startsOn };
  }), [lane.projects, resizePreview]);
  const hasExpandedNames = projectCaptions.size > 0;
  const projectStack = useMemo(() => buildPlanningProjectStack(projectItems, days, projectCaptions), [projectItems, days, projectCaptions]);

  useLayoutEffect(() => {
    if (!visible || !projectItems.length) return;
    const row = rowRef.current;
    const calendar = row?.closest('.planning-calendar-scroll');
    if (!row) return;
    const label = row.querySelector<HTMLElement>('.planning-row-label');
    const bars = row.querySelectorAll<HTMLElement>('.planning-project-bar');
    const measure = () => {
      let viewportWidth = days.length * dayWidth;
      let endInset = 0;
      if (calendar instanceof HTMLElement && calendar.clientWidth > 0) {
        viewportWidth = Math.max(dayWidth, calendar.clientWidth - (label?.offsetWidth ?? 0));
        const calendarStyle = getComputedStyle(calendar);
        const borderWidth = Number.parseFloat(calendarStyle.borderLeftWidth) + Number.parseFloat(calendarStyle.borderRightWidth);
        endInset = Math.max(0, Math.ceil(calendar.offsetWidth - calendar.clientWidth - (borderWidth || 0)));
      }
      const timelineWidth = Math.max(dayWidth, days.length * dayWidth - endInset);
      const maxWidth = Math.max(0, Math.min(252, viewportWidth - 2 * captionInset, timelineWidth - 2 * captionInset));
      const captions = new Map<number, ProjectCaption>();
      for (const bar of bars) {
        const visibleTitle = bar.querySelector<HTMLElement>('.planning-project-title:not(.planning-project-title-measure)');
        const title = bar.querySelector<HTMLElement>('.planning-project-title-measure');
        const name = bar.querySelector<HTMLElement>('.planning-mission-caption-measure');
        if (!title || !name || !visibleTitle?.clientWidth || title.offsetWidth <= visibleTitle.clientWidth || !maxWidth) continue;
        const width = Math.min(name.offsetWidth, maxWidth);
        if (width <= 0) continue;
        captions.set(Number(bar.dataset.projectId), projectCaption(width, name.offsetHeight, Number(bar.dataset.projectStart), dayWidth, timelineWidth));
      }
      setProjectCaptions((previous) => {
        const same = previous.size === captions.size && [...captions].every(([id, caption]) => {
          const old = previous.get(id);
          return old?.left === caption.left && old.width === caption.width && old.height === caption.height && old.shift === caption.shift;
        });
        return same ? previous : captions;
      });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    if (calendar) observer.observe(calendar);
    if (label) observer.observe(label, { box: 'border-box' });
    bars.forEach((bar) => observer.observe(bar));
    row.querySelectorAll('.planning-project-title-measure, .planning-mission-caption-measure')
      .forEach((element) => observer.observe(element, { box: 'border-box' }));
    return () => observer.disconnect();
  }, [dayWidth, days, projectItems, rowRef, visible]);
  function visitDay(event: React.MouseEvent<HTMLButtonElement>, placement: { start: number; span: number }) {
    const first = placement.start - 1;
    if (placement.span === 1 || event.detail === 0) return days[first].date;
    // The clipped bar has equal inline margins. Its centre matches the visible grid segment.
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const gridLeft = left + (width - placement.span * dayWidth) / 2;
    const offset = Math.floor((event.clientX - gridLeft) / dayWidth);
    return days[first + Math.max(0, Math.min(placement.span - 1, offset))].date;
  }

  const visitTimelineItems = visits.flatMap((visit) => {
    if (visit.visitType === 'technical_stop') {
      const range = planningVesselVisitDateRange(visit);
      if (!range) return [];
      const preview = visitResizePreview?.id === visit.id ? visitResizePreview : null;
      return [{
        key: `${visit.id}-range`,
        visit,
        startsOn: preview?.startsOn || range.startsOn,
        endsOn: preview?.endsOn || range.endsOn,
      }];
    }
    return visit.occurrences.map((occurrence) => ({
      key: `${visit.id}-${occurrence.id}`,
      visit,
      startsOn: occurrence.scheduledOn,
      endsOn: occurrence.scheduledOn,
    }));
  });
  const auditTimelineItems = projectsOnly ? [] : audits.map((audit) => ({
    key: planningAuditKey(audit), audit, startsOn: audit.plannedOn, endsOn: audit.plannedOn,
  }));
  const certificateTimelineItems = projectsOnly ? [] : certificateVisits;
  const visitStack = buildPlanningVisitStack([...visitTimelineItems, ...auditTimelineItems, ...certificateTimelineItems], days);
  const maxVisitStack = visitStack.count;
  const additionalProjectStacks = Math.max(0, projectStack.count - 1);
  const moveProjectStack = movePreview && draggingId !== null
    ? buildPlanningProjectStack(lane.projects.map((project) => ({
        id: project.id,
        startsOn: project.id === draggingId ? movePreview.startsOn : project.startsOn,
        endsOn: project.id === draggingId ? movePreview.endsOn : project.endsOn,
      })), days, projectCaptions).stackById.get(draggingId) ?? 0
    : 0;
  const projectTracks = Math.max(1, projectStack.count, moveProjectStack + 1);
  const visitTracks = Math.max(maxVisitStack, visitMovePreview ? 1 : 0);
  const timelineTracks = projectTracks + visitTracks;
  const backgroundGridRow = hasExpandedNames ? '1 / -1' : 1;
  const rowMinHeight = projectsOnly ? 38 + additionalProjectStacks * 27 : maxVisitStack
    ? 76 + additionalProjectStacks * 27 + maxVisitStack * 25
    : projectStack.count > 1
      ? 74 + additionalProjectStacks * 27
      : undefined;

  function dropPerson(event: React.DragEvent) {
    if (!canDropPerson) return;
    event.preventDefault();
    setPersonDropOver(false);
    try {
      const parsed = JSON.parse(event.dataTransfer.getData('application/x-seapilot-planning')) as { type?: string; id?: number };
      if (parsed.type === 'person' && Number.isSafeInteger(parsed.id) && Number(parsed.id) > 0) onAssignPerson(Number(parsed.id), lane, watchGroup);
    } catch {
      // Ignore malformed or unrelated payloads.
    }
  }

  function dragOverDate(event: React.DragEvent, date: string) {
    if (event.dataTransfer.types.includes('application/x-seapilot-planning')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (draggingId !== null) {
      const project = lane.projects.find((item) => item.id === draggingId);
      if (project) setMovePreview({
        startsOn: date,
        endsOn: addPlanningDays(date, daysBetween(project.startsOn, project.endsOn)),
        outOfProject: isPlanningOutOfProject(project),
      });
    }
    if (draggingVisitId !== null) {
      const visit = visits.find((item) => item.id === draggingVisitId);
      const range = visit ? planningVesselVisitDateRange(visit) : null;
      if (range) setVisitMovePreview({ startsOn: date, endsOn: addPlanningDays(date, daysBetween(range.startsOn, range.endsOn)) });
    }
  }

  function dropOnDate(event: React.DragEvent, date: string) {
    event.preventDefault();
    setDragOver(null);
    setMovePreview(null);
    setVisitMovePreview(null);
    const visitId = Number(event.dataTransfer.getData('application/x-seapilot-technical-stop'));
    if (Number.isSafeInteger(visitId) && visitId > 0) {
      onMoveVisit(visitId, lane, date);
      return;
    }
    const id = Number(event.dataTransfer.getData('application/x-seapilot-project'));
    const sourceVesselId = Number(event.dataTransfer.getData('application/x-seapilot-project-vessel'));
    if (Number.isSafeInteger(id) && id > 0) {
      onMove(id, Number.isSafeInteger(sourceVesselId) && sourceVesselId > 0 ? sourceVesselId : null, lane, date);
    }
  }

  const beginResize = (pointerEvent: React.PointerEvent, project: PlanningProjectRecord, edge: 'start' | 'end') => {
    pointerEvent.preventDefault();
    pointerEvent.stopPropagation();
    const startX = pointerEvent.clientX;
    const duration = daysBetween(project.startsOn, project.endsOn);
    const deltaFromPointer = (clientX: number) => {
      const rawDelta = Math.round((clientX - startX) / dayWidth);
      return edge === 'start' ? Math.min(duration, rawDelta) : Math.max(-duration, rawDelta);
    };
    const handleMove = (event: PointerEvent) => {
      const delta = deltaFromPointer(event.clientX);
      setResizePreview({
        id: project.id,
        startsOn: edge === 'start' ? addPlanningDays(project.startsOn, delta) : project.startsOn,
        endsOn: edge === 'end' ? addPlanningDays(project.endsOn, delta) : project.endsOn,
      });
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
    };
    function cancel() {
      cleanup();
      setResizePreview(null);
    }
    function finish(event: PointerEvent) {
      cleanup();
      setResizePreview(null);
      suppressClickRef.current = true;
      onResize(project, edge, deltaFromPointer(event.clientX));
    }
    setResizePreview({ id: project.id, startsOn: project.startsOn, endsOn: project.endsOn });
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', finish, { once: true });
    window.addEventListener('pointercancel', cancel, { once: true });
  };

  const beginVisitResize = (pointerEvent: React.PointerEvent, visit: PlanningVesselVisit, edge: 'start' | 'end') => {
    const range = planningVesselVisitDateRange(visit);
    if (!range) return;
    pointerEvent.preventDefault();
    pointerEvent.stopPropagation();
    const startX = pointerEvent.clientX;
    const duration = daysBetween(range.startsOn, range.endsOn);
    const deltaFromPointer = (clientX: number) => {
      const rawDelta = Math.round((clientX - startX) / dayWidth);
      return edge === 'start' ? Math.min(duration, rawDelta) : Math.max(-duration, rawDelta);
    };
    const handleMove = (event: PointerEvent) => {
      const delta = deltaFromPointer(event.clientX);
      setVisitResizePreview({
        id: visit.id,
        startsOn: edge === 'start' ? addPlanningDays(range.startsOn, delta) : range.startsOn,
        endsOn: edge === 'end' ? addPlanningDays(range.endsOn, delta) : range.endsOn,
      });
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
    };
    function cancel() {
      cleanup();
      setVisitResizePreview(null);
    }
    function finish(event: PointerEvent) {
      cleanup();
      setVisitResizePreview(null);
      suppressClickRef.current = true;
      onResizeVisit(visit, edge, deltaFromPointer(event.clientX));
    }
    setVisitResizePreview({ id: visit.id, startsOn: range.startsOn, endsOn: range.endsOn });
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', finish, { once: true });
    window.addEventListener('pointercancel', cancel, { once: true });
  };
  return (
    <div
      className={`planning-calendar-grid planning-timeline-row is-fleet${projectsOnly ? ' is-projects-only' : ''}${maxVisitStack ? ' has-visits' : ''}${projectStack.count > 1 ? ' has-project-stacks' : ''}${hasExpandedNames ? ' has-expanded-mission-names' : ''}`}
      data-project-stack-count={projectStack.count}
      data-vessel={lane.vessel}
      ref={rowRef}
      style={{
        minHeight: rowMinHeight ? rowMinHeight * 0.9 : undefined,
        gridTemplateRows: hasExpandedNames ? `repeat(${timelineTracks}, auto)` : undefined,
      }}
    >
      <div
        className={`planning-row-label planning-tree-row is-vessel${personDropOver || touchPersonOver ? ' is-person-drop-target' : ''}`}
        data-planning-person-drop-vessel-id={canDropPerson ? lane.vesselId || undefined : undefined}
        data-planning-person-drop-watch-group={canDropPerson ? watchGroup : undefined}
        onDragEnter={canDropPerson ? (event) => { if (event.dataTransfer.types.includes('application/x-seapilot-planning')) setPersonDropOver(true); } : undefined}
        onDragLeave={canDropPerson ? () => setPersonDropOver(false) : undefined}
        onDragOver={canDropPerson ? (event) => { if (event.dataTransfer.types.includes('application/x-seapilot-planning')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } } : undefined}
        onDrop={dropPerson}
        style={{ gridRow: backgroundGridRow }}
      >
        {projectsOnly || lane.vesselId === null && audits.length > 0 ? <span className="planning-project-vessel-name" title={lane.label}><strong>{lane.label}</strong><small>{lane.detail}</small></span> : <button aria-expanded={expanded} aria-label={`${expanded ? 'Replier' : 'Déplier'} ${lane.label}`} className="planning-tree-toggle" onClick={onToggle} type="button">
          <span><strong>{lane.label}</strong><small>{lane.detail}</small></span>
          <em>{crewCount}</em>
          {expanded ? <ChevronDown aria-hidden="true" size={16} /> : <ChevronRight aria-hidden="true" size={16} />}
        </button>}
        <div aria-label={`Actions pour ${lane.label}`} className="planning-vessel-actions" role="group">
          <button aria-label={`Ouvrir la fiche de ${lane.label}`} className="planning-tree-action" disabled={lane.vesselId === null} onClick={() => onOpenVessel(lane)} title="Fiche du navire" type="button"><FileText aria-hidden="true" size={14} /></button>
          {editable && projectsOnly ? <button aria-label={`Ajouter un projet à ${lane.label}`} className="planning-tree-action" disabled={lane.vesselId === null} onClick={() => onOpenCell(lane, referenceDate || days[0].date)} title="Ajouter un projet" type="button"><Plus aria-hidden="true" size={15} /></button> : null}
          {editable && !projectsOnly ? <button aria-label={`Ajouter une bordée à ${lane.label}`} className="planning-tree-action" disabled={lane.vesselId === null} onClick={() => onAddBoard(lane)} title="Ajouter une bordée" type="button"><Plus aria-hidden="true" size={15} /></button> : null}
          {editable && !projectsOnly ? <button aria-label={`Ajouter une visite ou un audit à ${lane.label}`} className="planning-tree-action is-visit" disabled={lane.vesselId === null} onClick={() => onCreateVisit(lane)} title="Nouvelle Visite / Audit" type="button"><CalendarCheck2 aria-hidden="true" size={14} /></button> : null}
        </div>
      </div>
      {visible && days.map((day, index) => {
        const mouseDragOver = dragOver === day.date;
        const shared = {
          'aria-label': editable
            ? `Planifier un projet pour ${lane.label} le ${dateLabels.get(day.date)}`
            : `Créneau du ${dateLabels.get(day.date)} pour ${lane.label}`,
          className: cellClass(day, { create: true, dragOver: mouseDragOver, drop: editable }, today),
          'data-planning-drop-date': day.date,
          'data-planning-drop-vessel': lane.vessel,
          disabled: !editable,
          onDoubleClick: editable ? () => onOpenCell(lane, day.date) : undefined,
          onDragEnter: editable ? (event: React.DragEvent) => { if (!event.dataTransfer.types.includes('application/x-seapilot-planning')) setDragOver(day.date); } : undefined,
          onDragLeave: editable ? () => setDragOver((current) => current === day.date ? null : current) : undefined,
          onDragOver: editable ? (event: React.DragEvent) => dragOverDate(event, day.date) : undefined,
          onDrop: editable ? (event: React.DragEvent) => dropOnDate(event, day.date) : undefined,
          style: { gridColumn: index + 2, gridRow: backgroundGridRow },
          title: editable ? `Double-cliquer pour planifier un projet sur ${lane.label}` : 'Planning en lecture seule',
          type: 'button' as const,
        };
        return <button {...shared} key={day.date} />;
      })}
      {!projectsOnly && <PlanningOfficeHolidayCells vesselId={lane.vesselId} vessel={lane.vessel} gridRow={backgroundGridRow} />}
      {movePreview ? (() => {
        const placement = dateGridPlacement(movePreview.startsOn, movePreview.endsOn, days);
        return placement ? (
          <span
            aria-hidden="true"
            className={`planning-move-preview is-project${movePreview.outOfProject ? ' is-out-of-project' : ''}`}
            style={{
              gridColumn: `${placement.start + 1} / span ${placement.span}`,
              gridRow: hasExpandedNames ? moveProjectStack + 1 : 1,
              marginTop: hasExpandedNames ? undefined : (7 + moveProjectStack * 27) * 0.9,
            }}
          />
        ) : null;
      })() : null}
      {visitMovePreview ? (() => {
        const placement = dateGridPlacement(visitMovePreview.startsOn, visitMovePreview.endsOn, days);
        return placement ? (
          <span
            aria-hidden="true"
            className="planning-move-preview is-technical-stop"
            style={{
              gridColumn: `${placement.start + 1} / span ${placement.span}`,
              gridRow: hasExpandedNames ? projectTracks + 1 : 1,
              marginTop: hasExpandedNames ? undefined : (35 + additionalProjectStacks * 27) * 0.9,
            }}
          />
        ) : null;
      })() : null}
      {lane.projects.map((project, index) => {
        const preview = resizePreview?.id === project.id;
        const { startsOn, endsOn } = projectItems[index];
        const placement = dateGridPlacement(startsOn, endsOn, days);
        if (!placement) return null;
        const isPending = pendingId === `project-${project.id}`;
        const stack = projectStack.stackById.get(project.id) || 0;
        const outOfProject = isPlanningOutOfProject(project);
        const typeLabel = outOfProject ? 'Hors Projet' : planningFleetEventTypeLabel(project.eventType);
        const { code, name } = outOfProject
          ? { code: PLANNING_OUT_OF_PROJECT_CODE, name: planningOutOfProjectName(project.title) }
          : splitProjectTitle(project.title);
        const caption = name ? projectCaptions.get(project.id) : undefined;
        const gridPlacement = {
          gridColumn: `${placement.start + 1} / span ${placement.span}`,
          gridRow: hasExpandedNames ? stack + 1 : 1,
        };
        const bar = (
          <button
            aria-busy={isPending}
            aria-label={`${typeLabel} ${project.title}, ${project.status}${project.cancelledAt ? ', annulée' : ''}, du ${formatPlanningDate(startsOn)} au ${formatPlanningDate(endsOn)}`}
            className={`planning-project-bar is-${project.eventType} is-${projectStatusTone(project.status)}${outOfProject ? ' is-out-of-project' : ''}${project.cancelledAt ? ' is-cancelled' : ''}${draggingId === project.id ? ' is-dragging' : ''}${selectedId === `project-${project.id}` ? ' is-selected' : ''}${isPending ? ' is-pending' : ''}${preview ? ' is-resize-preview' : ''}`}
            data-project-id={project.id}
            data-project-start={placement.start}
            data-project-stack={stack}
            draggable={editable && !isPending && !preview}
            onClick={(event) => { if (suppressClickRef.current) { suppressClickRef.current = false; event.preventDefault(); return; } onSelect(`project-${project.id}`); }}
            onDoubleClick={() => onOpen(project)}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onSelect(`project-${project.id}`);
              onOpenContextMenu(project, { x: event.clientX, y: event.clientY });
            }}
            onDragEnd={() => { setDraggingId(null); setMovePreview(null); }}
            onDragStart={(event) => {
              setDraggingId(project.id);
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('application/x-seapilot-project', String(project.id));
              if (lane.vesselId) event.dataTransfer.setData('application/x-seapilot-project-vessel', String(lane.vesselId));
            }}
            style={caption ? undefined : {
              ...gridPlacement,
              marginTop: !hasExpandedNames && (projectStack.count > 1 || maxVisitStack) ? (7 + stack * 27) * 0.9 : undefined,
            }}
            title={`${typeLabel} · ${project.title}\n${project.status}${project.cancelledAt ? ' · Annulée' : ''}${project.responsibleName ? `\nResponsable : ${project.responsibleName}` : ''}`}
            type="button"
          >
            {editable ? <span aria-hidden="true" className="planning-resize-handle is-start" onPointerDown={(event) => beginResize(event, project, 'start')} /> : null}
            <span className={`planning-project-title${caption || (code && !name) ? ' is-code' : ''}`}>
              {caption ? code || typeLabel : project.title}
            </span>
            {name ? <>
              <span aria-hidden="true" className="planning-project-title planning-project-title-measure" data-text={project.title} />
              <span aria-hidden="true" className="planning-mission-caption planning-mission-caption-measure" data-text={name} />
            </> : null}
            <small>{typeLabel}</small>
            <span className="planning-project-status-rail"><img alt="" src={projectStatusIcon(project)} /></span>
            {editable ? <span aria-hidden="true" className="planning-resize-handle is-end" onPointerDown={(event) => beginResize(event, project, 'end')} /> : null}
          </button>
        );
        return (
          <div
            className={caption ? 'planning-project-with-caption' : 'planning-project-without-caption'}
            key={project.id}
            style={caption ? gridPlacement : undefined}
          >
            {bar}
            {caption ? <span
              aria-hidden="true"
              className="planning-mission-caption"
              style={{
                '--planning-mission-shift': `${caption.shift}px`,
                '--planning-mission-width': `${caption.width}px`,
                '--planning-mission-depth': `${Math.ceil(caption.width * captionSine)}px`,
                '--planning-mission-angle': `${captionAngle}deg`,
              } as CSSProperties}
            >{name}</span> : null}
          </div>
        );
      })}
      {visitTimelineItems.map(({ key, visit, startsOn, endsOn }) => {
        const placement = dateGridPlacement(startsOn, endsOn, days);
        if (!placement) return null;
        const isTechnicalStop = visit.visitType === 'technical_stop';
        const isPending = pendingId === `visit-${visit.id}`;
        const isResizePreview = visitResizePreview?.id === visit.id;
        const stack = visitStack.stackByKey.get(key) || 0;
        const dateLabel = startsOn === endsOn
          ? formatPlanningDate(startsOn)
          : `du ${formatPlanningDate(startsOn)} au ${formatPlanningDate(endsOn)}`;
        return (
          <button
            aria-busy={isPending}
            aria-label={`${planningVisitTypeLabel(visit.visitType)} avec ${visit.provider.name}, ${dateLabel}`}
            className={`planning-visit-bar${isTechnicalStop ? ' is-technical-stop' : ''}${draggingVisitId === visit.id ? ' is-dragging' : ''}${isPending ? ' is-pending' : ''}${isResizePreview ? ' is-resize-preview' : ''}`}
            draggable={isTechnicalStop && editable && !isPending && !isResizePreview}
            key={key}
            onClick={(event) => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                event.preventDefault();
                return;
              }
              onOpenVisit(visit, visitDay(event, placement));
            }}
            onDragEnd={() => { setDraggingVisitId(null); setVisitMovePreview(null); }}
            onDragStart={isTechnicalStop ? (event) => {
              setDraggingVisitId(visit.id);
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('application/x-seapilot-technical-stop', String(visit.id));
            } : undefined}
            style={{
              gridColumn: `${placement.start + 1} / span ${placement.span}`,
              gridRow: hasExpandedNames ? projectTracks + stack + 1 : 1,
              marginTop: hasExpandedNames ? undefined : (35 + additionalProjectStacks * 27 + stack * 25) * 0.9,
            }}
            title={`${planningVisitTypeLabel(visit.visitType)}\n${visit.provider.name}\n${dateLabel}${isTechnicalStop && editable ? '\nDéplacer ou étirer la période avec ses poignées.' : ''}`}
            type="button"
          >
            {isTechnicalStop && editable ? <span aria-hidden="true" className="planning-resize-handle is-start" onPointerDown={(event) => beginVisitResize(event, visit, 'start')} /> : null}
            <CalendarCheck2 aria-hidden="true" size={12} />
            <span>{planningVisitTypeLabel(visit.visitType)}</span>
            {isTechnicalStop && editable ? <span aria-hidden="true" className="planning-resize-handle is-end" onPointerDown={(event) => beginVisitResize(event, visit, 'end')} /> : null}
          </button>
        );
      })}
      {certificateTimelineItems.map((visit) => {
        const placement = dateGridPlacement(visit.startsOn, visit.endsOn, days);
        if (!placement) return null;
        const stack = visitStack.stackByKey.get(visit.key) || 0;
        const date = visit.startsOn === visit.endsOn ? formatPlanningDate(visit.startsOn)
          : `${formatPlanningDate(visit.startsOn)} – ${formatPlanningDate(visit.endsOn)}`;
        const label = `Visite · ${visit.documentTitle}, ${visit.vesselName}, ${date}`;
        const providers = [...new Set(visit.appointments.map((slot) => slot.provider).filter(Boolean))];
        return <button key={visit.key} type="button" className="planning-visit-bar" data-certificate-visit-id={visit.visitId}
          aria-label={label} title={[label, ...providers, visit.location].filter(Boolean).join('\n')}
          onClick={(event) => onOpenCertificateVisit?.(visit, visitDay(event, placement))}
          style={{ gridColumn: `${placement.start + 1} / span ${placement.span}`,
            gridRow: hasExpandedNames ? projectTracks + stack + 1 : 1,
            marginTop: hasExpandedNames ? undefined : (35 + additionalProjectStacks * 27 + stack * 25) * 0.9 }}>
          <CalendarCheck2 aria-hidden="true" size={12} /><span>{visit.documentTitle}</span>
        </button>;
      })}
      {auditTimelineItems.map(({ key, audit, startsOn }) => {
        const placement = dateGridPlacement(startsOn, startsOn, days);
        if (!placement) return null;
        const label = PLANNING_AUDIT_LABELS[audit.kind];
        const status = { planned: 'Planifié', in_progress: 'En cours', completed: 'Réalisé' }[audit.status];
        const stack = visitStack.stackByKey.get(key) || 0;
        return <button key={key} type="button" className="planning-visit-bar" data-audit-id={audit.id}
          aria-label={`${label} · ${audit.siteName}, ${formatPlanningDate(startsOn)}`}
          title={`${label}\n${audit.siteName}\n${formatPlanningDate(startsOn)} · ${status}${audit.title ? `\n${audit.title}` : ''}`}
          onClick={() => onOpenAudit?.(audit)}
          style={{ gridColumn: `${placement.start + 1} / span ${placement.span}`,
            gridRow: hasExpandedNames ? projectTracks + stack + 1 : 1,
            marginTop: hasExpandedNames ? undefined : (35 + additionalProjectStacks * 27 + stack * 25) * 0.9 }}>
          <CalendarCheck2 aria-hidden="true" size={12} /><span>{label}</span>
        </button>;
      })}
    </div>
  );
}

function PlanningFleetBoardTimelineRowContent({
  board,
  vessel,
  vesselId,
  crewCount,
  days,
  expanded,
  editable,
  touchDropTarget,
  onAssignPerson,
  onAddPerson,
  onToggle,
}: {
  board: string;
  vessel: string;
  vesselId: number | null;
  crewCount: number;
  days: PlanningTimelineDay[];
  expanded: boolean;
  editable: boolean;
  touchDropTarget: { vesselId: number; watchGroup: string } | null;
  onAssignPerson: (personId: number, vesselId: number, board: string) => void;
  onAddPerson: () => void;
  onToggle: () => void;
}) {
  const today = todayPlanningDate();
  const [personDropOver, setPersonDropOver] = useState(false);
  const canDropPerson = editable && vesselId !== null;
  const touchPersonOver = canDropPerson && touchDropTarget?.vesselId === vesselId && touchDropTarget.watchGroup === board;
  function dropPerson(event: React.DragEvent) {
    if (!canDropPerson || vesselId === null) return;
    event.preventDefault();
    setPersonDropOver(false);
    try {
      const parsed = JSON.parse(event.dataTransfer.getData('application/x-seapilot-planning')) as { type?: string; id?: number };
      if (parsed.type === 'person' && Number.isSafeInteger(parsed.id) && Number(parsed.id) > 0) onAssignPerson(Number(parsed.id), vesselId, board);
    } catch {
      // Ignore malformed or unrelated payloads.
    }
  }
  const { rowRef, visible } = usePlanningRowViewport();
  return (
    <div ref={rowRef} className="planning-calendar-grid planning-timeline-row is-fleet-board">
      <div
        className={`planning-row-label planning-tree-row is-board${personDropOver || touchPersonOver ? ' is-person-drop-target' : ''}`}
        data-planning-person-drop-vessel-id={canDropPerson ? vesselId || undefined : undefined}
        data-planning-person-drop-watch-group={canDropPerson ? board : undefined}
        onDragEnter={canDropPerson ? (event) => { if (event.dataTransfer.types.includes('application/x-seapilot-planning')) setPersonDropOver(true); } : undefined}
        onDragLeave={canDropPerson ? () => setPersonDropOver(false) : undefined}
        onDragOver={canDropPerson ? (event) => { if (event.dataTransfer.types.includes('application/x-seapilot-planning')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } } : undefined}
        onDrop={dropPerson}
      >
        {editable ? <button aria-label={`Ajouter un marin à ${board} de ${vessel}`} className="planning-tree-action" onClick={onAddPerson} title="Ajouter un marin" type="button"><UserRoundPlus aria-hidden="true" size={14} /></button> : null}
        <button aria-expanded={expanded} aria-label={`${expanded ? 'Replier' : 'Déplier'} ${board} de ${vessel}`} className="planning-tree-toggle" onClick={onToggle} type="button">
          <span><strong>{board}</strong></span>
          <em>{crewCount}</em>
          {expanded ? <ChevronDown aria-hidden="true" size={15} /> : <ChevronRight aria-hidden="true" size={15} />}
        </button>
      </div>
      {visible && days.map((day, index) => (
        <span
          aria-hidden="true"
          className={cellClass(day, { create: false, dragOver: false, drop: false }, today)}
          key={day.date}
          style={{ gridColumn: index + 2, gridRow: 1 }}
        />
      ))}
      <PlanningOfficeHolidayCells vesselId={vesselId} vessel={vessel} />
    </div>
  );
}

function PlanningCrewTimelineRowContent({
  viewport: { rowRef, visible },
  lane,
  days,
  editable,
  pendingId,
  conflictDatesByEvent,
  contractDeparture = '',
  dayWidth,
  onCreate,
  onMove,
  onOpen,
  onResize,
  onEditDayState,
  onShowTraining,
  onSelect,
  selectedId,
  selectedGridCells = EMPTY_SELECTED_GRID_CELLS,
  cutGridCellKeys = EMPTY_CUT_GRID_CELL_KEYS,
  onGridCellClick,
  onEmptyGridCellDoubleClick,
  onConflictCellClick,
  staffingAlertKeys = EMPTY_STAFFING_ALERT_KEYS,
  onStaffingAlertCellClick,
  absences = EMPTY_ABSENCES,
  hrDocuments = EMPTY_HR_DOCUMENTS,
  onOpenAbsence,
  canMoveApprovedAbsences = false,
  onMoveAbsence,
  onRequestAbsence,
  onDeleteEmptyRow,
  onReplacePerson,
  isDeletingEmptyRow = false,
  balances,
  balanceLoading = false,
  onInitializeBalance,
  hierarchy = false,
}: TimelineBaseProps & {
  viewport: RowViewport;
  lane: PlanningCrewLane;
  conflictDatesByEvent: Map<string, Set<string>>;
  contractDeparture?: string;
  dayWidth: number;
  onCreate: (lane: PlanningCrewLane, date: string) => void;
  onMove: (event: PlanningCrewEvent, date: string) => void;
  onOpen: (event: PlanningCrewEvent) => void;
  onResize: (event: PlanningCrewEvent, edge: 'start' | 'end', delta: number) => void;
  onEditDayState?: (event: PlanningCrewEvent, date: string | null) => void;
  onShowTraining?: (selection: TrainingSelection) => void;
  onSelect: (id: string) => void;
  selectedId: string | null;
  selectedGridCells?: ReadonlyMap<string, PlanningGridCell>;
  cutGridCellKeys?: ReadonlySet<string>;
  onGridCellClick?: (cell: PlanningGridCell, event: React.MouseEvent<HTMLButtonElement>) => boolean;
  onEmptyGridCellDoubleClick?: (cell: PlanningGridCell) => void;
  onConflictCellClick?: (cell: PlanningGridCell) => void;
  staffingAlertKeys?: ReadonlySet<string>;
  onStaffingAlertCellClick?: (cell: PlanningGridCell) => void;
  absences?: PlanningAbsenceRecord[];
  hrDocuments?: readonly PlanningHrDocumentRecord[];
  onOpenAbsence?: (absence: PlanningAbsenceRecord) => void;
  canMoveApprovedAbsences?: boolean;
  onMoveAbsence?: (absence: PlanningAbsenceRecord, startsOn: string) => void;
  onRequestAbsence?: () => void;
  onDeleteEmptyRow?: () => void;
  onReplacePerson?: () => void;
  isDeletingEmptyRow?: boolean;
  balances?: PlanningCrewBalanceDays;
  balanceLoading?: boolean;
  onInitializeBalance?: () => void;
  hierarchy?: boolean;
}) {
  const [resizePreview, setResizePreview] = useState<{ id: string; startsOn: string; endsOn: string } | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [draggingAbsenceId, setDraggingAbsenceId] = useState<number | null>(null);
  const [movePreview, setMovePreview] = useState<{ startsOn: string; endsOn: string } | null>(null);
  const suppressClickRef = useRef(false);
  const conflictClickTimerRef = useRef<number | null>(null);
  const today = todayPlanningDate();
  const dateLabels = planningTimelineDateLabels(days);
  const armementCell = lane.vessel.trim().toLocaleUpperCase('fr-FR').includes('ARMEMENT');
  const sedentary = !hierarchy && isSedentaryPlanningFunction(lane.functionLabel || lane.events[0]?.functionLabel || 'Équipage');
  const contextsByDate = useMemo(
    () => hierarchy ? null : planningCrewContextsByDate(lane.events, days),
    [hierarchy, lane.events, days],
  );
  const documentAlertsByPerson = useMemo(() => {
    const documentsByPerson = planningTimelineDocumentsByPerson(hrDocuments);
    const alertsByPerson = new Map<number, ReadonlyMap<string, string>>();
    for (const personId of new Set(lane.events.map((event) => event.personId))) {
      if (personId === null) continue;
      const documents = documentsByPerson.get(personId);
      if (!documents?.length) continue;
      const alerts = new Map<string, string>();
      let previousDocuments: PlanningHrDocumentRecord[] = [];
      let label = '';
      for (const day of days) {
        const expired = planningExpiredDocumentsForDate(documents, personId, day.date);
        if (expired.length !== previousDocuments.length || expired.some((document, index) => document !== previousDocuments[index])) {
          label = expired.length ? expiredDocumentsLabel(expired) : '';
          previousDocuments = expired;
        }
        if (label) alerts.set(day.date, label);
      }
      alertsByPerson.set(personId, alerts);
    }
    return alertsByPerson;
  }, [days, hrDocuments, lane.events]);
  const laneCoverage = useMemo(() => ({
    occupiedDates: new Set(days
      .filter((day) => lane.events.some((event) => event.startsOn <= day.date && event.endsOn >= day.date)
        || lane.hrTrainings?.some((item) => item.startsOn <= day.date && item.endsOn >= day.date))
      .map((day) => day.date)),
    vesselId: (hierarchy ? undefined : lane.events.find((event) => event.vesselId !== null)?.vesselId) ?? lane.vesselId ?? null,
    functionLabel: lane.functionLabel || lane.events[0]?.functionLabel || 'Équipage',
  }), [days, hierarchy, lane.events, lane.hrTrainings, lane.functionLabel, lane.vesselId]);
  const laneAbsences = useMemo(
    () => absences.filter((absence) => absence.personId === lane.personId),
    [absences, lane.personId],
  );

  function cancelPendingConflictClick() {
    if (conflictClickTimerRef.current === null) return;
    window.clearTimeout(conflictClickTimerRef.current);
    conflictClickTimerRef.current = null;
  }

  function scheduleConflictClick(cell: PlanningGridCell, eventId: string) {
    cancelPendingConflictClick();
    conflictClickTimerRef.current = window.setTimeout(() => {
      conflictClickTimerRef.current = null;
      onSelect(eventId);
      onConflictCellClick?.(cell);
    }, 220);
  }

  useEffect(() => () => {
    if (conflictClickTimerRef.current !== null) window.clearTimeout(conflictClickTimerRef.current);
  }, []);

  const beginResize = (pointerEvent: React.PointerEvent, item: PlanningCrewEvent, edge: 'start' | 'end') => {
    pointerEvent.preventDefault();
    pointerEvent.stopPropagation();
    const startX = pointerEvent.clientX;
    const duration = daysBetween(item.startsOn, item.endsOn);
    const deltaFromPointer = (clientX: number) => {
      const rawDelta = Math.round((clientX - startX) / dayWidth);
      return edge === 'start' ? Math.min(duration, rawDelta) : Math.max(-duration, rawDelta);
    };
    const handleMove = (event: PointerEvent) => {
      const delta = deltaFromPointer(event.clientX);
      setResizePreview({
        id: item.id,
        startsOn: edge === 'start' ? addPlanningDays(item.startsOn, delta) : item.startsOn,
        endsOn: edge === 'end' ? addPlanningDays(item.endsOn, delta) : item.endsOn,
      });
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
    };
    function cancel() {
      cleanup();
      setResizePreview(null);
    }
    function finish(event: PointerEvent) {
      cleanup();
      setResizePreview(null);
      onResize(item, edge, deltaFromPointer(event.clientX));
    }
    setResizePreview({ id: item.id, startsOn: item.startsOn, endsOn: item.endsOn });
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', finish, { once: true });
    window.addEventListener('pointercancel', cancel, { once: true });
  };

  const temporarySegments = lane.events.flatMap((event) => event.kind === 'annualReview' ? [] : planningTemporaryFunctionSegments(event, lane.functionLabel || ''))
    .filter((segment) => segment.startsOn <= days[days.length - 1].date && segment.endsOn >= days[0].date);
  const temporaryFunctions = [...new Set(temporarySegments.map((segment) => segment.functionLabel))];
  const departurePlacement = contractDeparture ? dateGridPlacement(today, contractDeparture, days) : null;
  const hasDeparture = Boolean(departurePlacement);
  const { cells: trainingCells, segments, absenceRows } = useMemo(
    () => planningTrainingLayout(days, lane.events, lane.hrTrainings, laneAbsences, hasDeparture, lane.trainingSourceEvents),
    [days, lane.events, lane.hrTrainings, laneAbsences, hasDeparture, lane.trainingSourceEvents],
  );
  const departureColumn = departurePlacement && contractDeparture <= days[days.length - 1].date
    ? departurePlacement.start + departurePlacement.span : null;
  const departureLabel = departureColumn ? `Fin de contrat de ${lane.label} le ${formatPlanningDate(contractDeparture)}` : '';
  return (
    <div ref={rowRef} className={`planning-calendar-grid planning-timeline-row is-crew${hierarchy ? ' is-fleet-person' : ''}${balances ? ' has-crew-balances' : ''}${temporarySegments.length ? ' has-temporary-functions' : ''}${departurePlacement ? ' has-contract-departure' : ''}${lane.hrTrainings?.length ? ' has-hr-training' : ''}`}>
      <div className={`planning-row-label${onDeleteEmptyRow ? ' has-empty-row-action' : ''}`}>
        <span>
          {onReplacePerson ? <button className="planning-generic-person" type="button" onClick={onReplacePerson} aria-label={`Remplacer ${lane.label} par un marin`}>{lane.label}</button> : <strong>{lane.label}</strong>}
          {onReplacePerson ? <small>Poste à pourvoir</small> : null}
          <small>{hierarchy ? (lane.functionLabel || 'Fonction non renseignée') : (lane.detail || 'Sans détail')}</small>
          {temporaryFunctions.length ? <small className="planning-temporary-function-summary">Temp. : {temporaryFunctions.join(' / ')}</small> : null}
        </span>
        {onInitializeBalance ? <button className="planning-balance-open" aria-label={`Saisir le solde de ${lane.label}`} onClick={onInitializeBalance} type="button">Solde</button> : null}
        {onDeleteEmptyRow ? <button aria-label={`Supprimer la ligne vide de ${lane.label}`} className="planning-empty-row-delete" disabled={isDeletingEmptyRow} onClick={onDeleteEmptyRow} title="Supprimer la ligne vide" type="button"><Trash2 aria-hidden="true" size={13} /></button> : null}
      </div>
      {departurePlacement && contractDeparture !== today ? (
        <span aria-hidden="true" className="planning-contract-departure-line" style={{
          gridColumn: `${departurePlacement.start + 1} / span ${departurePlacement.span}`,
          marginInlineStart: today >= days[0].date ? 'calc(var(--planning-day-width) / 2)' : undefined,
          marginInlineEnd: departureColumn ? 'calc(var(--planning-day-width) / 2)' : undefined,
        }} />
      ) : null}
      {departureColumn ? (
        <span aria-label={departureLabel} className="planning-contract-departure-flag" role="img" style={{ gridColumn: departureColumn }} title={departureLabel}>
          <Flag aria-hidden="true" size={15} />
        </span>
      ) : null}
      {visible && days.map((day, index) => {
        const occupied = laneCoverage.occupiedDates.has(day.date);
        const context = contextsByDate?.get(day.date);
        const vesselId = context?.vesselId ?? laneCoverage.vesselId;
        const vessel = context?.vessel || lane.vessel;
        const showEmptyButton = editable && !occupied;
        const canColorEmpty = lane.personId !== null && vesselId !== null && Boolean(onEmptyGridCellDoubleClick);
        const emptySelectionId = `empty-${lane.key}-${day.date}`;
        const emptyKey = planningGridCellKey(lane.key, day.date);
        const emptySelectedCell = selectedGridCells.get(emptyKey);
        const emptySelected = hierarchy && (Boolean(emptySelectedCell) || (!canColorEmpty && selectedId === emptySelectionId));
        const emptyCell: PlanningGridCell | null = lane.personId !== null && vesselId !== null ? {
          key: emptyKey,
          laneKey: lane.key,
          workDate: day.date,
          personId: lane.personId,
          person: lane.label,
          vesselId,
          vessel,
          watchGroup: context?.board || lane.watchGroup,
          functionLabel: context?.functionLabel || laneCoverage.functionLabel,
          assignmentId: null,
          eventId: null,
          status: sedentary ? 'A Terre' : planningGridDefaultStatus(vessel),
          note: '',
          isConflict: false,
        } : null;
        const shared = {
          className: `${cellClass(day, { create: showEmptyButton, dragOver: dragOverDate === day.date, drop: editable }, today)}${showEmptyButton && !emptySelected ? ' has-create-indicator' : ''}`,
          'data-planning-drop-date': day.date,
          onDragEnter: editable ? () => setDragOverDate(day.date) : undefined,
          onDragLeave: editable ? () => setDragOverDate((current) => current === day.date ? null : current) : undefined,
          onDragOver: editable ? (dragEvent: React.DragEvent) => {
            dragEvent.preventDefault();
            dragEvent.dataTransfer.dropEffect = 'move';
            const item = lane.events.find((candidate) => candidate.id === draggingId);
            const absence = laneAbsences.find((candidate) => candidate.id === draggingAbsenceId);
            if (item) setMovePreview({ startsOn: day.date, endsOn: addPlanningDays(day.date, daysBetween(item.startsOn, item.endsOn)) });
            else if (absence) setMovePreview({ startsOn: day.date, endsOn: addPlanningDays(day.date, daysBetween(absence.startsOn, absence.endsOn)) });
          } : undefined,
          onDrop: editable ? (event: React.DragEvent) => {
            event.preventDefault();
            setDragOverDate(null);
            setMovePreview(null);
            const id = event.dataTransfer.getData('application/x-seapilot-event');
            const crewEvent = lane.events.find((item) => item.id === id);
            const absenceId = Number(event.dataTransfer.getData('application/x-seapilot-approved-absence'));
            const absence = laneAbsences.find((item) => item.id === absenceId);
            if (crewEvent) onMove(crewEvent, day.date);
            else if (absence && canMoveApprovedAbsences) onMoveAbsence?.(absence, day.date);
          } : undefined,
          style: { gridColumn: index + 2, gridRow: 1 },
        };
        return showEmptyButton
          ? <button
              {...shared}
              aria-label={`Case vide de ${lane.label} le ${dateLabels.get(day.date)}. Double-cliquer pour ${canColorEmpty ? 'colorer la case' : 'ouvrir le formulaire complet'}.`}
              data-planning-grid-cell={emptyKey}
              key={day.date}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (canColorEmpty && emptyCell) onGridCellClick?.(emptyCell, event);
                else if (hierarchy) onSelect(emptySelectionId);
              }}
              onDoubleClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (canColorEmpty && emptyCell) onEmptyGridCellDoubleClick?.(emptyCell);
                else onCreate(lane, day.date);
              }}
              type="button"
            >{emptySelected ? <span aria-hidden="true" className={`planning-empty-cell-marker ${armementCell ? 'is-armement' : 'is-default'} is-${planningStatusTone(emptySelectedCell?.status || emptyCell?.status || 'En Mer')}`} /> : null}</button>
          : <span {...shared} aria-hidden="true" key={day.date} />;
      })}
      <PlanningOfficeHolidayCells
        vesselId={lane.vesselId ?? null} vessel={lane.vessel} contexts={contextsByDate}
        events={lane.trainingSourceEvents ?? lane.events}
      />
      {movePreview ? (() => {
        const placement = dateGridPlacement(movePreview.startsOn, movePreview.endsOn, days);
        return placement ? <span aria-hidden="true" className="planning-move-preview is-crew" style={{ gridColumn: `${placement.start + 1} / span ${placement.span}`, gridRow: 1 }} /> : null;
      })() : null}
      {visible && balances ? days.map((day, index) => {
        const balance = balances.get(day.date);
        const label = balanceLoading ? 'Chargement du solde' : balance?.explanation || 'Solde à initialiser';
        return <span key={`balance-${day.date}`} className={`planning-crew-balance${balance?.value !== null && (balance?.value || 0) < 0 ? ' is-negative' : ''}`}
          style={{ gridColumn: index + 2, gridRow: 1 }} title={label} aria-label={`${lane.label}, solde au ${dateLabels.get(day.date)} : ${balance?.value == null ? label : formatPlanningCrewBalance(balance.value)}`}>
          {balanceLoading ? '…' : balance?.value == null ? '—' : formatPlanningCrewBalance(balance.value)}
        </span>;
      }) : null}
      {segments.map(({ event, startsOn: segmentStartDate, endsOn: segmentEndDate, gridRow }) => {
        const preview = resizePreview?.id === event.id ? resizePreview : null;
        const first = segmentStartDate === event.startsOn;
        const last = segmentEndDate === event.endsOn;
        const startsOn = preview && first ? preview.startsOn : segmentStartDate;
        const endsOn = preview && last ? preview.endsOn : segmentEndDate;
        const placement = dateGridPlacement(startsOn, endsOn, days);
        if (!placement) return null;
        const conflictDates = conflictDatesByEvent.get(event.id) || EMPTY_CONFLICT_DATES;
        const isConflict = conflictDates.size > 0;
        const isPending = pendingId === event.id;
        const eventEditable = editable && event.kind !== 'annualReview';
        const hasDailyGrid = Boolean(event.assignmentId);
        const visibleDailyStates = hasDailyGrid
          ? days.flatMap((day) => {
              if (day.date < segmentStartDate || day.date > segmentEndDate) return [];
              const selectedCell = selectedGridCells.get(planningGridCellKey(lane.key, day.date));
              return [{
                note: selectedCell?.note ?? event.dailyNotes?.[day.date] ?? '',
                status: normalizePlanningStatus(selectedCell?.status ?? event.dailyStatuses?.[day.date] ?? event.status),
              }];
            })
          : [];
        const hasVisibleDailyNotes = visibleDailyStates.some((cell) => Boolean(cell.note.trim()));
        const continuousDailyStatus = visibleDailyStates.length > 0
          && visibleDailyStates.every((cell) => cell.status === visibleDailyStates[0].status)
          ? visibleDailyStates[0].status
          : null;
        const dailyBaseTone = planningStatusTone(continuousDailyStatus || event.status);
        const displayStatus = hasDailyGrid ? continuousDailyStatus || 'Statuts journaliers' : event.status;
        // Daily cells cover the middle. The exposed resize caps must use the
        // first/last daily colors, never the superseded assignment status.
        const dailyEdgeBackground = !hierarchy && hasDailyGrid && !isConflict
          ? `linear-gradient(to right, var(--crew-state-${planningStatusTone(visibleDailyStates[0]?.status || event.status)}) 50%, var(--crew-state-${planningStatusTone(visibleDailyStates.at(-1)?.status || event.status)}) 50%)`
          : undefined;
        return (
          <Fragment key={`${event.id}-${segmentStartDate}`}>
          <button
            aria-busy={isPending}
            aria-label={`${event.person}, ${planningStatusDisplayLabel(displayStatus)}, ${planningConfirmationLabel(event.confirmationStatus)}, du ${formatPlanningDate(startsOn)} au ${formatPlanningDate(endsOn)}`}
            className={`planning-crew-bar is-${dailyBaseTone} is-${event.confirmationStatus}${hierarchy ? ' is-fleet-tree' : ''}${hasDailyGrid ? ` has-daily-grid is-daily-base-${dailyBaseTone}` : ''}${eventEditable ? ' is-editable' : ''}${isConflict ? ' has-conflict' : ''}${preview ? ' is-resize-preview' : ''}${draggingId === event.id ? ' is-dragging' : ''}${selectedId === event.id ? ' is-selected' : ''}${isPending ? ' is-pending' : ''}`}
            draggable={eventEditable && !preview && !isPending}
            onClick={(clickEvent) => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                clickEvent.preventDefault();
                return;
              }
              onSelect(event.id);
            }}
            onContextMenu={(contextEvent) => {
              if (event.kind === 'annualReview') return;
              if (!eventEditable) {
                if (!onRequestAbsence) return;
                contextEvent.preventDefault();
                contextEvent.stopPropagation();
                onRequestAbsence();
                return;
              }
              if (!hierarchy || !event.assignmentId || !onEditDayState) return;
              contextEvent.preventDefault();
              contextEvent.stopPropagation();
              onSelect(event.id);
              onEditDayState(event, null);
            }}
            onDoubleClick={() => onOpen(event)}
            onDragEnd={() => {
              setDraggingId(null);
              setMovePreview(null);
              window.setTimeout(() => { suppressClickRef.current = false; }, 0);
            }}
            onDragStart={(dragEvent) => {
              suppressClickRef.current = true;
              setDraggingId(event.id);
              dragEvent.dataTransfer.effectAllowed = 'move';
              dragEvent.dataTransfer.setData('application/x-seapilot-event', event.id);
            }}
            style={{ gridColumn: `${placement.start + 1} / span ${placement.span}`, gridRow, backgroundImage: dailyEdgeBackground }}
            title={`${event.person}\n${event.vessel} · ${planningStatusDisplayLabel(displayStatus)} · ${planningConfirmationLabel(event.confirmationStatus)}\n${formatPlanningDate(startsOn)} → ${formatPlanningDate(endsOn)}`}
            type="button"
          >
            {first && eventEditable && event.kind !== 'day' ? <span aria-hidden="true" className="planning-resize-handle is-start" onPointerDown={(pointerEvent) => beginResize(pointerEvent, event, 'start')} /> : null}
            {placement.span >= 2 && !hierarchy && !hasDailyGrid ? <span>{event.status === 'En Mer' ? event.vessel : planningStatusDisplayLabel(event.status)}</span> : null}
            {event.confirmationStatus === 'provisional' ? <span className="planning-provisional-mark">P</span> : null}
            {event.comments ? <span aria-label="Cette période contient une annotation" className="planning-annotation-dot" /> : null}
            {last && eventEditable && event.kind !== 'day' ? <span aria-hidden="true" className="planning-resize-handle is-end" onPointerDown={(pointerEvent) => beginResize(pointerEvent, event, 'end')} /> : null}
          </button>
          {hasDailyGrid ? days.map((day, dayIndex) => {
            if (day.date < segmentStartDate || day.date > segmentEndDate) return null;
            if (event.personId === null || event.vesselId === null) return null;
            const cellKey = planningGridCellKey(lane.key, day.date);
            const storedCell: PlanningGridCell = {
              key: cellKey,
              laneKey: lane.key,
              workDate: day.date,
              personId: event.personId,
              person: event.person,
              vesselId: event.vesselId,
              vessel: event.vessel,
              watchGroup: event.board,
              functionLabel: planningEventFunctionOnDate(event, day.date),
              assignmentId: event.assignmentId || null,
              eventId: event.id,
              status: normalizePlanningGridStatus(event.dailyStatuses?.[day.date] || event.status, event.vessel),
              note: event.dailyNotes?.[day.date] || '',
              isConflict: conflictDates.has(day.date),
            };
            const cell = selectedGridCells.get(cellKey) || storedCell;
            const adjacentCell = (date: string): PlanningGridCell | null => {
              if (date < segmentStartDate || date > segmentEndDate) return null;
              const adjacentKey = planningGridCellKey(lane.key, date);
              return selectedGridCells.get(adjacentKey) || {
                ...storedCell,
                key: adjacentKey,
                workDate: date,
                functionLabel: planningEventFunctionOnDate(event, date),
                status: normalizePlanningGridStatus(event.dailyStatuses?.[date] || event.status, event.vessel),
                note: event.dailyNotes?.[date] || '',
                isConflict: conflictDates.has(date),
              };
            };
            const segmentStart = !planningGridCellsShareSegment(adjacentCell(addPlanningDays(day.date, -1)), cell);
            const segmentEnd = !planningGridCellsShareSegment(cell, adjacentCell(addPlanningDays(day.date, 1)));
            const documentAlert = event.personId === null ? '' : documentAlertsByPerson.get(event.personId)?.get(day.date) || '';
            const hasStaffingAlert = staffingAlertKeys.has(planningStaffingBoardKey(event.vesselId, event.board, day.date));
            return (
              <button
                aria-label={`${hasStaffingAlert ? 'Écart vis-à-vis de la Décision d’effectif. ' : ''}${cell.isConflict ? 'Conflit. ' : ''}${documentAlert ? `${documentAlert}. ` : ''}Modifier le statut et le commentaire du ${dateLabels.get(day.date)} pour ${lane.label}`}
                className={`planning-assignment-note-cell is-${planningStatusTone(selectedGridCells.get(cellKey)?.status ?? event.dailyStatuses?.[day.date] ?? event.status)}${selectedGridCells.has(cellKey) ? ' is-selected' : ''}${cutGridCellKeys.has(cellKey) ? ' is-cut' : ''}${cell.isConflict ? ' has-conflict' : ''}${hasStaffingAlert ? ' has-staffing-alert' : ''}${documentAlert ? ' has-expired-document' : ''}${day.date === event.startsOn ? ' is-first' : ''}${day.date === event.endsOn ? ' is-last' : ''}${segmentStart ? ' is-segment-start' : ''}${segmentEnd ? ' is-segment-end' : ''}`}
                data-planning-grid-cell={cellKey}
                disabled={!editable}
                key={`${event.id}-${day.date}`}
                onClick={(noteEvent) => {
                  noteEvent.preventDefault();
                  noteEvent.stopPropagation();
                  if (hasStaffingAlert && onStaffingAlertCellClick && !noteEvent.ctrlKey && !noteEvent.metaKey) {
                    onSelect(event.id);
                    onStaffingAlertCellClick(cell);
                    return;
                  }
                  const gridCellHandled = onGridCellClick?.(cell, noteEvent) || false;
                  if (gridCellHandled && (noteEvent.ctrlKey || noteEvent.metaKey || !cell.isConflict)) {
                    onSelect(event.id);
                    return;
                  }
                  if (cell.isConflict && onConflictCellClick && !noteEvent.ctrlKey && !noteEvent.metaKey) {
                    scheduleConflictClick(cell, event.id);
                    return;
                  }
                  onSelect(event.id);
                }}
                onContextMenu={(contextEvent) => {
                  if (!editable || !onEditDayState) return;
                  contextEvent.preventDefault();
                  contextEvent.stopPropagation();
                  cancelPendingConflictClick();
                  onSelect(event.id);
                  onEditDayState(event, day.date);
                }}
                onDoubleClick={(doubleClickEvent) => {
                  cancelPendingConflictClick();
                  doubleClickEvent.stopPropagation();
                  onOpen(event);
                }}
                style={{ gridColumn: dayIndex + 2, gridRow }}
                title={[cell.functionLabel, hasStaffingAlert ? 'Écart vis-à-vis de la Décision d’effectif — confirmation administrateur requise' : '', documentAlert, cell.isConflict ? `Conflit d'affectation — ${cell.note || 'aucun commentaire'}` : cell.note || 'Case sans commentaire'].filter(Boolean).join('\n')}
                type="button"
              >{cell.note}{documentAlert ? <FileWarning aria-hidden="true" className="planning-expired-document-icon" size={13} /> : null}{hasStaffingAlert ? <AlertTriangle aria-hidden="true" className="planning-staffing-alert-icon" size={13} /> : null}{cell.isConflict ? <AlertTriangle aria-hidden="true" className="planning-grid-conflict-icon" size={13} /> : null}</button>
            );
          }) : null}
          {hasDailyGrid && continuousDailyStatus && !hasVisibleDailyNotes && placement.span >= 2 ? (
            <span
              aria-hidden="true"
              className="planning-fleet-assignment-label"
              style={{ gridColumn: `${placement.start + 1} / span ${placement.span}`, gridRow }}
            >
              {continuousDailyStatus === 'En Mer' ? event.vessel : planningStatusDisplayLabel(continuousDailyStatus)}
            </span>
          ) : null}
          </Fragment>
        );
      })}
      {temporarySegments.map((segment) => {
        const placement = dateGridPlacement(segment.startsOn, segment.endsOn, days);
        if (!placement) return null;
        const label = `Fonction temporaire : ${segment.functionLabel}, du ${formatPlanningDate(segment.startsOn)} au ${formatPlanningDate(segment.endsOn)}`;
        return <span aria-label={label} className="planning-temporary-function-label" key={`function-${segment.id}-${segment.startsOn}`}
          style={{ gridColumn: `${placement.start + 1} / span ${placement.span}`, gridRow: 1 }} title={label}>
          {placement.span * dayWidth >= segment.functionLabel.length * 6 + 12 ? segment.functionLabel : planningShortFunctionLabel(segment.functionLabel)}
        </span>;
      })}
      {trainingCells.length && onShowTraining ? <PlanningTrainingCells cells={trainingCells} person={lane.label} onShow={onShowTraining} /> : null}
      {laneAbsences.map((absence, index) => {
        const placement = dateGridPlacement(absence.startsOn, absence.endsOn, days);
        if (!placement) return null;
        const pluralLabel = planningAbsenceUsesPluralLabel(absence.absenceType);
        const movable = canMoveApprovedAbsences && absence.status === 'approved' && ['leave', 'rtt'].includes(absence.absenceType);
        const statusLabel = absence.status === 'approved'
          ? pluralLabel ? 'Validés' : 'Validée'
          : absence.status === 'rejected'
            ? pluralLabel ? 'Refusés' : 'Refusée'
            : absence.status === 'cancelled'
              ? pluralLabel ? 'Annulés' : 'Annulée'
              : 'À valider';
        return (
          <button
            aria-label={`${planningAbsenceTypeLabel(absence.absenceType)} ${statusLabel.toLocaleLowerCase('fr-FR')} du ${formatPlanningDate(absence.startsOn)} au ${formatPlanningDate(absence.endsOn)}`}
            aria-busy={pendingId === `absence-${absence.id}`}
            className={`planning-absence-bar is-${absence.status} is-${absence.absenceType}${movable ? ' is-editable' : ''}${draggingAbsenceId === absence.id ? ' is-dragging' : ''}${pendingId === `absence-${absence.id}` ? ' is-pending' : ''}`}
            draggable={movable && pendingId !== `absence-${absence.id}`}
            key={`absence-${absence.id}`}
            onClick={(clickEvent) => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                clickEvent.preventDefault();
                return;
              }
              onOpenAbsence?.(absence);
            }}
            onDragEnd={() => {
              setDraggingAbsenceId(null);
              setMovePreview(null);
              window.setTimeout(() => { suppressClickRef.current = false; }, 0);
            }}
            onDragStart={(dragEvent) => {
              suppressClickRef.current = true;
              setDraggingAbsenceId(absence.id);
              dragEvent.dataTransfer.effectAllowed = 'move';
              dragEvent.dataTransfer.setData('application/x-seapilot-approved-absence', String(absence.id));
            }}
            style={{ gridColumn: `${placement.start + 1} / span ${placement.span}`, gridRow: absenceRows[index] }}
            title={`${planningAbsenceTypeLabel(absence.absenceType)} · ${statusLabel}\n${formatPlanningDate(absence.startsOn)} → ${formatPlanningDate(absence.endsOn)}${absence.reason ? `\n${absence.reason}` : ''}${movable ? `\nGlissez pour déplacer ces ${planningAbsenceTypeLabel(absence.absenceType).toLocaleLowerCase('fr-FR')} validés.` : ''}`}
            type="button"
          >
            <CalendarOff aria-hidden="true" size={12} />
            <span>{planningAbsenceTypeLabel(absence.absenceType)}</span>
          </button>
        );
      })}
    </div>
  );
}
