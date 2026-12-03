import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useId, useState } from 'react';
import { fetchSeaOperationFuelTanks, type FleetFuelLatestTankReading, type FleetFuelTank, type SeaOperationFuelTanks } from './seaOperationFleetFuelQuery';
import {
  SeaOperationFuelTankGauge, SeaOperationTankDisplayUnits, SeaOperationTankGroups, tankStabilityActionLabel, type OpenTankStability,
} from './SeaOperationFuelTankVisual';
import { formatFuelTankHeight, formatFuelTankHeightLimit, formatFuelVolume, fuelTankSoundingHeight, fuelTankVolumeUnit, type FuelTankDisplayUnit } from './seaOperationFuelVolume';
import './seaOperationLatestTankReading.css';

const readingDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeZone: 'UTC' });

function matchesHistoricalSounding(saved: FleetFuelTank, configured: FleetFuelTank) {
  return configured.key === saved.key && configured.capacityLiters === saved.capacityLiters
    && Boolean(configured.soundingPoints)
    && (saved.soundingCode ? configured.soundingCode === saved.soundingCode : configured.name === saved.name);
}

export function SeaOperationLatestTankReading({ client, vesselId, reading, standalone = false, displayUnit, onDisplayUnitChange, onOpenTankStability }: {
  client: SupabaseClient; vesselId: number; reading: FleetFuelLatestTankReading; standalone?: boolean;
  displayUnit: FuelTankDisplayUnit; onDisplayUnitChange: (value: FuelTankDisplayUnit) => void; onOpenTankStability?: OpenTankStability;
}) {
  const Heading = standalone ? 'h3' : 'h4';
  const TankHeading = standalone ? 'h5' : 'h6';
  const tankDescriptionId = useId();
  const [detail, setDetail] = useState<{ client: SupabaseClient; vesselId: number; reading: FleetFuelLatestTankReading; data: SeaOperationFuelTanks | null }>();
  useEffect(() => {
    if (displayUnit !== 'm') return;
    let active = true;
    void fetchSeaOperationFuelTanks(client, vesselId, reading.date, reading.time)
      .then(data => { if (active) setDetail({ client, vesselId, reading, data }); })
      .catch(() => { if (active) setDetail({ client, vesselId, reading, data: null }); });
    return () => { active = false; };
  }, [client, displayUnit, reading, vesselId]);
  const current = detail?.client === client && detail.vesselId === vesselId && detail.reading === reading ? detail : undefined;

  return <section className={standalone ? 'sp-panel so-latest-tank-reading so-latest-tank-panel' : 'so-latest-tank-reading'}
    aria-label="Dernier relevé Soutes">
    <div className="so-latest-tank-heading">
      <Heading>Dernier relevé Soutes</Heading>
      <time dateTime={`${reading.date}T${reading.time}`} title="Heure de Paris">
        {readingDate.format(new Date(`${reading.date}T12:00:00Z`))} à {reading.time}
      </time>
    </div>
    <SeaOperationTankDisplayUnits value={displayUnit} onChange={onDisplayUnitChange} />
    {displayUnit === 'm' && (!current ? <p role="status">Chargement des hauteurs…</p>
      : !current.data?.reading && <p role="status">Les hauteurs du dernier relevé sont indisponibles.</p>)}
    {reading.superseded && <p>Le stock global sert de référence pour le carburant.</p>}
    {!reading.updatesFuelBaseline && <p>Le stock de référence carburant est calculé à partir d’un relevé complet des cuves principales.</p>}
    <SeaOperationTankGroups tanks={reading.tanks} heading={standalone ? 'h4' : 'h5'} renderTank={tank => {
      const unit = fuelTankVolumeUnit(displayUnit, tank.capacityLiters);
      const historical = current?.data?.reading?.tanks.find(row => row.key === tank.key && row.name === tank.name
        && row.capacityLiters === tank.capacityLiters && row.liters === tank.liters);
      const configuration = historical && current?.data?.tanks.find(configured => matchesHistoricalSounding(historical, configured));
      const height = displayUnit === 'm' ? historical?.unit === 'm' ? historical.value
        : fuelTankSoundingHeight(configuration?.soundingPoints, tank.liters) : null;
      const descriptionId = `${tankDescriptionId}-${tank.key}`;
      const level = <span className="so-latest-tank-level" id={descriptionId}>
          <SeaOperationFuelTankGauge liters={tank.liters} capacityLiters={tank.capacityLiters} />
          <span><strong>{displayUnit === 'm' ? height === null ? '—' : formatFuelTankHeight(height) : formatFuelVolume(tank.liters, unit)}</strong>
            {displayUnit === 'm' && height !== null && <small>{historical?.unit === 'm' ? 'Hauteur relevée' : 'Hauteur calculée selon le barème'}</small>}
            {displayUnit === 'm' && height === null && current && <small>Hauteur indisponible</small>}
            <small>{displayUnit === 'm' ? formatFuelTankHeightLimit(vesselId, tank, configuration?.soundingPoints)
              : tank.capacityLiters === null ? 'Capacité inconnue' : `sur ${formatFuelVolume(tank.capacityLiters, unit)}`}</small>
          </span>
        </span>;
      return onOpenTankStability
        ? <button className="so-latest-tank" data-tank={tank.key} type="button"
          aria-label={tankStabilityActionLabel(tank.name)} aria-describedby={descriptionId}
          onClick={event => onOpenTankStability(vesselId, configuration ?? tank, event.currentTarget)}>
          <span className="so-latest-tank-name">{tank.name}</span>{level}
        </button>
        : <div className="so-latest-tank" data-tank={tank.key}>
          <TankHeading className="so-latest-tank-name">{tank.name}</TankHeading>{level}
        </div>;
    }} />
  </section>;
}
