import type { SupabaseClient } from '@supabase/supabase-js';
import { addPlanningDays } from '../../../planning/planningDates';
import type { SeaPosition } from '../../../seaOperations/seaOperationNavigation';

export const DOCKED_LABEL = 'Navire à quai';

export interface FleetProject {
  code: string;
  name: string;
  position?: SeaPosition;
}
export interface FleetDay {
  date: string;
  projects: FleetProject[];
}

interface Assignment {
  vessel_id: number;
  day: string;
  project_code: string;
  project_name: string;
  latitude: number | null;
  longitude: number | null;
}

function projectOf(row: Assignment): FleetProject | undefined {
  const title = row.project_name.trim();
  const code = row.project_code.trim() || /^P\d+\b/i.exec(title)?.[0].toUpperCase() || '';
  const name = code && title.toUpperCase().startsWith(code.toUpperCase()) && !/[a-z\d]/i.test(title[code.length] ?? '')
    ? title.slice(code.length).replace(/^[\s:–—-]+/, '') : title;
  if (!name && !code) return;
  const { latitude, longitude } = row;
  const project: FleetProject = { code, name: name || code };
  if (latitude != null && longitude != null && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
    project.position = { latitude, longitude };
  }
  return project;
}

/** One bounded read for today's map labels and all seven days of the side panel.
 * The server checks each assignment day and orders overlapping projects newest first. */
export async function fetchFleetSchedule(client: SupabaseClient, ids: number[], day: string): Promise<Map<number, FleetDay[]>> {
  const schedule = new Map<number, FleetDay[]>();
  if (!ids.length) return schedule;
  const dates = Array.from({ length: 7 }, (_, i) => addPlanningDays(day, i));
  for (const id of ids) schedule.set(id, dates.map(date => ({ date, projects: [] })));

  const { data, error } = await client.rpc('home_vessel_schedule', { p_vessel_ids: [...schedule.keys()] });
  if (error || !Array.isArray(data)) throw new Error('Projets du planning indisponibles.');
  for (const row of data as Assignment[]) {
    const entry = schedule.get(row.vessel_id)?.[dates.indexOf(row.day)];
    if (!entry) continue;
    const project = projectOf(row);
    if (project && !entry.projects.some(p => p.code === project.code && p.name === project.name)) entry.projects.push(project);
  }
  return schedule;
}
