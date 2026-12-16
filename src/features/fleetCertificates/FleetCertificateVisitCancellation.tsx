import type { SupabaseClient } from '@supabase/supabase-js';
import { CalendarX2 } from 'lucide-react';
import { useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { cancelFleetCertificateVisit } from './fleetCertificateVisits';

interface Props {
  client: SupabaseClient;
  visitId: number;
  updatedAt: string;
  documentTitle: string;
  vesselName: string;
  scheduledStart: string;
  onClose: () => void;
  onCancelled: () => void;
}

const parisDate = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short',
});

export function FleetCertificateVisitCancellation({
  client, visitId, updatedAt, documentTitle, vesselName, scheduledStart, onClose, onCancelled,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await cancelFleetCertificateVisit(client, visitId, updatedAt);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible d’annuler la visite. Réessayez.');
      setBusy(false);
      return;
    }
    onCancelled();
  }

  return <AppDialog title="Annuler la visite ?" eyebrow={vesselName} size="sm"
    icon={<CalendarX2 size={20} aria-hidden="true" />} isBusy={busy} onClose={onClose}
    footer={<div className="app-dialog__actions">
      <button className="is-secondary" disabled={busy} type="button" onClick={onClose}>Conserver la visite</button>
      <button className="sp-button sp-button--danger" disabled={busy} type="button" onClick={confirm}>
        {busy ? 'Annulation…' : 'Confirmer l’annulation'}
      </button>
    </div>}>
    <p><strong>{documentTitle}</strong><br /><time dateTime={scheduledStart}>{parisDate.format(new Date(scheduledStart))}</time></p>
    <p>Tous les créneaux de cette visite seront retirés du planning. Le document sera conservé.</p>
    {error && <p role="alert">{error}</p>}
  </AppDialog>;
}
