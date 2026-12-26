import type { SupabaseClient } from '@supabase/supabase-js';
import { useState } from 'react';

interface Props {
  client: SupabaseClient;
  vesselId: number;
  vesselName: string;
  paired: boolean;
  onRefresh: () => void;
}

function PairingKey({ value }: { value: string }) {
  const [revealed, setRevealed] = useState(false);
  const [notice, setNotice] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Clé copiée.');
    } catch {
      setNotice('Copie impossible. Affichez la clé pour la copier manuellement.');
    }
  }
  return <>
    <p>Copiez la clé dans le connecteur du bord. Elle ne sera plus visible après la fermeture.</p>
    <code className="hv-gps-key">{revealed ? value : '••••••••••••••••'}</code>
    <div className="hv-gps-actions">
      <button type="button" className="sp-button sp-button--primary" onClick={copy}>Copier la clé</button>
      <button type="button" className="hv-text" onClick={() => setRevealed(!revealed)}>
        {revealed ? 'Masquer la clé' : 'Afficher la clé'}
      </button>
    </div>
    {notice && <small role="status">{notice}</small>}
  </>;
}

function Pairing({ client, vesselId, vesselName, paired, onRefresh }: Props) {
  const [action, setAction] = useState<'create' | 'replace' | 'revoke'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [secret, setSecret] = useState<string>();

  async function confirm() {
    if (!action || busy) return;
    const revoke = action === 'revoke';
    setBusy(true);
    setError(false);
    try {
      const { data, error } = await client.rpc('fleet_gps_pair', { p_vessel_id: vesselId, p_revoke: revoke });
      if (error || (revoke ? data !== null : typeof data !== 'string' || !/^[a-f0-9]{64}$/.test(data))) {
        setError(true);
        return;
      }
      if (!revoke) setSecret(data);
      setAction(undefined);
      onRefresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <div className="hv-gps-body">
    <p>Sur le PC du bord, configurez une sortie NMEA 0183 dans TIMEZERO ou OpenCPN.
      Envoyez uniquement la phrase RMC en UDP vers <code>127.0.0.1:10111</code>, sans liaison avec le pilote automatique.</p>
    <a className="hv-text" href="/connectors/SeaPilot-GPS.ps1" download>Télécharger le connecteur Windows</a>
    {secret ? <PairingKey value={secret} /> : action ? <>
      <p>{action === 'revoke' ? 'Révoquer la clé de ' : action === 'replace' ? 'Renouveler la clé de ' : 'Créer une clé pour '}
        <strong>{vesselName}</strong> ? {action === 'replace' && 'La clé actuelle cessera de fonctionner immédiatement.'}
        {action === 'revoke' && 'Le connecteur ne pourra plus transmettre de position.'}</p>
      <div className="hv-gps-actions">
        <button type="button" className="sp-button sp-button--secondary" disabled={busy}
          onClick={() => { setAction(undefined); setError(false); }}>Annuler</button>
        <button type="button" className={action === 'revoke' ? 'sp-button sp-button--danger' : 'sp-button sp-button--primary'}
          disabled={busy} onClick={confirm}>{busy ? 'En cours…' : 'Confirmer'}</button>
      </div>
      {error && <small role="alert">Impossible de confirmer la modification. Vérifiez la liaison avant de réessayer.</small>}
    </> : <div className="hv-gps-actions">
      <button type="button" className="hv-text" onClick={() => setAction(paired ? 'replace' : 'create')}>
        {paired ? 'Renouveler la clé' : 'Créer une clé'}
      </button>
      {paired && <button type="button" className="hv-text" onClick={() => setAction('revoke')}>Révoquer la clé</button>}
    </div>}
  </div>;
}

export default function OnboardGpsSetup(props: Props) {
  const [open, setOpen] = useState(false);
  return <details className="hv-gps-setup" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>GPS du bord · {props.paired ? 'Clé active' : 'À configurer'}</summary>
    {/* Unmount on close so even a late RPC result cannot reveal the key on reopening. */}
    {open && <Pairing key={props.vesselId} {...props} />}
  </details>;
}
