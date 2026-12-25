import type { SupabaseClient } from '@supabase/supabase-js';
import { Download } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { downloadBlob } from '../../../../lib/elementPng';
import type { RoleKey } from '../../../permissions/roles';
import {
  appendIncidentUpdate, downloadIncidentFile, incidentLabels, loadIncidentHistory, mediaTypes, proofTypes,
  treatmentLabels, updateLabels, type Incident, type IncidentHistory, type UpdateKind,
} from './incidentQueries';
import './incident.css';

const dateTime = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
interface Props {
  client: SupabaseClient;
  incident: Incident;
  roles: readonly RoleKey[];
  siteName?: string;
  onChange: (updated: Incident) => void;
}

export function IncidentDetail(props: Props) {
  return <IncidentPanel key={props.incident.id} {...props} />;
}

function failure(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Le suivi est indisponible.';
}

function IncidentPanel({ client, incident, roles, siteName, onChange }: Props) {
  const [history, setHistory] = useState<IncidentHistory>();
  const [kind, setKind] = useState<UpdateKind>('comment');
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File>();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const status = history?.treatment_status ?? incident.treatment_status;
  const isFile = kind === 'proof' || kind === 'media';
  const manages = roles.some(role => role === 'admin' || role === 'direction' || role === 'armement');
  const syncStatus = useEffectEvent((next: Incident['treatment_status']) => {
    if (incident.treatment_status !== next) onChange({ ...incident, treatment_status: next });
  });

  useEffect(() => {
    let current = true;
    void loadIncidentHistory(client, incident.id).then(result => {
      if (!current) return;
      setHistory(result);
      syncStatus(result.treatment_status);
    }).catch(cause => {
      if (current) setError(failure(cause));
    });
    return () => { current = false; };
  }, [client, incident.id, reload]);

  async function save(close = false) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const result = await appendIncidentUpdate(client, incident.id, close ? 'closed' : kind,
        close || isFile ? undefined : body, close || !isFile ? undefined : file);
      setHistory(result);
      setConfirm(false);
      setBody('');
      setFile(undefined);
      setKind('comment');
      onChange({ ...incident, treatment_status: result.treatment_status });
    } catch (cause) {
      setError(failure(cause));
    } finally {
      setBusy(false);
    }
  }

  async function download(path: string, name: string) {
    setError('');
    setBusy(true);
    try {
      downloadBlob(await downloadIncidentFile(client, path), name);
    } catch (cause) {
      setError(failure(cause));
    } finally {
      setBusy(false);
    }
  }

  return <article className="incident-panel" aria-label="Suivi de la déclaration">
    <div className="incident-summary">
      <span>{incidentLabels[incident.kind]}</span>
      <strong className={'incident-state is-' + status} role="status">{treatmentLabels[status]}</strong>
    </div>
    <h2>{incident.title}</h2>
    <p className="incident-meta">{siteName && siteName + ' · '}{incident.zone} · {dateTime.format(new Date(incident.occurred_at))}</p>
    <p>{incident.description}</p>
    {error && <div role="alert">{error}
      <button type="button" className="sp-button sp-button--secondary" disabled={busy}
        onClick={() => { setHistory(undefined); setFile(undefined); setError(''); setReload(value => value + 1); }}>Actualiser le suivi</button>
    </div>}
    {!history && !error && <span>Chargement du suivi…</span>}
    {history && status !== 'closed' && (confirm
      ? <div className="incident-close">
        <p>La déclaration soldée restera consultable dans le registre QHSE. Elle ne pourra plus être modifiée.</p>
        <div className="incident-actions">
          <button type="button" disabled={busy} className="sp-button sp-button--secondary" onClick={() => setConfirm(false)}>Annuler</button>
          <button type="button" disabled={busy} className="sp-button sp-button--primary" onClick={() => void save(true)}>Confirmer la clôture</button>
        </div>
      </div>
      : <form onSubmit={event => { event.preventDefault(); void save(); }}>
        <select aria-label="Type de suivi" value={kind} disabled={busy} onChange={event => {
          setKind(event.target.value as UpdateKind);
          setFile(undefined);
          setBody('');
          setError('');
        }}>
          {(['comment', 'action', 'media', 'proof'] as const).map(item =>
            <option key={item} value={item}>{updateLabels[item]}</option>)}
        </select>
        {isFile ? <>
          <input key={kind} type="file" required disabled={busy} aria-label={updateLabels[kind]}
            accept={(kind === 'media' ? mediaTypes : proofTypes).join(',')} onChange={event => setFile(event.target.files?.[0])} />
          <small>Photos et vidéos{kind === 'proof' && ', PDF, DOCX, XLSX ou TXT'} · 50 Mo maximum</small>
        </> : <>
          <textarea aria-label={updateLabels[kind]} placeholder={kind === 'comment' ? 'Ajouter un commentaire' : 'Décrire l’action corrective'}
            rows={2} maxLength={5000} required disabled={busy} value={body} onChange={event => setBody(event.target.value)} />
          {kind === 'comment' && manages && status === 'untreated' && <small>Votre commentaire fera passer la déclaration en cours.</small>}
        </>}
        <div className="incident-actions">
          <button type="submit" className="sp-button sp-button--primary" disabled={busy || (isFile ? !file : !body.trim())}>
            {kind === 'comment' ? 'Commenter' : 'Ajouter'}
          </button>
          {history.can_close && <button type="button" className="sp-button sp-button--secondary" disabled={busy || !!file || !!body.trim()}
            onClick={() => setConfirm(true)}>Solder</button>}
        </div>
      </form>)}
    {history && history.entries.length > 0 && <>
      <h3>Historique</h3>
      <ol aria-label="Historique du traitement">
        {history.entries.map(entry => <li key={entry.id}>
          <div className="incident-summary"><strong>{entry.author_name}</strong>
            <time dateTime={entry.created_at}>{dateTime.format(new Date(entry.created_at))}</time>
          </div>
          <small>{updateLabels[entry.kind]}</small>
          {entry.body && <p>{entry.body}</p>}
          {entry.storage_path && entry.file_name &&
            <button type="button" className="sp-button sp-button--secondary" disabled={busy}
              onClick={() => void download(entry.storage_path!, entry.file_name!)}>
              <Download size={16} aria-hidden="true" />{entry.file_name}
            </button>}
        </li>)}
      </ol>
    </>}
  </article>;
}
