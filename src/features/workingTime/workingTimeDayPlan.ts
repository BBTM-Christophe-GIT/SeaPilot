import { addPlanningDays, isPlanningDate, planningLocalDateTimeToUtc } from '../planning/planningDates';
import type { WorkingTimePolicyThresholds } from './workingTimeQueries';

type Period = { start: number; end: number };
type DayKind = 'sea' | 'shore';

// Fixed synthetic assumptions, independent of the selected employee and production policy.
export const exampleDayPolicy: WorkingTimePolicyThresholds = {
  id: 0, name: 'Exemple de journée', maxWork24h: 12, minRest24h: 10,
  maxWork7d: 84, minRest7d: 77, minConsecutiveRestHours: 6, maxRestPeriods24h: 2,
  maxNightWork24h: 0, nightStartsAt: '20:00', nightEndsAt: '06:00',
};

interface PlanInput {
  date: string;
  kind: DayKind;
  intervals: readonly { startsAt: string; endsAt: string }[];
  policy: WorkingTimePolicyThresholds | null;
  now: Date;
  earliestMinute: number;
  requestedMinutes: number;
  historyConfirmed: boolean;
  weeklyRestConfirmed: boolean;
  cycle?: {
    startsOn: string;
    weeks: number;
    // Entire cycle, including registered and planned work, before this addition.
    totalMinutes: number;
    confirmed: boolean;
  };
}

interface DayPlan {
  status: 'unconfirmed' | 'blocked' | 'partial' | 'ready';
  reason: string;
  notes: string[];
  existing: Period[];
  proposed: Period[];
  todayMinutes: number;
  addedMinutes: number;
  totalWeekMinutes: number;
  cycleMinutesLeft?: number;
  limits?: { day: number; amplitude: number; week: number };
  amplitudeMinutes: number;
  restUntil: string | null;
}

const HOUR = 60;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const BBTM_WEEK_HOURS = 84;
const AVERAGE_WEEK_HOURS = 72;
const STEP = 15;
const PAUSE = 30; // Planning margin, not a legal definition of a short break.
const MAX_BLOCK = 5.5 * HOUR;
const MINUTE_MS = 60_000;

export function planningDayKind(status?: string | null): DayKind | null {
  const name = status?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (name === 'en mer') return 'sea';
  if (name === 'a terre') return 'shore';
  return null;
}

function clock(value?: string | null) {
  const match = /^(\d{2}):(\d{2})(?::00)?$/.exec(value ?? '');
  return match && +match[1] < 24 && +match[2] < 60 ? +match[1] * 60 + +match[2] : null;
}

// UTC elapsed minutes relative to midnight in Paris. Round outwards, never shrink work.
function readPeriods(intervals: PlanInput['intervals'], midnight: number) {
  const ranges = intervals.map(({ startsAt, endsAt }) => ({
    start: Math.floor((Date.parse(startsAt) - midnight) / MINUTE_MS),
    end: Math.ceil((Date.parse(endsAt) - midnight) / MINUTE_MS),
  })).sort((a, b) => a.start - b.start);
  const merged: Period[] = [];
  for (const range of ranges) {
    if (!Number.isFinite(range.start) || !Number.isFinite(range.end) || range.start >= range.end) return null;
    if (range.end <= -WEEK || range.start >= DAY + WEEK) continue;
    const previous = merged.at(-1);
    if (previous && previous.end >= range.start) previous.end = Math.max(previous.end, range.end);
    else merged.push(range);
  }
  return merged;
}

function worked(ranges: Period[], end: number, duration: number) {
  return ranges.reduce((sum, item) => sum + Math.max(0, Math.min(end, item.end) - Math.max(end - duration, item.start)), 0);
}

// A rolling work total increases only while working. Check each shift end,
// including future registered work impacted by the new periods.
function peak(ranges: Period[], duration: number, first: number, last: number) {
  let maximum = worked(ranges, first, duration);
  for (const item of ranges) {
    if (item.end >= first && item.end <= last) maximum = Math.max(maximum, worked(ranges, item.end, duration));
  }
  return Math.max(maximum, worked(ranges, last, duration));
}

