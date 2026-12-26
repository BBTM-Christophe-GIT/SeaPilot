import { Bell, Droplet, Fuel } from 'lucide-react';
import { formatFuelVolume, fuelVolumeUnit } from '../../seaOperations/seaOperationFuelVolume';
import { tankLevel } from '../../seaOperations/useSeaOperationFleetFuel';
import type { HomeVessel } from './crew/roster';
import { stockGauges, type StockGauge } from './fuel/stockGauges';
import { fuelSummary, vesselStock, type VesselFuel } from './fuel/useVesselFuel';
import './fuel/stockGauges.css';

interface Props {
  vessel: HomeVessel;
  fuel: VesselFuel;
  onClick: () => void;
  disabled?: boolean;
}

function tankAlerts(fuel: VesselFuel) {
  const alarms = fuel.tanks?.filter(tank => tank.alert !== 'none') ?? [];
  if (!alarms.length) return;
  const tone = alarms.some(item => item.alert === 'danger') ? 'danger' : 'warning';
  return {
    label: alarms.length + (alarms.length === 1 ? ' alerte de soutes' : ' alertes de soutes'),
    badge: <b className={'hv-count is-' + tone}><Bell size={12} />{alarms.length}</b>,
  };
}

export function FuelButton({ vessel, fuel, onClick, disabled }: Props) {
  const summary = fuelSummary(fuel);
  const { fuelLiters, capacityLiters, partial } = vesselStock(fuel);
  const { level } = tankLevel(partial ? null : fuelLiters, capacityLiters);
  return <button type="button" className="hv-fuel" data-level={level} aria-label={'Soutes de ' + vessel.name + ' · ' + summary}
    title={'État des soutes de ' + vessel.name} onClick={onClick} disabled={disabled}>
    <Fuel size={15} aria-hidden="true" /><span>Soutes</span><strong>{summary}</strong>
    {tankAlerts(fuel)?.badge}
  </button>;
}

const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });
const missing = {
  loading: 'Lecture…', partial: 'Partiel', unknown: 'À relever', unconfigured: 'À configurer', error: 'Indisponible',
};

function gaugeReading(gauge: StockGauge) {
  if (gauge.state !== 'ready') {
    const volume = missing[gauge.state];
    return { volume, percentage: null, summary: gauge.state === 'partial' ? 'Relevé partiel' : volume, fill: null };
  }
  const volume = formatFuelVolume(gauge.liters!, fuelVolumeUnit(gauge.capacityLiters));
  const percentage = gauge.fill === null ? null : percent.format(gauge.fill);
  const summary = volume + ' · ' + (percentage ?? 'Capacité inconnue');
  return { volume, percentage, summary, fill: gauge.fill };
}

function Gauge({ fluid, reading, level }: {
  fluid: 'diesel' | 'water'; reading: ReturnType<typeof gaugeReading>; level?: ReturnType<typeof tankLevel>['level'];
}) {
  const diesel = fluid === 'diesel';
  const Icon = diesel ? Fuel : Droplet;
  return <span className="hv-stock-row" data-fluid={fluid} data-level={level} aria-hidden="true">
    <span className="hv-stock-head">
      <span><Icon size={13} />{diesel ? 'Gasoil' : 'Eau douce'}</span>
      <strong>{reading.volume}</strong>
    </span>
    <strong className="hv-stock-percent">{reading.percentage ?? '—'}</strong>
    <span className="hv-stock-track">
      {reading.fill !== null && <span style={{ width: reading.fill * 100 + '%' }} />}
    </span>
  </span>;
}

export function StockButton({ vessel, fuel, onClick, disabled }: Props) {
  const gauges = stockGauges(fuel);
  const diesel = gaugeReading(gauges.diesel);
  const water = gaugeReading(gauges.water);
  const { level } = tankLevel(gauges.diesel.liters, gauges.diesel.capacityLiters);
  const warning = level === 'critical' ? 'Niveau critique' : level === 'warning' ? 'Niveau bas' : null;
  const alerts = tankAlerts(fuel);
  const label = ['Soutes de ' + vessel.name, 'Gasoil ' + diesel.summary, warning, 'Eau douce ' + water.summary, alerts?.label]
    .filter(Boolean).join(' · ');
  return <button type="button" className="hv-fuel hv-stock" onClick={onClick} disabled={disabled} aria-label={label} title={label}>
    <Gauge fluid="diesel" reading={diesel} level={level} />
    <Gauge fluid="water" reading={water} />
    {alerts?.badge}
  </button>;
}
