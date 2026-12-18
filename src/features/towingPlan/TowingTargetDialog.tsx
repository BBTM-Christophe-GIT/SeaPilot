import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import { compareTowedAssets } from '../projects/towedAssetOrder';
import { fetchTowedDrawings, type TowedDrawing } from '../projects/projectTowedDrawings';
import { towedFeatureLabel } from '../projects/ProjectTowedFeatures';
import { targetBounds, towedDrawingKey, towedViewLabel, towedViews, type TowTarget } from './towingPlanModel';

interface Props {
  client: SupabaseClient;
  companyId: number;
  target?: TowTarget;
  placed?: boolean;
  centered?: boolean;
  alongside?: boolean;
  pushing?: boolean;
  disabled: boolean;
  onSave: (target?: TowTarget) => void;
}

function optionValue(drawing: TowedDrawing) {
  return drawing.path || drawing.profilePath || 'automatic-' + drawing.id;
}

function searchKey(name: string) {
  return normalizeFleetName(name).replaceAll(' ', '');
}

function sameDrawing(a: TowedDrawing, b: TowedDrawing) {
  return a.id === b.id && a.name === b.name && towedDrawingKey(a) === towedDrawingKey(b)
    && a.lengthOverallM === b.lengthOverallM;
}

export function TowingTargetTools({ client, companyId, target, placed, centered, alongside, pushing, disabled, onSave }: Props) {
  const [drawings, setDrawings] = useState<TowedDrawing[]>();
  const [query, setQuery] = useState('');
  const listId = useId();
  const listRef = useRef<HTMLSelectElement>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [initial] = useState(target);
  const [emptyName, setEmptyName] = useState(false);
  useEffect(() => {
    let active = true;
    void fetchTowedDrawings(client, companyId).then(rows => {
      if (active) setDrawings([...rows].sort(compareTowedAssets));
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [client, companyId, retry]);

  // Keep the original snapshot available even after switching to a newer drawing.
  const saved = initial?.kind === 'towed' && !drawings?.some(row => sameDrawing(row, initial)) ? initial : undefined;
  const selected = target?.kind === 'towed' ? (saved && sameDrawing(target, saved) ? 'saved' : optionValue(target))
    : target?.kind ?? '';
  const prefix = searchKey(query);
  const matches = prefix ? drawings?.filter(row => searchKey(row.name).startsWith(prefix)) : drawings;
  const retained = prefix && target?.kind === 'towed' && selected !== 'saved'
    && !matches?.some(row => optionValue(row) === selected) ? target : undefined;
  const listSize = prefix && matches?.length
    ? Math.min(7, 2 + Number(Boolean(saved)) + Number(Boolean(retained)) + matches.length) : undefined;
  const shape = target?.kind === 'towed' ? target.automatic : undefined;
  function handleSearchKey(event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && query) {
      event.preventDefault();
      event.stopPropagation();
      setQuery('');
    } else if (event.currentTarget !== listRef.current && (event.key === 'Enter' || event.key === 'ArrowDown')) {
      event.preventDefault();
      if (matches?.length) listRef.current?.focus();
    } else if (event.key === 'Enter' && listSize) {
      event.preventDefault();
      setQuery('');
    }
  }

  function select(key: string) {
    const position = { x: target?.x ?? 45, y: target?.y ?? 134, rotation: target?.rotation ?? 0 };
    setEmptyName(false);
    if (key === 'buoy') onSave({ ...position, kind: 'buoy', name: 'Bouée' });
    else if (saved && key === 'saved') onSave({ ...saved, ...position });
    else {
      const row = drawings?.find(d => optionValue(d) === key);
      onSave(row ? { ...row, ...position, kind: 'towed',
        lengthOverallM: row.lengthOverallM && row.lengthOverallM <= 10000 ? row.lengthOverallM : undefined } : undefined);
    }
  }

  return <div className="tp-fields tp-tool-body">
    <label>Rechercher un remorqué
      <input type="search" autoComplete="off" enterKeyHint="next" placeholder="Premières lettres du nom"
        disabled={disabled} aria-controls={listId} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={handleSearchKey}/>
    </label>
    {prefix && matches && <small role="status">{matches.length
      ? matches.length + (matches.length === 1 ? ' remorqué trouvé' : ' remorqués trouvés')
      : 'Aucun remorqué ne correspond à cette recherche.'}</small>}
    <label>{pushing ? 'Élément à droite du plan' : 'Élément à gauche du plan'}
      <select id={listId} ref={listRef} size={listSize} value={selected} disabled={disabled}
        onKeyDown={handleSearchKey} onChange={event => select(event.target.value)}>
        <option value="">Aucun</option>
        <option value="buoy">Bouée</option>
        {saved && <option value="saved">{saved.name} · Dessin enregistré</option>}
        {retained && <option value={selected}>{retained.name} · Sélection actuelle</option>}
        {matches?.map(d => <option key={d.id} value={optionValue(d)}>{d.name}</option>)}
      </select>
    </label>
    {error ? <>
      <small role="alert">Impossible de charger les remorqués.</small>
      <button className="sp-button sp-button--secondary" type="button" disabled={disabled}
        onClick={() => { setError(false); setRetry(retry + 1); }}>Réessayer</button>
    </> : !drawings ? <small role="status">Chargement des dessins…</small>
      : !drawings.length && <small>Ajoutez une vue en plan ou de profil, ou renseignez la longueur et la largeur dans Projets → Remorqué.</small>}
    {target?.kind === 'towed' && <>
      <small>
        {towedViewLabel(target)}
        {' · '}{target.lengthOverallM ? 'Longueur hors tout ' + target.lengthOverallM.toLocaleString('fr-FR') + ' m' : 'Longueur hors tout non renseignée'}
        {shape && ' · Largeur ' + shape.breadth.toLocaleString('fr-FR') + ' m'}
      </small>
      {shape && <>
        <small>
          Tirant d’eau maximal · {shape.draft == null ? 'Non renseigné' : shape.draft.toLocaleString('fr-FR') + ' m'}
          {' · '}Étrave · {towedFeatureLabel(shape.bow)} · Spud · {towedFeatureLabel(shape.spud)}
        </small>
        <small>La forme de la coque est indicative.{shape.spud && ' Les spuds sont représentés symboliquement.'}</small>
      </>}
      {towedViews(target).plan && <label>Rotation vers la gauche<select value={target.rotation} disabled={disabled}
        onChange={e => onSave({ ...target, rotation: Number(e.target.value) as TowTarget['rotation'] })}>
        {[0, 90, 180, 270].map(n => <option key={n} value={n} disabled={pushing ? n !== 0 : alongside && n % 180 !== 0}>{n}°</option>)}
      </select></label>}
    </>}
    {target?.kind === 'buoy' && <>
      <label>Nom de la bouée
        <input required maxLength={54} value={emptyName ? '' : target.name} disabled={disabled}
          onBlur={() => setEmptyName(false)} onChange={e => {
            const name = e.target.value;
            setEmptyName(!name.trim());
            if (name.trim()) onSave({ ...target, name });
          }}/>
      </label>
      {!placed && <>
        {centered && <small>Désactivez le centrage pour régler la hauteur de la bouée.</small>}
        {(['x', 'y'] as const).map(axis => !(centered && axis === 'y') && <label key={axis}>
          {axis === 'x' ? 'Depuis le bord gauche' : 'Depuis le bord supérieur'} · {target[axis]} mm
          <input type="range" min={targetBounds[axis][0]} max={targetBounds[axis][1]} value={target[axis]} disabled={disabled}
            onChange={e => onSave({ ...target, [axis]: Number(e.target.value) })}/>
        </label>)}
      </>}
    </>}
  </div>;
}
