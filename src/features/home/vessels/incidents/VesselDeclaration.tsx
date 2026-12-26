import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useRef } from 'react';
import { QhseEventEditor } from '../../../workPermits/QhseEventEditor';
import { WorkPermitEditor } from '../../../workPermits/WorkPermitEditor';
import { saveWorkPermit, type PermitLocation } from '../../../workPermits/workPermitQueries';
import type { ShipDraft } from '../../../workPermits/useShipContextMenu';
import type { EmbeddedPlan } from '../../../workPermits/workPermitPlans';
import { saveIncidentWithMedia, type Incident } from './incidentQueries';
import '../../../workPermits/workPermits.css';

interface Props {
  client: SupabaseClient;
  site: PermitLocation;
  kind: ShipDraft['kind'];
  plan: EmbeddedPlan;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onCancel: () => void;
  onSaved: (message: string, event?: Incident) => void;
}

export default function VesselDeclaration({ client, site, kind, plan, busy, setBusy, onCancel, onSaved }: Props) {
  const editor = useRef<HTMLDivElement>(null);
  useEffect(() => { editor.current?.querySelector('input')?.focus({ preventScroll: true }); }, []);
  const props = { plan, busy, onCancel };
  return <div ref={editor} className="hv-declaration work-permits-page">
    {kind === 'permit'
      ? <WorkPermitEditor {...props} location={site} onSave={async (id, fields) => {
        setBusy(true);
        try {
          await saveWorkPermit(client, id, fields);
          onSaved('Permis enregistré en attente de signature du capitaine.');
        } finally { setBusy(false); }
      }} />
      : <QhseEventEditor {...props} site={site} kind={kind} onSave={async (fields, media) => {
        setBusy(true);
        try {
          const { row, failed } = await saveIncidentWithMedia(client, site.id, fields, media);
          onSaved(failed.length ? 'Déclaration enregistrée. Fichiers à ajouter à nouveau dans le suivi — ' + failed.join(', ')
            : 'Déclaration enregistrée.', row);
        } finally { setBusy(false); }
      }} />}
    {busy && <p role="status">Enregistrement…</p>}
  </div>;
}
