import type { SupabaseClient } from '@supabase/supabase-js';
import { utcToPlanningLocalDateTime } from '../planning/planningDates';
import type { SeaPosition } from './seaOperationNavigation';

export interface LatestVesselOperation extends SeaPosition {
  source: 'operation';
  planned: true;
  label: string;
  /** Date and waypoint ETA in the operation's Europe/Paris time zone. */
  date: string;
  eta: string;
}

/** A signed GO supplies a suggestion only. The crew must confirm the point before saving a position. */
export async function fetchLatestVesselOperation(client: SupabaseClient, vesselId: number): Promise<LatestVesselOperation | null> {
  const { data, error } = await client.rpc('sea_operation_latest_route', { p_vessel_id: vesselId });
  if (error || !Array.isArray(data)) throw new Error('Dernière opération en mer indisponible.');
  if (!data.length) return null;
  const point = data[0];
  if (data.length !== 1 || point?.vessel_id !== vesselId
    || !Number.isFinite(point.latitude) || Math.abs(point.latitude) > 90
    || !Number.isFinite(point.longitude) || Math.abs(point.longitude) > 180
    || typeof point.point_number !== 'string' || !point.point_number.trim()
    || typeof point.eta !== 'string' || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(point.eta)
    || point.eta > utcToPlanningLocalDateTime(new Date().toISOString())) {
    throw new Error('Point de passage indisponible.');
  }
  return {
    latitude: point.latitude, longitude: point.longitude, source: 'operation', planned: true,
    label: 'Point prévu n° ' + point.point_number.trim(), date: point.eta.slice(0, 10), eta: point.eta,
  };
}
