import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { FleetCertificateVisitForm } from './FleetCertificateVisitForm';
import {
  canEditFleetCertificateVisit, fetchFleetCertificateVisits, fetchFleetServiceProviders, updateFleetCertificateVisit,
  type FleetCertificateVisit, type FleetServiceProvider,
} from './fleetCertificateVisits';

interface Props {
  client: SupabaseClient;
  visitId: number;
  onClose: () => void;
  onSaved: () => void;
}

type VisitDetails = { visit: FleetCertificateVisit; providers: FleetServiceProvider[] } | { error: string };

export function FleetCertificateVisitEditor({ client, visitId, onClose, onSaved }: Props) {
  const [details, setDetails] = useState<VisitDetails | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchFleetCertificateVisits(client, visitId), fetchFleetServiceProviders(client)])
      .then(([visits, providers]) => {
        if (!active) return;
        const visit = visits.find(item => item.id === visitId);
        if (!visit || !canEditFleetCertificateVisit(visit)) {
          setDetails({ error: 'Cette visite n’est plus disponible pour modification. Actualisez le calendrier.' });
          return;
        }
        setDetails({ visit, providers: providers.filter(provider => provider.companyId === visit.companyId) });
      })
      .catch(() => { if (active) setDetails({ error: 'Impossible de charger la visite et ses prestataires. Réessayez.' }); });
    return () => { active = false; };
  }, [client, visitId]);

  if (!details || 'error' in details) return <AppDialog title="Visite prestataire" size="sm" onClose={onClose}>
    {details ? <p role="alert">{details.error}</p> : <p role="status">Chargement de la visite…</p>}
  </AppDialog>;

  const { visit, providers } = details;
  return <FleetCertificateVisitForm
    key={visit.id} visit={visit} providers={providers}
    certificate={{
      id: visit.certificateId, categoryLabel: visit.categoryLabel, vesselName: visit.vesselName,
      documentTitle: visit.documentTitle, visitLocation: visit.location,
    }}
    onClose={onClose}
    onSave={async input => {
      await updateFleetCertificateVisit(client, visit, input);
      onSaved();
    }}
  />;
}
