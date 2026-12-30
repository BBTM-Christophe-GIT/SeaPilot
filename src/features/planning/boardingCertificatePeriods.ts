import { addPlanningDays, inclusivePlanningDayCount, isPlanningDate, rangesOverlap } from './planningDates';
import { planningEventFunctionOnDate } from './planningFunctions';
import { comparePlanningPersonnelFunctions, getAllPlanningCrewEvents, normalizePlanningText, planningEventAtSeaOn } from './planningModel';
import type { PlanningEmploymentPeriod, PlanningOverview } from './planningQueries';

export interface BoardingCertificateInput {
  personId: number;
  aliasPersonIds?: number[];
  vesselIds: number[];
  functionLabel?: string;
  startsOn?: string;
  endsOn?: string;
  generatedOn?: string;
  contracts?: Pick<PlanningEmploymentPeriod, 'hiredOn' | 'departedOn'>[];
  periods?: BoardingCertificatePeriod[];
}

export interface BoardingCertificatePeriod {
  vesselId: number;
  manual?: boolean;
  startsOn: string;
  endsOn: string;
  functionLabel: string;
  vesselName: string;
  registrationNumber: string;
  dayCount: number;
}

interface DatedService {
  date: string;
  functionLabel: string;
  vesselId: number;
  vesselName: string;
  registrationNumber: string;
}

export function planningServicePeriods(overview: PlanningOverview, personId: number, aliasPersonIds: number[] = []): BoardingCertificatePeriod[] {
  const personIds = new Set([personId, ...aliasPersonIds]);
  const byKey = new Map<string, DatedService>();
  const events = getAllPlanningCrewEvents(overview)
    .filter((event) => event.personId !== null && personIds.has(event.personId)
      && event.vesselId !== null
      && event.confirmationStatus !== 'cancelled')
    .map(event => event.personId === personId ? event : { ...event, personId });
  events.forEach((event) => {
    const vessel = overview.vessels.find((item) => item.id === event.vesselId);
    if (!vessel || !isPlanningDate(event.startsOn) || !isPlanningDate(event.endsOn)) return;
    for (let date = event.startsOn; date <= event.endsOn; date = addPlanningDays(date, 1)) {
      if (!planningEventAtSeaOn(event, date, events)) continue;
      const functionLabel = planningEventFunctionOnDate(event, date).trim();
      const key = date + '|' + vessel.id;
      byKey.set(key, {
        date,
        functionLabel,
        vesselId: vessel.id,
        vesselName: vessel.name,
        registrationNumber: vessel.registrationNumber || '',
      });
    }
  });
  return mergeServicePeriods([...byKey.values()]);
}

function mergeServicePeriods(days: DatedService[]): BoardingCertificatePeriod[] {
  const periods: BoardingCertificatePeriod[] = [];
  const byService = new Map<string, DatedService[]>();
  days.forEach((day) => {
    const key = `${day.vesselId}\u0000${day.functionLabel}`;
    const group = byService.get(key) ?? [];
    group.push(day);
    byService.set(key, group);
  });
  byService.forEach((serviceDays) => {
    for (const day of serviceDays.sort((left, right) => left.date.localeCompare(right.date))) {
      const previous = periods.at(-1);
      const sameService = previous
        && previous.vesselId === day.vesselId
        && previous.functionLabel === day.functionLabel
        && previous.registrationNumber === day.registrationNumber
        && addPlanningDays(previous.endsOn, 1) === day.date;
      if (sameService) {
        previous.endsOn = day.date;
        previous.dayCount = inclusivePlanningDayCount(previous.startsOn, previous.endsOn);
      } else {
        periods.push({
          vesselId: day.vesselId,
          startsOn: day.date,
          endsOn: day.date,
          functionLabel: day.functionLabel,
          vesselName: day.vesselName,
          registrationNumber: day.registrationNumber,
          dayCount: 1,
        });
      }
    }
  });
  return periods;
}

function slicePeriod(period: BoardingCertificatePeriod, startsOn: string, endsOn: string): BoardingCertificatePeriod {
  return { ...period, startsOn, endsOn, dayCount: inclusivePlanningDayCount(startsOn, endsOn) };
}

// A manual start includes the day itself, even if it is the last day on board.
function boardingStart(period: BoardingCertificatePeriod, startsOn?: string) {
  return startsOn && startsOn > period.startsOn ? startsOn : period.startsOn;
}

function functionKey(label: string) {
  return normalizePlanningText(label) || label.trim();
}

