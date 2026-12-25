import { useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { VesselPlan } from '../workPermits/VesselPlan';
import { fleetCatalogName } from '../fleet/fleetDisplay';
import type { LsaItem } from './lsaModel';
import { focusName, lsaPlans, samePart, type LsaLocation } from './lsaLocations';

interface Props {
  vessel: string;
  items: LsaItem[];
  locations: Map<number, LsaLocation>;
  initial: { id: number; index: number };
  onClose: () => void;
  onOpenItem: (id: number) => void;
}

const scopeLabel = { equipment: 'Équipement identifié', room: 'Zone indiquée', group: 'Repères du groupe' };

export function LsaPlanDialog({ vessel, items, locations, initial, onClose, onOpenItem }: Props) {
  const [selection, setSelection] = useState(initial);
  const [message, setMessage] = useState('');
  const item = items.find(row => row.id === selection.id);
  const location = locations.get(selection.id);
  const focus = location?.targets[selection.index];
  if (!item || !location || !focus) return null;
  const name = fleetCatalogName(vessel);
  const related = items.filter(row => locations.get(row.id)?.targets.some(t => t.deck === focus.deck && focusName(t) === focusName(focus)));
  const select = (id: number, index: number) => {
    setMessage('');
    setSelection({ id, index });
  };

  return <AppDialog size="xl" title={'Repères LSA · ' + vessel} onClose={onClose}
    footer={<><button type="button" className="secondary-button" onClick={onClose}>Fermer</button>
      <button type="button" className="primary-button" disabled={!!message} onClick={() => onOpenItem(item.id)}>Voir la fiche</button></>}>
    <div className="lsa-plan">
      <label>Matériel du registre
        <select value={item.id} onChange={event => select(Number(event.target.value), 0)}>
          {items.filter(row => locations.has(row.id)).map(row => <option key={row.id} value={row.id}>{row.document_title || row.title} · #{row.id}</option>)}
        </select>
      </label>
      {location.targets.length > 1 && <label>Emplacement du groupe
        <select value={selection.index} onChange={event => select(item.id, Number(event.target.value))}>
          {location.targets.map((target, i) => <option key={i} value={i}>{focusName(target)}</option>)}
        </select>
      </label>}
      <div className="lsa-plan-caption" aria-live="polite">
        <strong>{scopeLabel[location.scope]} · {focusName(focus)}</strong>
        {location.scope === 'room' && <p>Le repère situe le local. La fixation précise reste à confirmer.</p>}
        {location.scope === 'group' && <p>Emplacements documentés pour ce groupe. Aucun numéro de série n’est attribué à un emplacement.</p>}
        {location.note && <p>{location.note}</p>}
        {name === 'LANDEMER' && location.targets.some(target => /Extincteur/.test(focusName(target)) || 'zone' in target) &&
          <p>Sept appareils figurent au plan. Vérifiez toute différence d’inventaire ou de local avec le bord.</p>}
        {message && <p>{message} <button type="button" className="secondary-button" onClick={() => setMessage('')}>Garder la sélection précédente</button></p>}
      </div>
      <VesselPlan name={vessel} focus={focus} pins={[]} zones={[]} onInspect={(hit) => {
        if (hit.key === '3d-' + focus.deck && hit.name === focusName(focus)) { setMessage(''); return; }
        for (const [id, match] of locations) {
          const index = match.targets.findIndex(t => samePart(t, hit));
          if (index >= 0) { select(id, index); return; }
        }
        setMessage(hit.name + ' · Aucune fiche LSA associée à cette sélection.');
      }} />
      <small>Plan de sécurité {lsaPlans.get(name)} · Le registre et le plan peuvent décrire des quantités différentes. Vérifiez la dotation à bord.</small>
      {!message && related.length > 1 && <div className="lsa-plan-related">
        <strong>Fiches associées à ce repère ({related.length})</strong>
        {related.map(row => <button key={row.id} type="button" className="secondary-button"
          onClick={() => onOpenItem(row.id)}>{row.document_title || row.title} · #{row.id}</button>)}
      </div>}
    </div>
  </AppDialog>;
}
