import type { SupabaseClient } from '@supabase/supabase-js';
import { CircleCheck, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { MAX_BASELINE_FUEL_LITERS_WITHOUT_CAPACITY } from '../../../seaOperations/seaOperationFleetFuelQuery';
import { SeaOperationFuelTankGauge, SeaOperationTankGroups } from '../../../seaOperations/SeaOperationFuelTankVisual';
import { formatFuelVolume, fuelVolumeUnit, type FuelVolumeUnit } from '../../../seaOperations/seaOperationFuelVolume';
import { tankFluid } from './tankFluid';
import { TankHistory } from './TankHistory';
import { saveVesselTank, type VesselTankStatus } from './vesselTanks';
import './tankPanel.css';

type Unit = FuelVolumeUnit | '%';
type Props = {
  client: SupabaseClient;
  tanks: VesselTankStatus[];
  tankKey?: string;
  onSelect: (key?: string) => void;
  onSaved: (tank: VesselTankStatus) => void;
};

const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });
const levels = [
  { value: 'none', label: 'Aucune', Icon: CircleCheck },
  { value: 'warning', label: 'Orange', Icon: TriangleAlert },
  { value: 'danger', label: 'Rouge', Icon: OctagonAlert },
] as const;

function TankLevel({ tank, liters }: { tank: VesselTankStatus; liters: number | null }) {
  const { capacityLiters } = tank;
  const unit = fuelVolumeUnit(capacityLiters);
  return <span className="hv-tank-level" data-fluid={tankFluid(tank)}>
    <SeaOperationFuelTankGauge liters={liters} capacityLiters={capacityLiters} />
    <span><strong>{liters === null ? 'Non renseigné' : formatFuelVolume(liters, unit)}</strong>
      <small>{capacityLiters === null ? 'Capacité inconnue' : 'sur ' + formatFuelVolume(capacityLiters, unit)}</small>
      {liters !== null && capacityLiters !== null && capacityLiters > 0 && <small>{percent.format(liters / capacityLiters)}</small>}
    </span>
  </span>;
}

function draft(liters: number | null, unit: Unit, capacity: number | null) {
  const amount = liters === null ? null : unit === 'm³' ? liters / 1000 : unit === '%' && capacity ? liters * 100 / capacity : liters;
  // A rounded percentage is for display only. Switching units must not change the stored volume.
  const text = amount === null ? '' : String(Number(amount.toFixed(unit === 'm³' ? 6 : 3))).replace('.', ',');
  return { text, unit, liters };
}

function toLiters(input: string, unit: Unit, capacity: number | null) {
  const decimal = input.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(decimal) || (decimal.split('.')[1]?.length ?? 0) > (unit === 'm³' ? 6 : 3)) return null;
  const amount = Number(decimal);
  const max = capacity ?? MAX_BASELINE_FUEL_LITERS_WITHOUT_CAPACITY;
  if (amount > (unit === '%' ? 100 : unit === 'm³' ? max / 1000 : max)) return null;
  if (unit === '%') return capacity ? Math.round(amount * capacity * 10) / 1000 : null;
  return unit === 'm³' ? Math.round(amount * 1_000_000) / 1000 : amount;
}

