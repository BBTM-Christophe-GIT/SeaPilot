import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppDialog } from '../../components/AppDialog';
import { compareFleetNames } from '../fleet/fleetDisplay';
import { fetchTowedDrawings, type TowedDrawing } from '../projects/projectTowedDrawings';
import { targetBounds, type TowTarget } from './towingPlanModel';

interface Props {
  client: SupabaseClient;
  companyId: number;
  target?: TowTarget;
  onClose: () => void;
  onSave: (target?: TowTarget) => void;
}

export function TowingTargetDialog({ client, companyId, target, onClose, onSave }: Props) {
  const [drawings, setDrawings] = useState<TowedDrawing[]>();
  const [error, setError] = useState('');
  const [value, setValue] = useState(target);
  useEffect(() => {
    let active = true;
    void fetchTowedDrawings(client, companyId).then(rows => {
      if (active) setDrawings([...rows].sort((a, b) => compareFleetNames(a.name, b.name)));
    }).catch(() => { if (active) setError('Les dessins des remorqués sont indisponibles. Fermez puis rouvrez cette fenêtre pour réessayer.'); });
    return () => { active = false; };
  }, [client, companyId]);

  function select(key: string) {
    const position = { x: value?.x ?? 45, y: value?.y ?? 134, rotation: value?.rotation ?? 0 };
    if (key === 'buoy') setValue({ ...position, kind: 'buoy', name: 'Bouée' });
    else if (target?.kind === 'towed' && key === target.path) setValue({ ...target, ...position });
    else {
      const row = drawings?.find(d => d.path === key);
      setValue(row ? { ...position, kind: 'towed', id: row.id, path: row.path, name: row.name } : undefined);
    }
  }

  return <AppDialog title="Remorqué ou bouée" onClose={onClose}
    description="Le dessin du remorqué se charge depuis sa fiche dans Projets. Les positions correspondent au centre du dessin sur la feuille A3."
    onSubmit={event => { event.preventDefault(); onSave(value); }}
    footer={<div className="app-dialog__actions">
      <button className="is-secondary" type="button" onClick={onClose}>Annuler</button>
      <button className="is-primary" type="submit" disabled={value && !value.name.trim()}>Appliquer</button>
    </div>}>
    <div className="tp-fields">
      <label>Élément à gauche du plan
        <select value={value?.kind === 'towed' ? value.path : value?.kind ?? ''} onChange={event => select(event.target.value)}>
          <option value="">Aucun</option>
          <option value="buoy">Bouée</option>
          {target?.kind === 'towed' && !drawings?.some(d => d.path === target.path)
            && <option value={target.path}>{target.name} · Dessin enregistré</option>}
          {drawings?.map(d => <option key={d.id} value={d.path}>{d.name}</option>)}
        </select>
      </label>
      {error ? <small role="alert">{error}</small> : !drawings ? <small role="status">Chargement des dessins…</small>
        : !drawings.length && <small>Ajoutez une vue de dessus dans Projets → Remorqué pour la retrouver ici.</small>}
      {value && <>
        {value.kind === 'buoy' ? <label>Nom de la bouée<input required maxLength={54} value={value.name}
          onChange={e => setValue({ ...value, name: e.target.value })}/></label>
          : <label>Rotation vers la gauche<select value={value.rotation}
            onChange={e => setValue({ ...value, rotation: Number(e.target.value) as TowTarget['rotation'] })}>
            {[0, 90, 180, 270].map(n => <option key={n} value={n}>{n}°</option>)}
          </select></label>}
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
            {value.kind === 'buoy' ? <circle r="9"/> : <path d="M-23 -10H13L23 0 13 10H-23Z"/>}
          </g>
          <text x="255" y="187" fontSize="13" fill="currentColor">Remorqueur</text>
          <text x="20" y="210" fontSize="13" fill="currentColor">{value.kind === 'buoy' ? 'Bouée' : 'Remorqué'}</text>
        </svg>
      </>}
    </div>
  </AppDialog>;
}
