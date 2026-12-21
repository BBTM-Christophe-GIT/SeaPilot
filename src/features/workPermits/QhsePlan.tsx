import { useState } from 'react';
import { WorkPermitMap } from './WorkPermitMap';
import { VesselPlan } from './VesselPlan';
import { workPermitPlansForAsset } from './workPermitPlans';
import type { EventLocation, ExclusionZone } from './workPermitQueries';
import { shipLoader, type ShipPin } from './vesselPlans';

interface Props {
  name: string;
  records: (EventLocation & { id: string; kind?: string })[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  onChange?: (patch: Partial<EventLocation>) => void;
  locked?: boolean;
  zones?: ExclusionZone[];
  onZones?: (zones: ExclusionZone[]) => void;
}

export function QhsePlan({ name, records, selectedId, onSelect, onChange, locked, zones = [], onZones }: Props) {
  const plans = workPermitPlansForAsset(name);
  const model = shipLoader(name);
  const selected = records.find(({ id }) => id === selectedId);
  const initialKey = selected?.plan_key ?? records.find((item) => item.point_x !== null)?.plan_key;
  const [view, setView] = useState(initialKey?.startsWith('3d-') ? '3d' :
    initialKey ?? (model && (window.WebGLRenderingContext || !plans.length) ? '3d' : plans[0]?.id));
  const plan = plans.find(({ id }) => id === view);
  const pins: ShipPin[] = records.flatMap((item) => {
    if (!item.plan_key || item.point_x === null || item.point_y === null) return [];
    return [{
      id: item.id, label: item.title, key: item.plan_key, selected: item.id === selectedId, incident: !!item.kind,
      point: { x: item.point_x, y: item.point_y }, height: item.point_height,
    }];
  });
  const editable = onChange && (!locked || selected?.plan_key === view);
  if (!model && !plans.length) return onSelect ? <p>Le lieu précis est indiqué dans chaque fiche.</p> : null;
  return <>
    <div className="work-permits-actions">
      {plans.length + Number(!!model) > 1 && <label>Plan affiché
        <select value={view} onChange={(event) => setView(event.target.value)}>
          {model && <option value="3d">Maquette 3D</option>}
          {plans.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>}
      {onChange && selected && selected.point_x !== null && <button type="button" onClick={() => onChange({
        point_x: null, point_y: null, point_height: null, ...(selected.kind ? { plan_key: null } : {}),
      })}>Supprimer le repère</button>}
    </div>
    {view === '3d' && model && <VesselPlan name={name} pins={pins.filter((pin) => pin.key.startsWith('3d-'))}
      zones={zones} onZones={onZones} onSelect={onSelect} lockedKey={locked ? selected?.plan_key ?? 'none' : undefined}
      onPoint={onChange && (!locked || selected?.plan_key?.startsWith('3d-')) ? (hit) => onChange({
        plan_key: hit.key, point_x: hit.point.x, point_y: hit.point.y, point_height: hit.height,
        ...(!locked && !selected?.zone.trim() ? { zone: hit.name.slice(0, 250) } : {}),
      }) : undefined} />}
    {plan && <WorkPermitMap key={plan.id} plan={plan} pins={pins.filter((pin) => pin.key === plan.id)}
      zones={zones} onZones={onZones} onSelect={onSelect}
      onPoint={editable ? ({ x, y }) => onChange({ plan_key: plan.id, point_x: x, point_y: y, point_height: null }) : undefined} />}
    {onChange && zones.length > 0 && <p>{zones.length} zone(s) d’exclusion sur l’ensemble des plans</p>}
  </>;
}