function TankEditor({ client, tank, onSelect, onSaved }: Omit<Props, 'tanks' | 'tankKey'> & { tank: VesselTankStatus }) {
  const [original] = useState(tank);
  const [level, setLevel] = useState(() => draft(original.liters, 'L', original.capacityLiters));
  const [alert, setAlert] = useState(original.alert);
  const [comment, setComment] = useState(original.comment);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => { input.current?.focus({ preventScroll: true }); input.current?.select(); }, []);

  const capacity = original.capacityLiters;
  const measured = original.levelUpdatedAt;
  const annotated = original.updatedAt && original.updatedAt !== measured ? original.updatedAt : null;
  const missing = !level.text.trim() && original.liters !== null;
  const invalid = level.liters === null && (!!level.text.trim() || missing);
  const stale = tank.version !== original.version;
  const changed = level.liters !== original.liters || alert !== original.alert || comment.trim() !== original.comment;
  const disabled = saving || stale || invalid || !changed;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled) return;
    setSaving(true);
    setError('');
    try {
      onSaved(await saveVesselTank(client, original, { liters: level.liters, alert, comment: comment.trim() }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Impossible d’enregistrer cette cuve.');
    } finally { setSaving(false); }
  }

  return <form className="hv-tank-editor" aria-label={'Modifier · ' + original.name} onSubmit={submit} aria-busy={saving}>
    <header>
      <div><h4>{original.name}</h4>
        {measured && <small>Niveau du {date.format(new Date(measured))}</small>}
        {annotated && <small>Note du {date.format(new Date(annotated))}</small>}
      </div>
      <TankLevel tank={original} liters={level.liters} />
    </header>
    <div className="hv-tank-fields">
      <label>Niveau
        <input ref={input} inputMode="decimal" autoComplete="off" disabled={saving} value={level.text}
          aria-invalid={invalid} aria-describedby={invalid ? id : undefined} placeholder="Non renseigné"
          onChange={event => {
            const text = event.target.value;
            setLevel({ ...level, text, liters: toLiters(text, level.unit, capacity) });
          }} />
      </label>
      <label>Unité
        <select value={level.unit} disabled={saving} onChange={event => {
          const unit = event.target.value as Unit;
          setLevel(invalid ? { text: level.text, unit, liters: toLiters(level.text, unit, capacity) } : draft(level.liters, unit, capacity));
        }}>
          <option value="L">L</option><option value="m³">m³</option>
          {capacity !== null && <option value="%">% vol.</option>}
        </select>
      </label>
    </div>
    {invalid && <p role="alert" id={id}>{missing ? 'Conservez le niveau ou indiquez 0 si la cuve est vide.'
      : 'Saisissez un niveau valide entre 0 et ' + (level.unit === '%' ? '100 %' : formatFuelVolume(capacity ?? MAX_BASELINE_FUEL_LITERS_WITHOUT_CAPACITY, level.unit)) + '.'}</p>}
    <fieldset disabled={saving}><legend>Alerte</legend>
      <div className="hv-tank-alerts">
        {levels.map(({ value, label, Icon }) => <label key={value} data-alert={value}>
          <input type="radio" name={id} value={value} checked={value === alert} onChange={() => setAlert(value)} />
          <Icon aria-hidden="true" size={17} />{label}
        </label>)}
      </div>
    </fieldset>
    <label>Commentaire
      <textarea rows={3} maxLength={1000} value={comment} disabled={saving} onChange={event => setComment(event.target.value)} />
    </label>
    {stale ? <p role="alert">Cette cuve a été modifiée. Revenez à la liste pour consulter la dernière version.</p>
      : error && <p role="alert">{error}</p>}
    <div className="app-dialog__actions">
      <button type="button" className="sp-button sp-button--secondary" disabled={saving} onClick={() => onSelect()}>Annuler</button>
      <button type="submit" className="sp-button sp-button--primary" disabled={disabled}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
    </div>
  </form>;
}

export default function TankPanel({ client, tanks, tankKey, onSelect, onSaved }: Props) {
  if (tankKey) {
    const tank = tanks.find(item => item.key === tankKey);
    return tank ? <>
      <TankEditor key={tank.vesselId + ':' + tank.key} client={client} tank={tank} onSelect={onSelect} onSaved={onSaved} />
      <TankHistory key={tank.vesselId + ':' + tank.key + ':' + tank.version} client={client} vesselId={tank.vesselId} tankKey={tank.key} />
    </>
      : <><p role="alert">Cette cuve n’est plus disponible.</p><button className="hv-text" type="button" onClick={() => onSelect()}>Voir les cuves</button></>;
  }
  if (!tanks.length) return <p>Aucune cuve configurée pour ce navire.</p>;
  return <div className="hv-tank-list">
    <SeaOperationTankGroups tanks={tanks.map(tank => ({ ...tank, sectionName: tank.sectionName ?? undefined }))} heading="h4" renderTank={tank => {
      const status = levels.find(option => option.value === tank.alert)!;
      return <button type="button" className="hv-tank-card" key={tank.key} data-tank={tank.key} data-alert={tank.alert}
        onClick={() => onSelect(tank.key)}>
        <span className="hv-tank-name">{tank.name}
          {tank.alert !== 'none' && <status.Icon size={17} aria-label={'Alerte ' + status.label.toLowerCase()} role="img" />}
        </span>
        <TankLevel tank={tank} liters={tank.liters} />
        {tank.comment && <small>{tank.comment}</small>}
      </button>;
    }} />
  </div>;
}