// Separate evidence for the selected day. A union of other compatible
// windows cannot cancel time that has already been worked in this one.
export function rollingWorkEvidence(date: string, intervals: PlanInput['intervals']) {
  if (!isPlanningDate(date)) return [];
  const midnight = Date.parse(planningLocalDateTimeToUtc(date + 'T00:00'));
  const following = Date.parse(planningLocalDateTimeToUtc(addPlanningDays(date, 1) + 'T00:00'));
  const pieces = intervals.map(item => ({ start: Date.parse(item.startsAt), end: Date.parse(item.endsAt) }))
    .filter(item => item.start < following && item.end > midnight - WEEK * MINUTE_MS && item.end > item.start)
    .sort((a, b) => a.start - b.start);
  const ranges: Period[] = [];
  for (const piece of pieces) {
    const tail = ranges.at(-1);
    if (tail && piece.start <= tail.end) tail.end = Math.max(tail.end, piece.end);
    else ranges.push(piece);
  }
  return [{ duration: DAY, limit: 14 }, { duration: WEEK, limit: AVERAGE_WEEK_HOURS }].flatMap(({ duration, limit }) => {
    let maximum = limit * HOUR * MINUTE_MS;
    let witness: number | undefined;
    for (const range of ranges) {
      if (range.end <= midnight) continue;
      const end = Math.min(range.end, following);
      const total = worked(ranges, end, duration * MINUTE_MS);
      if (total > maximum) { maximum = total; witness = end; }
    }
    return witness === undefined ? [] : [{
      limit: duration === WEEK && maximum > BBTM_WEEK_HOURS * HOUR * MINUTE_MS ? BBTM_WEEK_HOURS : limit,
      hours: maximum / (HOUR * MINUTE_MS),
      startsAt: new Date(witness - duration * MINUTE_MS).toISOString(),
      endsAt: new Date(witness).toISOString(),
    }];
  });
}

// Check the two longest usable portions, not the number of empty cells in a day.
// A short gap never supplies a required rest period in this conservative simulation.
function enoughDailyRest(ranges: Period[], first: number, last: number, total: number, continuous: number, periods: number) {
  const rests: Period[] = [];
  let cursor = first - DAY;
  for (const range of ranges) {
    if (range.end <= cursor) continue;
    if (range.start >= last) break;
    if (range.start - cursor >= HOUR) rests.push({ start: cursor, end: range.start });
    cursor = range.end;
  }
  if (last > cursor) rests.push({ start: cursor, end: last });
  // Minute precision also catches the middle of a rest split by the window edges.
  for (let end = first; end <= last; end++) {
    let longest = 0;
    let second = 0;
    for (const rest of rests) {
      const length = Math.min(end, rest.end) - Math.max(end - DAY, rest.start);
      if (length > longest) { second = longest; longest = length; }
      else if (length > second) second = length;
    }
    if (longest < continuous || longest + (periods > 1 ? second : 0) < total) return false;
  }
  return true;
}

function proposedBlocks(start: number, duration: number): Period[] {
  if (duration <= MAX_BLOCK) return [{ start, end: start + duration }];
  const first = Math.ceil(duration / 2);
  return [{ start, end: start + first }, { start: start + first + HOUR, end: start + duration + HOUR }];
}

