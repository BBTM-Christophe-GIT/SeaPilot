import { compareFleetAssets } from './fleetDisplay';
import { hasValidEnglishBrochureMissions, normalizeFleetBrochureCover, type FleetBrochureCoverSettings } from './fleetLayout';
import { parseFleetCapacitySections, type FleetCapacitySection } from './fleetCapacityModel';
import { FLEET_DAILY_FUEL_TANK_NAME_ERROR, FLEET_FUEL_TANK_NAMES_ERROR, isFleetFuelTankCapacity, isFleetFuelTankList, isFleetFuelTankName, isFleetFuelTankNames, isFleetHiddenFuelTankKeys, MAX_FLEET_FUEL_TANKS, type FleetFuelCapacity } from './fleetFuel';
import { isVesselWeatherMatrix, parseVesselWeatherMatrix, type VesselWeatherMatrix } from './vesselWeatherMatrix';
import type { SupabaseClient } from '@supabase/supabase-js';

export type FleetAssetKind = 'vessel' | 'office' | 'quay';
export const MAX_FLEET_DRAFT_METERS = 50;

const FLEET_VESSEL_SELECT = [
  'id', 'company_id', 'name', 'acronym', 'asset_kind', 'type_label', 'unit_type_label',
  'fleet_exit_on', 'registration_number', 'imo_number', 'registration_port', 'call_sign',
  'mmsi', 'contact_phone', 'contact_email', 'gross_tonnage', 'max_people', 'crew_members', 'medical_dotation', 'medical_emergency_bag', 'length_overall',
  'flag_state', 'active', 'sharepoint_list_id', 'sharepoint_item_id', 'source_modified_at',
  'source_guid', 'source_etag', 'source_active_label', 'source_fleet_exit_at', 'photo_url',
  'photo_storage_bucket', 'photo_storage_path', 'illustration_storage_bucket',
  'illustration_storage_path', 'illustration_thumbnail_url', 'brochure_subtitle', 'brochure_summary',
  'brochure_operations', 'brochure_cover', 'built_year', 'classification_label', 'navigation_category',
  'beam_overall_m', 'draft_m', 'summer_freeboard_mm', 'net_tonnage', 'lightship_tonnes', 'deadweight_tonnes', 'safe_manning', 'main_engine',
  'main_engine_power_kw', 'bow_thruster_power_kw', 'gensets', 'max_speed_knots',
  'bollard_pull_tonnes', 'fuel_capacity_m3', 'fuel_tank_capacities_liters', 'fuel_tank_names', 'daily_fuel_tank_capacity_liters', 'daily_fuel_tank_name',
  'capacity_sections', 'hidden_fuel_tank_keys',
  'range_description', 'deck_equipment',
  'electronics_communications', 'accommodation', 'liability_insurer', 'weather_matrix',
].join(', ');

interface FleetVesselRow {
  id: number | string;
  company_id: number | string;
  name: string;
  acronym: string | null;
  asset_kind: FleetAssetKind | null;
  type_label: string | null;
  unit_type_label: string | null;
  fleet_exit_on: string | null;
  registration_number: string | null;
  imo_number: string | null;
  registration_port: string | null;
  call_sign: string | null;
  mmsi: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  gross_tonnage: string | null;
  max_people: number | string | null;
  crew_members: string | null;
  medical_dotation: string | null;
  medical_emergency_bag: boolean;
  length_overall: string | null;
  flag_state: string | null;
  active: boolean;
  sharepoint_list_id: string | null;
  sharepoint_item_id: string | null;
  source_modified_at: string | null;
  source_guid: string | null;
  source_etag: string | null;
  source_active_label: string | null;
  source_fleet_exit_at: string | null;
  photo_url: string | null;
  photo_storage_bucket: string | null;
  photo_storage_path: string | null;
  illustration_storage_bucket: string | null;
  illustration_storage_path: string | null;
  illustration_thumbnail_url: string | null;
  brochure_subtitle: string | null;
  brochure_summary: string | null;
  brochure_operations: string[] | null;
  brochure_cover?: unknown;
  built_year: number | string | null;
  classification_label: string | null;
  navigation_category: string | null;
  beam_overall_m: number | string | null;
  draft_m?: number | string | null;
  summer_freeboard_mm?: number | string | null;
  net_tonnage?: number | string | null;
  weather_matrix?: unknown;
  lightship_tonnes: number | string | null;
  deadweight_tonnes: number | string | null;
  safe_manning: number | string | null;
  main_engine: string | null;
  main_engine_power_kw: number | string | null;
  bow_thruster_power_kw: number | string | null;
  gensets: string | null;
  max_speed_knots: number | string | null;
  bollard_pull_tonnes: number | string | null;
  fuel_capacity_m3: number | string | null;
  fuel_tank_capacities_liters?: (number | string)[] | null;
  fuel_tank_names?: string[] | null;
  daily_fuel_tank_capacity_liters?: number | string | null;
  daily_fuel_tank_name?: string | null;
  capacity_sections?: unknown;
  hidden_fuel_tank_keys?: unknown;
  range_description: string | null;
  deck_equipment: string | null;
  electronics_communications: string | null;
  accommodation: string | null;
  liability_insurer: string | null;
}

