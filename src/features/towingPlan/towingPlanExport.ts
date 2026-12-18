import { lengths } from './towingLayout';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import { planFiles, verifyGear, type DrawingSources } from './towingDrawingSources';
import type { TowingPlanAnnexInput } from './towingPlanAnnexes';
import { loadTowingAssets } from './towingPlanAssets';
import { makeTowingDrawing } from './towingPlanDrawing';
import { allMarkers, bridleAngle, bridleLimitExceeded, equipmentSnapshot, matchEquipment, todayInParis, type TowingDraft } from './towingPlanModel';
import {
  downloadLiftingCertificate, downloadLiftingReport, fetchTowingPlanInventory, fetchTowingPlanVessels,
  type LiftingCertificate, type TowingPlanInventory, type TowingPlanItem,
} from './towingPlanQueries';

interface ExportAssets extends DrawingSources { demo?: boolean }
interface Selection { number: number; item: TowingPlanItem; certificates: LiftingCertificate[] }

function review(plan: TowingDraft, inventory: TowingPlanInventory) {
  const { vessel, items, latestInspection: report } = inventory;
  const blocking: string[] = [];
  const missing: string[] = [];
  const selected: Selection[] = [];
  const empty: number[] = [];
  const today = todayInParis();
  if (normalizeFleetName(vessel.name) !== plan.vessel) blocking.push('Le plan et le registre concernent des navires différents.');
  const dimensions = lengths(plan);
  if (plan.target?.kind === 'towed' && (!dimensions.tug || !dimensions.target)) {
    missing.push('Échelle des navires indisponible. Complétez les longueurs hors tout dans « Remorqué ».');
  }
  if (plan.secondTug && plan.target?.kind !== 'towed' && !dimensions.tug) {
    missing.push('Échelle des navires indisponible. Renseignez la longueur du remorqueur principal.');
  }
  if (report && (report.status !== 'published' || report.kind !== 'lifting'
    || report.vessel_id !== vessel.id || report.company_id !== vessel.company_id)) {
    blocking.push('Le rapport de visite ne correspond pas au registre de ce navire.');
  }
  for (const [i, line] of [plan.markers, ...plan.extraLines ?? []].entries()) {
    if (line[0].symbol !== 'bridle') continue;
    const manual = plan.layout?.lines?.[i]?.angle;
    if (manual != null) missing.push('Ligne ' + (i + 1) + ' — ouverture graphique réglée à ' + manual.toLocaleString('fr-FR') + '°. Vérifiez l’angle calculé à partir des dimensions.');
    const join = line.slice(1).find(item => !item.leg);
    if (join?.symbol !== 'plate') missing.push('Ligne ' + (i + 1) + ' — plaque triangulaire représentée sans repère de registre.');
    if (line[0].legSymbols && line[0].items.length === 1 && line[0].items[0].bridleSide) {
      missing.push('Ligne ' + (i + 1) + ' — vérifiez que les deux brins sont couverts par les certificats.');
    }
  }
  allMarkers(plan).forEach((row, index) => {
    const number = index + 1;
    if (row.symbol === 'bridle') {
      if (bridleAngle(row) === null) missing.push('Repère ' + number + ' — angle de patte d’oie non renseigné.');
      else if (bridleLimitExceeded(row)) missing.push('Repère ' + number + ' — l’angle dépasse la limite renseignée de ' + row.bridle?.limit + '°. Vérifiez la géométrie.');
      else if (!row.bridle?.limit) missing.push('Repère ' + number + ' — limite d’angle à vérifier pour ce montage.');
    }
    if (!row.items.length && row.symbol !== 'winch') empty.push(number);
    for (const snapshot of row.items) {
      const item = matchEquipment(items, snapshot);
      const current = item && equipmentSnapshot(item);
      const label = 'Repère ' + number + ' (' + snapshot.reference + ')';
      if (!item || item.vessel_id !== vessel.id || item.company_id !== vessel.company_id
        || current?.reference !== snapshot.reference || current.description !== snapshot.description || current.swl !== snapshot.swl
        || (current.mbl ?? '') !== (snapshot.mbl ?? '')) {
        blocking.push(label + ' — matériel modifié ou indisponible. Sélectionnez à nouveau le matériel avant d’exporter.');
        continue;
      }
      const certificates = item.certificates.filter(file => file.item_id === item.id && file.service_version === snapshot.service);
      selected.push({ number, item, certificates });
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
  if (!report?.storage_path) missing.push('Rapport de visite indisponible. L’inventaire des accessoires sera joint.');
  else if (report.expires_on && report.expires_on < today) {
    missing.push('Registre LEV-' + report.id + ' échu le ' + report.expires_on.split('-').reverse().join('/') + '.');
  }
  return { blocking, missing, selected };
}

export function towingPlanWarnings(plan: TowingDraft, inventory: TowingPlanInventory, assets: ExportAssets): string[] {
  const { blocking, missing } = review(plan, inventory);
  if (plan.view !== 'profile' && !assets.drawing?.length) missing.push('Vue de pont absente des pièces partagées de ' + plan.vessel + '.');
  if (!assets.apave?.length) missing.push('Document APAVE absent des pièces partagées.');
  return [...blocking, ...missing];
}

// Compare the documents offered to the user with the authorised versions at
// export time. Even a newly available certificate must not silently replace a
// previously absent or different attachment.
function sourceKey(inventory: TowingPlanInventory, selected: Selection[]) {
  const report = inventory.latestInspection;
  return JSON.stringify([
    report && [report.id, report.revision, report.storage_path, report.published_at],
    selected.map(({ item, certificates }) => [
      item.id, item.serial_number, item.material_type, item.updated_at, item.latestEntry?.id,
      certificates.map(file => [file.id, file.storage_path, file.file_name, file.file_size, file.mime_type, file.created_at]),
    ]),
  ]);
}

function sameBytes(preview?: Uint8Array, current?: Uint8Array) {
  if (!preview || !current) return preview === current;
  if (preview.length !== current.length) return false;
  for (let i = 0; i < preview.length; i++) if (preview[i] !== current[i]) return false;
  return true;
}

async function currentSources(client: SupabaseClient, plan: TowingDraft, inventory: TowingPlanInventory, assets: ExportAssets) {
  const displayed = review(plan, inventory);
  if (displayed.blocking.length) throw new Error(displayed.blocking[0]);
  const key = sourceKey(inventory, displayed.selected);
  const vessels = await fetchTowingPlanVessels(client);
  const vessel = vessels.find(v => v.id === inventory.vessel.id && v.company_id === inventory.vessel.company_id);
  if (!vessel || normalizeFleetName(vessel.name) !== plan.vessel) {
    throw new Error('Ce navire n’est plus disponible. Rechargez le plan.');
  }
  const second = plan.secondTug;
  if (second?.kind === 'fleet' && !vessels.some(v => v.id === second.id && v.id !== vessel.id
    && v.company_id === vessel.company_id && normalizeFleetName(v.name) === normalizeFleetName(second.name))) {
    throw new Error('Le deuxième remorqueur a changé ou n’est plus disponible. Vérifiez le plan.');
  }
  const fresh = await fetchTowingPlanInventory(client, vessel);
  const { blocking, selected } = review(plan, fresh);
  if (blocking.length) throw new Error(blocking[0] + ' Rechargez le registre.');
  if (key !== sourceKey(fresh, selected)) {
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
  return { fresh, selected, shared };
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

export async function exportTowingPlan(
  client: SupabaseClient, plan: TowingDraft, inventory: TowingPlanInventory, assets: ExportAssets, format: 'zip' | 'pdf',
): Promise<{ blob: Blob; fileName: string }> {
  const { fresh, selected, shared } = await currentSources(client, plan, inventory, assets);
  const drawing = await makeTowingDrawing(plan, shared.drawing, assets.logo, shared.targetImage, shared.profileImage, shared.catalog?.designs,
    shared.targetProfileImage, shared.secondDrawing, shared.secondProfileImage);
  const input: TowingPlanAnnexInput = {
    drawing, vesselName: plan.vessel, markers: [], inventory: fresh.items, apave: shared.apave, demo: assets.demo,
  };
  // Download once per private object, even if the same item has several plan numbers.
  const cache = new Map<string, Uint8Array>();
  for (const { number, item, certificates } of selected) {
    const files = [];
    for (const file of certificates) {
      const bytes = cache.get(file.storage_path) ?? await download(file.file_name, () => downloadLiftingCertificate(client, file), file.file_size);
      cache.set(file.storage_path, bytes);
      files.push({ fileName: file.file_name, bytes });
    }
    input.markers.push({ number, item, certificates: files });
  }
  const report = fresh.latestInspection;
  const path = report?.storage_path;
  if (report && path) {
    const bytes = await download('Rapport LEV-' + report.id, () => downloadLiftingReport(client, path));
    input.register = { inspectionId: report.id, entries: fresh.entries, bytes };
  }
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
