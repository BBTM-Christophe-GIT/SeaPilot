import type { SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../permissions/roles';
import type { LiftingCertificate, UploadedLiftingCertificate } from './liftingCertificateQueries';
import {
  accessoryDefinition, applicableCodes, applyLiftingCategory, inspectionCategories, isCustomLiftingCategory, liftingCategoryCode,
  LIFTING_CATEGORY_CONTROL_CODES, normalizeLiftingCategoryName, type LiftingInspectionCategoryRow, type LiftingControlPoint,
} from './liftingControls';
import { BBTM_FLEET_PHOTOS, fleetCatalogThumbnailPath } from '../fleet/fleetPhotoCatalog';
import { fleetAssetKind } from '../fleet/fleetDisplay';
import { annualExpiry, canManageLifting, defaultLiftingRatings, noBridleRating, todayLocal, defaultChecks, INSPECTOR, type LiftingInspection, type LiftingItem, type LiftingVessel, type InspectionEntry } from './liftingModel';

function validBridleRating(kind: string, load: unknown, angle: unknown) {
  if (load == null) return angle == null;
  return kind === 'lifting' && typeof load === 'number' && Number.isFinite(load) && load > 0
    && (angle == null || (typeof angle === 'number' && angle > 0 && angle < 180));
}

function validDimensions(length: unknown, factor: unknown) {
  return (length == null || (typeof length === 'number' && length > 0 && length <= 100000))
    && typeof factor === 'number' && Number.isFinite(factor) && factor >= 1;
}

// Independent demonstration data. No customer inventory or signature is bundled into public previews.
export const demoVessel: LiftingVessel = { id: 90001, company_id: 1, name: 'NAVIRE DÉMONSTRATION', acronym: 'DEMO', registration_number: 'Démonstration', call_sign: 'DEMO', registration_port: 'Marseille' };
export const secondDemoVessel: LiftingVessel = { ...demoVessel, id: 90002, name: 'SECOND NAVIRE DÉMONSTRATION', acronym: 'DEMO2' };
export const demoFleetVessels: LiftingVessel[] = BBTM_FLEET_PHOTOS.map((photo, index) => ({
  ...demoVessel, id: 91001 + index, name: photo.name, acronym: photo.acronym,
  illustration_thumbnail_url: fleetCatalogThumbnailPath(photo),
}));

export function createLiftingPreviewClient(options: { roles?: RoleKey[]; inspectorGrant?: boolean; fleet?: boolean } = {}): SupabaseClient {
  const vessels = options.fleet ? demoFleetVessels : [demoVessel, secondDemoVessel];
  const roles = options.roles || ['admin'];
  const manager = canManageLifting(roles);
  const canManageItems = (id: unknown) => manager || (roles.includes('capitaine') && id === vessels[0]?.id);
  const canStart = manager || (roles.includes('capitaine') && Boolean(options.inspectorGrant));
  const denied = () => ({ data: null, error: { message: 'Accès refusé.' } });
  let updatedAt = Date.now();
  const nextUpdatedAt = () => new Date(++updatedAt).toISOString();
  const items: LiftingItem[] = [
    ['1','lifting','Élingue','ÉLINGUE TEXTILE RONDE — 3 M',3],
    ['2','lifting','Manille','MANILLE LYRE — 6,5 T',6.5],
    ['3','lifting','Croc','CROCHET À LINGUET — 2 T',2],
    ['1','towing','Remorque','REMORQUE TEXTILE — 200 M',null],
  ].map(([reference,kind,type,description,swl],index) => ({ id: index+1,company_id:1,vessel_id:demoVessel.id,kind,reference,material_type:accessoryDefinition(String(type))?.fr || type,towing_type:kind === 'towing' ? 'textile_line' : null,description,swl_tonnes:swl,serial_number:'',location:'Pont principal',notes:'Matériel de démonstration',active:true,source_label:'Démonstration',updated_at:nextUpdatedAt() } as LiftingItem));
  if (options.fleet) {
    const samples = structuredClone(items);
    items.splice(0, items.length, ...vessels.flatMap((vessel, index) => samples
      .filter((item) => item.kind === 'towing' || item.id <= 3 - (index % 3))
      .map((item) => ({ ...item, id: index * 10 + item.id, vessel_id: vessel.id }))));
  } else items.push({ ...items[1], id: 5, vessel_id: secondDemoVessel.id, reference: '1', description: 'MANILLE DU SECOND NAVIRE' });
  items.forEach((item, index) => {
    let commissioned = todayLocal();
    if (options.fleet) {
      const date = new Date(`${commissioned}T12:00:00Z`);
      date.setUTCFullYear(date.getUTCFullYear() - 1);
      const offset = item.kind === 'towing'
        ? (vessels.findIndex((vessel) => vessel.id === item.vessel_id) % 2 ? 15 : -15)
        : [-15, 15, 60][index % 3];
      date.setUTCDate(date.getUTCDate() + offset);
      commissioned = date.toISOString().slice(0, 10);
    }
    Object.assign(item, { ...defaultLiftingRatings, ...noBridleRating, added_on: commissioned, commissioned_on: commissioned, service_version: 1, assignment_version: 1, inspection_due_on: annualExpiry(commissioned) });
  });
  const counters: Record<string, number> = {};
  items.forEach((item) => { const key = `${item.vessel_id}:${item.kind}`; counters[key] = Math.max(counters[key] || 0, Number(item.reference)); });
  const reports: LiftingInspection[] = [];
  const entries: InspectionEntry[] = [];
  const categories: (LiftingInspectionCategoryRow & { company_id: number })[] = [];
  let nextReportId = 1; let nextEntryId = 1;
  function addReport(vessel: LiftingVessel, kind: LiftingInspection['kind'], issuedOn: string, published: boolean) {
    const report: LiftingInspection = {
      id: nextReportId++, company_id: vessel.company_id, vessel_id: vessel.id, kind, inspection_year: Number(issuedOn.slice(0, 4)),
      issued_on: issuedOn, expires_on: annualExpiry(issuedOn), inspector_name: INSPECTOR,
      status: published ? 'published' : 'draft', revision: 1, vessel_snapshot: vessel,
      notes: 'Rapport de démonstration', certificate_id: null, storage_path: null,
      published_at: published ? `${issuedOn}T12:00:00Z` : null,
    };
    reports.push(report);
    items.filter((item) => item.vessel_id === vessel.id && item.kind === kind).forEach((item) => entries.push({
      id: nextEntryId++, inspection_id: report.id, item_id: item.id, item_snapshot: structuredClone(item),
      condition: published ? 'good' : 'pending', checks: defaultChecks(item), checklist_version: 2, observations: '',
    }));
  }
  if (options.fleet) {
    for (const vessel of vessels) {
      for (const year of [2024, 2025, 2026]) addReport(vessel, 'lifting', `${year}-09-09`, year < 2026);
    }
    for (const vessel of vessels) {
      addReport(vessel, 'towing', '2025-11-29', true);
      addReport(vessel, 'towing', '2026-11-29', true);
    }
  }
  const certificates: LiftingCertificate[] = [];
  const files = new Map<string, Blob>();
  const tables = { lifting_inventory: items, lifting_inspections: reports, lifting_inspection_entries: entries, lifting_item_certificates: certificates, lifting_category_controls: categories };
  function query(rows: unknown[]) {
    let selected = [...rows] as Record<string, unknown>[];
    const chain = {
      select: () => chain,
      eq: (key: string, value: unknown) => { selected = selected.filter((row) => row[key] === value); return chain; },
      order: (key: string, options?: { ascending?: boolean }) => {
        selected.sort((a, b) => String(a[key]).localeCompare(String(b[key]), 'fr', { numeric: true }) * (options?.ascending === false ? -1 : 1));
        return chain;
      },
      range: (from: number, to: number) => { selected = selected.slice(from, to + 1); return chain; },
      then: (resolve: (value: unknown) => void) => Promise.resolve({ data: structuredClone(selected), error: null }).then(resolve),
    };
    return chain;
  }
  return {
    from: (name: keyof typeof tables) => query(tables[name] || []),
    rpc: async (name: string, args: Record<string, unknown> = {}) => {
      if (name === 'lifting_can_start_inspection') return { data: canStart, error: null };
      if (name === 'delete_lifting_inspection_draft' && !manager) return denied();
      if (name === 'lifting_can_manage_items') return { data: canManageItems(args.p_vessel_id), error: null };
      if (name === 'lifting_transfer_destinations') {
        if (!canManageItems(args.p_source_vessel_id)) return denied();
        return { data: vessels.filter((vessel) => vessel.id !== args.p_source_vessel_id && fleetAssetKind(vessel) === 'vessel'), error: null };
      }
      if (name === 'save_lifting_matrix_category') {
        if (!manager) return denied();
        const suppliedCode = typeof args.p_accessory_code === 'string' ? args.p_accessory_code : null;
        const prior = categories.find((row) => row.accessory_code === suppliedCode);
        const builtIn = suppliedCode ? accessoryDefinition(suppliedCode) : undefined;
        if (suppliedCode && (!builtIn || builtIn.code === 'TL') && !prior) return denied();
        if ((prior?.updated_at ?? null) !== (args.p_expected_updated_at ?? null)) {
          return { data: null, error: { message: 'Cette catégorie a été modifiée. Rechargez la matrice.' } };
        }
        const submitted = args.p_points as LiftingControlPoint[];
        if (!Array.isArray(submitted) || !submitted.length || submitted.some((point) => !point.fr?.trim() || !point.en?.trim())) {
          return { data: null, error: { message: 'Renseignez les libellés français et anglais des points de contrôle.' } };
        }
        const points = LIFTING_CATEGORY_CONTROL_CODES.flatMap((code) => {
          const point = submitted.find((entry) => entry.code === code);
          return point ? [{ code, fr: point.fr.trim(), en: point.en!.trim() }] : [];
        });
        if (points.length !== submitted.length) return { data: null, error: { message: 'Chaque point doit avoir un code distinct.' } };
        const code = suppliedCode || `CUSTOM_${crypto.randomUUID().replaceAll('-', '')}`;
        const french = typeof args.p_name_fr === 'string' ? args.p_name_fr.trim() : '';
        const english = typeof args.p_name_en === 'string' ? args.p_name_en.trim() : '';
        if (isCustomLiftingCategory(code) && (!french || accessoryDefinition(french) || categories.some((row) =>
          row.accessory_code !== code && row.name_fr && normalizeLiftingCategoryName(row.name_fr) === normalizeLiftingCategoryName(french)))) {
          return { data: null, error: { message: 'Ce nom de catégorie est indisponible.' } };
        }
        const saved = {
          company_id: demoVessel.company_id, accessory_code: code, control_points: points, updated_at: nextUpdatedAt(),
          name_fr: builtIn ? null : french, name_en: builtIn ? null : english || null,
        };
        if (prior) Object.assign(prior, saved);
        else categories.push(saved);

        const draftIds = new Set(reports.filter((report) => report.status === 'draft' && report.kind === 'lifting').map((report) => report.id));
        const changed = new Set<number>();
        for (const entry of entries) {
          if (draftIds.has(entry.inspection_id) && entry.checklist_version === 2 && entry.condition === 'pending' &&
            !entry.item_snapshot.control_points && liftingCategoryCode(entry.item_snapshot) === code &&
            !applicableCodes(entry.item_snapshot).length && Object.values(entry.checks).every((check) => check === 'na')) {
            entry.item_snapshot.control_points = structuredClone(points);
            entry.checks = defaultChecks(entry.item_snapshot);
            changed.add(entry.inspection_id);
          }
        }
        for (const report of reports) if (changed.has(report.id)) report.revision += 1;
        return { data: structuredClone(saved), error: null };
      }
      if (name === 'transfer_lifting_item') {
        if (!canManageItems(args.p_source_vessel_id)) return denied();
        const item = items.find((row) => row.id === args.p_id);
        const destination = vessels.find((row) => row.id === args.p_target_vessel_id);
        if (!item?.active || !destination || ('active' in destination && destination.active === false) || destination.company_id !== item.company_id || fleetAssetKind(destination) !== 'vessel') return denied();
        if (item.vessel_id !== args.p_source_vessel_id || !args.p_updated_at || item.updated_at !== args.p_updated_at) return { data: null, error: { message: 'Ce matériel a été modifié ou transféré depuis un autre appareil. Rechargez le registre.' } };
        if (destination.id === item.vessel_id) return { data: null, error: { message: 'Choisissez un autre navire de destination.' } };
        if (items.some((other) => other.id !== item.id && other.vessel_id === destination.id && other.kind === item.kind && other.reference === item.reference)) return { data: null, error: { message: 'Cette référence existe déjà sur le navire de destination. Le transfert a été annulé.' } };
        item.vessel_id = destination.id;
        item.assignment_version = (item.assignment_version ?? 1) + 1;
        item.updated_at = nextUpdatedAt();
        const counterKey = `${destination.id}:${item.kind}`;
        counters[counterKey] = Math.max(counters[counterKey] || 0, Number(item.reference) || 0);
        return { data: item.id, error: null };
      }
      if (name === 'add_lifting_item_certificate') {
        const item = items.find((row) => row.id === args.p_item_id);
        const path = String(args.p_storage_path);
        if (!item || !path.startsWith(`${item.company_id}/${item.vessel_id}/${item.id}/${item.service_version}/`) || !files.has(path)) return denied();
        const id = crypto.randomUUID();
        certificates.push({ id, item_id: item.id, service_version: item.service_version || 1, storage_path: path, file_name: String(args.p_file_name), mime_type: String(args.p_mime_type), file_size: Number(args.p_file_size), created_at: new Date().toISOString() });
        return { data: id, error: null };
      }
      if (name === 'replace_lifting_item') {
        const item = items.find((row) => row.id === args.p_id);
        const date = String(args.p_commissioned_on);
        if (!item?.active || !canManageItems(item.vessel_id) || item.service_version !== args.p_service_version || !date || date > todayLocal() || date < (item.commissioned_on || '')) return denied();
        const mbl = args.p_mbl_tonnes ?? null;
        if (mbl !== null && (typeof mbl !== 'number' || !Number.isFinite(mbl) || mbl <= 0)) return denied();
        const length_m = args.p_length_m ?? null;
        const mbl_factor = args.p_mbl_factor ?? 5;
        if (!validDimensions(length_m, mbl_factor)) return denied();
        const rating = { bridle_mbl_tonnes: args.p_bridle_mbl_tonnes ?? null, bridle_mbl_angle_deg: args.p_bridle_mbl_angle_deg ?? null };
        if (!validBridleRating(item.kind, rating.bridle_mbl_tonnes, rating.bridle_mbl_angle_deg)) return denied();
        const uploaded = (args.p_certificates || []) as UploadedLiftingCertificate[];
        if (!uploaded.length && certificates.some((file) => file.item_id === item.id && file.service_version === item.service_version)) return { data: null, error: { message: 'Joignez un nouveau certificat pour remplacer les pièces jointes existantes.' } };
        const version = (item.service_version || 1) + 1;
        if (uploaded.some((file) => !file.storage_path.startsWith(`${item.company_id}/${item.vessel_id}/${item.id}/${version}/`) || !files.has(file.storage_path))) return denied();
        Object.assign(item, { length_m, mbl_factor, mbl_tonnes: mbl, ...rating, commissioned_on: date, replaced_on: date, last_control_on: null, service_version: (item.service_version || 1) + 1, inspection_due_on: annualExpiry(date) });
        certificates.push(...uploaded.map((file) => ({ ...file, id: crypto.randomUUID(), item_id: item.id, service_version: version, created_at: new Date().toISOString() })));
        return { data: null, error: null };
      }
      if (name === 'lifting_available_vessels') return { data: vessels, error: null };
      if (name === 'save_lifting_item') {
        const draft = args.p_item as Partial<LiftingItem>;
        if (draft.mbl_tonnes != null && (!Number.isFinite(draft.mbl_tonnes) || draft.mbl_tonnes <= 0)) return denied();
        const old = items.find((i) => i.id === args.p_id);
        if (args.p_id && (!old || old.vessel_id !== args.p_vessel_id || !canManageItems(old.vessel_id) || (!manager && !old.active))) return denied();
        if (old && draft.service_version != null && old.service_version !== draft.service_version) return denied();
        const kind = String(args.p_kind);
        const rating = { ...old, ...draft };
        if (old?.kind !== kind) Object.assign(rating, noBridleRating);
        if (!validDimensions(rating.length_m, rating.mbl_factor ?? 5)) return denied();
        if (!validBridleRating(kind, rating.bridle_mbl_tonnes, rating.bridle_mbl_angle_deg)) return denied();
        const selected = categories.find((row) => row.accessory_code === draft.accessory_code);
        if (isCustomLiftingCategory(draft.accessory_code) && (!selected?.name_fr || kind !== 'lifting')) return denied();
        if (selected?.name_fr) draft.material_type = selected.name_fr;
        const counterKey = `${args.p_vessel_id}:${kind}`;
        const reference = old && old.kind === kind ? old.reference : String(counters[counterKey] = (counters[counterKey] || 0) + 1);
        if (old) Object.assign(old, old.kind !== kind ? noBridleRating : {}, draft, { reference, kind, updated_at: nextUpdatedAt() });
        else items.push({ ...items[0], ...defaultLiftingRatings, ...noBridleRating, ...draft, reference, id: Math.max(0, ...items.map((item) => item.id))+1, vessel_id: Number(args.p_vessel_id), kind,
          added_on: todayLocal(), commissioned_on: draft.commissioned_on || todayLocal(), last_control_on: null,
          replaced_on: null, service_version: 1, assignment_version: 1, updated_at: nextUpdatedAt(), inspection_due_on: annualExpiry(todayLocal()),
        } as LiftingItem);
        return { data: old?.id || items.at(-1)?.id, error: null };
      }
      if (name === 'set_lifting_item_active') {
        if (args.p_active !== true && args.p_active !== false) return denied();
        const item = items.find((i) => i.id === args.p_id);
        if (!item || (args.p_active ? !manager : !canManageItems(item.vessel_id))) return denied();
        item.active = args.p_active;
        return { data: null, error: null };
      }
      if (name === 'delete_lifting_inspection_draft') {
        const index = reports.findIndex((r) => r.id === args.p_id); const report = reports[index];
        if (!report) return { data: null, error: { message: 'Brouillon introuvable ou accès refusé.' } };
        if (report.status !== 'draft' || report.certificate_id || report.storage_path || report.published_at) return { data: null, error: { message: 'Seul un brouillon peut être supprimé. Ce rapport est déjà finalisé ou classé.' } };
        if (report.revision !== args.p_revision) return { data: null, error: { message: 'Ce brouillon a été modifié depuis un autre appareil. Rechargez les rapports avant de le supprimer.' } };
        for (let i = entries.length - 1; i >= 0; i--) if (entries[i].inspection_id === report.id) entries.splice(i, 1);
        reports.splice(index, 1); return { data: null, error: null };
      }
      if (name === 'start_lifting_inspection') {
        if (!canStart) return denied();
        const year = Number(String(args.p_issued_on).slice(0,4));
        const vessel = vessels.find((v) => v.id === args.p_vessel_id);
        if (!vessel || !items.some((item) => item.vessel_id === vessel.id && item.kind === args.p_kind && item.active)) return { data: null, error: { message: 'Ajoutez du matériel avant de démarrer un contrôle.' } };
        const issuedOn = String(args.p_issued_on || ''); const expiresOn = String(args.p_expires_on || '');
        if (!issuedOn || !expiresOn || expiresOn <= issuedOn) return { data: null, error: { message: 'Dates du contrôle invalides.' } };
        if (args.p_kind === 'lifting') items.filter((item) => item.vessel_id === vessel.id && item.kind === 'lifting' && item.active)
          .forEach((item) => Object.assign(item, { commissioned_on: issuedOn, updated_at: new Date().toISOString() }));
        const report: LiftingInspection = { id: nextReportId++,company_id:1,vessel_id:vessel.id,kind:args.p_kind as LiftingInspection['kind'],inspection_year:year,issued_on:String(args.p_issued_on),expires_on:String(args.p_expires_on),inspector_name:INSPECTOR,status:'draft',revision:1,vessel_snapshot:vessel,notes:'Démonstration',certificate_id:null,storage_path:null,published_at:null };
        reports.push(report);
        const categoryByCode = new Map(inspectionCategories(categories).map((category) => [category.accessory_code, category]));
        for (const item of items.filter((row) => row.vessel_id === report.vessel_id && row.kind === report.kind && row.active)) {
          const snapshot = structuredClone(report.kind === 'lifting' ? applyLiftingCategory(item, categoryByCode) : item);
          entries.push({
            id: nextEntryId++, inspection_id: report.id, item_id: item.id, item_snapshot: snapshot,
            condition: 'pending', checks: defaultChecks(snapshot), checklist_version: 2, observations: '',
          });
        }
        return { data:report.id,error:null };
      }
      if (name === 'save_lifting_inspection_entries') {
        const report = reports.find((r) => r.id === args.p_inspection_id);
        if (!report || report.revision !== args.p_revision) return {data:null,error:{message:'Ce contrôle a été modifié depuis un autre appareil.'}};
        const rows = args.p_entries as InspectionEntry[];
        if (rows.some((row) => !entries.some((e) => e.id === row.id && e.inspection_id === report.id))) return {data:null,error:{message:'Matériel absent de ce contrôle.'}};
        if (rows.some((row) => row.condition === 'good' && Object.values(row.checks).includes('defect'))) return {data:null,error:{message:'Un matériel présentant un défaut ne peut pas être maintenu en service sans réserve.'}};
        rows.forEach((row) => Object.assign(entries.find((e) => e.id === row.id)!, row)); report.revision += rows.length;
        return {data:report.revision,error:null};
      }
      if (name === 'save_lifting_inspection_entry') {
        const report = reports.find((r) => r.id === args.p_inspection_id); const entry = entries.find((e) => e.id === args.p_entry_id);
        if (!report || !entry) return {data:null,error:{message:'Contrôle introuvable.'}};
        Object.assign(entry,{ condition:args.p_condition,checks:args.p_checks,observations:args.p_observations }); report.revision += 1;
        return {data:report.revision,error:null};
      }
      return { data:null,error:{message:'La publication est disponible dans votre espace connecté.'} };
    },
    storage: { from: (bucket: string) => ({
      upload: async (path: string, file: Blob) => { if (bucket !== 'lifting-certificates' || files.has(path)) return denied(); files.set(path, file); return { data: { path }, error: null }; },
      download: async (path: string) => bucket === 'lifting-certificates' && files.has(path) ? { data: files.get(path), error: null } : {data:null,error:{message:'La signature est disponible uniquement dans votre espace connecté.'}},
    }) },
  } as unknown as SupabaseClient;
}
