import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { ROLE_KEYS, ROLE_LABELS, type RoleKey } from '../permissions/roles';
import {
  DEFAULT_PLANNING_HOLIDAY_PERMISSIONS, fetchPlanningHolidayPermissions, setPlanningHolidayPermission,
  type PlanningHolidayPermissions,
} from '../planning/planningHolidayPermissions';
import './adminPlanningHolidaySettings.css';

export function AdminPlanningHolidaySettings({ client, previewMode }: { client: SupabaseClient; previewMode: boolean }) {
  const [permissions, setPermissions] = useState<PlanningHolidayPermissions | null>(null);
  const [saving, setSaving] = useState<RoleKey | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    setMessage('');
    setPermissions(previewMode ? DEFAULT_PLANNING_HOLIDAY_PERMISSIONS : null);
    if (!previewMode) {
      void fetchPlanningHolidayPermissions(client).then((settings) => {
        if (active) setPermissions(settings);
      }).catch(() => {
        if (active) setError('Impossible de charger les droits d’affichage des jours fériés.');
      });
    }
    return () => { active = false; };
  }, [client, previewMode, retry]);

  async function change(role: RoleKey, enabled: boolean) {
    if (!permissions || saving || previewMode) return;
    setSaving(role);
    setError('');
    setMessage('');
    try {
      const saved = await setPlanningHolidayPermission(client, role, enabled);
      setPermissions({ ...permissions, [role]: saved });
      setMessage(`Bouton « Jours fériés » ${saved ? 'activé' : 'désactivé'} pour le profil ${ROLE_LABELS[role]}.`);
    } catch {
      setError(`Impossible de modifier le profil ${ROLE_LABELS[role]}. Réessayez.`);
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="admin-panel" aria-labelledby="admin-holidays-title">
      <header>
        <h2 id="admin-holidays-title">Jours fériés</h2>
        <p className="admin-section-description" id="admin-holidays-help">
          Choisissez les profils de cette société qui peuvent afficher les jours fériés français sur toutes les lignes du planning.
          Chaque utilisateur peut activer ou désactiver l’affichage dans son planning. Son choix est conservé après déconnexion.
        </p>
      </header>
      <div className="admin-holiday-profiles">
        {ROLE_KEYS.map((role) => (
          <label className="admin-setting-card" key={role}>
            <span><strong>{ROLE_LABELS[role]}</strong></span>
            <input type="checkbox" role="switch" aria-label={`Jours fériés pour ${ROLE_LABELS[role]}`}
              aria-describedby="admin-holidays-help" checked={permissions?.[role] === true}
              disabled={!permissions || !!saving || previewMode}
              onChange={(event) => void change(role, event.target.checked)} />
            <i aria-hidden="true" />
          </label>
        ))}
      </div>
      {!permissions && !error && <p role="status">Chargement des profils…</p>}
      {previewMode && <p className="admin-section-description">Ces réglages sont en lecture seule en préversion.</p>}
      {saving && <p role="status">Enregistrement du profil {ROLE_LABELS[saving]}…</p>}
      {message && <p className="admin-success" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!permissions && error && <button className="sp-button sp-button--secondary" type="button"
        onClick={() => setRetry((count) => count + 1)}>Réessayer</button>}
    </section>
  );
}
