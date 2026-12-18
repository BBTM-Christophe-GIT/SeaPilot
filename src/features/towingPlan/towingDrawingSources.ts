import type { SupabaseClient } from '@supabase/supabase-js';
import { downloadVesselProfile, fetchVesselGear } from '../fleet/vesselGear';
import { downloadTowedDrawing } from '../projects/projectTowedDrawings';
import { loadTowingAssets, type TowingAssets } from './towingPlanAssets';
import { towedDrawingKey, towedViews, type TowingDraft } from './towingPlanModel';
import { fetchSymbolCatalog, type SymbolCatalog } from './towingSymbolCatalog';

export type VesselGear = Awaited<ReturnType<typeof fetchVesselGear>>;
export interface DrawingSources extends TowingAssets {
  logo?: Uint8Array;
  profileImage?: Uint8Array;
  targetImage?: Uint8Array;
  targetProfileImage?: Uint8Array;
  secondDrawing?: Uint8Array;
  secondProfileImage?: Uint8Array;
  catalog?: SymbolCatalog;
}

export function drawingKey(plan: TowingDraft) {
  const second = plan.secondTug;
  return JSON.stringify([plan.planPath, plan.profilePath, plan.target?.kind === 'towed' && towedDrawingKey(plan.target),
    plan.symbolRevision, second?.kind === 'fleet' && [second.id, second.planPath, second.profilePath]]);
}

export function needsDrawingFiles(plan: TowingDraft) {
  return !!(plan.planPath || plan.profilePath || plan.target?.kind === 'towed' || plan.symbolRevision || plan.secondTug?.kind === 'fleet');
}

export async function planFiles(client: SupabaseClient, vessel: { id: number; company_id: number }, plan: TowingDraft, shared: DrawingSources, current?: SymbolCatalog): Promise<DrawingSources> {
  const vesselId = vessel.id;
  const target = plan.target?.kind === 'towed' ? plan.target : undefined;
  const views = target && towedViews(target);
  const second = plan.secondTug?.kind === 'fleet' ? plan.secondTug : undefined;
  if (second?.id === vesselId) throw new Error('Choisissez deux remorqueurs différents.');
  const [drawing, profileImage, targetImage, targetProfileImage, catalog, secondDrawing, secondProfileImage] = await Promise.all([
    plan.planPath ? downloadVesselProfile(client, vesselId, plan.planPath) : shared.drawing,
    plan.profilePath ? downloadVesselProfile(client, vesselId, plan.profilePath) : undefined,
    target && views?.plan ? downloadTowedDrawing(client, target) : undefined,
    target && views?.profile ? downloadTowedDrawing(client, target, 'profile') : undefined,
    plan.symbolRevision && plan.symbolRevision === current?.revision ? current
      : plan.symbolRevision ? fetchSymbolCatalog(client, vessel.company_id, plan.symbolRevision) : undefined,
    // Only fall back to the shared plan when no revision was selected.
    // The second vessel's APAVE document must never replace the first one's.
    !second ? undefined : second.planPath ? downloadVesselProfile(client, second.id, second.planPath)
      : loadTowingAssets(client, second.id).then(files => files.drawing),
    second?.profilePath ? downloadVesselProfile(client, second.id, second.profilePath) : undefined,
  ]);
  if ((plan.planPath && !drawing?.length) || (plan.profilePath && !profileImage?.length)
    || (views?.plan && !targetImage?.length) || (views?.profile && !targetProfileImage?.length)) {
    throw new Error('Dessin absent ou incomplet.');
  }
  if ((second?.planPath && !secondDrawing?.length) || (second?.profilePath && !secondProfileImage?.length)) {
    throw new Error('Dessin du deuxième remorqueur absent ou incomplet.');
  }
  return { ...shared, drawing, profileImage, targetImage, targetProfileImage, catalog, secondDrawing, secondProfileImage };
}

export async function verifyGear(client: SupabaseClient, vesselId: number, plan: TowingDraft) {
  if (!plan.gear?.length) return;
  const { gear } = await fetchVesselGear(client, vesselId);
  for (const snapshot of plan.gear) {
    const current = gear.find(g => g.id === snapshot.id);
    if (!current || current.swl !== snapshot.swl || current.name !== snapshot.name || current.details !== snapshot.details) {
      throw new Error(snapshot.name + ' a changé dans la fiche navire. Vérifiez les équipements dans « Apparaux de levage » avant l’export.');
    }
  }
}
