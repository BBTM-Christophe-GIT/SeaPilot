import type { SupabaseClient } from '@supabase/supabase-js';
import { Files } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../../../components/AppDialog';
import { elementId, type PlanElement } from './planElements';

const VesselPlansDialog = lazy(() => import('./VesselPlansDialog'));

interface Props {
  client: SupabaseClient;
  vesselId: number;
  element?: PlanElement;
  vesselName?: string;
  getElements?(): PlanElement[];
}

export function VesselPlansButton({ client, vesselId, element, vesselName, getElements }: Props) {
  const [open, setOpen] = useState<{ client: SupabaseClient; scope: string; elements: PlanElement[] }>();
  const scope = vesselId + '/' + (element ? elementId(element) : '');
  const close = () => setOpen(undefined);
  return <>
    <button className="sp-button sp-button--secondary hv-plans-button" type="button" aria-haspopup="dialog"
      aria-label={element ? 'Plans de ' + element.element_name : 'Plans du navire'}
      onClick={() => setOpen({ client, scope, elements: getElements?.() ?? [] })}>
      <Files size={16} aria-hidden />{element ? 'Plans associés' : 'Plans'}
    </button>
    {open?.client === client && open.scope === scope && createPortal(
      <div onKeyDown={event => event.stopPropagation()}>
        <Suspense fallback={<AppDialog title="Plans du navire" onClose={close}><p role="status">Ouverture…</p></AppDialog>}>
          <VesselPlansDialog client={client} vesselId={vesselId} vesselName={vesselName} initial={element}
            elements={open.elements} onClose={close} />
        </Suspense>
      </div>, document.body)}
  </>;
}
