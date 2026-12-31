import type { SupabaseClient } from '@supabase/supabase-js';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import type { PlanElement } from '../home/vessels/plans/planElements';
import { checkCatalogue, filterPlans, type PlanCatalogue, type VesselPlan } from '../home/vessels/plans/vesselPlanQueries';
import { readVesselPlan, stageVesselPlan, uploadVesselPlan } from '../home/vessels/plans/planFiles';
import { compareCategories } from '../home/vessels/plans/PlanTree';

export interface LibraryVessel extends PlanCatalogue {
  id: number;
  name: string;
  length_overall?: string | null;
}

export type Location = { vessel: LibraryVessel; category?: string; plan?: VesselPlan };
export type Fields = { target: number; title: string; category: string; file?: File };

export async function fetchLibrary(client: SupabaseClient): Promise<LibraryVessel[]> {
  const { data, error } = await client.rpc('technical_document_library');
  if (error || !Array.isArray(data)) throw new Error('Bibliothèque indisponible.');
  return data.map((item: LibraryVessel) => {
    if (!Number.isSafeInteger(item.id) || item.id < 1 || !item.name || checkCatalogue(item, item.id).plans.some(p => !p.edit_token)) {
      throw new Error('Données du navire incomplètes.');
    }
    return item;
  }).sort(compareFleetAssets);
}

export async function saveDocument(client: SupabaseClient, location: Location, fields?: Fields): Promise<string> {
  const { vessel, plan } = location;
  if (!vessel.can_manage) throw new Error('Accès en lecture seule.');
  if (!plan) {
    if (!fields?.file) throw new Error('Choisissez un fichier.');
    return uploadVesselPlan(client, fields.target, fields.file, fields.category, fields.title);
  }
  if (!plan.edit_token) throw new Error('Actualisez le catalogue.');
  let file = fields?.file;
  if (fields && !file && plan.storage_path && fields.target !== vessel.id) {
    const blob = await readVesselPlan(client, vessel.id, plan.storage_path, plan.file_name);
    file = new File([blob], plan.file_name, { type: blob.type });
  }
  const upload = fields && file ? await stageVesselPlan(client, fields.target, file, fields.category) : null;
  const { data, error } = await client.rpc('change_technical_document', {
    p_vessel_id: vessel.id, p_plan_key: plan.plan_key, p_expected: plan.edit_token,
    p_target: fields?.target ?? null, p_title: fields?.title ?? null, p_category: fields?.category ?? null,
    p_file: upload,
  });
  if (error || typeof data !== 'string' || !/^pl_[a-f0-9]{32,64}$/.test(data)) {
    const message = error?.code === '23505' ? 'Ce document existe déjà sur ce navire.'
      : error?.code === '40001' ? 'Ce document a changé. Fermez la fenêtre et actualisez le catalogue.'
      : 'Modification non confirmée. Actualisez le catalogue avant de réessayer.';
    throw new Error(upload ? message + ' Copie Drive déjà créée dans ' + upload.path : message);
  }
  return data;
}

export const branchKey = (vesselId: number, category?: string) => JSON.stringify([vesselId, category]);
export const rowKey = ({ vessel, category, plan }: Location) => plan
  ? vessel.id + '/' + plan.plan_key : branchKey(vessel.id, category);

export interface TreeRow extends Location {
  count: number;
  links: PlanElement[];
  parent?: string;
}

const names = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
export function treeRows(fleet: LibraryVessel[], query: string, expanded: Set<string>) {
  const rows: TreeRow[] = [];
  const branches: string[] = [];
  let total = 0;
  for (const vessel of fleet) {
    const { results, links } = filterPlans(vessel, query, '', undefined, false, vessel.name);
    if (!results.length && query.trim()) continue;
    total += results.length;
    const root = branchKey(vessel.id);
    rows.push({ vessel, count: results.length, links: [] });
    const groups = new Map<string, VesselPlan[]>();
    for (const plan of results) {
      const group = groups.get(plan.category);
      if (group) group.push(plan);
      else groups.set(plan.category, [plan]);
    }
    if (groups.size) branches.push(root);
    for (const category of [...groups.keys()].sort(compareCategories)) {
      const key = branchKey(vessel.id, category);
      branches.push(key);
      if (!expanded.has(root)) continue;
      const plans = groups.get(category)!;
      rows.push({ vessel, category, count: plans.length, links: [], parent: root });
      if (expanded.has(key)) {
        for (const plan of plans.sort((a, b) => names.compare(a.title, b.title))) {
          rows.push({ vessel, category, plan, parent: key, count: 0,
            links: links.get(plan.plan_key) ?? [] });
        }
      }
    }
  }
  return { rows, branches, total };
}
