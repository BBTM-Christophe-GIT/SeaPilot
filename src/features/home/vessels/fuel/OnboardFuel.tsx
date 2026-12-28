import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import { fleetFuelCapacityHint } from '../../../fleet/fleetDisplay';
import { SeaOperationFuelTanksDialog } from '../../../seaOperations/SeaOperationFuelTanksDialog';
import { SeaOperationLatestTankReading } from '../../../seaOperations/SeaOperationLatestTankReading';
import { SeaOperationStockGauge } from '../../../seaOperations/SeaOperationStockGauge';
import { fuelVolumeUnit, type FuelTankDisplayUnit } from '../../../seaOperations/seaOperationFuelVolume';
import { tankLevel } from '../../../seaOperations/useSeaOperationFleetFuel';
import type { HomeVessel } from '../crew/roster';
import { VesselPlansButton } from '../plans/VesselPlansButton';
import { tankElement } from '../plans/planElements';
import TankPanel from './TankPanel';
import { tankPart } from './tankLocations';
import { vesselStock, type VesselFuel } from './useVesselFuel';
import './onboardFuel.css';

const paris = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const sources = { baseline: 'Stock de référence', operation: 'Arrivée', refuel: 'Avitaillement' };

export default function OnboardFuel({ client, vessel, fuel, tankKey, selectTank, showPlans }: {
  client: SupabaseClient; vessel: HomeVessel; fuel: VesselFuel;
  tankKey?: string; selectTank?: (key?: string) => void; showPlans?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [displayUnit, setDisplayUnit] = useState<FuelTankDisplayUnit>('auto');
  const panel = useRef<HTMLElement>(null);
  const update = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (tankKey) return;
    if (editing) panel.current?.querySelector('input')?.focus({ preventScroll: true });
    else update.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView?.({ block: 'start' });
  }, [editing, tankKey]);

  const row = fuel.level;
  const { tanks, tankSaved } = fuel;
  const tank = tanks?.find(item => item.key === tankKey);
  const { fuelLiters, capacityLiters, derived, partial } = vesselStock(fuel);
  const { latestTankReading, source, measuredAt, baselineDate } = row ?? {};
  const { fill, level } = tankLevel(fuelLiters, capacityLiters);
  const panelTanks = tanks && tankSaved && selectTank && <TankPanel client={client} tanks={tanks} tankKey={tankKey}
    onSelect={key => { setSaved(false); selectTank(key); if (!key) fuel.refreshTanks?.(); }}
    onSaved={item => { tankSaved(item); setSaved(true); selectTank(); }} />;
  return <section className="hv-fuel-panel" ref={panel} aria-label="Soutes">
    <h3>Soutes · {vessel.name}</h3>
    {(fuel.tankError || fuel.error) && <>
      <p role="alert">{fuel.tankError ? 'Les cuves sont indisponibles.' : 'Le stock du registre est indisponible.'}</p>
      <button className="hv-text" type="button" onClick={fuel.refresh}>Réessayer</button>
    </>}
    {tankKey ? <>
      {tank && !tankPart(vessel.name, tank) && <small>Position non établie sur la maquette.</small>}
      {tank && showPlans && <VesselPlansButton client={client} vesselId={vessel.id} element={tankElement(tank)} />}
      {panelTanks}
    </> : editing && row?.canSetBaseline ? <>
      <small>Relevé en heure de Paris</small>
      <SeaOperationFuelTanksDialog key={vessel.id} client={client} vessels={[row]} embedded
        onClose={() => setEditing(false)} onSaved={() => {
          setSaved(true);
          setEditing(false);
          fuel.refresh();
        }} />
    </> : <>
      {saved && <p role="status">Relevé de soutes enregistré.</p>}
      {!!(row || derived) && <SeaOperationStockGauge fuelLiters={fuelLiters} capacityLiters={capacityLiters} fill={fill} level={level}
        volumeUnit={fuelVolumeUnit(capacityLiters)} capacityHint={fleetFuelCapacityHint(vessel.id, vessel.name, capacityLiters)} />}
      {derived ? <small>Somme des dernières mesures des cuves principales</small> : source && <small>{sources[source]}
        {baselineDate ? ' · ' + baselineDate.split('-').reverse().join('/') : measuredAt ? ' · ' + paris.format(new Date(measuredAt)) : ''}
      </small>}
      {partial && <small>Mesures partielles. Le total des cuves reste à compléter.</small>}
      {row?.canSetBaseline && <button className="sp-button sp-button--secondary" ref={update} type="button"
        onClick={() => { setSaved(false); setEditing(true); }}>Relevé complet des soutes</button>}
      {panelTanks ?? (selectTank ? !fuel.tankError && <p role="status">Lecture des cuves…</p>
        : latestTankReading ? <SeaOperationLatestTankReading client={client} vesselId={vessel.id} reading={latestTankReading}
          displayUnit={displayUnit} onDisplayUnitChange={setDisplayUnit} /> : <small>Aucun relevé détaillé.</small>)}
    </>}
  </section>;
}
