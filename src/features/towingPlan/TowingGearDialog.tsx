import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppDialog } from '../../components/AppDialog';
import { downloadVesselProfile, fetchVesselGear } from '../fleet/vesselGear';
import type { VesselGear } from './towingDrawingSources';
import type { GearMarker, TowingDraft } from './towingPlanModel';

interface Props {
  client: SupabaseClient;
  vesselId: number;
  original?: Uint8Array;
  plan: TowingDraft;
  onClose: () => void;
  onSave: (patch: Partial<TowingDraft>) => void;
}

type Placement = Pick<GearMarker, 'x' | 'y' | 'profileX' | 'profileY'>;
const letter = (index: number) => String.fromCharCode(65 + index);
const percent = (value: number) => Math.min(100, Math.max(0, Math.round(1000 * value) / 10));

function PlacementView({ image, profile, reverse, gear, current, onPosition }: {
  image: Uint8Array;
  profile?: boolean;
  reverse?: boolean;
  gear: GearMarker[];
  current?: GearMarker;
  onPosition: (patch: Partial<Placement>) => void;
}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const source = URL.createObjectURL(new Blob([new Uint8Array(image)], { type: image[0] === 137 ? 'image/png' : 'image/jpeg' }));
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [image]);
  const x = profile ? 'profileX' : 'x';
  const y = profile ? 'profileY' : 'y';
  const display = (position: number) => reverse ? 100 - position : position;
  const title = profile ? 'Vue de profil' : 'Vue en plan';
  return <section className="tp-place">
    <h3>{title}</h3>
    <div className="tp-view">
      <img src={url || undefined} alt={title} draggable={false} style={{ transform: reverse ? 'rotate(180deg)' : undefined }}/>
      {gear.map((item, index) => <span key={item.id} className={item.id === current?.id ? 'is-selected' : undefined}
        style={{ left: display(item[x]) + '%', top: display(item[y]) + '%' }}>{letter(index)}</span>)}
      {current && <button type="button" aria-label={'Positionner ' + current.name + ' · ' + title}
        onClick={event => {
          const box = event.currentTarget.getBoundingClientRect();
          if (!box.width || !box.height || !event.detail) return;
          onPosition({ [x]: display(percent((event.clientX - box.left) / box.width)),
            [y]: display(percent((event.clientY - box.top) / box.height)) });
        }} onKeyDown={event => {
          const step = event.shiftKey ? 5 : 1;
          const sign = reverse ? -step : step;
          const dx = event.key === 'ArrowLeft' ? -sign : event.key === 'ArrowRight' ? sign : 0;
          const dy = event.key === 'ArrowUp' ? -sign : event.key === 'ArrowDown' ? sign : 0;
          if (!dx && !dy) return;
          event.preventDefault();
          onPosition({ [x]: percent((current[x] + dx) / 100), [y]: percent((current[y] + dy) / 100) });
        }}/>}
    </div>
    {current && <small>{current.name} · X {display(current[x]).toFixed(1)} % · Y {display(current[y]).toFixed(1)} %</small>}
  </section>;
}

