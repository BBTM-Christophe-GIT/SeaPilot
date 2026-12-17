import type { SupabaseClient } from '@supabase/supabase-js';
import { fleetAssetKind, normalizeFleetName } from '../fleet/fleetDisplay';
import type { LiftingCertificate } from '../lifting/liftingCertificateQueries';
import { applyLiftingCategory, inspectionCategories, type LiftingInspectionCategory } from '../lifting/liftingControls';
import { todayLocal, type InspectionEntry, type LiftingInspection, type LiftingItem, type LiftingVessel } from '../lifting/liftingModel';
import { fetchInspectionEntries, fetchLiftingInspectionCategories, fetchLiftingRegister, fetchLiftingVessels } from '../lifting/liftingQueries';
import { liftingReportHistory } from '../lifting/liftingReportHistory';

export { downloadLiftingCertificate, type LiftingCertificate } from '../lifting/liftingCertificateQueries';
export { downloadLiftingReport } from '../lifting/liftingQueries';
export type { InspectionEntry, LiftingInspection, LiftingItem, LiftingKind, LiftingVessel } from '../lifting/liftingModel';

export interface TowingPlanItem extends LiftingItem {
  certificates: LiftingCertificate[];
  latestEntry: InspectionEntry | null;
}

export interface TowingPlanInventory {
  categories?: LiftingInspectionCategory[];
  vessel: LiftingVessel;
  items: TowingPlanItem[];
  latestInspection: LiftingInspection | null;
  entries: InspectionEntry[];
}

const vesselNames = ['LANDEMER', 'SUROIT', 'LE ROZEL'];

// Unlike the selector order, the scale must never use brochure fallbacks.
export function towingVesselLength(vessel: LiftingVessel): number | undefined {
  const match = String(vessel.length_overall ?? '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(?:m|m[èe]tres?)?$/i);
  const length = match ? Number(match[1].replace(',', '.')) : 0;
  return Number.isFinite(length) && length > 0 && length <= 10000 ? length : undefined;
}

function eligible(vessel: LiftingVessel) {
  return vessel.active !== false && fleetAssetKind(vessel) === 'vessel'
    && vesselNames.includes(normalizeFleetName(vessel.name));
}

export async function fetchTowingPlanVessels(client: SupabaseClient): Promise<LiftingVessel[]> {
  const vessels = await fetchLiftingVessels(client);
  // Preserve the longest-first compareFleetAssets order from the register.
  return vessels.filter(eligible);
}

// Batch metadata only. The private PDFs and images are fetched on demand by
// the same download helpers as the registers, including transferred equipment.
async function currentCertificates(client: SupabaseClient, items: LiftingItem[]) {
  const versions = new Map(items.map(item => [item.id, item.service_version ?? 1]));
  const byItem = new Map<number, LiftingCertificate[]>();
  const pageSize = 500;
  for (let offset = 0; offset < items.length; offset += 100) {
    const ids = items.slice(offset, offset + 100).map(item => item.id);
    for (let start = 0; ; start += pageSize) {
      const { data, error } = await client.from('lifting_item_certificates')
        .select('id,item_id,service_version,storage_path,file_name,mime_type,file_size,created_at')
        .in('item_id', ids).order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(start, start + pageSize - 1);
      if (error) throw error;
      const files = (data ?? []) as LiftingCertificate[];
      for (const file of files) {
        if (file.service_version !== versions.get(file.item_id)) continue;
        const group = byItem.get(file.item_id) ?? [];
        group.push(file);
        byItem.set(file.item_id, group);
      }
      if (files.length < pageSize) break;
    }
  }
  return byItem;
}

function sameEquipment(item: LiftingItem, entry: InspectionEntry, report: LiftingInspection) {
  const snapshot = entry.item_snapshot;
  return item.kind === 'lifting' && entry.item_id === item.id && snapshot.id === item.id
    && snapshot.company_id === item.company_id && snapshot.vessel_id === item.vessel_id
    && snapshot.kind === item.kind && (snapshot.service_version ?? 1) === (item.service_version ?? 1)
    && (snapshot.assignment_version ?? 1) === (item.assignment_version ?? 1)
    && (!item.replaced_on || item.replaced_on <= report.issued_on);
}

export async function fetchTowingPlanInventory(
  client: SupabaseClient, vessel: LiftingVessel,
): Promise<TowingPlanInventory> {
  if (!eligible(vessel)) throw new Error('Ce navire ne dispose pas de plan de remorquage.');
  const [lifting, towing, categories] = await Promise.all([
    fetchLiftingRegister(client, vessel.id, 'lifting'),
    fetchLiftingRegister(client, vessel.id, 'towing'),
    fetchLiftingInspectionCategories(client, vessel.company_id),
  ]);
  const catalog = new Map(inspectionCategories(categories).map(category => [category.accessory_code, category]));
  const onVessel = (row: LiftingItem | LiftingInspection) =>
    row.company_id === vessel.company_id && row.vessel_id === vessel.id;
  const inventory = [
    ...lifting.items.filter(item => item.kind === 'lifting' && item.active && onVessel(item))
      .map(item => applyLiftingCategory(item, catalog)),
    ...towing.items.filter(item => item.kind === 'towing' && item.active && onVessel(item)),
  ];
  const reports = lifting.inspections.filter(report =>
    report.kind === 'lifting' && report.status === 'published' && onVessel(report));
  const latestInspection = liftingReportHistory(reports, todayLocal())[0]?.report ?? null;
  const [certificates, rows] = await Promise.all([
    currentCertificates(client, inventory),
    latestInspection ? fetchInspectionEntries(client, latestInspection.id) : [],
  ]);
  // Keep the entire signed register for the appendix, including removed items.
  // Only a matching physical generation and assignment can identify a current item.
  const entries = rows.filter(entry => entry.inspection_id === latestInspection?.id);
  const entriesByItem = new Map(entries.map(entry => [entry.item_id, entry]));
  const items = inventory.map(item => {
    const entry = entriesByItem.get(item.id);
    return {
      ...item,
      certificates: certificates.get(item.id) ?? [],
      latestEntry: latestInspection && entry && sameEquipment(item, entry, latestInspection) ? entry : null,
    };
  });
  return { vessel, items, latestInspection, entries, categories: [...catalog.values()] };
}
