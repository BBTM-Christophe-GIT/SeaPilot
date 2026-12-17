import type { SupabaseClient } from '@supabase/supabase-js';
import { downloadVesselProfile, fetchVesselGear } from '../fleet/vesselGear';
import { downloadTowedDrawing } from '../projects/projectTowedDrawings';
import type { TowingAssets } from './towingPlanAssets';
import type { TowingDraft } from './towingPlanModel';

export type VesselGear = Awaited<ReturnType<typeof fetchVesselGear>>;
export interface DrawingSources extends TowingAssets { logo?: Uint8Array; profileImage?: Uint8Array; targetImage?: Uint8Array }

export function drawingKey(plan: TowingDraft) {
  return JSON.stringify([plan.planPath, plan.profilePath, plan.target?.kind === 'towed' && plan.target.path]);
}

export function needsDrawingFiles(plan: TowingDraft) {
  return !!(plan.planPath || plan.profilePath || plan.target?.kind === 'towed');
}

export async function planFiles(client: SupabaseClient, vesselId: number, plan: TowingDraft, shared: DrawingSources): Promise<DrawingSources> {
  const [drawing, profileImage, targetImage] = await Promise.all([
    plan.planPath ? downloadVesselProfile(client, vesselId, plan.planPath) : shared.drawing,
    plan.profilePath ? downloadVesselProfile(client, vesselId, plan.profilePath) : undefined,
    plan.target?.kind === 'towed' ? downloadTowedDrawing(client, plan.target) : undefined,
  ]);
  if ((plan.planPath && !drawing?.length) || (plan.profilePath && !profileImage?.length)
    || (plan.target?.kind === 'towed' && !targetImage?.length)) throw new Error('Dessin absent ou incomplet.');
  return { ...shared, drawing, profileImage, targetImage };
}

export async function verifyGear(client: SupabaseClient, vesselId: number, plan: TowingDraft) {
  if (!plan.gear?.length) return;
  const { gear } = await fetchVesselGear(client, vesselId);
  for (const snapshot of plan.gear) {
    const current = gear.find(g => g.id === snapshot.id);
    if (!current || current.swl !== snapshot.swl || current.name !== snapshot.name || current.details !== snapshot.details) {
      throw new Error(snapshot.name + ' a changé dans la fiche navire. Vérifiez les équipements dans « Vues et apparaux » avant l’export.');
    }
  }
}
