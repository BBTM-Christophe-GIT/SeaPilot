import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LiftingCategoryControlsEditor } from './LiftingCategoryControlsEditor';
import { accessoryDefinition, type ConfigurableAccessoryCode, type LiftingControlPoint } from './liftingControls';
import { fetchLiftingCategoryControls, saveLiftingCategoryControls } from './liftingQueries';

export function LiftingCategorySetup({ client, companyId, category, disabled, onSaved }: {
  client: SupabaseClient;
  companyId: number;
  category: ConfigurableAccessoryCode;
  disabled?: boolean;
  onSaved?: () => void;
}) {
  const [points, setPoints] = useState<LiftingControlPoint[]>([]);
  const [saved, setSaved] = useState<LiftingControlPoint[]>([]);
  const [status, setStatus] = useState<'loading' | 'editing' | 'saving' | 'failed'>('loading');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const label = accessoryDefinition(category)?.fr || category;

  useEffect(() => {
    let active = true;
    fetchLiftingCategoryControls(client, companyId).then((categories) => {
      if (!active) return;
      setSaved(categories.find((entry) => entry.accessory_code === category)?.control_points || []);
      setStatus('editing');
    }).catch(() => {
      if (active) setStatus('failed');
    });
    return () => { active = false; };
  }, [client, companyId, category, reload]);

  async function save() {
    setStatus('saving');
    setError('');
    try {
      const configured = await saveLiftingCategoryControls(client, category, points.map(({ code, fr, en }) => ({
        code, fr: fr.trim(), en: en?.trim(),
      })));
      setSaved(configured);
      onSaved?.();
    } catch (reason) {
      setError(reason && typeof reason === 'object' && 'message' in reason
        ? String(reason.message) : 'Impossible d’enregistrer les points de contrôle.');
    } finally {
      setStatus('editing');
    }
  }

  if (status === 'loading') return <p className="lifting-muted" role="status">Chargement des points de contrôle…</p>;
  if (status === 'failed') return <div className="lifting-error" role="alert">
    <p>Les points de contrôle de cette catégorie sont indisponibles.</p>
    <button type="button" className="secondary-button" disabled={disabled} onClick={() => {
      setStatus('loading');
      setReload((value) => value + 1);
    }}>Réessayer</button>
  </div>;
  if (saved.length) return <section className="lifting-category-setup">
    <h3>Points de contrôle · {label}</h3>
    <dl>{saved.map(({ code, fr, en }) => <div key={code}>
      <dt>{code}</dt>
      <dd>{fr}{en && en !== fr && <span lang="en">{en}</span>}</dd>
    </div>)}</dl>
  </section>;

  const saving = status === 'saving';
  return <section className="lifting-category-setup">
    <h3>Points de contrôle · {label}</h3>
    <p className="lifting-muted">Saisissez les points validés par le vérificateur. Ils s’appliqueront à tous les matériels de cette catégorie et aux contrôles en cours qui attendent cette grille.</p>
    <LiftingCategoryControlsEditor categoryLabel={label} points={points} onChange={setPoints} disabled={disabled || saving} />
    {error && <p className="lifting-error" role="alert">{error}</p>}
    <button type="button" className="secondary-button" disabled={disabled || saving || !points.length || points.some(({ fr }) => !fr.trim())}
      onClick={() => void save()}>{saving ? 'Enregistrement…' : 'Enregistrer les points de la catégorie'}</button>
  </section>;
}
