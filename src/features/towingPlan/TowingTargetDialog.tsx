import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppDialog } from '../../components/AppDialog';
import { compareFleetAssets } from '../fleet/fleetDisplay';
import { fetchTowedDrawings, type TowedDrawing } from '../projects/projectTowedDrawings';
import { targetBounds, type TowTarget } from './towingPlanModel';

interface Props {
  client: SupabaseClient;
  companyId: number;
  target?: TowTarget;
  placed?: boolean;
  onClose: () => void;
  onSave: (target?: TowTarget) => void;
}

function drawingKey(drawing: TowedDrawing) {
  return drawing.path || drawing.profilePath;
}

export function TowingTargetDialog({ client, companyId, target, placed, onClose, onSave }: Props) {
  const [drawings, setDrawings] = useState<TowedDrawing[]>();
  const [error, setError] = useState('');
  const [value, setValue] = useState(target);
  useEffect(() => {
    let active = true;
    void fetchTowedDrawings(client, companyId).then(rows => {
      if (active) setDrawings([...rows].sort((a, b) => compareFleetAssets(
        { name: a.name, lengthOverall: a.lengthOverallM }, { name: b.name, lengthOverall: b.lengthOverallM },
      )));
    }).catch(() => { if (active) setError('Les dessins des remorqués sont indisponibles. Fermez puis rouvrez cette fenêtre pour réessayer.'); });
    return () => { active = false; };
  }, [client, companyId]);

  // An existing plan can reference an earlier profile with the same plan view.
  // Keep that pair selectable separately from the latest project drawings.
  const saved = target?.kind === 'towed' && !drawings?.some(row => row.id === target.id
    && row.path === target.path && row.profilePath === target.profilePath
    && (target.lengthOverallM === undefined || row.lengthOverallM === target.lengthOverallM)) ? target : undefined;
  const selected = value?.kind === 'towed' ? (saved && value.path === saved.path
    && value.profilePath === saved.profilePath && value.lengthOverallM === saved.lengthOverallM
    ? 'saved' : drawingKey(value)) : value?.kind ?? '';
  const recordedLength = value?.kind === 'towed'
    ? value.lengthOverallM ?? drawings?.find(row => row.id === value.id)?.lengthOverallM : undefined;
  const length = recordedLength && recordedLength <= 10000 ? recordedLength : undefined;

  function select(key: string) {
    const position = { x: value?.x ?? 45, y: value?.y ?? 134, rotation: value?.rotation ?? 0 };
    if (key === 'buoy') setValue({ ...position, kind: 'buoy', name: 'Bouée' });
    else if (saved && key === 'saved') setValue({ ...saved, ...position });
    else {
      const row = drawings?.find(d => drawingKey(d) === key);
      setValue(row ? { ...row, ...position, kind: 'towed' } : undefined);
    }
  }

  return <AppDialog title="Remorqué ou bouée" onClose={onClose}
    description="Les vues et la longueur hors tout proviennent de la fiche du remorqué dans Projets. Utilisez ensuite « Disposition » pour ajuster la position, les points d’attache et l’échelle."
    onSubmit={event => {
      event.preventDefault();
      onSave(value?.kind === 'towed' ? { ...value, lengthOverallM: length } : value);
    }}
    footer={<div className="app-dialog__actions">
      <button className="is-secondary" type="button" onClick={onClose}>Annuler</button>
      <button className="is-primary" type="submit" disabled={value && !value.name.trim()}>Appliquer</button>
    </div>}>
    <div className="tp-fields">
      <label>Élément à gauche du plan
        <select value={selected} onChange={event => select(event.target.value)}>
          <option value="">Aucun</option>
          <option value="buoy">Bouée</option>
          {saved && <option value="saved">{saved.name} · Dessin enregistré</option>}
          {drawings?.map(d => <option key={d.id} value={drawingKey(d)}>{d.name}</option>)}
        </select>
      </label>
      {error ? <small role="alert">{error}</small> : !drawings ? <small role="status">Chargement des dessins…</small>
        : !drawings.length && <small>Ajoutez une vue en plan ou de profil dans Projets → Remorqué.</small>}
      {value && <>
        {value.kind === 'towed' && <small>
          {value.path ? (value.profilePath ? 'Vue en plan et vue de profil' : 'Vue en plan') : 'Vue de profil'}
          {' · '}{length ? 'Longueur hors tout ' + length.toLocaleString('fr-FR') + ' m' : 'Longueur hors tout non renseignée'}
        </small>}
        {value.kind === 'buoy' ? <label>Nom de la bouée<input required maxLength={54} value={value.name}
          onChange={e => setValue({ ...value, name: e.target.value })}/></label>
          : value.path && <label>Rotation vers la gauche<select value={value.rotation}
            onChange={e => setValue({ ...value, rotation: Number(e.target.value) as TowTarget['rotation'] })}>
            {[0, 90, 180, 270].map(n => <option key={n} value={n}>{n}°</option>)}
          </select></label>}
      </>}
      {value?.kind === 'buoy' && !(placed && target?.kind === 'buoy') && <>
        {(['x', 'y'] as const).map(axis => <label key={axis}>
          {axis === 'x' ? 'Depuis le bord gauche' : 'Depuis le bord supérieur'} · {value[axis]} mm
          <input type="range" min={targetBounds[axis][0]} max={targetBounds[axis][1]} value={value[axis]}
            onChange={e => setValue({ ...value, [axis]: Number(e.target.value) })}/>
        </label>)}
        <svg viewBox="0 0 420 297" className="tp-position" role="img" aria-label="Position sur la feuille A3">
          <rect x="1" y="1" width="418" height="295" stroke="currentColor" fill="none"/>
          <path d="M215 104H365L401 134 365 164H215Z" fill="var(--sp-border)"/>
          <path d={'M' + value.x + ' ' + value.y + 'L137 134H287'} fill="none" stroke="currentColor" strokeWidth="2"/>
          <g transform={'translate(' + value.x + ' ' + value.y + ') rotate(' + (-value.rotation) + ')'} fill="var(--sp-primary)">
            <circle r="9"/>
          </g>
          <text x="255" y="187" fontSize="13" fill="currentColor">Remorqueur</text>
          <text x="20" y="210" fontSize="13" fill="currentColor">Bouée</text>
        </svg>
      </>}
    </div>
  </AppDialog>;
}
