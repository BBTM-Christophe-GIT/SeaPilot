import type { SupabaseClient } from '@supabase/supabase-js';
import { seaDistanceNm, seaWaypointPosition, type SeaPosition } from '../../../seaOperations/seaOperationNavigation';

const label = 'Dieppe – Le Tréport';
// Area centroid of the work zone, excluding its buffer. Keep only the centre
// for the demo and readers without Projects access, never the project outline.
const reference = { latitude: 50.149727, longitude: 1.128467, label, source: 'reference' } as const;

function centre(zones: unknown): SeaPosition | undefined {
  if (!Array.isArray(zones)) return;
  const work = zones.filter(zone => typeof zone?.name === 'string' && zone.name.trim().toLowerCase() === 'zone de travaux');
  if (work.length !== 1 || !Array.isArray(work[0].vertices) || work[0].vertices.length < 3) return;
  const points: SeaPosition[] = [];
  for (const vertex of work[0].vertices) {
    if (typeof vertex?.latitude !== 'string' || typeof vertex.longitude !== 'string') return;
    const point = seaWaypointPosition(vertex);
    // Project codes are scoped to a company. Reject unrelated sites.
    if (!point || seaDistanceNm(point, reference) > 20) return;
    points.push(point);
  }
  // Signed polygon moments, relative to one vertex to avoid cancellation.
  // Additional vertices along an edge must not pull the centre towards it.
  const origin = points[0];
  let twiceArea = 0, x = 0, y = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const ax = points[i].longitude - origin.longitude, ay = points[i].latitude - origin.latitude;
    const bx = points[i + 1].longitude - origin.longitude, by = points[i + 1].latitude - origin.latitude;
    const weight = ax * by - bx * ay;
    twiceArea += weight;
    x += (ax + bx) * weight;
    y += (ay + by) * weight;
  }
  if (Math.abs(twiceArea) < 1e-12) return;
  const latitude = origin.latitude + y / (3 * twiceArea), longitude = origin.longitude + x / (3 * twiceArea);
  if (!points.some(point => point.latitude <= latitude) || !points.some(point => point.latitude >= latitude)
    || !points.some(point => point.longitude <= longitude) || !points.some(point => point.longitude >= longitude)) return;
  return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) };
}

export async function gouryWeatherPosition(client: SupabaseClient, preview: boolean, signal: AbortSignal):
  Promise<SeaPosition & { label: string; source: 'project' | 'reference' }> {
  signal.throwIfAborted();
  if (preview) return reference;
  const { data } = await client.from('projects').select('zones:location_plan->zones')
    .eq('project_code', 'P144').eq('primary_vessel_name', 'GOURY').is('archived_at', null)
    .abortSignal(signal).maybeSingle();
  signal.throwIfAborted();
  const position = centre(data?.zones);
  return position ? { ...position, label, source: 'project' } : reference;
}
