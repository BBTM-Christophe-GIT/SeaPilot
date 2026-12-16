import type { SupabaseClient } from '@supabase/supabase-js';
import { CalendarDays } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import type { PlanningCertificateVisit } from './planningCertificateVisits';
import { PlanningVisitAgenda, type PlanningVisitAgendaData } from './PlanningVisitAgenda';

const FleetCertificateVisitEditor = lazy(() => import('../fleetCertificates/FleetCertificateVisitEditor')
  .then((module) => ({ default: module.FleetCertificateVisitEditor })));
const FleetCertificateVisitCancellation = lazy(() => import('../fleetCertificates/FleetCertificateVisitCancellation')
  .then((module) => ({ default: module.FleetCertificateVisitCancellation })));

type DialogMode = { view: 'details' | 'editing' } | { view: 'cancelling'; snapshot: PlanningCertificateVisit };

export function PlanningCertificateVisitDialog({ client, visit, agenda, canEdit, documentUrl, onClose, onSaved, onCancelled }: {
  agenda: PlanningVisitAgendaData;
  client: SupabaseClient;
  visit: PlanningCertificateVisit;
  canEdit: boolean;
  documentUrl?: string;
  onClose: () => void;
  onSaved: () => void;
  onCancelled: () => void;
}) {
  const [mode, setMode] = useState<DialogMode>({ view: 'details' });

  if (mode.view !== 'details' && canEdit) {
    const showDetails = () => setMode({ view: 'details' });
    return <Suspense fallback={<div className="app-dialog-backdrop"><div className="admin-state" role="status">Chargement de la visite…</div></div>}>
      {mode.view === 'cancelling'
        ? <FleetCertificateVisitCancellation client={client} visitId={mode.snapshot.visitId} updatedAt={mode.snapshot.updatedAt}
          documentTitle={mode.snapshot.documentTitle} vesselName={mode.snapshot.vesselName} scheduledStart={mode.snapshot.appointments[0].start}
          onClose={showDetails} onCancelled={onCancelled} />
        : <FleetCertificateVisitEditor client={client} visitId={visit.visitId} onClose={showDetails} onSaved={onSaved} />}
    </Suspense>;
  }

  return <AppDialog title="Visite de certificat" eyebrow={visit.vesselName} size="md"
    onClose={onClose} icon={<CalendarDays size={20} />} footer={<div className="app-dialog__actions">
      {canEdit && <button className="sp-button sp-button--danger" type="button" style={{ gridColumn: '1 / -1' }}
        onClick={() => setMode({ view: 'cancelling', snapshot: visit })}>Annuler la visite</button>}
      <button className="is-secondary" type="button" onClick={onClose}>Fermer</button>
      {canEdit && <button className="is-primary" type="button" onClick={() => setMode({ view: 'editing' })}>Modifier</button>}
    </div>}>
    <PlanningVisitAgenda agenda={agenda} documentUrl={documentUrl} />
  </AppDialog>;
}
