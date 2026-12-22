import type { SupabaseClient } from '@supabase/supabase-js';
import type { FleetVessel } from './fleetQueries';

export const FLEET_CAPACITY_PLANS_BUCKET = 'fleet-capacity-plans';
export const FLEET_CAPACITY_PLAN_MAX_BYTES = 25 * 1024 * 1024;

const types: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
};
export const FLEET_CAPACITY_PLAN_ACCEPT = Object.keys(types).map(extension => `.${extension}`).join(',');

type Vessel = Pick<FleetVessel, 'id' | 'companyId'>;

export interface FleetCapacityPlan {
  key: string;
  fileName: string;
  name: string;
  categoryId: string | null;
}

export interface FleetPlanCategory {
  id: string;
  name: string;
}

export function defaultPlanName(fileName: string) {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot).trim() || fileName : fileName;
}

function vesselFolder(vessel: Vessel) {
  return `${vessel.companyId}/${vessel.id}`;
}

function planName(key: string): string | null {
  const match = /^[0-9a-f-]{36}\.([A-Za-z0-9_-]+)$/.exec(key);
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(atob(match[1].replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes) || null;
  } catch {
    return null;
  }
}

async function listPlanFiles(client: SupabaseClient, vessel: Vessel) {
  const bucket = client.storage.from(FLEET_CAPACITY_PLANS_BUCKET);
  const folder = vesselFolder(vessel);
  const plans: FleetCapacityPlan[] = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await bucket.list(folder, { offset, limit, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw error;
    for (const file of data) {
      const name = file.id ? planName(file.name) : null;
      if (name) plans.push({ key: file.name, fileName: name, name: defaultPlanName(name), categoryId: null });
    }
    if (data.length < limit) break;
  }
  return plans;
}

async function readPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  const limit = 500;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await page(offset, offset + limit - 1);
    if (error || !data) throw error;
    rows.push(...data);
    if (data.length < limit) return rows;
  }
}

export async function fetchFleetCapacityPlans(client: SupabaseClient, vessel: Vessel) {
  // Keep the files available for download if the catalogue cannot be loaded.
  const [plans, catalog] = await Promise.all([
    listPlanFiles(client, vessel),
    Promise.all([
      readPages<FleetPlanCategory>((from, to) => client.from('fleet_plan_categories')
        .select('id,name').eq('company_id', vessel.companyId).order('id').range(from, to)),
      readPages<{ file_key: string; display_name: string | null; category_id: string | null }>((from, to) =>
        client.from('fleet_plan_metadata').select('file_key,display_name,category_id')
          .eq('company_id', vessel.companyId).eq('vessel_id', vessel.id).order('file_key').range(from, to)),
    ]).catch(() => null),
  ]);
  if (!catalog) return { plans, categories: null };
  const [categories, metadata] = catalog;
  const byKey = new Map(metadata.map(row => [row.file_key, row]));
  for (const plan of plans) {
    const row = byKey.get(plan.key);
    plan.name = row?.display_name ?? plan.name;
    plan.categoryId = row?.category_id ?? null;
  }
  return { plans, categories };
}

export async function createFleetPlanCategory(client: SupabaseClient, companyId: number, name: string): Promise<FleetPlanCategory> {
  const { data, error } = await client.from('fleet_plan_categories')
    .insert({ company_id: companyId, name: name.trim() }).select('id,name').single();
  if (error?.code === '23505') throw new Error('Cette catégorie existe déjà.');
  if (error || !data) throw new Error('Impossible de créer la catégorie.');
  return data;
}

export async function renameFleetPlanCategory(
  client: SupabaseClient, companyId: number, category: FleetPlanCategory, name: string,
): Promise<FleetPlanCategory> {
  const { data, error } = await client.from('fleet_plan_categories').update({ name: name.trim() })
    .eq('company_id', companyId).eq('id', category.id).eq('name', category.name).select('id,name').single();
  if (error?.code === '23505') throw new Error('Cette catégorie existe déjà.');
  if (error || !data) throw new Error('Impossible de renommer la catégorie. Actualisez la fiche et réessayez.');
  return data;
}

export async function deleteFleetPlanCategory(client: SupabaseClient, companyId: number, category: FleetPlanCategory) {
  // Match the name shown in the confirmation. The foreign key unsets only category_id across the fleet.
  const { data, error } = await client.from('fleet_plan_categories').delete()
    .eq('company_id', companyId).eq('id', category.id).eq('name', category.name).select('id,name').single();
  if (error || !data) throw new Error('Impossible de supprimer la catégorie. Actualisez la fiche et réessayez.');
}

export async function saveFleetPlanDetails(client: SupabaseClient, vessel: Vessel, plan: FleetCapacityPlan) {
  const { error } = await client.from('fleet_plan_metadata').upsert({
    company_id: vessel.companyId, vessel_id: vessel.id, file_key: plan.key,
    display_name: plan.name === defaultPlanName(plan.fileName) ? null : plan.name,
    category_id: plan.categoryId,
  }, { onConflict: 'company_id,vessel_id,file_key' });
  if (error) throw new Error('Impossible d’enregistrer les modifications du plan.');
}

export async function uploadFleetCapacityPlan(client: SupabaseClient, vessel: Vessel, file: File): Promise<FleetCapacityPlan> {
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  const contentType = Object.hasOwn(types, extension) ? types[extension] : undefined;
  if (!file.name.includes('.') || !contentType) throw new Error('Formats acceptés : PDF, JPEG, PNG et WebP.');
  if (!file.size) throw new Error('Le fichier est vide.');
  if (file.size > FLEET_CAPACITY_PLAN_MAX_BYTES) throw new Error('Le fichier dépasse la limite de 25 Mo.');
  const nameBytes = new TextEncoder().encode(file.name);
  if (nameBytes.length > 255) throw new Error('Raccourcissez le nom du fichier avant de l’ajouter.');

  // Encode the original filename so Storage keys stay ASCII and never contain path separators.
  const encodedName = btoa(String.fromCharCode(...nameBytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const key = `${crypto.randomUUID()}.${encodedName}`;
  const body = file.slice(0, file.size, contentType);
  const { error } = await client.storage.from(FLEET_CAPACITY_PLANS_BUCKET).upload(`${vesselFolder(vessel)}/${key}`, body, {
    contentType, upsert: false,
  });
  if (error) throw error;
  return { key, fileName: file.name, name: defaultPlanName(file.name), categoryId: null };
}

export async function fleetCapacityPlanDownloadUrl(client: SupabaseClient, vessel: Vessel, plan: FleetCapacityPlan): Promise<string> {
  const { data, error } = await client.storage.from(FLEET_CAPACITY_PLANS_BUCKET)
    .createSignedUrl(`${vesselFolder(vessel)}/${plan.key}`, 300);
  if (error || !data?.signedUrl) throw error ?? new Error('Impossible de préparer le téléchargement du plan.');
  // Set the filename after signing so the Storage SDK cannot encode it twice.
  const url = new URL(data.signedUrl);
  url.searchParams.set('download', plan.fileName);
  return url.href;
}

export async function removeFleetCapacityPlan(client: SupabaseClient, vessel: Vessel, plan: FleetCapacityPlan): Promise<void> {
  const { data, error } = await client.storage.from(FLEET_CAPACITY_PLANS_BUCKET).remove([`${vesselFolder(vessel)}/${plan.key}`]);
  if (error || !data?.length) throw error ?? new Error('Le plan n’a pas pu être retiré. Actualisez la fiche.');
}
