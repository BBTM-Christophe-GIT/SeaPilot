import type { SupabaseClient } from '@supabase/supabase-js';
import { History } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatFuelVolume, fuelVolumeUnit } from '../../../seaOperations/seaOperationFuelVolume';
import { fetchTankHistory, HISTORY_PAGE_SIZE, type TankChange } from './tankHistoryQuery';

const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
const alerts = { none: 'Sans alerte', warning: 'Alerte orange', danger: 'Alerte rouge' };

function Change({ item }: { item: TankChange }) {
  const { author, changedAt, measuredAt, source, liters, capacityLiters, alert, comment } = item;
  const unit = fuelVolumeUnit(capacityLiters);
  return <li>
    <div><strong>{author?.trim() || 'Auteur non renseigné'}</strong>
      <time dateTime={changedAt}>{date.format(new Date(changedAt))}</time>
    </div>
    <div>
      {liters !== null && <span>{formatFuelVolume(liters, unit)}
        {capacityLiters !== null && ' sur ' + formatFuelVolume(capacityLiters, unit)}</span>}
      {alert && <span data-alert={alert}>{alerts[alert]}</span>}
    </div>
    {source === 'register' && <small>Relevé complet{measuredAt && <> du <time dateTime={measuredAt}>{date.format(new Date(measuredAt))}</time></>}</small>}
    {comment && <p>{comment}</p>}
  </li>;
}

type Page = { offset: number };
type Result = { client: SupabaseClient; page: Page; entries: TankChange[]; more?: boolean; error?: string };

// The editor keys this list by vessel, tank and revision, independently of the unsaved fields.
export function TankHistory({ client, vesselId, tankKey }: { client: SupabaseClient; vesselId: number; tankKey: string }) {
  const [page, request] = useState<Page>({ offset: 0 });
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    let active = true;
    void fetchTankHistory(client, vesselId, tankKey, page.offset).then(rows => {
      if (!active) return;
      setResult(previous => {
        const entries = page.offset && previous?.client === client ? previous.entries : [];
        const seen = new Set(entries.map(row => row.id));
        return { client, page, entries: [...entries, ...rows.filter(row => !seen.has(row.id))], more: rows.length === HISTORY_PAGE_SIZE };
      });
    }).catch((error: unknown) => {
      if (active) setResult({ client, page, entries: [], error: error instanceof Error ? error.message : 'Historique indisponible.' });
    });
    return () => { active = false; };
  }, [client, vesselId, tankKey, page]);

  const current = result?.client === client ? result : undefined;
  const busy = current?.page !== page;
  return <section className="hv-tank-history" aria-label="Historique de la cuve" aria-busy={busy}>
    <h4><History size={16} aria-hidden="true" />Historique <small>Heure de Paris</small></h4>
    {current && current.entries.length > 0 && <ol>{current.entries.map(item => <Change key={item.id} item={item} />)}</ol>}
    {busy ? <p role="status">Lecture de l’historique…</p> : current?.error ? <>
      <p role="alert">{current.error}</p>
      <button type="button" className="hv-text" onClick={() => request({ offset: 0 })}>Réessayer</button>
    </> : !current?.entries.length && <p>Aucune mise à jour enregistrée.</p>}
    {current?.more && <button className="hv-text" type="button" disabled={busy}
      onClick={() => request({ offset: page.offset + HISTORY_PAGE_SIZE })}>Afficher les mises à jour précédentes</button>}
  </section>;
}
