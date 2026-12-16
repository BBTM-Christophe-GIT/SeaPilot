import { compareFleetAssets, fleetAssetKind, normalizeFleetName } from '../fleet/fleetDisplay';
import type { FleetAssetKind, FleetVessel } from '../fleet/fleetQueries';
import type { FleetCertificateRecord } from './fleetCertificateQueries';

interface FleetLibraryFilters {
  assets: readonly FleetVessel[];
  certificates: readonly FleetCertificateRecord[];
  search: string;
  kind: FleetAssetKind;
  includeArchived: boolean;
  documentsOnly: boolean;
}

function searchText(value: string) {
  return normalizeFleetName(value).replaceAll('’', "'");
}

export function filterFleetLibraryAssets({
  assets, certificates, search, kind, includeArchived, documentsOnly,
}: FleetLibraryFilters) {
  const term = searchText(search);
  const isVisible = (asset: FleetVessel) => asset.assetKind === kind && (includeArchived || asset.active);
  const byId = new Map<string, FleetVessel>();
  const byName = new Map<string, FleetVessel | null>();
  const matchingAssets = new Set<FleetVessel>();
  const visibleAssets = new Set<FleetVessel>();
  const visibleCertificates: FleetCertificateRecord[] = [];

  for (const asset of assets) {
    byId.set(`${asset.companyId}:${asset.id}`, asset);
    // Resolve legacy names before filtering so hiding an archived namesake cannot change the match.
    const nameKey = `${asset.companyId}:${searchText(asset.name)}`;
    byName.set(nameKey, byName.has(nameKey) ? null : asset);

    if (!isVisible(asset)) continue;
    if (term && !searchText([
      asset.name, asset.acronym, asset.registrationNumber, asset.registrationPort,
      asset.imoNumber && `IMO ${asset.imoNumber}`, asset.typeLabel, asset.unitTypeLabel,
    ].join(' ')).includes(term)) continue;
    matchingAssets.add(asset);
    if (!documentsOnly) visibleAssets.add(asset);
  }

  for (const certificate of certificates) {
    const { companyId, vesselId, vesselName } = certificate;
    const asset = vesselId == null
      ? byName.get(`${companyId}:${searchText(vesselName)}`)
      : byId.get(`${companyId}:${vesselId}`);
    if (asset ? !isVisible(asset) : fleetAssetKind({ name: vesselName }) !== kind) continue;
    if (term && !(asset && matchingAssets.has(asset)) && !searchText([
      vesselName, certificate.vesselAcronym, certificate.documentTitle, certificate.title,
      certificate.categoryLabel, certificate.categoryKey, certificate.fileName, certificate.originalFileName,
    ].join(' ')).includes(term)) continue;

    if (asset) visibleAssets.add(asset);
    visibleCertificates.push(asset && (asset.id !== vesselId || asset.name !== vesselName)
      ? { ...certificate, vesselId: asset.id, vesselName: asset.name }
      : certificate);
  }

  return { assets: [...visibleAssets].sort(compareFleetAssets), certificates: visibleCertificates };
}
