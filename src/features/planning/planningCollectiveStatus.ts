import type { SupabaseClient } from '@supabase/supabase-js';
import { daysBetween, isPlanningDate } from './planningDates';
import { throwPlanningDataError } from './planningErrors';

export interface PlanningCollectiveInput {
  startsOn: string;
  endsOn: string;
  label: string;
}

export interface PlanningCollectiveBand extends PlanningCollectiveInput {
  id: number;
  revision: number;
}

interface BandRow {
  id: number;
  revision: number;
  starts_on: string;
  ends_on: string;
  label: string;
}

function mapBand(row: BandRow): PlanningCollectiveBand {
  return { id: row.id, revision: row.revision, startsOn: row.starts_on, endsOn: row.ends_on, label: row.label };
}

export function collectiveBandError(input: PlanningCollectiveInput, bands: PlanningCollectiveBand[], editingId?: number) {
  const { startsOn, endsOn, label } = input;
  if (!isPlanningDate(startsOn) || !isPlanningDate(endsOn)) return 'Indiquez les deux dates.';
  if (endsOn < startsOn) return 'La date de fin ne peut pas précéder la date de début.';
  if (daysBetween(startsOn, endsOn) >= 366) return 'Choisissez une période de 366 jours maximum.';
  const conflict = bands.find(band => band.id !== editingId && band.startsOn <= endsOn && band.endsOn >= startsOn);
  if (conflict) return `Cette période chevauche la bande « ${conflict.label} ». Modifiez les dates ou la bande existante.`;
  if (!label.trim()) return 'Saisissez le texte à afficher sur la bande.';
  if (label.trim().length > 100) return 'Limitez le texte à 100 caractères.';
  return '';
}

export async function fetchCollectiveBands(client: SupabaseClient): Promise<PlanningCollectiveBand[]> {
  const result: PlanningCollectiveBand[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.from('planning_collective_bands')
      .select('id,starts_on,ends_on,label,revision').order('starts_on').range(offset, offset + pageSize - 1);
    if (error) throwPlanningDataError('collective-bands', 'Impossible de charger les bandes du planning.', error);
    const page = (data || []) as BandRow[];
    result.push(...page.map(mapBand));
    if (page.length < pageSize) return result;
  }
}

function bandFailure(error: { code: string; message: string }): never {
  if (error.code === '55000') throw new Error('Cette bande a changé depuis son ouverture. Actualisez le planning avant de réessayer.');
  if (error.code === '23P01') throw new Error('Une autre bande couvre déjà ces dates. Actualisez le planning pour la consulter.');
  throwPlanningDataError('collective-bands', 'Impossible de modifier les bandes du planning.', error);
}

export async function saveCollectiveBand(
  client: SupabaseClient, input: PlanningCollectiveInput, current?: PlanningCollectiveBand,
): Promise<PlanningCollectiveBand> {
  const { data, error } = await client.rpc('save_planning_collective_band', {
    p_id: current?.id ?? null,
    p_revision: current?.revision ?? null,
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn,
    p_label: input.label.trim(),
  });
  if (error) bandFailure(error);
  if (!data?.id) throw new Error('Enregistrement non confirmé. Actualisez le planning.');
  return mapBand(data);
}

export async function deleteCollectiveBand(client: SupabaseClient, current: PlanningCollectiveBand) {
  const { data, error } = await client.rpc('delete_planning_collective_band', {
    p_id: current.id, p_revision: current.revision,
  });
  if (error) bandFailure(error);
  if (data !== current.id) throw new Error('Suppression non confirmée. Actualisez le planning.');
}
