import type { SupabaseClient } from '@supabase/supabase-js';
import { daysBetween, isPlanningDate } from './planningDates';
import { throwPlanningDataError } from './planningErrors';
import { formatPlanningPerson } from './planningModel';
import type { PlanningAbsenceType } from './planningP12';
import type { PlanningPerson } from './planningQueries';

export const collectiveStatuses = ['leave', 'rtt', 'training', 'recovery'] as const satisfies readonly PlanningAbsenceType[];

export interface PlanningCollectiveInput {
  startsOn: string;
  endsOn: string;
  absenceType: typeof collectiveStatuses[number];
  reason: string;
}

export interface PlanningCollectiveRange {
  personId: number;
  startsOn: string;
  endsOn: string;
  state: 'available' | 'work' | 'occupied';
}

export function collectiveDateError({ startsOn, endsOn }: PlanningCollectiveInput) {
  if (!isPlanningDate(startsOn) || !isPlanningDate(endsOn)) return 'Indiquez les deux dates.';
  if (endsOn < startsOn) return 'La date de fin doit suivre ou égaler la date de début.';
  if (daysBetween(startsOn, endsOn) >= 366) return 'Choisissez une période de 366 jours maximum.';
  return '';
}

export function summarizeCollectiveStatus(ranges: PlanningCollectiveRange[], people: PlanningPerson[]) {
  const names = new Map(people.map(person => [person.id, formatPlanningPerson(person)]));
  const groups = new Map<number, PlanningCollectiveRange[]>();
  const days = { available: 0, work: 0, occupied: 0 };
  for (const range of ranges) {
    const group = groups.get(range.personId);
    if (group) group.push(range);
    else groups.set(range.personId, [range]);
    days[range.state] += daysBetween(range.startsOn, range.endsOn) + 1;
  }
  const rows = Array.from(groups, ([id, periods]) => ({
    id, name: names.get(id) || `Salarié n° ${id}`,
    changes: periods.filter(period => period.state === 'available'),
    preserved: periods.filter(period => period.state !== 'available'),
  })).sort((left, right) => left.name.localeCompare(right.name, 'fr'));
  return { rows, days, affected: rows.filter(row => row.changes.length > 0).length };
}

// Only a previously reviewed breakdown can be used to confirm the operation.
export async function requestCollectiveStatus(
  client: SupabaseClient, input: PlanningCollectiveInput, expected: PlanningCollectiveRange[] | null,
): Promise<PlanningCollectiveRange[]> {
  const { data, error } = await client.rpc('planning_collective_status', {
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn,
    p_absence_type: input.absenceType,
    p_reason: input.reason.trim(),
    p_expected: expected,
  });
  if (error) {
    if (error.message.includes('PLANNING_COLLECTIVE_BUSY')) {
      throw new Error('Une modification est en cours. Attendez quelques instants puis vérifiez les disponibilités.');
    }
    if (error.message.includes('PLANNING_COLLECTIVE_STALE')) {
      throw new Error('Le planning a changé. Vérifiez à nouveau les disponibilités avant de confirmer.');
    }
    throwPlanningDataError('collective-status', 'Impossible de traiter le statut collectif. Actualisez le planning puis réessayez.', error);
  }
  if (!Array.isArray(data)) throw new Error('Le détail des disponibilités est indisponible. Actualisez le planning.');
  return data;
}
