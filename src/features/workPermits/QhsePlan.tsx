import { VesselPlan } from './VesselPlan';
import { useVesselLsaObjects } from '../lsa/useVesselLsaObjects';
import { planPins, pointFields } from './workPermitPlans';
import type { EventLocation, ExclusionZone } from './workPermitQueries';
import { shipLoader, type PlanSelection } from './vesselPlans';
import type { ShipDraft } from './useShipContextMenu';

interface Props {
  vesselId: number;
  name: string;
  records: (EventLocation & { id: string; kind?: string })[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  selection?: PlanSelection;
  onPrepare?: (selection: PlanSelection) => void;
  onCreate?: (draft: ShipDraft) => void;
  onChange?: (patch: Partial<EventLocation>) => void;
  onUnavailable?: () => void;
  locked?: boolean;
  zones?: ExclusionZone[];
  onZones?: (zones: ExclusionZone[]) => void;
}

export function QhsePlan({ vesselId, name, records, selectedId, onSelect, selection, onPrepare, onCreate, onChange, onUnavailable, locked, zones = [], onZones }: Props) {
  const inventory = useVesselLsaObjects(vesselId, name);
  if (!shipLoader(name)) return onSelect ? <p>Le lieu précis est indiqué dans chaque fiche.</p> : null;
  const selected = records.find(({ id }) => id === selectedId);
  const pins = planPins(records, selectedId);
  const editable = onChange && (!locked || selected?.plan_key?.startsWith('3d-'));
  return <>
    {editable && selected && selected.point_x !== null && <div className="work-permits-actions">
      <button type="button" onClick={() => onChange({
        point_x: null, point_y: null, point_height: null, ...(selected.kind ? { plan_key: null } : {}),
      })}>Supprimer le repère</button>
    </div>}
    {inventory && !inventory.items && <p role="status">Registre LSA indisponible. Seuls les repères du plan d’origine sont affichés.</p>}
    {inventory?.cabinetsUnavailable && <p role="status">Positions des coffrets indisponibles. Le plan affiche leurs emplacements d’origine.</p>}
    <VesselPlan name={name} pins={pins} zones={zones} onZones={onZones} onSelect={onSelect} equipment={inventory?.items} onCreate={onCreate}
      selection={selection} onPrepare={onPrepare} onUnavailable={onUnavailable} lockedKey={locked ? selected?.plan_key ?? 'none' : undefined}
      onPoint={editable ? (hit) => onChange({ ...pointFields(hit), ...(locked ? { zone: selected!.zone } : {}) }) : undefined} />
    {onChange && zones.length > 0 && <p>{zones.length} zone(s) d’exclusion sur l’ensemble des plans</p>}
  </>;
}
