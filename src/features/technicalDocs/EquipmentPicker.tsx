import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useEffectEvent, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { equipmentOptions, type EquipmentData } from '../home/vessels/equipment/equipmentModel';
import { fetchEquipment } from '../home/vessels/equipment/equipmentQueries';
import { elementId, indexShipParts, planElements, planSections, type PlanElement } from '../home/vessels/plans/planElements';
import { performanceToday } from '../home/processPerformance';
import { useVesselLsaObjects } from '../lsa/useVesselLsaObjects';
import { fetchSeaOperationFuelTanks } from '../seaOperations/seaOperationFleetFuelQuery';
import type { AppShellOutletContext } from '../shell/AppShell';
import { shipLoader, type ShipModel } from '../workPermits/vesselPlans';

interface Props {
  client: SupabaseClient | null;
  vesselId: number;
  vesselName: string;
  previewMode: boolean;
  disabled: boolean;
  onSelect(element: PlanElement | null): void;
}

// Keep only the static names and deck IDs. Never cache a user's equipment or a 3D scene.
const indexes = new WeakMap<ShipModel, ReturnType<typeof indexShipParts>>();
async function modelIndex(name: string) {
  const model = await shipLoader(name)?.();
  if (!model) return;
  const index = indexes.get(model) ?? indexShipParts(model.buildShip());
  indexes.set(model, index);
  return { ...index, decks: model.levels };
}

type Access = { winches: boolean; tanks: boolean };
type Choice = PlanElement & { detail?: string };
const demo: EquipmentData = { engine: null, gensets: null, gear: [], lines: [], documents: [], canAssign: false };

async function readChoices(client: SupabaseClient | null, id: number, name: string, access: Access) {
  const [model, machinery, winch, fuel] = await Promise.all([
    modelIndex(name).catch(() => null),
    client ? fetchEquipment(client, id, 'machinery') : demo,
    access.winches && (client ? fetchEquipment(client, id, 'winch').catch(() => null) : demo),
    access.tanks && client ? fetchSeaOperationFuelTanks(client, id, performanceToday(), null).catch(() => null) : null,
  ]);
  const choices: Choice[] = [];
  const names = [...(model?.modelNames.keys() ?? [])];
  for (const section of ['machinery', 'winch'] as const) {
    const data = section === 'machinery' ? machinery : winch;
    if (!data) continue;
    for (const option of equipmentOptions(data, section, names)) {
      choices.push({ section, element_key: option.id, element_name: option.label, detail: option.detail });
    }
  }
  // The equipment options above already group the meshes that belong to one machine.
  const elements = planElements(name, model?.modelParts ?? new Map(), model?.decks ?? [], fuel?.tanks ?? [], []);
  choices.push(...elements.filter(element => element.section === 'part' || element.section === 'tank'));
  const collator = new Intl.Collator('fr', { numeric: true });
  choices.sort((a, b) => collator.compare(a.element_name, b.element_name));
  return { choices, partial: model === null || winch === null };
}

export function EquipmentPicker(props: Props) {
  const context = useOutletContext<AppShellOutletContext | null>();
  const modules = context?.visibleModules;
  const winches = modules?.some(item => item.key === 'lifting') ?? true;
  const tanks = modules?.some(item => item.key === 'seaOperations') ?? true;
  const lsa = modules?.some(item => item.key === 'lsa');
  const scope = JSON.stringify([props.vesselId, props.vesselName, props.previewMode, context?.userId, context?.roles, winches, tanks, lsa]);
  const reset = useEffectEvent(() => props.onSelect(null));
  useEffect(() => { reset(); }, [scope, props.client]);
  if (!props.vesselId || (!props.previewMode && (!props.client || context?.previewMode))) return null;
  if (props.previewMode && context?.client && !context.previewMode) return null;
  return <Choices key={scope} {...props} winches={winches} tanks={tanks} />;
}

function Choices({ client, vesselId, vesselName, previewMode, disabled, onSelect, winches, tanks }: Props & Access) {
  const [snapshot, setSnapshot] = useState<{
    client: Props['client']; data: Awaited<ReturnType<typeof readChoices>> | null; selection: string;
  }>();
  const inventory = snapshot?.client === client ? snapshot.data : undefined;
  const [revision, retry] = useState(0);
  const lsa = useVesselLsaObjects(vesselId, vesselName);
  useEffect(() => {
    let active = true;
    void readChoices(previewMode ? null : client, vesselId, vesselName, { winches, tanks })
      .then(data => { if (active) setSnapshot({ client, data, selection: '' }); })
      .catch(() => { if (active) setSnapshot({ client, data: null, selection: '' }); });
    return () => { active = false; };
  }, [client, previewMode, vesselId, vesselName, winches, tanks, revision]);

  const items: Choice[] = inventory ? [...inventory.choices, ...planElements(vesselName, new Map(), [], [], lsa?.items ?? [])] : [];
  const placeholder = inventory === undefined ? 'Chargement des équipements…'
    : items.length ? 'Choisir un équipement' : 'Aucun équipement disponible';
  return <>
    <label>Équipement · SeaPilot - beta
      <select value={inventory ? snapshot?.selection : ''} disabled={disabled || !items.length} onChange={event => {
        if (!snapshot || !inventory || disabled) return;
        const key = event.target.value;
        setSnapshot({ ...snapshot, selection: key });
        const item = items.find(row => elementId(row) === key);
        onSelect(item ? { section: item.section, element_key: item.element_key, element_name: item.element_name } : null);
      }}>
        <option value="">{placeholder}</option>
        {Object.entries(planSections).map(([section, label]) => {
          const group = items.filter(item => item.section === section);
          return !!group.length && <optgroup key={section} label={label}>
            {group.map(item => <option key={elementId(item)} value={elementId(item)}>
              {item.element_name}{item.detail && ' · ' + item.detail}
            </option>)}
          </optgroup>;
        })}
      </select>
    </label>
    {(inventory === null || inventory?.partial) && <div role="alert">
      {inventory ? 'Certains équipements sont indisponibles.' : 'Impossible de charger les équipements.'}{' '}
      <button type="button" className="sp-button sp-button--secondary" disabled={disabled} onClick={() => {
        onSelect(null); setSnapshot(undefined); retry(value => value + 1);
      }}>Réessayer</button>
    </div>}
  </>;
}