export interface FleetVessel extends FleetFuelCapacity {
  capacitySections?: FleetCapacitySection[];
  id: number;
  companyId: number;
  name: string;
  acronym: string;
  assetKind: FleetAssetKind;
  typeLabel: string;
  unitTypeLabel: string;
  fleetExitOn: string;
  registrationNumber: string;
  imoNumber: string;
  registrationPort: string;
  callSign: string;
  mmsi: string;
  contactPhone: string;
  contactEmail: string;
  grossTonnage: string;
  maxPeople: number | null;
  crewMembers: string;
  medicalDotation: string;
  medicalEmergencyBag: boolean;
  lengthOverall: string;
  flagState: string;
  active: boolean;
  sharePointListId: string;
  sharePointItemId: string;
  sourceModifiedAt: string;
  sourceGuid: string;
  sourceEtag: string;
  sourceActiveLabel: string;
  sourceFleetExitAt: string;
  photoUrl: string;
  photoStorageBucket: string;
  photoStoragePath: string;
  illustrationStorageBucket?: string;
  illustrationStoragePath?: string;
  illustrationThumbnailUrl?: string;
  brochureSubtitle: string;
  brochureSummary: string;
  brochureOperations: string[];
  brochureCover?: FleetBrochureCoverSettings;
  builtYear: number | null;
  classificationLabel: string;
  navigationCategory: string;
  beamOverallM: number | null;
  draftMeters?: number | null;
  summerFreeboardMm?: number | null;
  netTonnage?: number | null;
  weatherMatrix?: VesselWeatherMatrix | null;
  lightshipTonnes: number | null;
  deadweightTonnes: number | null;
  safeManning: number | null;
  mainEngine: string;
  mainEnginePowerKw: number | null;
  bowThrusterPowerKw: number | null;
  gensets: string;
  maxSpeedKnots: number | null;
  bollardPullTonnes: number | null;
  rangeDescription: string;
  deckEquipment: string;
  electronicsCommunications: string;
  accommodation: string;
  liabilityInsurer: string;
}

export interface SaveFleetVesselInput extends Partial<FleetFuelCapacity> {
  capacitySections?: FleetCapacitySection[];
  id?: number;
  name: string;
  acronym: string;
  assetKind: FleetAssetKind;
  typeLabel: string;
  unitTypeLabel: string;
  registrationNumber: string;
  imoNumber: string;
  registrationPort: string;
  callSign: string;
  mmsi: string;
  contactPhone?: string;
  contactEmail?: string;
  grossTonnage: string;
  maxPeople: number | null;
  crewMembers: string;
  medicalDotation: string;
  medicalEmergencyBag?: boolean;
  lengthOverall: string;
  flagState: string;
  brochureSubtitle: string;
  brochureSummary: string;
  brochureOperations: string;
  brochureCover?: FleetBrochureCoverSettings;
  builtYear: number | null;
  classificationLabel: string;
  navigationCategory: string;
  beamOverallM: number | null;
  draftMeters?: number | null;
  summerFreeboardMm?: number | null;
  netTonnage?: number | null;
  weatherMatrix?: VesselWeatherMatrix | null;
  lightshipTonnes?: number | null;
  deadweightTonnes: number | null;
  safeManning: number | null;
  mainEngine: string;
  mainEnginePowerKw: number | null;
  bowThrusterPowerKw: number | null;
  gensets: string;
  maxSpeedKnots: number | null;
  bollardPullTonnes: number | null;
  rangeDescription: string;
  deckEquipment: string;
  electronicsCommunications: string;
  accommodation: string;
  liabilityInsurer: string;
}

