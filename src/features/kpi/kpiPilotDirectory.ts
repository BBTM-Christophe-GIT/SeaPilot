import type { SupabaseClient } from '@supabase/supabase-js';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import { compareHrFunctionLabels, getHrPopulationCategory, mapPersonRows, normalizeHrFunctionLabel } from '../humanResources/peopleQueries';
import { todayQhsePolicyDate, type QhsePolicyAdditionalOwner as Pilot, type QhsePolicyOwnerOptions } from '../qhsePolicy/qhsePolicyModel';
import { kpiMaturityGroups } from './kpiMaturityPilots';
import { collectQhsePages } from './qhseReportData';

type Position = { role: string; office: boolean; ships: Map<number, string> };
type Choice = { pilot: Pilot; role: string };
type Group = { name: string; choices: Choice[] };

export const pilotSearch = (text: string) => text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr');
export const pilotKey = (pilot: Pilot) => pilot.kind + ':' + (pilot.id ?? pilotSearch(pilot.label));

export function matchingPilotGroups(groups: Group[], query: string) {
  if (!query.trim()) return groups;
  const terms = pilotSearch(query).split(/\s+/);
  return groups.map(({ name, choices }) => ({
    name,
    choices: choices.filter(({ pilot, role }) => {
      const text = pilotSearch([name, role, pilot.label].join(' '));
      return terms.every((term) => text.includes(term));
    }),
  })).filter((group) => group.choices.length);
}

// The policy directory decides who is selectable. HR and planning can only add
// details to those entries, subject to the signed-in user's access to each table.
export async function pilotPositions(client: SupabaseClient, options: QhsePolicyOwnerOptions) {
  const positions = new Map<number, Position>();
  const ids = options.people.map(({ id }) => id);
  if (!ids.length) return positions;
  const today = todayQhsePolicyDate();
  const ships = options.vessels.map(({ id }) => id);
  const [people, assignments, periods, days] = await Promise.all([
    collectQhsePages((start, end) => client.from('people').select('id,function_label,grade_label,role_label')
      .in('id', ids).order('id').range(start, end)).catch(() => []),
    ships.length ? collectQhsePages((start, end) => client.from('planning_assignments')
      .select('id,crew_person_id,vessel_id,assignment_role,confirmation_status,starts_on,ends_on')
      .in('vessel_id', ships).lte('starts_on', today).gte('ends_on', today).order('id').range(start, end)).catch(() => []) : [],
    ships.length ? collectQhsePages((start, end) => client.from('planning_periods')
      .select('id,person_id,vessel_id,function_label,starts_on,ends_on')
      .in('vessel_id', ships).lte('starts_on', today).gte('ends_on', today).order('id').range(start, end)).catch(() => []) : [],
    ships.length ? collectQhsePages((start, end) => client.from('planning_days')
      .select('id,person_id,vessel_id,function_label,work_date')
      .in('vessel_id', ships).eq('work_date', today).order('id').range(start, end)).catch(() => []) : [],
  ]);
  for (const id of ids) positions.set(id, { role: '', office: false, ships: new Map() });
  for (const person of mapPersonRows(people as unknown as Parameters<typeof mapPersonRows>[0])) {
    const position = positions.get(person.id);
    if (!position) continue;
    position.office = getHrPopulationCategory(person) === 'sedentary' || pilotSearch(person.gradeLabel) === 'sedentaire';
    position.role = normalizeHrFunctionLabel(person.functionLabel || person.gradeLabel);
  }
  function assign(personId: number, vesselId: number, role: string) {
    const position = positions.get(personId);
    if (!position || position.office || !ships.includes(vesselId)) return;
    position.ships.set(vesselId, normalizeHrFunctionLabel(role) || position.ships.get(vesselId) || position.role);
  }
  for (const row of periods) {
    if (row.starts_on <= today && row.ends_on >= today) assign(row.person_id, row.vessel_id, row.function_label);
  }
  for (const row of assignments) {
    if (row.confirmation_status !== 'cancelled' && row.starts_on <= today && row.ends_on >= today) {
      assign(row.crew_person_id, row.vessel_id, row.assignment_role);
    }
  }
  for (const row of days) {
    if (row.work_date === today) assign(row.person_id, row.vessel_id, row.function_label);
  }
  return positions;
}

export function pilotGroups(options: QhsePolicyOwnerOptions, positions: Map<number, Position>, suggestions: string[]): Group[] {
  const offices: Group = { name: 'Bureaux', choices: [] };
  const others: Group = { name: 'Autres collaborateurs', choices: [] };
  const vessels = options.vessels.map(({ id, label, lengthOverall }) => ({ id, name: label, lengthOverall: lengthOverall?.toString() }))
    .sort(compareFleetAssets);
  const byShip = new Map(vessels.map((vessel) => [vessel.id, { name: vessel.name, choices: [] as Choice[] }]));
  for (const { id, label } of options.people) {
    const pilot: Pilot = { id, label, kind: 'person' };
    const position = positions.get(id);
    if (position?.ships.size) {
      for (const [ship, role] of position.ships) byShip.get(ship)?.choices.push({ pilot, role });
    } else {
      (position?.office ? offices : others).choices.push({ pilot, role: position?.role ?? '' });
    }
  }
  const groups = [offices, ...byShip.values(), others];
  for (const group of groups) {
    group.choices.sort((a, b) => compareHrFunctionLabels(a.role, b.role) || a.pilot.label.localeCompare(b.pilot.label, 'fr'));
  }
  for (const vessel of vessels) {
    const choices: Choice[] = kpiMaturityGroups([vessel]).map((label) => ({
      pilot: label.startsWith('Équipages ') ? { kind: 'vessel', id: vessel.id, label } : { kind: 'office', id: null, label }, role: '',
    }));
    byShip.get(vessel.id)!.choices.unshift(...choices);
  }
  const known = new Set(groups.flatMap(({ choices }) => choices.map(({ pilot }) => pilotSearch(pilot.label))));
  for (const text of suggestions) {
    const label = text.trim();
    if (!label || known.has(pilotSearch(label))) continue;
    offices.choices.push({ pilot: { kind: 'office', id: null, label }, role: '' });
    known.add(pilotSearch(label));
  }
  return groups.filter(({ choices }) => choices.length);
}
