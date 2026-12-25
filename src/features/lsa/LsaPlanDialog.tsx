import { useMemo, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { VesselPlan } from '../workPermits/VesselPlan';
import type { ShipHit, ShipPlacement } from '../workPermits/vesselPlans';
import { rozelExtinguishers } from '../workPermits/models/rozelSafety';
import { fleetCatalogName } from '../fleet/fleetDisplay';
import type { LsaCatalog } from './lsaModel';
import type { PlanEntry } from './lsaCabinets';
import { itemModel, lsaObjects } from './lsaEquipment';
import { lsaModels } from './lsaModels';
import { exteriorOnly } from '../workPermits/vesselPlans';
import { findLsaTarget, focusName, lsaPlans, sameLsaFocus, type LsaLocation } from './lsaLocations';

interface Props {
  catalog?: LsaCatalog;
  vessel: string;
  items: PlanEntry[];
  locations: Map<number, LsaLocation>;
  initial: { id: number; index: number };
  onClose: () => void;
  onOpenItem: (id: number) => void;
  onSave?: (item: PlanEntry, slot: string, position: ShipPlacement | null) => Promise<void>;
}

const scopeLabel = { equipment: 'Équipement identifié', room: 'Zone indiquée', group: 'Repères du groupe' };

export function LsaPlanDialog({ vessel, items, locations, initial, onClose, onOpenItem, onSave, catalog }: Props) {
  const [selection, setSelection] = useState(initial);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'view' | 'place' | 'reset'>(onSave && !locations.has(initial.id) ? 'place' : 'view');
  const [candidate, setCandidate] = useState<ShipHit>();
  const item = items.find(row => row.id === selection.id);
  const location = locations.get(selection.id);
  const focus = location?.targets[selection.index];
  const editing = !!onSave && mode !== 'view';
  const placing = editing && mode === 'place';
  const equipment = useMemo(() => lsaObjects(items, locations, catalog,
    placing && candidate ? { ...selection, hit: candidate } : undefined), [items, locations, catalog, placing, candidate, selection]);
  if (!item) return null;
  const name = fleetCatalogName(vessel);
  const related = focus ? items.filter(row => !row.cabinet && locations.get(row.id)?.targets.some(t => sameLsaFocus(t, focus))) : [];
  const slot = location?.extinguisherSlots ? 'ext-' + location.extinguisherSlots[selection.index] : 'item';
  const manual = !!focus && 'height' in focus;
  const select = (id: number, index: number) => {
    setMessage(''); setError(''); setNotice(''); setCandidate(undefined); setMode('view');
    setSelection({ id, index });
  };
  const save = async () => {
    if (!onSave || !editing || busy || (placing && !candidate)) return;
    setBusy(true); setError('');
    try {
      await onSave(item, slot, placing && candidate ? {
        deck: candidate.key.slice(3), part: candidate.name, x: candidate.point.x, y: candidate.point.y, height: candidate.height,
      } : null);
      select(item.id, placing && location?.extinguisherSlots ? selection.index : 0);
      setNotice(placing ? 'Repère enregistré.' : 'Position manuelle retirée.');
    } catch (reason) {
      setError(reason && typeof reason === 'object' && 'message' in reason ? String(reason.message) : 'Échec de l’enregistrement du repère.');
    } finally { setBusy(false); }
  };

  return <AppDialog size="xl" title={'Repères LSA · ' + vessel} onClose={onClose} isBusy={busy}
    footer={editing ? <>
      <button type="button" className="secondary-button" disabled={busy}
        onClick={() => select(item.id, selection.index)}>Annuler</button>
      <button type="button" className="primary-button" disabled={busy || (placing && !candidate)}
        onClick={() => void save()}>{busy ? 'Enregistrement…' : placing ? 'Enregistrer la position' : 'Confirmer le retrait'}</button>
    </> : <>
      <button type="button" className="secondary-button" onClick={onClose}>Fermer</button>
      {!item.cabinet && <button type="button" className="primary-button" disabled={!!message} onClick={() => onOpenItem(item.id)}>Voir la fiche</button>}
    </>}>
    <div className="lsa-plan">
      <label>Matériel du registre{items.some(row => row.cabinet) && ' et du plan'}
        <select value={item.id} disabled={editing} onChange={event => select(Number(event.target.value), 0)}>
          {items.filter(row => onSave || locations.has(row.id)).map(row => <option key={row.id} value={row.id}>
            {row.document_title || row.title} · {row.cabinet ? 'Plan G2' : '#' + row.id}{!locations.has(row.id) && ' · À placer'}
          </option>)}
        </select>
      </label>
      {location && (location.targets.length > 1 || location.extinguisherSlots) && <label>Emplacement du groupe
        <select value={selection.index} disabled={editing} onChange={event => select(item.id, Number(event.target.value))}>
          {location.targets.map((target, i) => <option key={i} value={i}>
            {location.extinguisherSlots ? rozelExtinguishers[location.extinguisherSlots[i]].name : focusName(target)}
          </option>)}
        </select>
      </label>}
      <div className="lsa-plan-caption" aria-live="polite">
        <p>Modèle 3D · {lsaModels[itemModel(item, catalog, location?.extinguisherSlots?.[selection.index])]}</p>
        {location && focus ? <>
          <strong>{manual ? 'Position administrateur' : scopeLabel[location.scope]} · {focusName(focus)}</strong>
          {location.scope === 'room' && <p>Le repère situe le local. La fixation précise reste à confirmer.</p>}
          {location.scope === 'group' && !location.extinguisherSlots && <p>Emplacements documentés pour ce groupe. Aucun numéro de série n’est attribué à un emplacement.</p>}
          {location.note && <p>{location.note}</p>}
          {name === 'LANDEMER' && (item.title.startsWith('Extincteur') || location.targets.some(target => /Extincteur/.test(focusName(target)) || 'zone' in target)) &&
            <p>Sept appareils figurent au plan. Vérifiez toute différence d’inventaire ou de local avec le bord.</p>}
        </> : <strong>Aucun emplacement attribué</strong>}
        {message && <p>{message} <button type="button" className="secondary-button" onClick={() => setMessage('')}>Garder la sélection précédente</button></p>}
        {notice && <p>{notice}</p>}
        {placing && <p>{candidate ? 'Nouvelle position · ' + candidate.name + '.' : 'Sélectionnez un point sur la maquette.'}
          {' '}Seul le modèle sélectionné sera déplacé.</p>}
        {editing && mode === 'reset' && <p>Retirer ce positionnement manuel ? Le repère du plan sera rétabli s’il existe. La fiche restera dans le registre.</p>}
      </div>
      {onSave && !editing && !message && <div className="lsa-plan-actions">
        <button type="button" className="secondary-button" onClick={() => { setNotice(''); setMode('place'); }}>
          {focus ? 'Déplacer le repère' : 'Placer le repère'}
        </button>
        {manual && <button type="button" className="secondary-button" onClick={() => { setNotice(''); setMode('reset'); }}>Retirer la position manuelle</button>}
      </div>}
      {error && <p role="alert" className="lifting-error">{error}</p>}
      {(focus || placing) && <VesselPlan name={vessel} focus={focus} zones={[]} placing={placing} equipment={equipment}
        pins={placing && candidate ? [{ ...candidate, id: 'lsa-new', label: 'Nouvelle position', selected: true }] : []}
        onClearPlacement={placing && !busy ? () => setCandidate(undefined) : undefined}
        onPoint={placing && !busy ? hit => { setCandidate(hit); setError(''); } : undefined}
        onInspect={editing ? undefined : (hit) => {
          setNotice('');
          const match = hit.equipment ?? findLsaTarget(locations, hit, selection);
          if (match) { select(match.id, match.index); return; }
          setMessage(hit.name + ' · Aucune fiche LSA associée à cette sélection.');
        }} />}
      <small>{name === 'ILE DE FRANCE' ? 'Plan d’ensemble' : exteriorOnly(name) ? 'Vue extérieure ·' : 'Plan de sécurité'} {lsaPlans.get(name)} · Le registre et le plan peuvent décrire des quantités différentes. Vérifiez la dotation à bord.</small>
      {!editing && !message && related.length > 1 && <div className="lsa-plan-related">
        <strong>Fiches associées à ce repère ({related.length})</strong>
        {related.map(row => <button key={row.id} type="button" className="secondary-button"
          onClick={() => onOpenItem(row.id)}>{row.document_title || row.title} · #{row.id}</button>)}
      </div>}
    </div>
  </AppDialog>;
}