/** Advisory only. No database access, no write to a draft or to a signed register. */
export function suggestDayPlan(input: PlanInput): DayPlan {
  const { date, policy, now, earliestMinute, requestedMinutes, kind } = input;
  const result: DayPlan = {
    status: 'unconfirmed', reason: '', notes: [], existing: [], proposed: [], todayMinutes: 0,
    addedMinutes: 0, totalWeekMinutes: 0, amplitudeMinutes: 0, restUntil: null,
  };
  const stop = (reason: string, status: DayPlan['status'] = 'unconfirmed'): DayPlan => ({ ...result, status, reason });
  if (!isPlanningDate(date) || !Number.isFinite(now.getTime())) return stop('Date à vérifier.');
  const midnight = Date.parse(planningLocalDateTimeToUtc(date + 'T00:00'));
  const next = Date.parse(planningLocalDateTimeToUtc(addPlanningDays(date, 1) + 'T00:00'));
  if (next - midnight !== DAY * MINUTE_MS) return stop('Changement d’heure à Paris. Faites vérifier les horaires par le capitaine.');
  const at = (now.getTime() - midnight) / MINUTE_MS;
  if (at < 0 || at >= DAY) return stop('Sélectionnez la journée en cours en heure de Paris.');
  const recorded = readPeriods(input.intervals, midnight);
  if (!recorded) return stop('Un horaire enregistré est incomplet ou incohérent.');
  const existing = recorded.filter(item => item.start < DAY && item.end > 0);
  result.existing = existing.map(item => ({ start: Math.max(0, item.start), end: Math.min(DAY, item.end) }));
  result.todayMinutes = worked(existing, DAY, DAY);
  result.totalWeekMinutes = worked(recorded, Math.floor(at), WEEK);
  const first = existing[0]?.start ?? 0;
  const last = existing.at(-1)?.end ?? 0;
  if (existing.length) result.amplitudeMinutes = last - first;
  if (!input.historyConfirmed || !input.weeklyRestConfirmed) {
    return stop('Confirmez l’historique, le repos hebdomadaire et la prochaine prise de service avant toute proposition.');
  }
  if (!policy || policy.active === false || (policy.effectiveFrom && policy.effectiveFrom > date)
    || (policy.effectiveTo && policy.effectiveTo < date)) return stop('Politique applicable à la journée non confirmée.');
  const nightStart = clock(policy.nightStartsAt);
  const nightEnd = clock(policy.nightEndsAt);
  if (nightStart === null || nightEnd === null || nightStart <= nightEnd) return stop('Plage de nuit à vérifier avec l’armement.');
  const dailyCap = Math.min(12, policy.maxWork24h, 24 - policy.minRest24h) * HOUR;
  const weekCap = Math.min(BBTM_WEEK_HOURS, policy.maxWork7d, 168 - Math.max(77, policy.minRest7d)) * HOUR;
  const continuous = Math.max(6, policy.minConsecutiveRestHours) * HOUR;
  const rest = Math.max(10 * HOUR, policy.minRest24h * HOUR, continuous);
  const amplitude = Math.min(kind === 'sea' ? 14 : 10, policy.maxAmplitudeHours ?? 14,
    policy.maxIntervalBetweenRestsHours ?? 14) * HOUR;
  if (![dailyCap, weekCap, continuous, rest, amplitude, policy.maxRestPeriods24h].every(n => Number.isFinite(n) && n > 0)) {
    return stop('Vérifiez les seuils de la politique.');
  }
  if (!Number.isInteger(earliestMinute) || earliestMinute < 0 || earliestMinute >= DAY
    || !Number.isInteger(requestedMinutes) || requestedMinutes < 1 || requestedMinutes > DAY) {
    return stop('Vérifiez l’heure de début et la durée souhaitée.');
  }
  if (existing.some(item => item.start < 0 || item.end > DAY)) return stop('Service à cheval sur minuit. Vérification manuelle nécessaire.');
  if (existing.some(item => item.end - item.start > 6 * HOUR)) return stop('Vérifiez les pauses du travail déjà saisi avant d’ajouter des heures.');
  if (existing.some((item, index) => index > 0 && item.start - existing[index - 1].end < 20)) {
    return stop('Des interruptions de moins de 20 min doivent être qualifiées avant de prolonger le service.');
  }
  const previous = recorded.filter(item => item.end <= 0).at(-1);
  const following = recorded.find(item => item.start >= DAY);
  if (previous && existing.length && first - previous.end < rest) return stop('Repos insuffisant pour proposer une nouvelle plage après le service précédent. Faites vérifier les deux journées.', 'blocked');
  const target = kind === 'sea' ? 11 : 8;
  const dailyAllowance = Math.floor(Math.min(target * HOUR, dailyCap) - result.todayMinutes);
  if (dailyAllowance <= 0) return stop('Repère de planification atteint. Vérifiez la moyenne applicable avant toute prolongation.', 'blocked');
  // BBTM §3.2.4 and decree 2005-305 art. 7: an 84 h rolling ceiling
  // and a separate 72 h weekly average across the applicable cycle.
  const cycle = input.cycle;
  if (cycle) {
    if (!isPlanningDate(cycle.startsOn) || !Number.isInteger(cycle.weeks) || cycle.weeks < 1 || cycle.weeks > 6) {
      return stop('Renseignez le début du cycle et sa durée de 1 à 6 semaines entières.');
    }
    const afterCycle = addPlanningDays(cycle.startsOn, cycle.weeks * 7);
    if (cycle.startsOn > date || afterCycle <= date) return stop('La journée à organiser doit appartenir au cycle.');
    const from = (Date.parse(planningLocalDateTimeToUtc(cycle.startsOn + 'T00:00')) - midnight) / MINUTE_MS;
    const until = (Date.parse(planningLocalDateTimeToUtc(afterCycle + 'T00:00')) - midnight) / MINUTE_MS;
    if (!Number.isSafeInteger(cycle.totalMinutes) || cycle.totalMinutes < worked(recorded, until, until - from)) {
      return stop('Indiquez le total du cycle, en incluant toutes les heures déjà enregistrées et prévues.');
    }
    if (!cycle.confirmed) return stop('Confirmez le régime du cycle, les heures prévues, les compensations et le repos.');
    result.cycleMinutesLeft = cycle.weeks * AVERAGE_WEEK_HOURS * HOUR - cycle.totalMinutes;
    if (result.cycleMinutesLeft <= 0) return stop('La moyenne de 72 h par semaine sur le cycle ne permet aucun ajout.', 'blocked');
  }
  const allowance = Math.min(dailyAllowance, result.cycleMinutesLeft ?? Infinity);
  const earliest = Math.max(earliestMinute, at, nightEnd, previous ? previous.end + rest : 0, existing.length ? last + PAUSE : 0);
  const limit = Math.min(requestedMinutes, allowance);
  let reason = 'Aucun créneau de jour ne préserve l’amplitude, les pauses et le repos requis.';
  // Prefer the longest request we can satisfy and then the earliest start.
  for (let amount = limit; amount > 0; amount -= Math.min(amount, amount % STEP || STEP)) {
    for (let start = Math.ceil(earliest / STEP) * STEP; start + amount <= nightStart; start += STEP) {
      const proposed = proposedBlocks(start, amount);
      const end = proposed[proposed.length - 1].end;
      const beginning = existing.length ? first : start;
      const resume = Math.max(end + rest, beginning + DAY);
      if (end > nightStart || end - beginning > amplitude || (following && following.start < resume)) continue;
      const combined = [...recorded, ...proposed].sort((a, b) => a.start - b.start);
      const week = peak(combined, WEEK, start, end + WEEK);
      if (week > weekCap) {
        reason = weekCap === BBTM_WEEK_HOURS * HOUR
          ? 'Le plafond de 84 h sur 7 jours glissants limite la durée possible.'
          : 'La limite de travail ou de repos du profil sur 7 jours est plus stricte.';
        continue;
      }
      if (!cycle && week > AVERAGE_WEEK_HOURS * HOUR) {
        reason = 'Au-delà de 72 h, renseignez le cycle pour vérifier sa moyenne. Le plafond reste de 84 h sur 7 jours glissants.';
        continue;
      }
      if (peak(combined, DAY, start, end + DAY) > dailyCap
        || !enoughDailyRest(combined, start, end + DAY, rest, continuous, Math.min(2, policy.maxRestPeriods24h))) {
        reason = 'La limite de travail ou le repos à préserver sur 24 h réduit la durée possible.';
        continue;
      }
      const notes = [
        'Service de jour en heure de Paris. Nouvelle simulation nécessaire si le repos est interrompu ou si la relève change.',
        cycle ? 'Moyenne vérifiée sur le total déclaré du cycle, avec les heures proposées.'
          : 'Sans cycle confirmé, la proposition reste dans la limite ordinaire de 72 h sur 7 jours.',
      ];
      if (proposed.length > 1) notes.unshift('Prévoir une heure libre entre les deux périodes proposées.');
      if (existing.length) notes.unshift('Garder au moins 30 min de pause avant la nouvelle plage.');
      return {
        ...result, status: amount === requestedMinutes ? 'ready' : 'partial',
        limits: { day: Math.min(target * HOUR, dailyCap), amplitude, week: weekCap },
        reason: amount === requestedMinutes ? 'La durée demandée tient dans les limites simulées.'
          : amount === result.cycleMinutesLeft ? 'Durée réduite pour préserver la moyenne de 72 h par semaine sur le cycle.'
            : amount === dailyAllowance ? 'Durée réduite au repère de planification ou au plafond de la politique.' : reason,
        cycleMinutesLeft: result.cycleMinutesLeft === undefined ? undefined : result.cycleMinutesLeft - amount,
        proposed, todayMinutes: result.todayMinutes + amount, addedMinutes: amount, notes, amplitudeMinutes: end - beginning,
        totalWeekMinutes: worked(combined, end, WEEK), restUntil: new Date(midnight + resume * MINUTE_MS).toISOString(),
      };
    }
  }
  return stop(reason, 'blocked');
}
