import { useId } from 'react';
import { Check } from 'lucide-react';
import { gouryTanks, gouryTankName, type GouryTankCode } from './models/gouryTanks';
import './gouryTankList.css';

const number = new Intl.NumberFormat('fr-FR');
const volume = (litres: number) => number.format(litres) + ' L';

const main = gouryTanks.reduce((sum, tank) => tank.fuelNumber ? sum + tank.litres : sum, 0);
const daily = gouryTanks.reduce((sum, tank) => tank.fuelNumber === 0 ? sum + tank.litres : sum, 0);
const tanksByName = new Map(gouryTanks.map(tank => [gouryTankName(tank.code), tank]));

export function GouryTankList({ selected, onSelect }: { selected: string; onSelect: (code: GouryTankCode) => void }) {
  const noteId = useId();
  const active = tanksByName.get(selected);
  return <details className="goury-tanks">
    <summary>Localiser les {gouryTanks.length} caisses du GOURY
      {active && <span> · {active.code} · {volume(active.litres)}</span>}
    </summary>
    <div className="goury-tanks__body">
      <p>Les tables du dossier de stabilité 568-10-08 B donnent les <strong>volumes à 100 %</strong>.
        Elles ne permettent pas de connaître la quantité à bord.</p>
      <p><strong>Gasoil</strong> · {volume(main)} (caisses principales) + {volume(daily)} (journalière)
        {' = '}<strong>{volume(main + daily)}</strong>. L’écart avec les 110 m³ de la brochure reste à expliquer.</p>
      <p id={noteId}><strong>10-C</strong> · La page 45 classe cette caisse en ballast. Les cas de chargement indiquent
        de l’eau douce pour la glace. L’usage actuel reste à confirmer.</p>
      <div className="goury-tanks__grid" role="group" aria-label="Localiser une caisse sur la maquette 3D">
        {gouryTanks.map(tank => {
          const { code, use, deck, page, litres, fuelNumber } = tank;
          const current = code === active?.code;
          return <button key={code} type="button" className="sp-button sp-button--secondary"
            aria-pressed={current} aria-describedby={code === '10-C' ? noteId : undefined} onClick={() => onSelect(code)}>
            <span className="goury-tanks__label"><strong>{code}</strong> · {use}</span>
            <span className="goury-tanks__volume">{current && <Check size={16} aria-hidden="true" />}{volume(litres)}</span>
            <small>{fuelNumber ? 'Caisse ' + fuelNumber + ' · ' : ''}
              {deck === 'main' ? 'Pont principal' : 'Sous le pont'} · p. {page}</small>
          </button>;
        })}
      </div>
    </div>
  </details>;
}
