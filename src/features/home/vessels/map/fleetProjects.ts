import type { SupabaseClient } from '@supabase/supabase-js';

interface Assignment {
  label: string;
  starts_on: string;
  ends_on: string;
  vessels: { id: number }[];
}

/** The itinerary RPC reads live planning for office roles and the latest
 * published, assigned vessels for field roles. It also excludes cancellations
 * and archived projects. Limit its five-day window to the roster's Paris day. */
export async function fetchFleetProjects(client: SupabaseClient, ids: number[], day: string): Promise<Map<number, string>> {
  const projects = new Map<number, string>();
  const visible = new Set(ids);
  if (!visible.size) return projects;

  const { data, error } = await client.rpc('port_call_projects')
    .select('label,starts_on,ends_on,vessels')
    .lte('starts_on', day).gte('ends_on', day)
    .order('starts_on', { ascending: false }).order('id', { ascending: false });
  if (error || !Array.isArray(data)) throw new Error('Projets du planning indisponibles.');

  for (const row of data as Assignment[]) {
    if (day < row.starts_on || day > row.ends_on) continue;
    const title = row.label.trim();
    if (!title) continue;
    const label = /^P\d+\b/i.exec(title)?.[0].toUpperCase() ?? title;
    for (const { id } of row.vessels) {
      // On a changeover day keep the operation which started most recently.
      if (visible.has(id) && !projects.has(id)) projects.set(id, label);
    }
  }
  return projects;
}
