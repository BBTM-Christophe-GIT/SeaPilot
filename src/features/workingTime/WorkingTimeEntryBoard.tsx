import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  CheckCircle2,
  PenLine,
  Save,
  Send,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppContextMenu, AppContextMenuItem, type AppContextMenuPosition } from '../../components/AppContextMenu';
import type { WorkingTimeInterval } from './workingTimeModel';
import { workingTimeEntryAmplitude } from './preview/workingTimePreviewProjection';
import {
  fetchWorkingTimePhasesRecommendation,
  workingTimeErrorMessage,
  type WorkingTimeEntryRecommendation,
  type WorkingTimePhaseInput,
} from './workingTimeQueries';

export interface WorkingTimeRollingWindowMarker {
  description: string;
  endLabel: string;
  endMinute: number;
  startLabel: string;
}

export interface WorkingTimeEntryGraphPreview {
  workLimitMarkerMinute: number | null;
  excessRanges: { startMinute: number; endMinute: number }[];
  windowLabel: string;
  workTotalLabel: string;
  excessLabel: string | null;
  isProjected: boolean;
  phaseLabels?: { startMinute: number; endMinute: number; label: string; isPending: boolean }[];
  ruleAlerts?: string[];
  /** Optional informational copy for preview views that are not compliance checks. */
  summaryLabel?: string;
  contextNotes?: string[];
  analysisStatusLabel?: string;
}

interface WorkingTimeEntryBoardProps {
  client: SupabaseClient;
  personId: number;
  periodStart: string;
  periodEnd: string;
  intervals: WorkingTimeInterval[];
  canEdit: boolean;
  canEditRecorded?: boolean;
  readOnlyReason?: string;
  isSaving: boolean;
  startsAt: string;
  endsAt: string;
  planningVesselId: number | null;
  planningWatchGroup: string | null;
  planningContextLoading?: boolean;
  comment: string;
  editingIntervalId: number | null;
  pendingPhases?: WorkingTimePhaseInput[];
  nonCompliantDates?: string[];
  selectedDay?: string;
  approverName?: string | null;
  hasRecordedPeriods?: boolean;
  showSaveDraft?: boolean;
  showSubmitToCaptain?: boolean;
  submitDisabled?: boolean;
  showValidate?: boolean;
  validateDisabled?: boolean;
  rollingWindow?: WorkingTimeRollingWindowMarker | null;
  previewGraph?: WorkingTimeEntryGraphPreview;
  allowPhaseResize?: boolean;
  minimumRestHours?: number;
  preserveDayDrafts?: boolean;
  analysisRefreshKey?: string;
  externalAnalysis?: { result: WorkingTimeEntryRecommendation | null; loading: boolean; error: string | null; retry: () => void };
  onStartsAtChange: (value: string) => void;
  onEndsAtChange: (value: string) => void;
  onCommentChange: (value: string) => void;
  onPendingPhasesChange?: (phases: WorkingTimePhaseInput[]) => void;
  onTimelineGestureChange?: (active: boolean) => void;
  onSelectedDayChange?: (day: string) => void;
  onSubmit: (phases: WorkingTimePhaseInput[], intent: 'save-correction' | 'save-draft' | 'submit-day' | 'validate-day') => void;
  onCancelEdit: () => void;
  onEditInterval?: (interval: WorkingTimeInterval) => void;
  onRequestVoid?: (interval: WorkingTimeInterval) => void;
}

const pad = (value: number) => String(value).padStart(2, '0');
const MINUTES_PER_DAY = 24 * 60;
const NORMAL_AMPLITUDE_SECONDS = 12 * 3600;
const MAXIMUM_AMPLITUDE_SECONDS = 14 * 3600;
const EMPTY_PHASES: WorkingTimePhaseInput[] = [];

function addDays(value: string, amount: number): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + amount);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function periodDays(start: string, end: string): string[] {
  const values: string[] = [];
  for (let current = start; current <= end && values.length < 31; current = addDays(current, 1)) values.push(current);
  return values;
}

