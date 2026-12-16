import { Building2, ChevronRight, Ship, Warehouse } from 'lucide-react';
import { fleetAssetKind } from '../fleet/fleetDisplay';
import type { FleetVessel } from '../fleet/fleetQueries';
import type { FleetCertificateLibraryVesselBranch } from './FleetCertificateLibraryTree';

interface FleetLibraryAssetRowProps {
  branch: FleetCertificateLibraryVesselBranch;
  expanded: boolean;
  selected: boolean;
  onSelect: () => void;
  onOpenProfile: (asset: FleetVessel) => void;
}

export function FleetLibraryAssetRow({ branch, expanded, selected, onSelect, onOpenProfile }: FleetLibraryAssetRowProps) {
  const { asset, name, documentCount, actionCount, expiredCount } = branch;
  const kind = fleetAssetKind(asset ?? branch);
  const Icon = kind === 'office' ? Building2 : kind === 'quay' ? Warehouse : Ship;
  const profile = kind === 'vessel' ? 'Fiche navire' : 'Fiche du dossier';
  const details = asset && [asset.acronym, asset.registrationNumber, asset.imoNumber && `IMO ${asset.imoNumber}`, asset.registrationPort].filter(Boolean).join(' · ');
  return <div className="fcx-asset-row" data-selected={selected}>
    <button className="fcx-asset-toggle" aria-pressed={selected} aria-expanded={expanded} onClick={onSelect} type="button" title={details}>
      <ChevronRight className="fcx-asset-chevron" size={16} aria-hidden="true" />
      <span className="fcx-asset-icon"><Icon size={18} aria-hidden="true" /></span>
      <span className="fcx-asset-name">
        <strong>{name}</strong>
        <small>{documentCount} document{documentCount !== 1 ? 's' : ''}{asset && !asset.active && ' · Retiré'}</small>
      </span>
      <span className="fcx-asset-alerts">
        {actionCount > 0 && <span>{actionCount} à traiter</span>}
        {expiredCount > 0 && <span>{expiredCount} échu{expiredCount > 1 ? 's' : ''}</span>}
      </span>
    </button>
    {asset && <button className="fcx-asset-profile sp-button sp-button--secondary" type="button"
      aria-haspopup="dialog" aria-label={`${profile} : ${name}`} onClick={() => onOpenProfile(asset)}>{profile}</button>}
  </div>;
}
