import { lengths } from './towingLayout';
import { breakingComparison } from './towingLoads';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import { planFiles, verifyGear, type DrawingSources } from './towingDrawingSources';
import type { TowingPlanAnnexInput, VesselAnnexes } from './towingPlanAnnexes';
import { loadTowingAssets } from './towingPlanAssets';
import { makeTowingDrawing } from './towingPlanDrawing';
import { bridleAngle, bridleLimitExceeded, equipmentSnapshot, matchEquipment, planLines, sameBridleRating, todayInParis, type TowingDraft } from './towingPlanModel';
import {
  downloadLiftingCertificate, downloadLiftingReport, fetchTowingPlanInventory, fetchTowingPlanVessels,
  type LiftingCertificate, type LiftingVessel, type TowingPlanInventory, type TowingPlanItem,
} from './towingPlanQueries';

interface ExportAssets extends DrawingSources { demo?: boolean }
interface Selection { number: number; item: TowingPlanItem; certificates: LiftingCertificate[] }
interface VesselSelection { inventory: TowingPlanInventory; selected: Selection[] }

function ownsSecondTrain(plan: TowingDraft, primary: LiftingVessel, candidate: LiftingVessel) {
  const second = plan.secondTug;
  return second?.kind === 'fleet' && candidate.id === second.id && candidate.id !== primary.id
    && candidate.company_id === primary.company_id && normalizeFleetName(candidate.name) === normalizeFleetName(second.name);
}

function review(plan: TowingDraft, inventory: TowingPlanInventory, secondInventory?: TowingPlanInventory) {
  const { vessel } = inventory;
  const blocking: string[] = [];
  const missing: string[] = [];
  const registries: VesselSelection[] = [{ inventory, selected: [] }];
  const empty: number[] = [];
  const today = todayInParis();
  if (normalizeFleetName(vessel.name) !== plan.vessel) blocking.push('Le plan et le registre concernent des navires différents.');
  const second = plan.secondTug;
  if (plan.secondTrain && !second) blocking.push('Le deuxième train doit être affecté à un remorqueur.');
  if (plan.secondTrain && second?.kind === 'fleet') {
    if (!secondInventory || !ownsSecondTrain(plan, vessel, secondInventory.vessel)) {
      blocking.push('Le registre du deuxième remorqueur est indisponible ou ne correspond pas au navire choisi.');
    } else registries.push({ inventory: secondInventory, selected: [] });
  }
  const dimensions = lengths(plan);
  if (plan.target?.kind === 'towed' && (!dimensions.tug || !dimensions.target)) {
    missing.push('Échelle des navires indisponible. Complétez les longueurs hors tout dans « Remorqué ».');
  }
  if (plan.secondTug && plan.target?.kind !== 'towed' && !dimensions.tug) {
    missing.push('Échelle des navires indisponible. Renseignez la longueur du remorqueur principal.');
  }
  const lines = planLines(plan);
  for (const [i, line] of lines.entries()) {
    if (line[0].symbol !== 'bridle') continue;
    const manual = plan.layout?.lines?.[i]?.angle;
    if (manual != null) missing.push('Ligne ' + (i + 1) + ' — ouverture graphique réglée à ' + manual.toLocaleString('fr-FR') + '°. Vérifiez l’angle calculé à partir des dimensions.');
    const join = line.slice(1).find(item => !item.leg);
    if (join?.symbol !== 'plate' && join?.junction !== 'shackle') {
      missing.push('Ligne ' + (i + 1) + ' — plaque triangulaire représentée sans repère de registre.');
    }
    if (line[0].legSymbols && line[0].items.length === 1 && line[0].items[0].bridleSide) {
      missing.push('Ligne ' + (i + 1) + ' — vérifiez que les deux brins sont couverts par les certificats.');
    }
  }
  const markers = lines.flat();
  const secondStart = markers.length - (plan.secondTrain?.length ?? 0);
  markers.forEach((row, index) => {
    const number = index + 1;
    if (row.symbol === 'bridle') {
      if (bridleAngle(row) === null) missing.push('Repère ' + number + ' — angle de patte d’oie non renseigné.');
      else if (bridleLimitExceeded(row)) missing.push('Repère ' + number + ' — l’angle dépasse la limite renseignée de ' + row.bridle?.limit + '°. Vérifiez la géométrie.');
      else if (!row.bridle?.limit) missing.push('Repère ' + number + ' — limite d’angle à vérifier pour ce montage.');
    }
    // Never use the main vessel as a fallback for an unresolved or generic tug.
    const registry = registries[index < secondStart ? 0 : 1];
    if (!registry) {
      if (row.items.length && second?.kind === 'generic') {
        blocking.push('Repère ' + number + ' — le remorqueur générique accepte uniquement du matériel saisi manuellement.');
      }
      return;
    }
    const { vessel, items, latestInspection: report } = registry.inventory;
    if (!row.items.length && row.symbol !== 'winch') empty.push(number);
    for (const snapshot of row.items) {
      const item = matchEquipment(items, snapshot);
      const current = item && equipmentSnapshot(item);
      const label = 'Repère ' + number + ' (' + snapshot.reference + ')';
      if (!item || item.vessel_id !== vessel.id || item.company_id !== vessel.company_id
        || current?.reference !== snapshot.reference || current.description !== snapshot.description || current.swl !== snapshot.swl
        || (current.mbl ?? '') !== (snapshot.mbl ?? '') || current.lengthM !== snapshot.lengthM) {
        blocking.push(label + ' — matériel modifié ou indisponible. Sélectionnez à nouveau le matériel avant d’exporter.');
        continue;
      }
      if (row.junction && !sameBridleRating(snapshot, current)) {
        blocking.push(label + ' — données fabricant à deux brins modifiées. Actualisez la manille de jonction avant d’exporter.');
        continue;
      }
      const comparison = breakingComparison(row, snapshot);
      if (comparison.increased) missing.push(label + ' — ' + comparison.summary + '. ' + comparison.explanation);
      const certificates = item.certificates.filter(file => file.item_id === item.id && file.service_version === snapshot.service);
      registry.selected.push({ number, item, certificates });
      if (!certificates.length) missing.push(label + ' — certificat non fourni.');
      if (item.inspection_due_on && item.inspection_due_on < today) {
        missing.push(label + ' — échéance de contrôle dépassée le ' + item.inspection_due_on.split('-').reverse().join('/') + '.');
      }
      if (item.kind === 'lifting' && report?.storage_path && !item.latestEntry) {
        missing.push(label + ' — matériel absent du dernier rapport. L’inventaire sera joint.');
      }
    }
  });
  if (empty.length) missing.unshift((empty.length === 1 ? 'Repère ' : 'Repères ') + empty.join(', ') + ' — matériel à sélectionner.');
  for (const { inventory: { vessel, latestInspection: report } } of registries) {
    const label = registries.length > 1 ? vessel.name + ' · ' : '';
    if (report && (report.status !== 'published' || report.kind !== 'lifting'
      || report.vessel_id !== vessel.id || report.company_id !== vessel.company_id)) {
      blocking.push(label + 'Le rapport de visite ne correspond pas au registre de ce navire.');
    }
    if (!report?.storage_path) missing.push(label + 'Rapport de visite indisponible. L’inventaire des accessoires sera joint.');
    else if (report.expires_on && report.expires_on < today) {
      missing.push(label + 'Registre LEV-' + report.id + ' échu le ' + report.expires_on.split('-').reverse().join('/') + '.');
    }
  }
  return { blocking, missing, registries };
}

