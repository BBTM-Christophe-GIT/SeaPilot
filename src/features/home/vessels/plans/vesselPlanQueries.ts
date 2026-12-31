import type { SupabaseClient } from '@supabase/supabase-js';
import { elementId, planSections, type PlanElement } from './planElements';
import { validPlanPath } from './planFiles';

export interface VesselPlan {
  plan_key: string;
  title: string;
  category: string;
  revision: string | null;
  technical_reference: string | null;
  file_name: string;
  drive_file_id: string | null;
  storage_path?: string | null;
  edit_token?: string;
}
export interface PlanCatalogue {
  can_manage: boolean;
  plans: VesselPlan[];
  assignments: (PlanElement & { plan_key: string })[];
  schematics: { element_key: string; element_name: string; schematic_type: string }[];
}

export async function listVesselPlans(client: SupabaseClient, vesselId: number) {
  const { data, error } = await client.rpc('list_vessel_plans', { p_vessel_id: vesselId });
  if (error) throw new Error('Catalogue des plans indisponible.');
  return checkCatalogue(data, vesselId);
}

export function externalPlanUrl(plan: VesselPlan): string | undefined {
  if (plan.storage_path == null && plan.drive_file_id && /^[a-zA-Z0-9_-]+$/.test(plan.drive_file_id)) {
    return 'https://drive.google.com/file/d/' + plan.drive_file_id + '/view';
  }
}

export function checkCatalogue(data: unknown, vesselId: number) {
  const result = data as PlanCatalogue;
  if (!result || typeof result.can_manage !== 'boolean'
    || !Array.isArray(result.plans) || !Array.isArray(result.assignments) || !Array.isArray(result.schematics)
    || result.plans.some(plan => !plan.plan_key || !plan.title || !plan.category || !plan.file_name
      || (plan.storage_path == null
        ? !externalPlanUrl(plan)
        : plan.drive_file_id != null || !validPlanPath(plan.storage_path, vesselId)))
    || result.assignments.some(link => !link.plan_key || !link.element_key || !link.element_name
      || !Object.hasOwn(planSections, link.section))
    || result.schematics.some(item => !item.element_key || !item.element_name || !item.schematic_type)) {
    throw new Error('Catalogue des plans indisponible.');
  }
  return result;
}

export async function assignPlan(client: SupabaseClient, vesselId: number, plan: VesselPlan, element: PlanElement, assigned: boolean) {
  const { data, error } = await client.rpc('set_vessel_plan_assignment', {
    p_vessel_id: vesselId, p_plan_key: plan.plan_key, p_section: element.section, p_element_key: element.element_key,
    p_element_name: element.element_name, p_assigned: assigned,
  });
  if (error || data !== true) throw new Error('Affectation non confirmée.');
}

export async function createSchematic(client: SupabaseClient, vesselId: number, plan: VesselPlan, name: string, type: string) {
  const { data, error } = await client.rpc('create_vessel_plan_schematic', {
    p_vessel_id: vesselId, p_plan_key: plan.plan_key, p_element_name: name, p_schematic_type: type,
  });
  if (error || typeof data !== 'string' || !data) throw new Error('Création non confirmée.');
  return data;
}

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function filterPlans(catalogue: PlanCatalogue, query: string, category: string, element?: PlanElement, linkedOnly = false, vesselName = '') {
  const links = new Map<string, PlanElement[]>();
  const linked = new Set<string>();
  for (const link of catalogue.assignments) {
    if (!links.has(link.plan_key)) links.set(link.plan_key, []);
    links.get(link.plan_key)!.push(link);
    if (element && elementId(link) === elementId(element)) linked.add(link.plan_key);
  }
  const words = fold(query.trim()).split(/\s+/).filter(Boolean);
  const results = catalogue.plans.filter(plan => {
    if (category && category !== plan.category || linkedOnly && !linked.has(plan.plan_key)) return false;
    if (!words.length) return true;
    const text = fold([vesselName, plan.title, plan.file_name, plan.category, plan.technical_reference, plan.revision,
      ...(links.get(plan.plan_key)?.map(e => e.element_name) ?? [])].join(' '));
    return words.every(word => text.includes(word));
  }).sort((a, b) => Number(linked.has(b.plan_key)) - Number(linked.has(a.plan_key)));
  return { results, links, linked };
}
