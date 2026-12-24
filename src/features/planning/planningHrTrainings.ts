import type { SupabaseClient } from '@supabase/supabase-js';
import { daysBetween, isPlanningDate, rangesOverlap } from './planningDates';
import type { PlanningDateRange, PlanningFilters } from './planningModel';

export interface PlanningHrTraining {
  id: number;
  // Only grouped cells have multiple sources. Private details stay out of the calendar.
  sourceIds?: readonly number[];
  personId: number;
  title: string;
  startsOn: string;
  endsOn: string;
  status: 'Formation';
}

// Keep HR appointments separate from assignments. They must never be copied,
// moved or deleted by the grid editor, or included in a company-wide snapshot.
export async function fetchPlanningHrTrainings(client: SupabaseClient): Promise<PlanningHrTraining[]> {
  const trainings: PlanningHrTraining[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.rpc('planning_hr_trainings').order('id').range(offset, offset + pageSize - 1);
    if (error) throw error;
    for (const row of data ?? []) {
      const { id, person_id, starts_on, ends_on, title } = row;
      if (!Number.isSafeInteger(id) || !Number.isSafeInteger(person_id)
        || !isPlanningDate(starts_on) || !isPlanningDate(ends_on) || ends_on < starts_on) continue;
      trainings.push({ id, personId: person_id, startsOn: starts_on, endsOn: ends_on,
        title: title?.trim() || 'Formation', status: 'Formation' });
    }
    if (!data || data.length < pageSize) return trainings;
  }
}

export function planningTrainingsByPerson(
  trainings: readonly PlanningHrTraining[] | undefined, range?: PlanningDateRange,
  filters: PlanningFilters = { personName: '', vesselName: '' },
) {
  const byPerson = new Map<number, PlanningHrTraining[]>();
  if ((filters.status && filters.status !== 'Formation') || (filters.eventType && filters.eventType !== 'training')
    || filters.responsible) return byPerson;
  for (const training of trainings ?? []) {
    const items = byPerson.get(training.personId) ?? [];
    items.push(training);
    byPerson.set(training.personId, items);
  }
  for (const [personId, items] of byPerson) {
    // Merge before clipping the visible window. Keep the underlying appointments
    // independent so moving or cancelling one can split the display again.
    const runs: PlanningHrTraining[] = [];
    const latest = new Map<string, PlanningHrTraining>();
    items.sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.id - b.id);
    for (const item of items) {
      const previous = latest.get(item.title);
      if (previous && daysBetween(previous.endsOn, item.startsOn) <= 1) {
        previous.sourceIds = [...new Set([...(previous.sourceIds ?? [previous.id]), ...(item.sourceIds ?? [item.id])])];
        if (previous.endsOn < item.endsOn) previous.endsOn = item.endsOn;
      } else {
        const run = { ...item };
        runs.push(run);
        latest.set(item.title, run);
      }
    }
    const visible = range ? runs.filter(run => rangesOverlap(run.startsOn, run.endsOn, range.start, range.end)) : runs;
    if (visible.length) byPerson.set(personId, visible);
    else byPerson.delete(personId);
  }
  return byPerson;
}