export function towingPlanWarnings(plan: TowingDraft, inventory: TowingPlanInventory, assets: ExportAssets, secondInventory?: TowingPlanInventory): string[] {
  const { blocking, missing } = review(plan, inventory, secondInventory);
  if (plan.view !== 'profile' && !assets.drawing?.length) missing.push('Vue de pont absente des pièces partagées de ' + plan.vessel + '.');
  if (!assets.apave?.length) missing.push('Document APAVE absent des pièces partagées.');
  return [...blocking, ...missing];
}

// Compare the documents offered to the user with the authorised versions at
// export time. Even a newly available certificate must not silently replace a
// previously absent or different attachment.
function sourceKey(registries: VesselSelection[]) {
  return JSON.stringify(registries.map(({ inventory: { vessel, latestInspection: report }, selected }) => [
    vessel.id, vessel.company_id,
    report && [report.id, report.revision, report.storage_path, report.published_at],
    selected.map(({ item, certificates }) => [
      item.id, item.serial_number, item.material_type, item.updated_at, item.latestEntry?.id,
      certificates.map(file => [file.id, file.storage_path, file.file_name, file.file_size, file.mime_type, file.created_at]),
    ]),
  ]));
}

function sameBytes(preview?: Uint8Array, current?: Uint8Array) {
  if (!preview || !current) return preview === current;
  if (preview.length !== current.length) return false;
  for (let i = 0; i < preview.length; i++) if (preview[i] !== current[i]) return false;
  return true;
}