export function TowingGearDialog({ client, vesselId, original, plan, onClose, onSave }: Props) {
  const [catalog, setCatalog] = useState<VesselGear>();
  const [images, setImages] = useState<{ top?: Uint8Array; profile?: Uint8Array }>();
  const [view, setView] = useState(plan.view ?? 'plan');
  const [gear, setGear] = useState(plan.gear ?? []);
  const [active, setActive] = useState(gear[0]?.id);
  const [error, setError] = useState('');
  useEffect(() => {
    let open = true;
    void fetchVesselGear(client, vesselId).then(async data => {
      if (!open) return;
      const [top, profile] = await Promise.all([
        data.planPath ? downloadVesselProfile(client, vesselId, data.planPath) : original,
        data.profilePath ? downloadVesselProfile(client, vesselId, data.profilePath) : undefined,
      ]);
      if (!open) return;
      setCatalog(data);
      setImages({ top, profile });
    }).catch(() => { if (open) setError('Impossible de charger la fiche du navire et ses dessins. Rouvrez la fenêtre pour réessayer.'); });
    return () => { open = false; };
  }, [client, original, vesselId]);

  const selected = gear.find(g => g.id === active) ?? gear[0];
  const missing = gear.filter(item => !catalog?.gear.some(g => g.id === item.id));
  const updated = gear.map(item => ({ ...item, ...catalog?.gear.find(g => g.id === item.id) }));
  const changed = updated.some((item, i) => item.name !== gear[i].name || item.swl !== gear[i].swl || item.details !== gear[i].details);
  const newImages = catalog && ((view !== 'profile' && catalog.planPath !== plan.planPath)
    || (view !== 'plan' && catalog.profilePath !== plan.profilePath));
  const invalid = !catalog || !images || missing.length > 0 || (view !== 'profile' && !images.top) || (view !== 'plan' && !images.profile);
  function position(patch: Partial<Placement>) {
    setGear(gear.map(g => g.id === selected.id ? { ...g, ...patch } : g));
  }
  return <AppDialog title="Vues et apparaux" size="lg" eyebrow={plan.vessel} onClose={onClose}
    onSubmit={event => {
      event.preventDefault();
      if (!invalid) onSave({ view, gear: updated, profilePath: view !== 'plan' ? catalog.profilePath : undefined,
        planPath: view !== 'profile' ? catalog.planPath : undefined });
    }} footer={<div className="app-dialog__actions">
      <button type="button" className="is-secondary" onClick={onClose}>Annuler</button>
      <button type="submit" className="is-primary" disabled={invalid}>Appliquer</button>
    </div>}>
    {error ? <p role="alert">{error}</p> : !catalog || !images ? <p role="status">Chargement de la fiche du navire…</p>
      : <div className="tp-fields">
        <label>Vues du remorqueur<select value={view} onChange={event => setView(event.target.value as typeof view)}>
          <option value="plan" disabled={!images.top}>Vue en plan (dessus)</option>
          <option value="profile" disabled={!images.profile}>Vue de profil (latérale)</option>
          <option value="both" disabled={!images.top || !images.profile}>Vue en plan et vue de profil</option>
        </select></label>
        {!images.profile && <small>Ajoutez la vue de profil dans la fiche du navire pour activer les deux autres options.</small>}
        {(changed || newImages) && <small className="tp-caution">Vérifiez les positions. Appliquer reprendra les dessins et les caractéristiques actuels de la fiche.</small>}
        <div className="tp-gear-choice">
          <section><h3>Équipements à afficher</h3>
            {!catalog.gear.length && <p>Renseignez les apparaux de levage ou le bossoir dans la fiche du navire.</p>}
            {[...catalog.gear, ...missing].map(item => {
              const index = gear.findIndex(g => item.id === g.id);
              const absent = missing.some(g => item.id === g.id);
              return <label key={item.id} className="tp-option">
                <input type="checkbox" checked={index >= 0} disabled={index < 0 && gear.length >= 10}
                  onChange={() => {
                    if (index >= 0) setGear(gear.filter(g => g.id !== item.id));
                    else {
                      const x = 20 + gear.length * 6;
                      setGear([...gear, { ...item, x, y: 50, profileX: x, profileY: 50 }]);
                      setActive(item.id);
                    }
                  }}/>
                <span>{index >= 0 && <strong>{letter(index)} · </strong>}{item.name}
                  <small>{absent ? 'Retiré de la fiche · Décochez ce repère' : [item.details, item.swl].filter(Boolean).join(' · ')}</small>
                </span>
              </label>;
            })}
            {gear.length >= 10 && <small>Dix équipements sélectionnés sur cette feuille.</small>}
            {!!gear.length && <>
              <label>Repère à placer<select value={selected.id} onChange={event => setActive(event.target.value)}>
                {gear.map((g, index) => <option key={g.id} value={g.id}>{letter(index)} · {g.name}</option>)}
              </select></label>
              <p>Placez le repère sur chaque vue par un clic ou utilisez les flèches du clavier. Les positions initiales sont indicatives.</p>
            </>}
          </section>
          <div className="tp-fields">
            {view !== 'profile' && images.top && <PlacementView image={images.top} reverse={plan.orientation === 180}
              gear={gear} current={selected} onPosition={position}/>}
            {view !== 'plan' && images.profile && <PlacementView image={images.profile} profile
              gear={gear} current={selected} onPosition={position}/>}
          </div>
        </div>
      </div>}
  </AppDialog>;
}
