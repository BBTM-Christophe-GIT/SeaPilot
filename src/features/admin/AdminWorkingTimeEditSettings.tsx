import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { fetchWorkingTimeEditSettings, saveWorkingTimeEditSettings, type WorkingTimeEditSettings } from '../workingTime/workingTimeEditSettings';

export function AdminWorkingTimeEditSettings({ client }: { client: SupabaseClient }) {
  const [settings, setSettings] = useState<WorkingTimeEditSettings | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    setSettings(null);
    setError('');
    setMessage('');
    void fetchWorkingTimeEditSettings(client).then((value) => {
      if (active) setSettings(value);
    }).catch(() => {
      if (active) setError('Impossible de charger le réglage de modification du registre.');
    });
    return () => { active = false; };
  }, [client]);

  async function changeSetting(enabled: boolean) {
    setIsSaving(true);
    setError('');
    setMessage('');
    try {
      const saved = await saveWorkingTimeEditSettings(client, enabled);
      setSettings(saved);
      setMessage(saved.enabled ? 'Modification du registre activée.' : 'Modification du registre désactivée.');
    } catch {
      setSettings(await fetchWorkingTimeEditSettings(client).catch(() => null));
      setError('Impossible d’enregistrer le réglage de modification du registre.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="admin-panel" aria-labelledby="admin-working-time-edit-title">
      <h2 id="admin-working-time-edit-title">Registre du temps de travail</h2>
      <label className="admin-setting-card">
        <span>
          <strong>Modification des datas du registre</strong>
          <small id="admin-working-time-edit-help">Ce réglage de la société permet à l’administrateur habilité de modifier les heures déjà saisies.</small>
        </span>
        <input
          aria-describedby="admin-working-time-edit-help"
          aria-label="Modification des datas du registre"
          checked={settings?.enabled === true}
          disabled={!settings || isSaving}
          onChange={(event) => void changeSetting(event.target.checked)}
          type="checkbox"
        />
        <i aria-hidden="true" />
      </label>
      {!settings && !error ? <p className="admin-section-description" role="status">Chargement du réglage…</p> : null}
      {settings?.enabled && !settings.canModifyRecordedData ? <p className="admin-section-description">Les heures déjà saisies sont en lecture seule pour votre compte.</p> : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {message ? <p className="admin-success" role="status">{message}</p> : null}
    </section>
  );
}
