import { lazy, Suspense, useState } from 'react';
import { FileText, Link2, Trash2, Unlink } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppDialog } from '../../components/AppDialog';
import { defaultPlanName, FLEET_CAPACITY_PLAN_ACCEPT } from '../fleet/fleetCapacityPlanQueries';
import { elementId, type PlanElement } from '../home/vessels/plans/planElements';
import { TECHNICAL_DOCUMENT_MAX_BYTES, TECHNICAL_DOCUMENT_MAX_MB } from '../home/vessels/plans/planFiles';
import { PlanCategoryField } from '../home/vessels/plans/PlanCategoryField';
import type { Fields, LibraryVessel, Location } from './library';

const EquipmentPicker = lazy(() => import('./EquipmentPicker').then(module => ({ default: module.EquipmentPicker })));

export type Action = 'add' | 'edit' | 'assign' | 'delete';
export type Change = { fields: Fields } | { element: PlanElement; assigned: boolean } | { remove: true };
const titles = { add: 'Ajouter un document', edit: 'Modifier le document', assign: 'Affecter à un équipement', delete: 'Supprimer le document' };

export function DocumentDialog({ action, location, fleet, client, onClose, onSave }: {
  action: Action; location: Location; fleet: LibraryVessel[]; client: SupabaseClient | null;
  onClose(): void; onSave(change: Change): Promise<void>;
}) {
  const { vessel, plan } = location;
  const [target, setTarget] = useState(vessel.id);
  const [category, setCategory] = useState(location.category ?? plan?.category ?? '');
  const [title, setTitle] = useState(plan?.title ?? '');
  const [file, setFile] = useState<File>();
  const [element, setElement] = useState<PlanElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const links = vessel.assignments.filter(link => link.plan_key === plan?.plan_key);
  const duplicate = element && links.some(link => elementId(link) === elementId(element));
  const options = fleet.flatMap(ship => ship.plans.map(item => item.category));
  const deleting = action === 'delete';
  const assigning = action === 'assign';
  const tooLarge = file && file.size > TECHNICAL_DOCUMENT_MAX_BYTES;
  const canSubmit = deleting || (assigning ? element && !duplicate : !tooLarge && title.trim() && category.trim() && (plan || file));

  async function submit(change: Change) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave(change);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Enregistrement impossible. Réessayez.');
      setBusy(false);
    }
  }

  return <AppDialog title={titles[action]} isBusy={busy} onClose={onClose} size={deleting ? 'sm' : 'md'}
    icon={deleting ? <Trash2 /> : assigning ? <Link2 /> : <FileText />}
    onSubmit={event => {
      event.preventDefault();
      if (!canSubmit) return;
      if (assigning && element) void submit({ element, assigned: true });
      else if (deleting) void submit({ remove: true });
      else void submit({ fields: { target, title: title.trim(), category: category.trim(), file } });
    }}
    footer={<div className="app-dialog__actions">
      <button type="button" className="is-secondary" disabled={busy} onClick={onClose}>Annuler</button>
      <button type="submit" className={deleting ? 'is-danger' : 'is-primary'} disabled={busy || !canSubmit}>
        {busy ? 'Enregistrement…' : deleting ? 'Supprimer' : assigning ? 'Affecter' : 'Enregistrer'}
      </button>
    </div>}>
    <div className="td-form">
      {(assigning || deleting) && <div><small>{vessel.name} / {plan?.category}</small><strong>{plan?.title}</strong></div>}
      {deleting ? <p>Le document et ses liens avec les équipements seront retirés du catalogue QHSE et de SeaPilot - beta. Le fichier d’origine sera conservé.</p>
        : assigning ? <>
          {links.length > 0 && <div className="td-links"><strong>Équipements associés</strong>
            {links.map(link => <div key={elementId(link)}>
              <span>{link.element_name}</span>
              <button type="button" disabled={busy} className="sp-button sp-button--secondary"
                aria-label={'Désaffecter ' + link.element_name} onClick={() => void submit({ element: link, assigned: false })}>
                <Unlink size={16} aria-hidden />Désaffecter
              </button>
            </div>)}
          </div>}
          <Suspense fallback={<p role="status">Chargement des équipements…</p>}>
            <EquipmentPicker vesselId={vessel.id} vesselName={vessel.name} client={client} previewMode={!client} disabled={busy} onSelect={setElement} />
          </Suspense>
          {duplicate && <p role="status">Cet équipement est déjà associé.</p>}
        </> : <>
          <label>Navire<select disabled={busy} value={target} onChange={event => setTarget(Number(event.target.value))}>
            {fleet.filter(ship => ship.can_manage).map(ship => <option key={ship.id} value={ship.id}>{ship.name}</option>)}
          </select></label>
          {plan && target !== vessel.id && <p className="td-warning">Le déplacement retire les liens avec les équipements de {vessel.name}.</p>}
          <PlanCategoryField label="Catégorie" initial={location.category ?? plan?.category ?? ''}
            categories={options} busy={busy} onChange={setCategory} />
          <label>Nom du document<input required maxLength={512} disabled={busy} value={title}
            placeholder="Nom du fichier par défaut" onChange={event => setTitle(event.target.value)} /></label>
          <label>{plan ? 'Remplacer le fichier (facultatif)' : 'Fichier'}
            <input type="file" accept={FLEET_CAPACITY_PLAN_ACCEPT} required={!plan} disabled={busy} onChange={event => {
              const next = event.target.files?.[0];
              if (next && !plan && (!title.trim() || (file && title === defaultPlanName(file.name)))) setTitle(defaultPlanName(next.name));
              setError('');
              setFile(next);
            }} />
          </label>
          <small>PDF, JPEG, PNG ou WebP · {TECHNICAL_DOCUMENT_MAX_MB} Mo maximum par fichier</small>
          {tooLarge && <p role="alert">Ce fichier dépasse {TECHNICAL_DOCUMENT_MAX_MB} Mo. Sélectionnez un fichier plus petit.</p>}
          {client && <small>Dépôt dans Google Drive · SeaPilot / Plan et documentation technique. Au-delà de 25 Mo, utilisez le lanceur Windows 2.10.</small>}
          {plan && <small>Fichier actuel · {plan.file_name}</small>}
          {plan && file && <p>Le nouveau fichier sera utilisé dans les deux modules. L’original sera conservé.</p>}
        </>}
      {error && <p role="alert">{error}</p>}
    </div>
  </AppDialog>;
}