function optional(value: string): string | null {
  return value.trim() || null;
}

function numberOrNull(value: number | string | null | undefined): number | null {
  return value == null || value === '' ? null : Number(value);
}

function mapFleetVessel(row: FleetVesselRow): FleetVessel {
  const weatherMatrix = parseVesselWeatherMatrix(row.weather_matrix);
  if (row.weather_matrix != null && !weatherMatrix) throw new Error('La matrice Hs × période reçue pour ce navire est invalide.');
  const tankCapacities = Array.isArray(row.fuel_tank_capacities_liters) ? row.fuel_tank_capacities_liters.map(Number) : null;
  const dailyTankCapacity = numberOrNull(row.daily_fuel_tank_capacity_liters);
  const dailyTankName = row.daily_fuel_tank_name ?? null;
  if ((row.fuel_tank_capacities_liters != null && !isFleetFuelTankList(tankCapacities))
    || (row.fuel_tank_names != null && !isFleetFuelTankNames(row.fuel_tank_names, tankCapacities?.length ?? 0))
    || (dailyTankCapacity !== null && !isFleetFuelTankCapacity(dailyTankCapacity))
    || (dailyTankName !== null && (dailyTankCapacity === null || !isFleetFuelTankName(dailyTankName)))) {
    throw new Error('La configuration carburant reçue pour ce navire est invalide.');
  }
  const { sections: capacitySections } = parseFleetCapacitySections(row.capacity_sections === undefined ? [] : row.capacity_sections);
  if (capacitySections === null) throw new Error('Les sous-sections de capacités reçues pour cet actif sont invalides.');
  const hiddenFuelTankKeys = row.hidden_fuel_tank_keys === undefined ? [] : row.hidden_fuel_tank_keys;
  if (!isFleetHiddenFuelTankKeys(hiddenFuelTankKeys)) throw new Error('La configuration des cuves pour Soutes est invalide.');
  return {
    id: Number(row.id), companyId: Number(row.company_id), name: row.name, acronym: row.acronym || '',
    assetKind: row.asset_kind || 'vessel', typeLabel: row.type_label || '', unitTypeLabel: row.unit_type_label || '',
    fleetExitOn: row.fleet_exit_on || '', registrationNumber: row.registration_number || '', imoNumber: row.imo_number || '',
    registrationPort: row.registration_port || '', callSign: row.call_sign || '', mmsi: row.mmsi || '',
    contactPhone: row.contact_phone || '', contactEmail: row.contact_email || '',
    grossTonnage: row.gross_tonnage || '', maxPeople: numberOrNull(row.max_people), crewMembers: row.crew_members || '',
    medicalDotation: row.medical_dotation || '', medicalEmergencyBag: row.medical_emergency_bag === true,
    lengthOverall: row.length_overall || '', flagState: row.flag_state || '',
    active: row.active, sharePointListId: row.sharepoint_list_id || '', sharePointItemId: row.sharepoint_item_id || '',
    sourceModifiedAt: row.source_modified_at || '', sourceGuid: row.source_guid || '', sourceEtag: row.source_etag || '',
    sourceActiveLabel: row.source_active_label || '', sourceFleetExitAt: row.source_fleet_exit_at || '', photoUrl: row.photo_url || '',
    photoStorageBucket: row.photo_storage_bucket || '', photoStoragePath: row.photo_storage_path || '',
    illustrationStorageBucket: row.illustration_storage_bucket || '', illustrationStoragePath: row.illustration_storage_path || '',
    illustrationThumbnailUrl: row.illustration_thumbnail_url || '',
    brochureSubtitle: row.brochure_subtitle || '', brochureSummary: row.brochure_summary || '',
    brochureOperations: row.brochure_operations || [], brochureCover: normalizeFleetBrochureCover(row.brochure_cover), builtYear: numberOrNull(row.built_year),
    classificationLabel: row.classification_label || '', navigationCategory: row.navigation_category || '',
    beamOverallM: numberOrNull(row.beam_overall_m), draftMeters: numberOrNull(row.draft_m),
    summerFreeboardMm: numberOrNull(row.summer_freeboard_mm), netTonnage: numberOrNull(row.net_tonnage),
    lightshipTonnes: numberOrNull(row.lightship_tonnes),
    ...(row.weather_matrix === undefined ? {} : { weatherMatrix }),
    deadweightTonnes: numberOrNull(row.deadweight_tonnes), safeManning: numberOrNull(row.safe_manning),
    mainEngine: row.main_engine || '', mainEnginePowerKw: numberOrNull(row.main_engine_power_kw),
    bowThrusterPowerKw: numberOrNull(row.bow_thruster_power_kw), gensets: row.gensets || '',
    maxSpeedKnots: numberOrNull(row.max_speed_knots), bollardPullTonnes: numberOrNull(row.bollard_pull_tonnes),
    fuelCapacityM3: numberOrNull(row.fuel_capacity_m3), fuelTankCapacitiesLiters: tankCapacities, fuelTankNames: row.fuel_tank_names ?? null,
    dailyFuelTankCapacityLiters: dailyTankCapacity, dailyFuelTankName: dailyTankName, rangeDescription: row.range_description || '',
    capacitySections, hiddenFuelTankKeys,
    deckEquipment: row.deck_equipment || '', electronicsCommunications: row.electronics_communications || '',
    accommodation: row.accommodation || '', liabilityInsurer: row.liability_insurer || '',
  };
}

