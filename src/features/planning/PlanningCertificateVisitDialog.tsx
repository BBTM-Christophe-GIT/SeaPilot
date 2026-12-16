import type { SupabaseClient } from '@supabase/supabase-js';
import { CalendarDays } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppDialog } from '../../components/AppDialog';
import type { PlanningCertificateVisit } from './planningCertificateVisits';
import { formatPlanningDateTime } from './planningDates';

const FleetCertificateVisitEditor = lazy(() => import('../fleetCertificates/FleetCertificateVisitEditor')
  .then((module) => ({ default: module.FleetCertificateVisitEditor })));

export function PlanningCertificateVisitDialog({ client, visit, canEdit, documentUrl, onClose, onSaved }: {
  client: SupabaseClient;
  visit: PlanningCertificateVisit;
  canEdit: boolean;
  documentUrl?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false);

  if (editing && canEdit) {
    return <Suspense fallback={<div className="app-dialog-backdrop"><div className="admin-state" role="status">Chargement de la visite…</div></div>}>
      <FleetCertificateVisitEditor client={client} visitId={visit.visitId} onClose={() => setEditing(false)} onSaved={onSaved} />
    </Suspense>;
  }

  return <AppDialog title="Visite de certificat" eyebrow={visit.vesselName} size="sm"
    onClose={onClose} icon={<CalendarDays size={20} />} footer={<div className="app-dialog__actions">
      <button className="is-secondary" type="button" onClick={onClose}>Fermer</button>
      {canEdit && <button className="is-primary" type="button" onClick={() => setEditing(true)}>Modifier</button>}
    </div>}>
    <p><strong>{visit.documentTitle}</strong>{documentUrl && <><br /><Link to={documentUrl}>Ouvrir le document</Link></>}</p>
    {visit.location && <p>{visit.location}</p>}
    {visit.appointments.map((slot, index) => <p key={index}>
      {slot.provider && <><strong>{slot.provider}</strong><br /></>}
      {formatPlanningDateTime(slot.start)}{slot.end !== slot.start ? ` – ${formatPlanningDateTime(slot.end)}` : ''}
    </p>)}
  </AppDialog>;
}
