import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppDialog } from '../../components/AppDialog';
import { normalizeFleetName } from '../fleet/fleetDisplay';
import { compareTowedAssets } from '../projects/towedAssetOrder';
import { fetchTowedDrawings, type TowedDrawing } from '../projects/projectTowedDrawings';
import { towedFeatureLabel } from '../projects/ProjectTowedFeatures';
import { mid } from './towingLayout';
import { targetBounds, towedDrawingKey, towedViewLabel, towedViews, type TowTarget } from './towingPlanModel';

interface Props {
  client: SupabaseClient;
  companyId: number;
  target?: TowTarget;
  placed?: boolean;
  centered?: boolean;
  onClose: () => void;
  onSave: (target?: TowTarget) => void;
}

function optionValue(drawing: TowedDrawing) {
  return drawing.path || drawing.profilePath || 'automatic-' + drawing.id;
}

function searchKey(name: string) {
  return normalizeFleetName(name).replaceAll(' ', '');
}

export function TowingTargetDialog({ client, companyId, target, placed, centered, onClose, onSave }: Props) {
  const [drawings, setDrawings] = useState<TowedDrawing[]>();
  const [query, setQuery] = useState('');
  const listId = useId();
  const listRef = useRef<HTMLSelectElement>(null);
  const [error, setError] = useState('');
  const [value, setValue] = useState(target);
  const previewY = centered ? mid : value?.y;
  useEffect(() => {
    let active = true;
    void fetchTowedDrawings(client, companyId).then(rows => {
      if (active) setDrawings([...rows].sort(compareTowedAssets));
    }).catch(() => { if (active) setError('Les dessins des remorqués sont indisponibles. Fermez puis rouvrez cette fenêtre pour réessayer.'); });
    return () => { active = false; };
  }, [client, companyId]);

  // Keep the saved views selectable when the project changes its files or dimensions.
  const saved = target?.kind === 'towed' && !drawings?.some(row => row.id === target.id
    && towedDrawingKey(row) === towedDrawingKey(target)
    && (target.lengthOverallM === undefined || row.lengthOverallM === target.lengthOverallM)) ? target : undefined;
  const selected = value?.kind === 'towed' ? (saved && towedDrawingKey(value) === towedDrawingKey(saved)
    && value.lengthOverallM === saved.lengthOverallM ? 'saved' : optionValue(value)) : value?.kind ?? '';
  const prefix = searchKey(query);
  const matches = prefix ? drawings?.filter(row => searchKey(row.name).startsWith(prefix)) : drawings;
  // Keep the controlled selection in the list even when the filter excludes it.
  const retained = prefix && value?.kind === 'towed' && selected !== 'saved'
    && !matches?.some(row => optionValue(row) === selected) ? value : undefined;
  const listSize = prefix && matches?.length
    ? Math.min(7, 2 + Number(Boolean(saved)) + Number(Boolean(retained)) + matches.length) : undefined;
  const shape = value?.kind === 'towed' ? value.automatic : undefined;
  const recordedLength = value?.kind === 'towed'
    ? value.lengthOverallM ?? drawings?.find(row => row.id === value.id)?.lengthOverallM : undefined;
  const length = recordedLength && recordedLength <= 10000 ? recordedLength : undefined;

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
    const position = { x: value?.x ?? 45, y: value?.y ?? 134, rotation: value?.rotation ?? 0 };
    if (key === 'buoy') setValue({ ...position, kind: 'buoy', name: 'Bouée' });
    else if (saved && key === 'saved') setValue({ ...saved, ...position });
    else {
      const row = drawings?.find(d => optionValue(d) === key);
      setValue(row ? { ...row, ...position, kind: 'towed' } : undefined);
    }
  }

  return <AppDialog title="Remorqué ou bouée" onClose={onClose}
    description="Les dessins fournis dans Projets sont prioritaires. Si la longueur et la largeur sont renseignées, les vues manquantes sont générées automatiquement. Réglez ensuite les connexions et l’échelle directement sur le schéma."
    onSubmit={event => {
      event.preventDefault();
      onSave(value?.kind === 'towed' ? { ...value, lengthOverallM: length } : value);
    }}
    footer={<div className="app-dialog__actions">
      <button className="is-secondary" type="button" onClick={onClose}>Annuler</button>
      <button className="is-primary" type="submit" disabled={value && !value.name.trim()}>Appliquer</button>
    </div>}>
    <div className="tp-fields">
      <label>Rechercher un remorqué
        <input type="search" autoComplete="off" enterKeyHint="next" placeholder="Premières lettres du nom"
          aria-controls={listId} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={handleSearchKey}/>
      </label>
      {prefix && matches && <small role="status">{matches.length
        ? matches.length + (matches.length === 1 ? ' remorqué trouvé' : ' remorqués trouvés')
        : 'Aucun remorqué ne correspond à cette recherche.'}</small>}
      <label>Élément à gauche du plan
        <select id={listId} ref={listRef} size={listSize} value={selected}
          onKeyDown={handleSearchKey} onChange={event => select(event.target.value)}>
          <option value="">Aucun</option>
          <option value="buoy">Bouée</option>
          {saved && <option value="saved">{saved.name} · Dessin enregistré</option>}
          {retained && <option value={selected}>{retained.name} · Sélection actuelle</option>}
          {matches?.map(d => <option key={d.id} value={optionValue(d)}>{d.name}</option>)}
        </select>
      </label>
      {error ? <small role="alert">{error}</small> : !drawings ? <small role="status">Chargement des dessins…</small>
        : !drawings.length && <small>Ajoutez une vue en plan ou de profil, ou renseignez la longueur et la largeur dans Projets → Remorqué.</small>}
      {value && <>
        {value.kind === 'towed' && <small>
          {towedViewLabel(value)}
          {' · '}{length ? 'Longueur hors tout ' + length.toLocaleString('fr-FR') + ' m' : 'Longueur hors tout non renseignée'}
          {shape && ' · Largeur ' + shape.breadth.toLocaleString('fr-FR') + ' m'}
        </small>}
        {shape && <small>
          Tirant d’eau maximal · {shape.draft == null ? 'Non renseigné' : shape.draft.toLocaleString('fr-FR') + ' m'}
          {' · '}Étrave · {towedFeatureLabel(shape.bow)} · Spud · {towedFeatureLabel(shape.spud)}
        </small>}
        {shape && <small>La forme de la coque est indicative.{shape.spud && ' Les spuds sont représentés symboliquement.'}</small>}
        {value.kind === 'buoy' ? <label>Nom de la bouée<input required maxLength={54} value={value.name}
          onChange={e => setValue({ ...value, name: e.target.value })}/></label>
          : towedViews(value).plan && <label>Rotation vers la gauche<select value={value.rotation}
            onChange={e => setValue({ ...value, rotation: Number(e.target.value) as TowTarget['rotation'] })}>
            {[0, 90, 180, 270].map(n => <option key={n} value={n}>{n}°</option>)}
          </select></label>}
      </>}
      {value?.kind === 'buoy' && !(placed && target?.kind === 'buoy') && <>
        {centered && <small>La bouée suit l’axe du train. Pour régler sa hauteur, désactivez le centrage au-dessus du schéma.</small>}
        {(['x', 'y'] as const).map(axis => !(centered && axis === 'y') && <label key={axis}>
          {axis === 'x' ? 'Depuis le bord gauche' : 'Depuis le bord supérieur'} · {value[axis]} mm
          <input type="range" min={targetBounds[axis][0]} max={targetBounds[axis][1]} value={value[axis]}
            onChange={e => setValue({ ...value, [axis]: Number(e.target.value) })}/>
        </label>)}
        <svg viewBox="0 0 420 297" className="tp-position" role="img" aria-label="Position sur la feuille A3">
          <rect x="1" y="1" width="418" height="295" stroke="currentColor" fill="none"/>
          <path d="M215 104H365L401 134 365 164H215Z" fill="var(--sp-border)"/>
          <path d={'M' + value.x + ' ' + previewY + 'L137 134H287'} fill="none" stroke="currentColor" strokeWidth="2"/>
          <g transform={'translate(' + value.x + ' ' + previewY + ') rotate(' + (-value.rotation) + ')'} fill="var(--sp-primary)">
            <circle r="9"/>
          </g>
          <text x="255" y="187" fontSize="13" fill="currentColor">Remorqueur</text>
          <text x="20" y="210" fontSize="13" fill="currentColor">Bouée</text>
        </svg>
      </>}
    </div>
  </AppDialog>;
}
