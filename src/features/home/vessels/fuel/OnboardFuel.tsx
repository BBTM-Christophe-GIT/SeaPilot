import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import { fleetFuelCapacityHint } from '../../../fleet/fleetDisplay';
import { SeaOperationFuelTanksDialog } from '../../../seaOperations/SeaOperationFuelTanksDialog';
import { SeaOperationLatestTankReading } from '../../../seaOperations/SeaOperationLatestTankReading';
import { SeaOperationStockGauge } from '../../../seaOperations/SeaOperationStockGauge';
import { fuelVolumeUnit, type FuelTankDisplayUnit } from '../../../seaOperations/seaOperationFuelVolume';
import { tankLevel } from '../../../seaOperations/useSeaOperationFleetFuel';
import type { HomeVessel } from '../crew/roster';
import type { VesselFuel } from './useVesselFuel';
import './onboardFuel.css';

const paris = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const sources = { baseline: 'Stock de référence', operation: 'Arrivée', refuel: 'Avitaillement' };

export default function OnboardFuel({ client, vessel, fuel }: {
  client: SupabaseClient; vessel: HomeVessel; fuel: VesselFuel;
}) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [displayUnit, setDisplayUnit] = useState<FuelTankDisplayUnit>('auto');
  const panel = useRef<HTMLElement>(null);
  const update = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (editing) panel.current?.querySelector('input')?.focus({ preventScroll: true });
    else update.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView?.({ block: 'start' });
  }, [editing]);

  const row = fuel.level;
  if (fuel.error) return <div className="hv-fuel-panel">
    <p role="alert">{saved && 'Relevé enregistré. '}Le stock de carburant est indisponible.</p>
    <button className="sp-button sp-button--secondary" type="button" onClick={fuel.refresh}>Réessayer</button>
  </div>;
  if (!row || row.vesselId !== vessel.id) return <p role="status">Lecture des soutes…</p>;

  const { fuelLiters, capacityLiters, latestTankReading, source, measuredAt, baselineDate } = row;
  const { fill, level } = tankLevel(fuelLiters, capacityLiters);
  return <section className="hv-fuel-panel" ref={panel} aria-label="Soutes">
    <h3>Soutes · {vessel.name}</h3>
    {editing && row.canSetBaseline ? <>
      <small>Relevé en heure de Paris</small>
      <SeaOperationFuelTanksDialog key={vessel.id} client={client} vessels={[row]} embedded
        onClose={() => setEditing(false)} onSaved={() => {
          setSaved(true);
          setEditing(false);
          fuel.refresh();
        }} />
    </> : <>
      {saved && <p role="status">Relevé de soutes enregistré.</p>}
      <SeaOperationStockGauge fuelLiters={fuelLiters} capacityLiters={capacityLiters} fill={fill} level={level}
        volumeUnit={fuelVolumeUnit(capacityLiters)} capacityHint={fleetFuelCapacityHint(row.vesselId, row.vesselName, capacityLiters)} />
      {source && <small>{sources[source]}
        {baselineDate ? ' · ' + baselineDate.split('-').reverse().join('/') : measuredAt ? ' · ' + paris.format(new Date(measuredAt)) : ''}
      </small>}
      {row.canSetBaseline ? <button className="sp-button sp-button--primary" ref={update} type="button"
        onClick={() => { setSaved(false); setEditing(true); }}>Mettre à jour les soutes</button>
        : <small>Soutes en lecture seule.</small>}
      {latestTankReading ? <SeaOperationLatestTankReading client={client} vesselId={row.vesselId} reading={latestTankReading}
        displayUnit={displayUnit} onDisplayUnitChange={setDisplayUnit} /> : <small>Aucun relevé détaillé.</small>}
    </>}
  </section>;
}