export async function fetchFleetVessels(client: SupabaseClient): Promise<FleetVessel[]> {
  const { data, error } = await client.from('vessels').select(FLEET_VESSEL_SELECT)
    .order('active', { ascending: false }).order('name', { ascending: true });
  if (error) throw error;
  return ((data || []) as unknown as FleetVesselRow[]).map(mapFleetVessel).sort((a, b) => Number(b.active) - Number(a.active) || compareFleetAssets(a, b));
}

export async function fetchFleetVessel(client: SupabaseClient, vesselId: number): Promise<FleetVessel | null> {
  const { data, error } = await client.from('vessels').select(FLEET_VESSEL_SELECT).eq('id', vesselId).maybeSingle();
  if (error) throw error;
  return data ? mapFleetVessel(data as unknown as FleetVesselRow) : null;
}

export async function saveFleetVessel(client: SupabaseClient, input: SaveFleetVesselInput): Promise<FleetVessel> {
  const name = input.name.trim();
  if (name.length < 2) throw new Error('Le nom doit contenir au moins deux caractères.');
  if (!hasValidEnglishBrochureMissions(input.brochureCover?.en?.operations)) {
    throw new Error('Saisissez au plus 24 missions en anglais, de 100 caractères chacune.');
  }
  if (input.draftMeters != null && (!Number.isFinite(input.draftMeters) || input.draftMeters <= 0 || input.draftMeters > MAX_FLEET_DRAFT_METERS)) {
    throw new Error(`Le tirant d’eau doit être supérieur à 0 et inférieur ou égal à ${MAX_FLEET_DRAFT_METERS} m.`);
  }
  if (input.netTonnage != null && (!Number.isFinite(input.netTonnage) || input.netTonnage < 0)) {
    throw new Error('La jauge nette doit être un nombre positif ou nul.');
  }
  if (input.summerFreeboardMm != null && (!Number.isFinite(input.summerFreeboardMm) || input.summerFreeboardMm < 0)) {
    throw new Error('La hauteur du franc-bord d’été doit être un nombre positif ou nul, en millimètres.');
  }
  if (input.weatherMatrix != null && !isVesselWeatherMatrix(input.weatherMatrix)) throw new Error('La matrice Hs × période du navire est invalide.');
  if (input.fuelTankCapacitiesLiters != null && !isFleetFuelTankList(input.fuelTankCapacitiesLiters)) {
    throw new Error(`Renseignez une capacité en litres valide pour chacune des cuves principales (1 à ${MAX_FLEET_FUEL_TANKS}).`);
  }
  const fuelTankNames = Array.isArray(input.fuelTankNames)
    ? input.fuelTankNames.map(name => typeof name === 'string' ? name.trim() : name) : input.fuelTankNames;
  if (fuelTankNames != null && !isFleetFuelTankNames(fuelTankNames, input.fuelTankCapacitiesLiters?.length ?? 0)) {
    throw new Error(FLEET_FUEL_TANK_NAMES_ERROR);
  }
  if (input.dailyFuelTankCapacityLiters != null && !isFleetFuelTankCapacity(input.dailyFuelTankCapacityLiters)) {
    throw new Error('Renseignez une capacité en litres valide pour la caisse journalière.');
  }
  const dailyTankName = input.dailyFuelTankName?.trim() || null;
  if (dailyTankName !== null && !isFleetFuelTankName(dailyTankName)) throw new Error(FLEET_DAILY_FUEL_TANK_NAME_ERROR);
  if (dailyTankName !== null && (input.dailyFuelTankCapacityLiters === null || (!input.id && input.dailyFuelTankCapacityLiters === undefined))) {
    throw new Error('Renseignez une capacité en litres valide pour la caisse journalière.');
  }
  const capacitySections = input.capacitySections === undefined ? null : parseFleetCapacitySections(input.capacitySections);
  if (capacitySections?.error) throw new Error(capacitySections.error);
  if (input.hiddenFuelTankKeys !== undefined && !isFleetHiddenFuelTankKeys(input.hiddenFuelTankKeys)) {
    throw new Error('La configuration des cuves pour Soutes est invalide.');
  }
  if (input.assetKind !== 'vessel' && (capacitySections?.sections?.length || input.hiddenFuelTankKeys?.length)) {
    throw new Error('Les sous-sections de capacités et les réglages de Soutes sont réservés aux navires.');
  }
  const payload = {
    name, acronym: optional(input.acronym), asset_kind: input.assetKind, type_label: optional(input.typeLabel),
    unit_type_label: optional(input.unitTypeLabel), registration_number: optional(input.registrationNumber),
    imo_number: optional(input.imoNumber), registration_port: optional(input.registrationPort), call_sign: optional(input.callSign),
    mmsi: optional(input.mmsi), gross_tonnage: optional(input.grossTonnage), max_people: input.maxPeople,
    crew_members: optional(input.crewMembers), medical_dotation: optional(input.medicalDotation),
    ...(input.medicalEmergencyBag === undefined ? {} : { medical_emergency_bag: input.medicalEmergencyBag }),
    length_overall: optional(input.lengthOverall), flag_state: optional(input.flagState),
    brochure_subtitle: optional(input.brochureSubtitle), brochure_summary: optional(input.brochureSummary),
    brochure_operations: input.brochureOperations.split(/\r?\n|;/).map((value) => value.trim()).filter(Boolean),
    ...(input.brochureCover === undefined ? {} : { brochure_cover: normalizeFleetBrochureCover(input.brochureCover) }),
    built_year: input.builtYear, classification_label: optional(input.classificationLabel),
    navigation_category: optional(input.navigationCategory), beam_overall_m: input.beamOverallM,
    ...(input.draftMeters === undefined ? {} : { draft_m: input.draftMeters }),
    ...(input.summerFreeboardMm === undefined ? {} : { summer_freeboard_mm: input.summerFreeboardMm }),
    ...(input.netTonnage === undefined ? {} : { net_tonnage: input.netTonnage }),
    ...(input.weatherMatrix === undefined ? {} : { weather_matrix: input.weatherMatrix === null ? null : parseVesselWeatherMatrix(input.weatherMatrix) }),
    ...(input.lightshipTonnes === undefined ? {} : { lightship_tonnes: input.lightshipTonnes }),
    deadweight_tonnes: input.deadweightTonnes, safe_manning: input.safeManning,
    main_engine: optional(input.mainEngine), main_engine_power_kw: input.mainEnginePowerKw,
    bow_thruster_power_kw: input.bowThrusterPowerKw, gensets: optional(input.gensets), max_speed_knots: input.maxSpeedKnots,
    bollard_pull_tonnes: input.bollardPullTonnes,
    ...(input.fuelCapacityM3 === undefined ? {} : { fuel_capacity_m3: input.fuelCapacityM3 }),
    ...(input.fuelTankCapacitiesLiters === undefined ? {} : { fuel_tank_capacities_liters: input.fuelTankCapacitiesLiters }),
    ...(fuelTankNames === undefined ? {} : { fuel_tank_names: fuelTankNames }),
    ...(input.dailyFuelTankCapacityLiters === undefined ? {} : { daily_fuel_tank_capacity_liters: input.dailyFuelTankCapacityLiters }),
    ...(input.dailyFuelTankName === undefined && input.dailyFuelTankCapacityLiters !== null ? {} : { daily_fuel_tank_name: dailyTankName }),
    ...(capacitySections?.sections ? { capacity_sections: capacitySections.sections } : {}),
    ...(input.hiddenFuelTankKeys === undefined ? {} : { hidden_fuel_tank_keys: input.hiddenFuelTankKeys }),
    range_description: optional(input.rangeDescription), deck_equipment: optional(input.deckEquipment),
    electronics_communications: optional(input.electronicsCommunications), accommodation: optional(input.accommodation),
    liability_insurer: optional(input.liabilityInsurer),
    ...(input.contactPhone === undefined ? {} : { contact_phone: optional(input.contactPhone) }),
    ...(input.contactEmail === undefined ? {} : { contact_email: optional(input.contactEmail) }),
    active: true, updated_at: new Date().toISOString(),
  };
  const query = input.id ? client.from('vessels').update(payload).eq('id', input.id) : client.from('vessels').insert(payload);
  const { data, error } = await query.select(FLEET_VESSEL_SELECT).single();
  if (error) throw error;
  return mapFleetVessel(data as unknown as FleetVesselRow);
}