async function currentSources(client: SupabaseClient, plan: TowingDraft, inventory: TowingPlanInventory, assets: ExportAssets,
  secondInventory?: TowingPlanInventory) {
  const displayed = review(plan, inventory, secondInventory);
  if (displayed.blocking.length) throw new Error(displayed.blocking[0]);
  const key = sourceKey(displayed.registries);
  const vessels = await fetchTowingPlanVessels(client);
  const vessel = vessels.find(v => v.id === inventory.vessel.id && v.company_id === inventory.vessel.company_id);
  if (!vessel || normalizeFleetName(vessel.name) !== plan.vessel) {
    throw new Error('Ce navire n’est plus disponible. Rechargez le plan.');
  }
  const secondVessel = vessels.find(v => ownsSecondTrain(plan, vessel, v));
  if (plan.secondTug?.kind === 'fleet' && !secondVessel) {
    throw new Error('Le deuxième remorqueur a changé ou n’est plus disponible. Vérifiez le plan.');
  }
  const [fresh, freshSecond] = await Promise.all([
    fetchTowingPlanInventory(client, vessel),
    secondVessel && plan.secondTrain ? fetchTowingPlanInventory(client, secondVessel) : undefined,
  ]);
  const { blocking, registries } = review(plan, fresh, freshSecond);
  if (blocking.length) throw new Error(blocking[0] + ' Rechargez le registre.');
  if (key !== sourceKey(registries)) {
    throw new Error('Le matériel, les certificats ou le rapport de visite ont changé. Rechargez le plan et vérifiez les pièces avant d’exporter.');
  }
  await verifyGear(client, vessel.id, plan);
  const shared = await planFiles(client, vessel, plan, await loadTowingAssets(client, vessel.id));
  if (!sameBytes(assets.targetImage, shared.targetImage) || !sameBytes(assets.targetProfileImage, shared.targetProfileImage)
    || !sameBytes(assets.profileImage, shared.profileImage)) {
    throw new Error('Le dessin du remorqué ou du profil a changé. Vérifiez la prévisualisation avant d’exporter.');
  }
  if (!sameBytes(assets.secondDrawing, shared.secondDrawing) || !sameBytes(assets.secondProfileImage, shared.secondProfileImage)) {
    throw new Error('Le dessin du deuxième remorqueur a changé. Vérifiez la prévisualisation avant d’exporter.');
  }
  if (!sameBytes(assets.drawing, shared.drawing)) {
    throw new Error('La vue de pont a changé depuis l’aperçu. Rechargez le plan et vérifiez les pièces partagées.');
  }
  if (!sameBytes(assets.apave, shared.apave)) {
    throw new Error('Le document APAVE a changé depuis l’aperçu. Rechargez le plan et vérifiez les pièces partagées.');
  }
  return { registries, shared };
}

async function download(name: string, fetch: () => Promise<Blob>, expectedSize?: number) {
  try {
    const file = await fetch();
    if (!file.size || (expectedSize !== undefined && file.size !== expectedSize)) throw new Error('Fichier vide ou incomplet.');
    return new Uint8Array(await file.arrayBuffer());
  } catch (cause) {
    throw new Error('Impossible de récupérer « ' + name + ' ». L’export a été interrompu.', { cause });
  }
}

async function vesselAnnexes(client: SupabaseClient, { inventory, selected }: VesselSelection): Promise<VesselAnnexes> {
  const result: VesselAnnexes = { vesselName: normalizeFleetName(inventory.vessel.name), markers: [], inventory: inventory.items };
  // Download once per private object, even if the same item has several plan numbers.
  const cache = new Map<string, Uint8Array>();
  for (const { number, item, certificates } of selected) {
    const files = [];
    for (const file of certificates) {
      const bytes = cache.get(file.storage_path) ?? await download(file.file_name, () => downloadLiftingCertificate(client, file), file.file_size);
      cache.set(file.storage_path, bytes);
      files.push({ fileName: file.file_name, bytes });
    }
    result.markers.push({ number, item, certificates: files });
  }
  const report = inventory.latestInspection;
  const path = report?.storage_path;
  if (report && path) {
    const bytes = await download('Rapport LEV-' + report.id, () => downloadLiftingReport(client, path));
    result.register = { inspectionId: report.id, entries: inventory.entries, bytes };
  }
  return result;
}

export async function exportTowingPlan(
  client: SupabaseClient, plan: TowingDraft, inventory: TowingPlanInventory, assets: ExportAssets, format: 'zip' | 'pdf',
  secondInventory?: TowingPlanInventory,
): Promise<{ blob: Blob; fileName: string }> {
  const { registries, shared } = await currentSources(client, plan, inventory, assets, secondInventory);
  const drawing = await makeTowingDrawing(plan, shared.drawing, assets.logo, shared.targetImage, shared.profileImage, shared.catalog?.designs,
    shared.targetProfileImage, shared.secondDrawing, shared.secondProfileImage);
  const input: TowingPlanAnnexInput = {
    ...await vesselAnnexes(client, registries[0]),
    second: registries[1] && await vesselAnnexes(client, registries[1]),
    drawing, apave: shared.apave, demo: assets.demo,
  };
  const base = [plan.vessel, plan.title.trim() || 'Plan de remorquage', plan.date, 'V' + String(plan.version).padStart(2, '0')];
  const fileName = base.join(' - ').replace(/[<>:"/\\|?*]+/g, '-').replace(/\s+/g, ' ') + ' - Préversion.' + format;
  const { assembleTowingPlanPdf, assembleTowingPlanParts } = await import('./towingPlanAnnexes');
  if (format === 'pdf') {
    const bytes = await assembleTowingPlanPdf(input);
    return { blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), fileName };
  }
  const { default: JSZip } = await import('jszip');
  const archive = new JSZip();
  for (const part of await assembleTowingPlanParts(input)) archive.file(part.fileName, part.bytes);
  return { blob: await archive.generateAsync({ type: 'blob' }), fileName };
}