export function boardingFunctionOptions(periods: BoardingCertificatePeriod[], selected: string) {
  const options = new Map<string, { label: string; days: number }>();
  // Keep the active filter even when a date change or removal leaves no matching service.
  if (selected) options.set(functionKey(selected), { label: selected, days: 0 });
  for (const { functionLabel, dayCount } of periods) {
    const key = functionKey(functionLabel);
    if (!key) continue;
    const option = options.get(key);
    if (option) option.days += dayCount;
    else options.set(key, { label: functionLabel, days: dayCount });
  }
  return [...options.values()].sort((a, b) => comparePlanningPersonnelFunctions(a.label, b.label));
}

export function filterBoardingFunction(periods: BoardingCertificatePeriod[], label?: string) {
  if (!label) return periods;
  const key = functionKey(label);
  return periods.filter(period => functionKey(period.functionLabel) === key);
}

// Intersect each service with the selected RH contracts. A departure and a
// new hire can share a day, so only count the uncovered part of each interval.
export function visibleBoardingPeriods(periods: BoardingCertificatePeriod[], input: BoardingCertificateInput) {
  const vessels = new Set(input.vesselIds);
  const contracts = input.contracts?.slice().sort((a, b) => a.hiredOn.localeCompare(b.hiredOn));
  const rows: BoardingCertificatePeriod[] = [];
  for (const period of periods) {
    if (!vessels.has(period.vesselId)) continue;
    const start = boardingStart(period, input.startsOn);
    const end = input.endsOn && input.endsOn < period.endsOn ? input.endsOn : period.endsOn;
    if (start > end) continue;
    if (!contracts) {
      rows.push(slicePeriod(period, start, end));
      continue;
    }
    let next = start;
    for (const { hiredOn, departedOn } of contracts) {
      const first = hiredOn > next ? hiredOn : next;
      const last = departedOn && departedOn < end ? departedOn : end;
      if (first > last) continue;
      rows.push(slicePeriod(period, first, last));
      if (last === end) break;
      next = addPlanningDays(last, 1);
    }
  }
  return filterBoardingFunction(rows, input.functionLabel)
    .sort((a, b) => b.endsOn.localeCompare(a.endsOn) || b.startsOn.localeCompare(a.startsOn));
}

// Only remove the displayed part, preserving days outside the current filters.
export function removeBoardingPeriod(periods: BoardingCertificatePeriod[], removed: BoardingCertificatePeriod) {
  return periods.flatMap(period => {
    if (period.vesselId !== removed.vesselId || period.functionLabel !== removed.functionLabel
      || !rangesOverlap(period.startsOn, period.endsOn, removed.startsOn, removed.endsOn)) return [period];
    const remaining = [];
    if (period.startsOn < removed.startsOn) remaining.push(slicePeriod(period, period.startsOn, addPlanningDays(removed.startsOn, -1)));
    if (period.endsOn > removed.endsOn) remaining.push(slicePeriod(period, addPlanningDays(removed.endsOn, 1), period.endsOn));
    return remaining;
  });
}

export function prepareBoardingPeriod(
  periods: BoardingCertificatePeriod[], input: BoardingCertificateInput, draft: BoardingCertificatePeriod,
): BoardingCertificatePeriod | string {
  if (!isPlanningDate(draft.startsOn) || !isPlanningDate(draft.endsOn) || draft.endsOn < draft.startsOn) {
    return 'Vérifiez les dates de la période.';
  }
  const start = boardingStart(draft, input.startsOn);
  if (start > draft.endsOn) return 'La période se termine avant la date de début de l’attestation.';
  // Only add the retained days. A previous service may occupy the hidden part of the draft.
  const period = slicePeriod(draft, start, draft.endsOn);
  if (input.functionLabel && functionKey(input.functionLabel) !== functionKey(period.functionLabel)) {
    return 'Choisissez « Toutes les fonctions » pour ajouter une autre fonction.';
  }
  const visible = visibleBoardingPeriods([period], input);
  if (visible.reduce((sum, item) => sum + item.dayCount, 0) !== period.dayCount) {
    return 'La période doit respecter la date de début et les contrats sélectionnés.';
  }
  const overlap = periods.find(other => other.vesselId === period.vesselId
    && rangesOverlap(period.startsOn, period.endsOn, other.startsOn, other.endsOn));
  if (!overlap) return period;
  if (input.functionLabel && functionKey(overlap.functionLabel) !== functionKey(input.functionLabel)) {
    return 'Une période existe déjà sur ce navire pour ces dates. Annulez l’ajout puis choisissez « Toutes les fonctions » pour la retrouver.';
  }
  return 'Une période existe déjà sur ce navire pour ces dates. Retirez-la avant de la remplacer.';
}
