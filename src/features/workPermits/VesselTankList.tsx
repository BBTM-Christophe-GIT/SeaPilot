import { useId } from 'react';
import { Check } from 'lucide-react';
import type { TankCatalog, TankEntry } from './models/vesselTankCatalog';
import { tankVolume } from './models/vesselTanks';
import './vesselTankList.css';

function GouryTotals({ entries }: { entries: TankEntry[] }) {
  const total = (keep: (tank: TankEntry) => boolean) =>
    entries.filter(keep).reduce((sum, tank) => sum + (tank.litres ?? 0), 0);
  const main = total(tank => !!tank.fuelNumber);
  const daily = total(tank => tank.fuelNumber === 0);
  const water = total(tank => ['50-P', '50-S', '10-C'].includes(tank.code));
  return <p><strong>Gasoil</strong> · {tankVolume(main)} (caisses principales) + {tankVolume(daily)} (journalière)
    {' = '}<strong>{tankVolume(main + daily)}</strong>. La brochure indique 110 m³.
    {' '}<strong>Eau douce</strong> · {tankVolume(water)}, 10-C comprise.</p>;
}

interface Props {
  catalog: TankCatalog;
  selected: string;
  onSelect: (tank: TankEntry) => void;
}

export function VesselTankList({ catalog: { entries, source, title, warning }, selected, onSelect }: Props) {
  const id = useId();
  const active = entries.find(tank => tank.part === selected);
  const positioned = entries.filter(tank => tank.part);
  return <details className="vessel-tanks">
    <summary>{title}
      {active && <span> · {active.code} · {tankVolume(active.litres, active.approximateVolume)}</span>}
    </summary>
    <div className="vessel-tanks__body">
      <p>{source}{entries.length > 0 && ' Les capacités ne donnent pas la quantité à bord.'}</p>
      {entries.some(tank => tank.fuelNumber !== undefined) && <GouryTotals entries={entries} />}
      {warning && <p><strong>À retenir</strong> · {warning}</p>}
      {positioned.length > 0 && <div className="vessel-tanks__grid" role="group" aria-label="Localiser une caisse sur la maquette 3D">
        {positioned.map((tank, index) => {
          const { code, use, deck, page, litres, fuelNumber, note } = tank;
          const current = code === active?.code;
          const noteId = id + '-' + index;
          return <button key={code} type="button" className="sp-button sp-button--secondary"
            aria-pressed={current} aria-describedby={note ? noteId : undefined} onClick={() => onSelect(tank)}>
            <span className="vessel-tanks__label"><strong>{code}</strong> · {use}</span>
            <span className="vessel-tanks__volume">{current && <Check size={16} aria-hidden="true" />}{tankVolume(litres, tank.approximateVolume)}</span>
            <small>{fuelNumber ? 'Caisse ' + fuelNumber + ' · ' : ''}
              {deck === 'main' ? 'Repère au pont principal' : 'Sous le pont'} · {page}</small>
            {note && <small id={noteId}>{note}</small>}
          </button>;
        })}
      </div>}
      {entries.filter(tank => !tank.part).map(tank => <p key={tank.code}>
        <strong>{tank.code}</strong> · {tank.use} · {tankVolume(tank.litres, tank.approximateVolume)} · {tank.page}.
        {' '}Position non établie. {tank.note}
      </p>)}
    </div>
  </details>;
}
