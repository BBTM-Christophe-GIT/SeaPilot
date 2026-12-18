import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchVesselGear } from '../fleet/vesselGear';
import type { VesselGear } from './towingDrawingSources';
import { towedViews, type TowingDraft } from './towingPlanModel';

interface Props {
  client: SupabaseClient;
  vesselId: number;
  original?: Uint8Array;
  initialGear?: VesselGear;
  plan: TowingDraft;
  onSave: (patch: Partial<TowingDraft>) => void;
  activeGear?: string;
  onSelectGear: (id: string | undefined) => void;
  disabled: boolean;
}

const letter = (index: number) => String.fromCharCode(65 + index);

export function TowingGearTools({ client, vesselId, original, initialGear, plan, onSave, activeGear, onSelectGear, disabled }: Props) {
  const [catalog, setCatalog] = useState(initialGear);
  const [loading, setLoading] = useState(!initialGear);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!loading) return;
    let active = true;
    void fetchVesselGear(client, vesselId).then(data => {
      if (active) setCatalog(data);
    }).catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [client, loading, vesselId]);

  // The preview downloads the selected images. Toggling a view must not
  // silently upgrade drawings already associated with a saved version.
  const view = plan.view ?? 'plan';
  const views = plan.target?.kind === 'towed' && towedViews(plan.target);
  const top = plan.planPath ?? (view === 'profile' || !original?.length ? catalog?.planPath : undefined);
  const profile = plan.profilePath ?? catalog?.profilePath;
  const hasTop = Boolean(top || original?.length);
  const newImages = catalog && ((view !== 'profile' && catalog.planPath !== plan.planPath)
    || (view !== 'plan' && catalog.profilePath !== plan.profilePath));
  const canRefresh = catalog && (view === 'profile' || original?.length || catalog.planPath)
    && (view === 'plan' || catalog.profilePath);

  const gear = plan.gear ?? [];
  const missing = catalog ? gear.filter(item => !catalog.gear.some(g => g.id === item.id)) : [];
  const updated = gear.map(item => ({ ...item, ...catalog?.gear.find(g => g.id === item.id) }));
  const changed = updated.some((item, i) => item.name !== gear[i].name || item.swl !== gear[i].swl || item.details !== gear[i].details);

  function toggle(item: VesselGear['gear'][number], checked: boolean) {
    if (!checked) {
      const remaining = gear.filter(g => g.id !== item.id);
      onSave({ gear: remaining });
      if (item.id === activeGear) onSelectGear(remaining[0]?.id);
    } else {
      const x = 20 + gear.length * 6;
      onSave({ gear: [...gear, { ...item, x, y: 50, profileX: x, profileY: 50 }] });
      onSelectGear(item.id);
    }
  }

  return <>
    <details className="tp-tool-section">
      <summary>Vues</summary>
      <div className="tp-fields tp-tool-body">
        <label>Vues du remorqueur
          <select value={view} disabled={disabled || loading} onChange={event => {
            const next = event.target.value as typeof view;
            onSave({ view: next, planPath: next === 'profile' ? plan.planPath : top,
              profilePath: next === 'plan' ? plan.profilePath : profile });
          }}>
            <option value="plan" disabled={!hasTop}>Vue en plan (dessus)</option>
            <option value="profile" disabled={!profile}>Vue de profil (latérale)</option>
            <option value="both" disabled={!hasTop || !profile}>Vue en plan et vue de profil</option>
          </select>
        </label>
        {plan.vessel === 'SUROIT' && view !== 'profile' && <label>Orientation du SUROIT
          <select value={plan.orientation} disabled={disabled} onChange={event => onSave({ orientation: event.target.value === '180' ? 180 : 0 })}>
            <option value="0">Sens d’origine · 0°</option>
            <option value="180">Sens retourné · 180°</option>
          </select>
        </label>}
        {views && views.plan && views.profile && <label>Vue du remorqué
          <select value={plan.layout?.targetView ?? 'auto'} disabled={disabled} onChange={e => {
            const targetView = e.target.value === 'auto' ? undefined : e.target.value as typeof view;
            onSave({ layout: { ...plan.layout, targetView } });
          }}>
            <option value="auto">Suivre le remorqueur</option>
            <option value="plan">Vue en plan</option>
            <option value="profile">Vue de profil</option>
            <option value="both">Profil et vue en plan</option>
          </select>
        </label>}
        {catalog && !profile && <small>Ajoutez la vue de profil dans la fiche du navire pour activer les deux autres options.</small>}
        {newImages && <>
          <small className="tp-caution">Les dessins de la fiche ont changé. Vérifiez les positions après leur mise à jour.</small>
          {canRefresh && <button className="sp-button sp-button--secondary" type="button" disabled={disabled || loading}
            onClick={() => onSave({ planPath: view === 'profile' ? undefined : catalog.planPath,
              profilePath: view === 'plan' ? undefined : catalog.profilePath })}>Utiliser les dessins actuels</button>}
        </>}
      </div>
    </details>
    <details className="tp-tool-section">
      <summary>Apparaux de levage</summary>
      <div className="tp-fields tp-tool-body">
        <h3>Équipements à afficher</h3>
        {loading && <small role="status">Chargement de la fiche du navire…</small>}
        {failed && <small role="alert">Impossible d’actualiser la fiche du navire.</small>}
        {catalog && <>
          {!catalog.gear.length && <small>Renseignez les apparaux de levage ou le bossoir dans la fiche du navire.</small>}
          <div className="tp-tool-gear">
            {[...catalog.gear, ...missing].map(item => {
              const index = gear.findIndex(g => item.id === g.id);
              return <label key={item.id} className="tp-option">
                <input type="checkbox" checked={index >= 0} disabled={disabled || loading || (index < 0 && gear.length >= 10)}
                  onChange={event => toggle(item, event.target.checked)}/>
                <span>{index >= 0 && <strong>{letter(index)} · </strong>}{item.name}
                  <small>{missing.some(g => g.id === item.id) ? 'Retiré de la fiche · Décochez ce repère' : [item.details, item.swl].filter(Boolean).join(' · ')}</small>
                </span>
              </label>;
            })}
          </div>
          {gear.length >= 10 && <small>Dix équipements sélectionnés sur cette feuille.</small>}
          {changed && <button className="sp-button sp-button--secondary" type="button" disabled={disabled || loading}
            onClick={() => onSave({ gear: updated })}>Actualiser les caractéristiques</button>}
        </>}
        {!!gear.length && <>
          <label>Repère à placer
            <select value={activeGear ?? ''} disabled={disabled} onChange={event => onSelectGear(event.target.value || undefined)}>
              <option value="">Choisir un repère</option>
              {gear.map((item, index) => <option key={item.id} value={item.id}>{letter(index)} · {item.name}</option>)}
            </select>
          </label>
          <small>Positionnez le repère sur chaque vue dans Prévisualisation, par clic ou avec les flèches du clavier.</small>
        </>}
        <button type="button" className="sp-button sp-button--secondary" disabled={disabled || loading}
          onClick={() => { setFailed(false); setLoading(true); }}>
          <RefreshCw size={15} aria-hidden="true"/>Actualiser la fiche
        </button>
      </div>
    </details>
  </>;
}