function slotLocalValue(day: string, slot: number): string {
  if (slot === 48) return `${addDays(day, 1)}T00:00`;
  const minutes = slot * 30;
  return `${day}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

function timelinePosition(timestamp: number, day: { startMs: number; endMs: number }): number {
  if (timestamp <= day.startMs) return 0;
  if (timestamp >= day.endMs) return 100;
  const local = new Date(timestamp);
  return (local.getHours() * 60 + local.getMinutes() + local.getSeconds() / 60) / MINUTES_PER_DAY * 100;
}

function formatDuration(seconds: number): string {
  const safeSeconds = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  return `${hours} h ${pad(minutes)}`;
}

function minuteLabel(value: number): string {
  const minutes = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(value)));
  return `${pad(Math.floor(minutes / 60))} h ${pad(minutes % 60)}`;
}

function formatDateTime(value: string | null): string {
  if (!value) return 'À déterminer';
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

function dateLabel(value: string): { weekday: string; day: string } {
  const date = new Date(`${value}T12:00:00`);
  return {
    weekday: new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(date).replace('.', ''),
    day: new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' }).format(date).replace('.', ''),
  };
}

function validProposal(startsAt: string, endsAt: string): boolean {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  return Boolean(startsAt && endsAt && Number.isFinite(start) && Number.isFinite(end) && end > start && end - start <= 86_400_000);
}

function mergePhases(phases: WorkingTimePhaseInput[]): WorkingTimePhaseInput[] {
  return phases
    .filter((phase) => validProposal(phase.startsAt, phase.endsAt))
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt))
    .reduce<WorkingTimePhaseInput[]>((merged, phase) => {
      const previous = merged.at(-1);
      if (!previous || phase.startsAt > previous.endsAt) {
        merged.push({ ...phase });
        return merged;
      }
      previous.endsAt = previous.endsAt > phase.endsAt ? previous.endsAt : phase.endsAt;
      return merged;
    }, []);
}

export function WorkingTimeEntryBoard({
  client,
  personId,
  periodStart,
  periodEnd,
  intervals,
  canEdit,
  canEditRecorded = canEdit,
  readOnlyReason = 'Cette journée est en lecture seule pour son statut actuel.',
  isSaving,
  startsAt,
  endsAt,
  planningVesselId,
  planningWatchGroup,
  planningContextLoading = false,
  comment,
  editingIntervalId,
  pendingPhases = EMPTY_PHASES,
  nonCompliantDates = [],
  selectedDay: controlledSelectedDay,
  approverName = null,
  hasRecordedPeriods = false,
  showSaveDraft = false,
  showSubmitToCaptain = false,
  submitDisabled = false,
  showValidate = false,
  validateDisabled = false,
  rollingWindow = null,
  previewGraph,
  allowPhaseResize = false,
  minimumRestHours,
  preserveDayDrafts = false,
  analysisRefreshKey = '',
  externalAnalysis,
  onStartsAtChange,
  onEndsAtChange,
  onCommentChange,
  onPendingPhasesChange = () => undefined,
  onTimelineGestureChange,
  onSelectedDayChange = () => undefined,
  onSubmit,
  onCancelEdit,
  onEditInterval = () => undefined,
  onRequestVoid = () => undefined,
}: WorkingTimeEntryBoardProps) {
  const days = useMemo(() => periodDays(periodStart, periodEnd), [periodEnd, periodStart]);
  const nonCompliantDaySet = useMemo(() => new Set(nonCompliantDates), [nonCompliantDates]);
  const selectedDay = controlledSelectedDay || startsAt.slice(0, 10) || days[0] || periodStart;
  const dayBounds = useMemo(() => ({
    startMs: Date.parse(slotLocalValue(selectedDay, 0)),
    endMs: Date.parse(slotLocalValue(selectedDay, 48)),
  }), [selectedDay]);
  const [recommendation, setRecommendation] = useState<WorkingTimeEntryRecommendation | null>(null);
  const [resolvedRecommendationKey, setResolvedRecommendationKey] = useState('');
  const [recommendationClient, setRecommendationClient] = useState<SupabaseClient | null>(null);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [recommendationErrorKey, setRecommendationErrorKey] = useState('');
  const [recommendationAttempt, setRecommendationAttempt] = useState(0);
  const [isCalculating, setIsCalculating] = useState(false);
  const [activePendingIndex, setActivePendingIndex] = useState<number | null>(null);
  const [recordedMenu, setRecordedMenu] = useState<{ intervalId: number; position: AppContextMenuPosition; slot: number } | null>(null);
  const drag = useRef<{ pointerId: number; first: number; last: number; startsAt: string; endsAt: string; preserveOnClick: boolean } | null>(null);
  const resizeDrag = useRef<{
    pointerId: number;
    index: number;
    edge: 'start' | 'end';
    lastSlot: number;
    initialSlot: number;
    pointerStartX: number;
    phases: WorkingTimePhaseInput[];
    startsAt: string;
    endsAt: string;
    activeIndex: number | null;
  } | null>(null);
  const dayButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const slotRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const commentInputRef = useRef<HTMLInputElement>(null);
  const amplitudePromptId = useId();
  const timezoneName = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
  const activePhase = useMemo(() => validProposal(startsAt, endsAt) ? { startsAt, endsAt } : null, [startsAt, endsAt]);
  const combinedPhases = useMemo(() => {
    if (editingIntervalId) return activePhase ? [activePhase] : [];
    if (pendingPhases.length) return [...pendingPhases].sort((left, right) => left.startsAt.localeCompare(right.startsAt));
    return activePhase ? [activePhase] : [];
  }, [activePhase, editingIntervalId, pendingPhases]);
  const amplitudeHistory = useMemo(() => intervals.filter((interval) => interval.id !== editingIntervalId), [editingIntervalId, intervals]);
  const submissionAmplitude = useMemo(() => canEdit
    ? workingTimeEntryAmplitude({ history: amplitudeHistory, phases: combinedPhases, restHours: minimumRestHours }) : null,
    [amplitudeHistory, canEdit, combinedPhases, minimumRestHours]);
  const projectedAmplitude = useMemo(() => {
    // The live selection is visible before a drag or keyboard selection is committed.
    return canEdit && activePhase && !combinedPhases.some((phase) => phase.startsAt <= activePhase.startsAt && phase.endsAt >= activePhase.endsAt)
      ? workingTimeEntryAmplitude({ history: amplitudeHistory, phases: [...combinedPhases, activePhase], restHours: minimumRestHours })
      : submissionAmplitude;
  }, [activePhase, amplitudeHistory, canEdit, combinedPhases, minimumRestHours, submissionAmplitude]);
  const recordedAmplitude = useMemo(() => projectedAmplitude ? null
    : workingTimeEntryAmplitude({ history: intervals, recordedDay: dayBounds, restHours: minimumRestHours }),
    [dayBounds, intervals, minimumRestHours, projectedAmplitude]);
  const amplitude = projectedAmplitude ?? recordedAmplitude;
  const amplitudeSeconds = amplitude?.seconds ?? 0;
  const amplitudeCommentRequired = !editingIntervalId && (submissionAmplitude?.seconds ?? 0) > NORMAL_AMPLITUDE_SECONDS;
  const amplitudeCommentPrompt = !editingIntervalId && (projectedAmplitude?.seconds ?? 0) > NORMAL_AMPLITUDE_SECONDS;
  const amplitudeLimitExceeded = amplitudeSeconds > MAXIMUM_AMPLITUDE_SECONDS;
  const amplitudeLabel = formatDuration(Math.ceil(amplitudeSeconds / 60) * 60);
  const amplitudeSourceLabel = recordedAmplitude ? 'Amplitude enregistrée' : 'Amplitude prévue';
  const amplitudeStart = amplitude ? timelinePosition(amplitude.startMs, dayBounds) : 0;
  const amplitudeEnd = amplitude ? timelinePosition(amplitude.endMs, dayBounds) : 0;
  const normalThreshold = amplitude ? amplitude.startMs + NORMAL_AMPLITUDE_SECONDS * 1000 : null;
  const maximumThreshold = amplitude ? amplitude.startMs + MAXIMUM_AMPLITUDE_SECONDS * 1000 : null;
  const isOnTimeline = (timestamp: number) => timestamp >= dayBounds.startMs && timestamp <= dayBounds.endMs;
  const phasesOverlap = combinedPhases.some((phase, index) => index > 0
    && new Date(phase.startsAt).getTime() < new Date(combinedPhases[index - 1].endsAt).getTime());
  const phasesConflictExisting = combinedPhases.some((phase) => intervals.some((interval) => interval.id !== editingIntervalId
    && new Date(phase.startsAt).getTime() < new Date(interval.endsAt).getTime()
    && new Date(phase.endsAt).getTime() > new Date(interval.startsAt).getTime()));
  const recommendationKey = JSON.stringify([personId, combinedPhases, editingIntervalId, planningVesselId, planningWatchGroup, timezoneName, analysisRefreshKey]);
  const hasExternalAnalysis = Boolean(externalAnalysis);
  const currentRecommendation = externalAnalysis ? externalAnalysis.result
    : recommendationClient === client && resolvedRecommendationKey === recommendationKey ? recommendation : null;
  const currentRecommendationError = externalAnalysis ? externalAnalysis.error
    : recommendationClient === client && recommendationErrorKey === recommendationKey ? recommendationError : null;
  const analysisLoading = externalAnalysis ? externalAnalysis.loading : isCalculating;

  useEffect(() => {
    if (hasExternalAnalysis) return;
    if (!combinedPhases.length || phasesOverlap) {
      setRecommendation(null);
      setRecommendationError(null);
      setResolvedRecommendationKey('');
      setIsCalculating(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setIsCalculating(true);
      setRecommendationError(null);
      void fetchWorkingTimePhasesRecommendation(client, {
        personId,
        phases: combinedPhases.map((phase) => ({ startsAt: new Date(phase.startsAt).toISOString(), endsAt: new Date(phase.endsAt).toISOString() })),
        timezoneName,
        vesselId: planningVesselId,
        watchGroup: planningWatchGroup,
        excludeIntervalId: editingIntervalId,
      }).then((result) => {
        if (!cancelled) { setRecommendation(result); setResolvedRecommendationKey(recommendationKey); setRecommendationClient(client); }
      }).catch((error) => {
        if (!cancelled) {
          setRecommendation(null);
          setResolvedRecommendationKey('');
          setRecommendationError(workingTimeErrorMessage(error));
          setRecommendationErrorKey(recommendationKey);
          setRecommendationClient(client);
        }
      }).finally(() => {
        if (!cancelled) setIsCalculating(false);
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [client, combinedPhases, editingIntervalId, hasExternalAnalysis, personId, phasesOverlap, planningVesselId, planningWatchGroup, recommendationAttempt, recommendationKey, timezoneName]);

  const selectedSlots = useMemo(() => {
    const start = new Date(startsAt).getTime();
    const end = new Date(endsAt).getTime();
    return Array.from({ length: 48 }, (_, slot) => {
      const slotStart = new Date(slotLocalValue(selectedDay, slot)).getTime();
      const slotEnd = new Date(slotLocalValue(selectedDay, slot + 1)).getTime();
      return slotStart < end && slotEnd > start;
    });
  }, [endsAt, selectedDay, startsAt]);

  const recordedIntervalBySlot = useMemo(() => Array.from({ length: 48 }, (_, slot) => {
    const slotStart = new Date(slotLocalValue(selectedDay, slot)).getTime();
    const slotEnd = new Date(slotLocalValue(selectedDay, slot + 1)).getTime();
    return intervals.find((interval) => interval.id !== editingIntervalId
      && slotStart < new Date(interval.endsAt).getTime()
      && slotEnd > new Date(interval.startsAt).getTime()) || null;
  }), [editingIntervalId, intervals, selectedDay]);
  const menuInterval = recordedMenu && intervals.find((interval) => interval.id === recordedMenu.intervalId);
  const editedInterval = editingIntervalId && intervals.find((interval) => interval.id === editingIntervalId);
  const editedRange = activePhase ?? editedInterval;
  const editedRangeStart = editedRange ? timelinePosition(Date.parse(editedRange.startsAt), dayBounds) : 0;
  const editedRangeEnd = editedRange ? timelinePosition(Date.parse(editedRange.endsAt), dayBounds) : 0;
  const closeRecordedMenu = useCallback(() => {
    setRecordedMenu(null);
    if (recordedMenu) slotRefs.current[recordedMenu.slot]?.focus({ preventScroll: true });
  }, [recordedMenu]);

  useEffect(() => { setRecordedMenu(null); }, [canEditRecorded, client, editingIntervalId, isSaving, personId, selectedDay]);
  // Retire the previous day's or permission state's listeners before the new grid
  // can receive a pointerdown. A passive cleanup can erase the new drag mid-selection.
  useLayoutEffect(() => {
    const clearGesture = () => {
      if (!drag.current && !resizeDrag.current) return;
      drag.current = null;
      resizeDrag.current = null;
      onTimelineGestureChange?.(false);
    };
    const finish = (event: PointerEvent) => {
      if (drag.current?.pointerId === event.pointerId || resizeDrag.current?.pointerId === event.pointerId) clearGesture();
    };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', clearGesture);
    return () => {
      clearGesture();
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', clearGesture);
    };
  }, [client, personId, selectedDay, editingIntervalId, canEdit, isSaving, onTimelineGestureChange]);
  useEffect(() => {
    dayButtonRefs.current.get(selectedDay)?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [selectedDay]);

  const pendingSlots = useMemo(() => Array.from({ length: 48 }, (_, slot) => {
    const slotStart = new Date(slotLocalValue(selectedDay, slot)).getTime();
    const slotEnd = new Date(slotLocalValue(selectedDay, slot + 1)).getTime();
    return pendingPhases.some((phase) => slotStart < new Date(phase.endsAt).getTime()
      && slotEnd > new Date(phase.startsAt).getTime());
  }), [pendingPhases, selectedDay]);

  function selectSlots(first: number, last: number) {
    if (!canEdit || isSaving) return;
    const from = Math.max(0, Math.min(first, last));
    const to = Math.min(48, Math.max(first, last) + 1);
    onStartsAtChange(slotLocalValue(selectedDay, from));
    onEndsAtChange(slotLocalValue(selectedDay, to));
  }

  function pointedSlot(event: React.PointerEvent<HTMLButtonElement>, fallback: number): number | null {
    // Captured touch events keep their original target while the finger moves.
    if (typeof document.elementFromPoint !== 'function') return fallback;
    const button = document.elementFromPoint(event.clientX, event.clientY)?.closest('button');
    const slot = slotRefs.current.findIndex((candidate) => candidate === button);
    return slot >= 0 ? slot : null;
  }

  function cancelDrag(event: React.PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    onTimelineGestureChange?.(false);
    if (!canEdit || isSaving) return;
    onStartsAtChange(current.startsAt);
    onEndsAtChange(current.endsAt);
  }

  function commitSlots(first: number, last: number) {
    if (!canEdit || isSaving) return;
    const from = Math.max(0, Math.min(first, last));
    const to = Math.min(48, Math.max(first, last) + 1);
    const phase = { startsAt: slotLocalValue(selectedDay, from), endsAt: slotLocalValue(selectedDay, to) };
    onStartsAtChange(phase.startsAt);
    onEndsAtChange(phase.endsAt);
    if (editingIntervalId) return;

    const merged = mergePhases([...pendingPhases, phase]);
    onPendingPhasesChange(merged);
    const nextActiveIndex = merged.findIndex((candidate) => candidate.startsAt <= phase.startsAt && candidate.endsAt >= phase.endsAt);
    setActivePendingIndex(nextActiveIndex >= 0 ? nextActiveIndex : null);
    if (nextActiveIndex >= 0) {
      onStartsAtChange(merged[nextActiveIndex].startsAt);
      onEndsAtChange(merged[nextActiveIndex].endsAt);
    }
  }

  function boundarySlot(value: string): number | null {
    const boundary = new Date(value);
    const dayStart = new Date(slotLocalValue(selectedDay, 0)).getTime();
    const dayEnd = new Date(slotLocalValue(selectedDay, 48)).getTime();
    const time = boundary.getTime();
    if (!Number.isFinite(time) || time < dayStart || time > dayEnd) return null;
    return time === dayEnd ? 48 : boundary.getHours() * 2 + boundary.getMinutes() / 30;
  }

  function resizeSlotAtPointer(clientX: number, fallbackSlot: number, pointerStartX: number, initialSlot: number): number {
    const first = slotRefs.current[0]?.getBoundingClientRect();
    const last = slotRefs.current[47]?.getBoundingClientRect();
    const grid = timelineRef.current?.getBoundingClientRect();
    const left = first && first.width > 0 ? first.left : grid?.left;
    const right = last && last.width > 0 ? last.right : grid?.right;
    if (left === undefined || right === undefined || right <= left || !Number.isFinite(clientX)) return fallbackSlot;
    return Math.max(0, Math.min(48, initialSlot + Math.round((clientX - pointerStartX) / (right - left) * 48)));
  }

  function resizePhaseBoundary(index: number, edge: 'start' | 'end', targetSlot: number) {
    if (!allowPhaseResize || !canEdit || isSaving || editingIntervalId) return;
    const phase = pendingPhases[index];
    if (!phase) return;
    // Restrict the moving edge to free half-hour boundaries. Keeping the other
    // phases intact avoids silently merging or discarding an unsaved period.
    const obstacles = [
      ...pendingPhases.filter((_, phaseIndex) => phaseIndex !== index),
      ...intervals,
    ].map((obstacle) => ({ start: new Date(obstacle.startsAt).getTime(), end: new Date(obstacle.endsAt).getTime() }));
    const permittedSlots = Array.from({ length: 49 }, (_, slot) => slot).filter((slot) => {
      const candidate = { ...phase, [edge === 'start' ? 'startsAt' : 'endsAt']: slotLocalValue(selectedDay, slot) };
      const start = new Date(candidate.startsAt).getTime();
      const end = new Date(candidate.endsAt).getTime();
      return validProposal(candidate.startsAt, candidate.endsAt) && end - start >= 30 * 60 * 1000
        && !obstacles.some((obstacle) => start < obstacle.end && end > obstacle.start);
    });
    if (!permittedSlots.length) return;
    const nearest = permittedSlots.reduce((best, slot) => Math.abs(slot - targetSlot) < Math.abs(best - targetSlot) ? slot : best);
    const next = { ...phase, [edge === 'start' ? 'startsAt' : 'endsAt']: slotLocalValue(selectedDay, nearest) };
    setActivePendingIndex(index);
    onStartsAtChange(next.startsAt);
    onEndsAtChange(next.endsAt);
    if (next.startsAt !== phase.startsAt || next.endsAt !== phase.endsAt) {
      onPendingPhasesChange(pendingPhases.map((candidate, phaseIndex) => phaseIndex === index ? next : candidate));
    }
  }

  function finishPhaseResize(element: HTMLButtonElement, pointerId: number, cancelled: boolean) {
    const activeDrag = resizeDrag.current;
    if (!activeDrag || activeDrag.pointerId !== pointerId) return;
    resizeDrag.current = null;
    if (cancelled && canEdit && !isSaving) {
      onPendingPhasesChange(activeDrag.phases);
      onStartsAtChange(activeDrag.startsAt);
      onEndsAtChange(activeDrag.endsAt);
      setActivePendingIndex(activeDrag.activeIndex);
    }
    if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
    onTimelineGestureChange?.(false);
  }

  function handleResizeKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number, edge: 'start' | 'end', slot: number) {
    if (event.key === 'Escape' && resizeDrag.current) {
      event.preventDefault();
      finishPhaseResize(event.currentTarget, resizeDrag.current.pointerId, true);
      return;
    }
    if (resizeDrag.current) return;
    const target = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? slot - 1
      : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? slot + 1
        : event.key === 'Home' ? 0 : event.key === 'End' ? 48 : null;
    if (target === null) return;
    event.preventDefault();
    resizePhaseBoundary(index, edge, target);
  }

  function removePendingPhase(index: number) {
    const remaining = pendingPhases.filter((_, phaseIndex) => phaseIndex !== index);
    onPendingPhasesChange(remaining);
    const nextIndex = remaining.length ? Math.min(index, remaining.length - 1) : null;
    setActivePendingIndex(nextIndex);
    if (nextIndex !== null) {
      onStartsAtChange(remaining[nextIndex].startsAt);
      onEndsAtChange(remaining[nextIndex].endsAt);
    } else {
      onStartsAtChange(`${selectedDay}T00:00`);
      onEndsAtChange(`${selectedDay}T00:00`);
    }
  }

  function selectDay(day: string) {
    onSelectedDayChange(day);
    if (preserveDayDrafts) { setActivePendingIndex(null); return; }
    if (!validProposal(startsAt, endsAt)) {
      setActivePendingIndex(null);
      onStartsAtChange(`${day}T00:00`);
      onEndsAtChange(`${day}T00:00`);
      return;
    }
    const startTime = startsAt.slice(11, 16) || '08:00';
    const endTime = endsAt.slice(11, 16) || '16:00';
    const crossesMidnight = endsAt.slice(0, 10) > startsAt.slice(0, 10) || endTime <= startTime;
    setActivePendingIndex(null);
    onStartsAtChange(`${day}T${startTime}`);
    onEndsAtChange(`${crossesMidnight ? addDays(day, 1) : day}T${endTime}`);
  }

  function openRecordedMenu(interval: WorkingTimeInterval, slot: number, position: AppContextMenuPosition) {
    if (!canEditRecorded || isSaving || drag.current || resizeDrag.current) return;
    setRecordedMenu({ intervalId: interval.id, slot, position });
  }

  function selectRecordedInterval(interval: WorkingTimeInterval) {
    if (canEditRecorded && !isSaving && interval.id !== editingIntervalId && !drag.current && !resizeDrag.current) onEditInterval(interval);
  }

  function handleSlotKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, slot: number, recordedInterval: WorkingTimeInterval | null) {
    const activation = event.key === 'Enter' || event.key === ' ';
    const contextInterval = recordedInterval ?? (selectedSlots[slot] ? editedInterval : null);
    if (contextInterval && canEditRecorded && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      openRecordedMenu(contextInterval, slot, { x: bounds.left, y: bounds.bottom });
      return;
    }
    if (recordedInterval && activation) {
      event.preventDefault();
      selectRecordedInterval(recordedInterval);
      return;
    }
    if (activation && editedInterval && selectedSlots[slot]) {
      event.preventDefault();
      return;
    }
    let target: number;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') target = Math.min(47, slot + 1);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') target = Math.max(0, slot - 1);
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = 47;
    else if (activation) {
      event.preventDefault();
      const selectionStart = selectedSlots.findIndex(Boolean);
      const selectionEnd = selectedSlots.lastIndexOf(true);
      if (selectionStart >= 0 && selectedSlots[slot]) commitSlots(selectionStart, selectionEnd);
      else commitSlots(slot, slot);
      return;
    } else return;
    event.preventDefault();
    if (event.shiftKey) {
      const selectionStart = selectedSlots.findIndex(Boolean);
      selectSlots(selectionStart >= 0 ? selectionStart : slot, target);
    }
    slotRefs.current[target]?.focus();
  }

  const status = currentRecommendation?.status || 'sans_politique';
  const statusLabel = !currentRecommendation
    ? currentRecommendationError ? 'Analyse indisponible' : combinedPhases.length ? 'Analyse en cours' : 'Sélectionnez une période'
    : status === 'conforme' ? 'Conforme' : status === 'alerte' ? 'Alerte' : status === 'non_conforme' ? 'Non conforme' : 'Politique requise';
  const maxRecommended = currentRecommendation?.alreadyNonCompliant ? 0 : currentRecommendation?.maxAdditionalSeconds || 0;
  // The monthly analysis includes other days and unsaved drafts. Only the
  // recommendation for these phases (or the save RPC) can confirm an overrun.
  const phaseLimitExceeded = !externalAnalysis && currentRecommendation?.status === 'non_conforme'
    && !currentRecommendation.alreadyNonCompliant
    && currentRecommendation.violationCodes.some((code) =>
      ['work_24h', 'work_7d', 'night_work_24h', 'amplitude', 'rest_interval'].includes(code));
  const commentRequired = amplitudeCommentRequired || (!editingIntervalId && combinedPhases.length > 0 && phaseLimitExceeded);
  const selectionBlocked = phasesOverlap || phasesConflictExisting || Boolean(currentRecommendationError)
    || (combinedPhases.length > 0 && (analysisLoading || !currentRecommendation || status === 'sans_politique'));


  return (
    <section aria-labelledby="working-time-entry-title" className={`working-time-entry-board${previewGraph ? ' is-visual-preview' : ''}`}>
      <header className="working-time-entry-heading">
        <div>
          <p>Saisie assistée</p>
          <h4 id="working-time-entry-title">Journée de travail</h4>
        </div>
        <span aria-live="polite" className={`working-time-compliance-badge is-${status}`}>
          {status === 'conforme' ? <CheckCircle2 aria-hidden="true" size={15} /> : <AlertTriangle aria-hidden="true" size={15} />}
          {analysisLoading ? 'Calcul…' : statusLabel}
        </span>
      </header>
      {planningContextLoading && !canEdit ? <p className="working-time-planning-context" role="status">Chargement de l’affectation Planning…</p> : null}

      <div aria-label="Jours du registre" className="working-time-day-strip" role="tablist">
        {days.map((day) => {
          const label = dateLabel(day);
          const isNonCompliant = nonCompliantDaySet.has(day);
          const className = [day === selectedDay ? 'is-active' : '', isNonCompliant ? 'is-non-compliant' : ''].filter(Boolean).join(' ');
          return <button aria-label={`${label.weekday} ${label.day}${isNonCompliant ? ', journée non conforme' : ''}`} aria-selected={day === selectedDay} className={className} key={day} onClick={() => selectDay(day)} ref={(element) => { if (element) dayButtonRefs.current.set(day, element); else dayButtonRefs.current.delete(day); }} role="tab" type="button"><span>{label.weekday}</span><strong>{label.day}</strong></button>;
        })}
      </div>

      <div className="working-time-entry-layout">
        <div className="working-time-timeline-panel">
          <div className="working-time-timeline-legend"><span><i className="is-existing" />Enregistré</span><span><i className="is-pending" />À enregistrer</span><span><i className="is-selected" />Plage active</span>{rollingWindow ? <small className="is-rolling-window"><i />24 h glissantes</small> : <small>{allowPhaseResize ? 'Glissez pour ajouter · ajustez les bords des périodes · pas de 30 min' : 'Glissez plusieurs fois pour ajouter des périodes · pas de 30 min'}</small>}</div>
          <div className="working-time-timeline-track">
            <div className="working-time-timeline-frame">
            <div aria-label={`Grille horaire du ${selectedDay}`} aria-readonly={!canEdit} className="working-time-timeline" ref={timelineRef} role="grid">
              {Array.from({ length: 48 }, (_, slot) => {
                const label = slotLocalValue(selectedDay, slot).slice(11);
                const recordedInterval = recordedIntervalBySlot[slot];
                const contextInterval = recordedInterval ?? (selectedSlots[slot] ? editedInterval : null);
                const className = [recordedInterval ? 'is-occupied' : '', pendingSlots[slot] ? 'is-pending' : '', selectedSlots[slot] ? 'is-selected' : '', slot % 2 === 0 ? 'is-hour' : ''].filter(Boolean).join(' ');
                return (
                  <button
                    aria-expanded={contextInterval && canEditRecorded ? recordedMenu?.slot === slot : undefined}
                    aria-haspopup={contextInterval && canEditRecorded ? 'menu' : undefined}
                    aria-keyshortcuts={contextInterval && canEditRecorded ? 'Shift+F10' : undefined}
                    aria-label={`${label}, ${recordedInterval ? `travail enregistré${canEditRecorded ? ', actions de la plage' : ''}` : pendingSlots[slot] ? 'période à enregistrer' : 'repos'}${selectedSlots[slot] ? ', sélectionné' : ''}`}
                    aria-selected={selectedSlots[slot]}
                    className={className}
                    disabled={!canEdit || isSaving}
                    key={slot}
                    onKeyDown={(event) => handleSlotKeyDown(event, slot, recordedInterval)}
                    onClick={() => { if (recordedInterval) selectRecordedInterval(recordedInterval); }}
                    onContextMenu={(event) => {
                      if (!contextInterval || !canEditRecorded || isSaving) return;
                      event.preventDefault();
                      openRecordedMenu(contextInterval, slot, { x: event.clientX, y: event.clientY });
                    }}
                    onPointerDown={(event) => {
                      if (resizeDrag.current) return;
                      if (!canEdit || isSaving || event.button > 0 || drag.current) return;
                      if (recordedInterval) return;
                      const preserveOnClick = Boolean(editedInterval && selectedSlots[slot]);
                      drag.current = { pointerId: event.pointerId, first: slot, last: slot, startsAt, endsAt, preserveOnClick };
                      onTimelineGestureChange?.(true);
                      event.currentTarget.setPointerCapture?.(event.pointerId);
                      setActivePendingIndex(null);
                      if (!preserveOnClick) selectSlots(slot, slot);
                    }}
                    onPointerEnter={(event) => {
                      if (drag.current && drag.current.pointerId === event.pointerId && drag.current.last !== slot) {
                        drag.current.last = slot; selectSlots(drag.current.first, slot);
                      }
                    }}
                    onPointerMove={(event) => {
                      if (!drag.current || drag.current.pointerId !== event.pointerId) return;
                      const target = pointedSlot(event, slot);
                      if (target !== null && target !== drag.current.last) { drag.current.last = target; selectSlots(drag.current.first, target); }
                    }}
                    onPointerUp={(event) => {
                      const current = drag.current;
                      if (!current || current.pointerId !== event.pointerId) return;
                      const target = pointedSlot(event, slot);
                      drag.current = null;
                      const last = target ?? current.last;
                      if (current.preserveOnClick && last === current.first) {
                        onStartsAtChange(current.startsAt);
                        onEndsAtChange(current.endsAt);
                      } else commitSlots(current.first, last);
                      onTimelineGestureChange?.(false);
                    }}
                    onPointerCancel={cancelDrag}
                    onLostPointerCapture={cancelDrag}
                    ref={(element) => { slotRefs.current[slot] = element; }}
                    role="gridcell"
                    title={contextInterval && canEditRecorded ? 'Clic droit ou Maj+F10 pour ouvrir les actions' : undefined}
                    type="button"
                  >
                    <time>{slot % 2 === 0 ? `${label.slice(0, 2)}h` : ''}</time><span />
                  </button>
                );
              })}
              <time aria-hidden="true" className="working-time-end-hour">24h</time>
              {previewGraph?.phaseLabels?.length ? <div aria-hidden="true" className="working-time-preview-phase-labels" style={{ pointerEvents: 'none' }}>{previewGraph.phaseLabels.map((phase, index) => {
                const start = Math.max(0, Math.min(MINUTES_PER_DAY, phase.startMinute));
                const end = Math.max(start, Math.min(MINUTES_PER_DAY, phase.endMinute));
                if (end <= start) return null;
                return <span className={phase.isPending ? 'is-pending' : ''} key={`${phase.startMinute}-${phase.endMinute}-${index}`} style={{ left: `${start / MINUTES_PER_DAY * 100}%`, width: `${(end - start) / MINUTES_PER_DAY * 100}%` }}>{phase.label}</span>;
              })}</div> : null}
            </div>
            {allowPhaseResize && canEdit && !editingIntervalId && pendingPhases.length ? <div aria-label="Ajuster les périodes à enregistrer" className="working-time-phase-resize-handles" role="group">
              {pendingPhases.flatMap((phase, index) => (['start', 'end'] as const).map((edge) => {
                const value = edge === 'start' ? phase.startsAt : phase.endsAt;
                const slot = boundarySlot(value);
                if (slot === null) return null;
                const timeLabel = slot === 48 ? '24:00' : value.slice(11, 16);
                const edgeLabel = edge === 'start' ? 'début' : 'fin';
                return <button
                  aria-label={`Ajuster ${edge === 'start' ? 'le début' : 'la fin'} de la période ${index + 1}, ${timeLabel}`}
                  className={`working-time-phase-resize-handle is-${edge}`}
                  disabled={isSaving}
                  key={`${index}-${edge}`}
                  onKeyDown={(event) => handleResizeKeyDown(event, index, edge, slot)}
                  onPointerDown={(event) => {
                    if (isSaving || resizeDrag.current || drag.current || event.button !== 0) return;
                    event.preventDefault();
                    resizeDrag.current = {
                      pointerId: event.pointerId, index, edge, lastSlot: slot, initialSlot: slot, pointerStartX: event.clientX,
                      phases: pendingPhases.map((candidate) => ({ ...candidate })), startsAt, endsAt, activeIndex: activePendingIndex,
                    };
                    onTimelineGestureChange?.(true);
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                    event.currentTarget.focus();
                  }}
                  onPointerMove={(event) => {
                    const activeDrag = resizeDrag.current;
                    if (!activeDrag || activeDrag.pointerId !== event.pointerId) return;
                    activeDrag.lastSlot = resizeSlotAtPointer(event.clientX, activeDrag.lastSlot, activeDrag.pointerStartX, activeDrag.initialSlot);
                    resizePhaseBoundary(activeDrag.index, activeDrag.edge, activeDrag.lastSlot);
                  }}
                  onPointerUp={(event) => finishPhaseResize(event.currentTarget, event.pointerId, false)}
                  onPointerCancel={(event) => finishPhaseResize(event.currentTarget, event.pointerId, true)}
                  onLostPointerCapture={(event) => finishPhaseResize(event.currentTarget, event.pointerId, true)}
                  style={{ left: `${slot / 48 * 100}%` }}
                  title={`Glissez pour ajuster ${edge === 'start' ? 'le' : 'la'} ${edgeLabel} · flèches : 30 min · Échap : annuler le glissement`}
                  type="button"
                ><span aria-hidden="true" /><span className="sr-only">{edge === 'start' ? 'Début' : 'Fin'}</span></button>;
              }))}
            </div> : null}
            {canEdit && editedInterval && editedRangeEnd > editedRangeStart ? (
              <button
                aria-label="Retirer la période sélectionnée"
                className="working-time-selected-period-remove"
                disabled={isSaving}
                onClick={() => onRequestVoid(editedInterval)}
                style={{ left: `max(26px, ${editedRangeEnd}%)` }}
                title="Retirer la période sélectionnée"
                type="button"
              ><X aria-hidden="true" size={18} /></button>
            ) : null}
            </div>
            {canEdit || recordedAmplitude ? (
              <div aria-label="Amplitude de travail" className="working-time-amplitude" role="group">
                <div
                  aria-label={amplitudeSourceLabel}
                  aria-valuemax={MAXIMUM_AMPLITUDE_SECONDS / 60}
                  aria-valuemin={0}
                  aria-valuenow={Math.min(MAXIMUM_AMPLITUDE_SECONDS, amplitudeSeconds) / 60}
                  aria-valuetext={amplitudeLabel}
                  className={`working-time-amplitude-rail${amplitudeLimitExceeded ? ' is-exceeded' : amplitudeSeconds > NORMAL_AMPLITUDE_SECONDS ? ' is-emergency' : ''}`}
                  role="meter"
                >
                  {amplitudeEnd > amplitudeStart ? <span aria-hidden="true" className="working-time-amplitude-band" style={{ left: `${amplitudeStart}%`, width: `${amplitudeEnd - amplitudeStart}%` }} /> : null}
                  {normalThreshold !== null && isOnTimeline(normalThreshold) ? <span aria-hidden="true" className="working-time-amplitude-marker is-normal" style={{ left: `${timelinePosition(normalThreshold, dayBounds)}%` }} title="Amplitude normale · 12h00" /> : null}
                  {maximumThreshold !== null && isOnTimeline(maximumThreshold) ? <span aria-hidden="true" className="working-time-amplitude-marker is-maximum" style={{ left: `${timelinePosition(maximumThreshold, dayBounds)}%` }} title="Amplitude maximale · 14h00" /> : null}
                </div>
                <div className="working-time-amplitude-labels">
                  {amplitude ? <strong aria-label={recordedAmplitude ? amplitudeSourceLabel : undefined} className="working-time-amplitude-reading" role={recordedAmplitude ? 'status' : undefined}>{amplitudeSourceLabel} {amplitudeLabel}</strong> : null}
                  <span className="is-normal">Amplitude normale <strong>12h00</strong><small>Sans commentaire d’amplitude</small></span>
                  <span className="is-maximum">Amplitude maximale <strong>14h00</strong><small>Situation d’urgence</small></span>
                </div>
                {amplitudeCommentPrompt || amplitudeLimitExceeded ? (
                  <p className={`working-time-amplitude-prompt${amplitudeLimitExceeded ? ' is-exceeded' : ''}`} id={amplitudePromptId} role="status">
                    {amplitudeLimitExceeded ? 'Amplitude maximale de 14h00 dépassée.' : null}
                    {amplitudeCommentPrompt ? `${amplitudeLimitExceeded ? ' ' : ''}Renseignez un commentaire pour justifier le dépassement de 12h00.` : null}
                  </p>
                ) : null}
              </div>
            ) : null}
            {previewGraph ? (
              <div
                aria-label={`${previewGraph.isProjected ? 'Projection en cours de saisie' : 'Analyse des périodes enregistrées'}. ${previewGraph.windowLabel}. ${previewGraph.workTotalLabel}. ${previewGraph.excessLabel || previewGraph.summaryLabel || 'Aucun dépassement du seuil de travail sur cette fenêtre.'}${previewGraph.workLimitMarkerMinute !== null ? ` Seuil atteint à ${minuteLabel(previewGraph.workLimitMarkerMinute)}.` : ''}${previewGraph.ruleAlerts?.length ? ` ${previewGraph.ruleAlerts.join('. ')}.` : ''}${previewGraph.contextNotes?.length ? ` ${previewGraph.contextNotes.join('. ')}.` : ''}`}
                className="working-time-preview-graph"
                role="img"
              >
                <div aria-hidden="true" className="working-time-preview-range-rail">
                  {previewGraph.excessRanges.map((range, index) => {
                    const start = Math.max(0, Math.min(MINUTES_PER_DAY, range.startMinute));
                    const end = Math.max(start, Math.min(MINUTES_PER_DAY, range.endMinute));
                    if (end <= start) return null;
                    return <span className="working-time-preview-excess-range" key={`${range.startMinute}-${range.endMinute}-${index}`} style={{ left: `${start / MINUTES_PER_DAY * 100}%`, width: `${(end - start) / MINUTES_PER_DAY * 100}%` }} />;
                  })}
                  {previewGraph.workLimitMarkerMinute !== null ? <span className="working-time-preview-limit-marker" style={{ left: `${Math.max(0, Math.min(MINUTES_PER_DAY, previewGraph.workLimitMarkerMinute)) / MINUTES_PER_DAY * 100}%` }}><span>Seuil atteint à {minuteLabel(previewGraph.workLimitMarkerMinute)}</span></span> : null}
                </div>
                <div aria-hidden="true" className="working-time-preview-graph-summary">
                  <span>{previewGraph.windowLabel}</span>
                  <strong>{previewGraph.workTotalLabel}</strong>
                  {previewGraph.excessLabel ? <em>{previewGraph.excessLabel}</em> : null}
                  {previewGraph.ruleAlerts?.map((alert, index) => <span className="working-time-preview-rule-alert" key={`${alert}-${index}`}>{alert}</span>)}
                  {previewGraph.contextNotes?.map((note, index) => <span className="working-time-preview-context-note" key={`${note}-${index}`}>{note}</span>)}
                </div>
              </div>
            ) : null}
            {rollingWindow ? (
              <div
                aria-label="Impact des 24 heures glissantes"
                className="working-time-rolling-window"
                role="status"
                title={rollingWindow.description}
              >
                <span className="sr-only">{rollingWindow.description}</span>
                <div
                  aria-hidden="true"
                  className="working-time-rolling-window-line"
                  style={{ width: `${(Math.max(0, Math.min(MINUTES_PER_DAY, rollingWindow.endMinute)) / MINUTES_PER_DAY) * 100}%` }}
                  title={rollingWindow.description}
                >
                  <span>J−1 {rollingWindow.startLabel}</span>
                  <strong>fin {rollingWindow.endLabel}</strong>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="working-time-recommendation-panel" aria-live="polite">
          {!externalAnalysis && (currentRecommendation?.analysisVersion ?? 0) < 3 ? <div className={`working-time-analysis-bar is-${status}`}>
            <span>Analyse automatique</span>
            <dl>
              <div><dt>Travail sur 7 jours</dt><dd>{currentRecommendation ? formatDuration(currentRecommendation.work7dSeconds) : '—'}</dd></div>
              <div><dt>Repos consécutif actuel</dt><dd>{currentRecommendation ? formatDuration(currentRecommendation.longestRest24hSeconds) : '—'}</dd></div>
              <div><dt>Conformité repos</dt><dd>{statusLabel}</dd></div>
              <div><dt>Repos disponibles</dt><dd>{currentRecommendation ? formatDuration(maxRecommended) : '—'}</dd></div>
              <div><dt>Prochaine reprise</dt><dd>{formatDateTime(currentRecommendation?.nextResumeAt || null)}</dd></div>
            </dl>
          </div> : null}
          {phasesOverlap ? <p className="working-time-message is-error" role="alert">Les phases de travail ne peuvent pas se chevaucher.</p> : null}
          {phasesConflictExisting ? <p className="working-time-message is-error" role="alert">Une phase recouvre un créneau déjà enregistré.</p> : null}
          {currentRecommendationError ? <><p className="working-time-message is-error" role="alert">{currentRecommendationError}</p><button disabled={isSaving} onClick={() => externalAnalysis ? externalAnalysis.retry() : setRecommendationAttempt((value) => value + 1)} type="button">Relancer le calcul</button></> : null}
        </div>
      </div>

      {!editingIntervalId && pendingPhases.length ? <div className="working-time-pending-phases" aria-label="Périodes à enregistrer">{pendingPhases.map((phase, index) => <div className={activePendingIndex === index ? 'is-active' : ''} key={`${phase.startsAt}-${phase.endsAt}`}><button aria-pressed={activePendingIndex === index} disabled={!canEdit || isSaving} onClick={() => { setActivePendingIndex(index); onStartsAtChange(phase.startsAt); onEndsAtChange(phase.endsAt); }} type="button"><strong>Période {index + 1}</strong> {phase.startsAt.slice(11, 16)}–{phase.endsAt.slice(11, 16)}</button><button aria-label={`Retirer la période ${index + 1}`} disabled={!canEdit || isSaving} onClick={() => removePendingPhase(index)} type="button">×</button></div>)}</div> : null}

      {canEdit ? (
        <form className="working-time-interval-form working-time-entry-form" onSubmit={(event) => {
          event.preventDefault();
          if (isSaving || planningContextLoading || selectionBlocked || drag.current || resizeDrag.current) return;
          if (commentRequired && !comment.trim()) {
            commentInputRef.current?.focus();
            return;
          }
          const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          onSubmit(combinedPhases, (submitter?.value || 'save-correction') as 'save-correction' | 'save-draft' | 'submit-day' | 'validate-day');
        }}>
          <label className="is-wide">{commentRequired ? 'Commentaire obligatoire' : 'Commentaire'}<input aria-describedby={amplitudeCommentRequired ? amplitudePromptId : undefined} aria-required={commentRequired} disabled={isSaving} onChange={(event) => onCommentChange(event.target.value)} ref={commentInputRef} required={commentRequired} value={comment} /></label>
          {planningContextLoading
            ? <p className="working-time-planning-context" role="status">Chargement de l’affectation Planning…</p>
            : !planningVesselId
              ? <p className="working-time-planning-context">Aucune affectation Planning pour cette journée. Saisie possible · Approbation : Administrateur, Direction ou Armement.</p>
              : <p className="working-time-planning-context">Affectation Planning appliquée{planningWatchGroup ? ` · ${planningWatchGroup}` : ''}{approverName ? ` · Approbateur : ${approverName}` : ' · Approbation : Administrateur, Direction ou Armement (aucun capitaine disponible)'}</p>}
          <div className="working-time-form-actions">
            {editingIntervalId ? <button disabled={isSaving || !combinedPhases.length || selectionBlocked} type="submit" value="save-correction"><Save aria-hidden="true" size={16} />Enregistrer la correction</button> : null}
            {!editingIntervalId && showSaveDraft ? <button disabled={isSaving || planningContextLoading || !combinedPhases.length || selectionBlocked} type="submit" value="save-draft"><Save aria-hidden="true" size={16} />Enregistrer le brouillon</button> : null}
            {!editingIntervalId && showSubmitToCaptain ? <button disabled={isSaving || planningContextLoading || submitDisabled || (!combinedPhases.length && !hasRecordedPeriods) || selectionBlocked} type="submit" value="submit-day"><Send aria-hidden="true" size={16}/>Valider</button> : null}
            {!editingIntervalId && showValidate ? <button disabled={isSaving || validateDisabled || !hasRecordedPeriods || combinedPhases.length > 0} type="submit" value="validate-day"><UserCheck aria-hidden="true" size={16}/>Valider la journée</button> : null}
            {editingIntervalId ? <button disabled={isSaving} onClick={onCancelEdit} type="button">Annuler</button> : null}
          </div>
        </form>
      ) : <>
        <p className="working-time-lock-note">{readOnlyReason}</p>
        {showSubmitToCaptain || showValidate ? <div className="working-time-form-actions is-readonly">
          {showSubmitToCaptain ? <button disabled={isSaving || planningContextLoading || submitDisabled || !hasRecordedPeriods} onClick={() => onSubmit([], 'submit-day')} type="button"><Send aria-hidden="true" size={16} />Valider</button> : null}
          {showValidate ? <button disabled={isSaving || validateDisabled} onClick={() => onSubmit([], 'validate-day')} type="button"><UserCheck aria-hidden="true" size={16} />Valider la journée</button> : null}
        </div> : null}
      </>}
      {recordedMenu && menuInterval && canEditRecorded && !isSaving ? createPortal(
        <div onKeyDown={(event) => { if (event.key === 'Tab') closeRecordedMenu(); }}>
          <AppContextMenu label="Actions de la plage enregistrée" onClose={closeRecordedMenu} position={recordedMenu.position}>
            <span className="app-context-menu__label">{formatDateTime(menuInterval.startsAt)} → {formatDateTime(menuInterval.endsAt)}</span>
            <AppContextMenuItem onSelect={() => { closeRecordedMenu(); selectRecordedInterval(menuInterval); }}>
              <PenLine aria-hidden="true" size={15} />Corriger
            </AppContextMenuItem>
            <AppContextMenuItem danger onSelect={() => { closeRecordedMenu(); onRequestVoid(menuInterval); }}>
              <Trash2 aria-hidden="true" size={15} />Retirer
            </AppContextMenuItem>
          </AppContextMenu>
        </div>,
        document.body,
      ) : null}
    </section>
  );
}