function safePhotoExtension(file: File): string {
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  return 'jpg';
}

export async function uploadFleetVesselPhoto(client: SupabaseClient, vessel: FleetVessel, file: File): Promise<FleetVessel> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('La photo doit être au format JPEG, PNG ou WebP.');
  if (file.size > 10 * 1024 * 1024) throw new Error('La photo dépasse la limite de 10 Mo.');
  const storagePath = `${vessel.companyId}/${vessel.id}/${crypto.randomUUID()}.${safePhotoExtension(file)}`;
  const { error: uploadError } = await client.storage.from('fleet-media').upload(storagePath, file, {
    cacheControl: '3600', contentType: file.type, upsert: false,
  });
  if (uploadError) throw uploadError;
  const { data, error } = await client.from('vessels').update({
    photo_url: null, photo_storage_bucket: 'fleet-media', photo_storage_path: storagePath, updated_at: new Date().toISOString(),
  }).eq('id', vessel.id).select(FLEET_VESSEL_SELECT).single();
  if (error) {
    await client.storage.from('fleet-media').remove([storagePath]);
    throw error;
  }
  if (vessel.photoStorageBucket === 'fleet-media' && vessel.photoStoragePath) {
    await client.storage.from('fleet-media').remove([vessel.photoStoragePath]);
  }
  return mapFleetVessel(data as unknown as FleetVesselRow);
}

export async function resolveFleetVesselPhotoUrl(client: SupabaseClient, vessel: Pick<FleetVessel, 'photoStorageBucket' | 'photoStoragePath' | 'photoUrl'>): Promise<string> {
  if (vessel.photoStorageBucket && vessel.photoStoragePath) {
    const { data, error } = await client.storage.from(vessel.photoStorageBucket).createSignedUrl(vessel.photoStoragePath, 3600);
    if (error || !data?.signedUrl) throw error || new Error('Impossible de charger la photo du navire.');
    return data.signedUrl;
  }
  return vessel.photoUrl;
}

export async function archiveFleetVessel(client: SupabaseClient, vesselId: number): Promise<void> {
  const { error } = await client.from('vessels').update({
    active: false, fleet_exit_on: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString(),
  }).eq('id', vesselId);
  if (error) throw error;
}

export async function restoreFleetVessel(client: SupabaseClient, vesselId: number): Promise<void> {
  const { error } = await client.from('vessels').update({ active: true, fleet_exit_on: null, updated_at: new Date().toISOString() }).eq('id', vesselId);
  if (error) throw error;
}
