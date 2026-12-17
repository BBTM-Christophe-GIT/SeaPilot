import type { SupabaseClient } from '@supabase/supabase-js';
import { Plus, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AppDialog } from '../../components/AppDialog';
import type { FleetVessel } from './fleetQueries';
import { saveVesselGearForm, type VesselGearEntry, type VesselGearFiles, type VesselGearForm } from './vesselGear';

const titles = { gear: 'Apparaux de levage', lsa: 'LSA', drawings: 'Dessins du navire' };
export type GearPanel = keyof typeof titles;

function Attachment({ title, path, value, pdf, onChange }: {
  title: string; path?: string; value?: File | null; pdf?: boolean; onChange: (value: File | null | undefined) => void;
}) {
  const hint = useId();
  const action = value === undefined ? 'Retirer' : 'Annuler la modification';
  return <div className="vessel-gear-attachment">
    <label>{title}<input type="file" accept={pdf ? 'application/pdf,.pdf' : 'image/png,image/jpeg,.png,.jpg,.jpeg'}
      aria-describedby={hint} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) onChange(file);
      }} /></label>
    <small id={hint}>{pdf ? 'PDF · 10 Mo maximum' : 'PNG ou JPEG · 5 Mo maximum'}</small>
    {(path || value) && <div className="vessel-gear-heading">
      <span>{value?.name ?? (value === null ? 'Retrait à l’enregistrement' : 'Fichier enregistré')}</span>
      <button type="button" className="sp-button sp-button--secondary" aria-label={`${action} · ${title}`}
        onClick={() => onChange(value === undefined ? null : undefined)}>
        {action}
      </button>
    </div>}
  </div>;
}

function GearFields({ entry, name, onChange, onRemove, children }: {
  entry: VesselGearEntry; name: string; onChange: (entry: VesselGearEntry) => void; onRemove: () => void;
  children: ReactNode;
}) {
  return <fieldset className="vessel-gear-row">
    <legend>{name}</legend>
    {entry.kind !== 'capstan' && <>
      <label>Marque<input maxLength={250} value={entry.brand} onChange={e => onChange({ ...entry, brand: e.currentTarget.value })} /></label>
      <label>{entry.kind === 'winch' ? 'Type' : 'Modèle'}<input maxLength={250} value={entry.model}
        onChange={e => onChange({ ...entry, model: e.currentTarget.value })} /></label>
    </>}
    <label>CMU (t)<input type="number" step="any" min="0.001" inputMode="decimal" placeholder="Non renseignée"
      value={entry.swlTonnes ?? ''} onChange={e => onChange({ ...entry, swlTonnes: e.currentTarget.value ? e.currentTarget.valueAsNumber : null })} /></label>
    <button type="button" aria-label={`Retirer · ${name}`} className="sp-button sp-button--secondary" onClick={onRemove}>
      <Trash2 aria-hidden="true" size={16} />Retirer
    </button>
    <div className="vessel-gear-documents">{children}</div>
  </fieldset>;
}

export function VesselGearEditor({ client, vessel, panel, initial, onSaved, onClose }: {
  client: SupabaseClient; vessel: Pick<FleetVessel, 'id' | 'name'>; panel: GearPanel; initial: VesselGearForm;
  onSaved: (form: VesselGearForm) => void; onClose: () => void;
}) {
  const [form, setForm] = useState(initial);
  const [files, setFiles] = useState<VesselGearFiles>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function add(kind: VesselGearEntry['kind']) {
    const row = { id: crypto.randomUUID(), kind, brand: '', model: '', swlTonnes: null };
    setForm({ ...form, entries: [...form.entries, row] });
  }
  function manual(id: string, name: string, path?: string) {
    return <Attachment title={`Manuel · ${name}`} pdf path={path} value={files.manuals?.[id]} onChange={value => {
      const manuals = { ...files.manuals };
      if (value === undefined) delete manuals[id];
      else manuals[id] = value;
      setFiles({ ...files, manuals });
    }} />;
  }
  function fields(entry: VesselGearEntry, name: string) {
    return <GearFields key={entry.id} entry={entry} name={name}
      onChange={next => setForm({ ...form, entries: form.entries.map(current => current.id === entry.id ? next : current) })}
      onRemove={() => {
        const manuals = { ...files.manuals };
        delete manuals[entry.id];
        setFiles({ ...files, manuals, loadChart: entry.kind === 'crane' ? undefined : files.loadChart });
        setForm({ ...form, entries: form.entries.filter(current => current.id !== entry.id) });
      }}>
      {manual(entry.id, name, entry.manualPath)}
      {entry.kind === 'crane' && <Attachment title="Load Chart de la grue" pdf value={files.loadChart}
        path={initial.entries.some(row => row.id === entry.id) ? form.loadChartPath : undefined}
        onChange={loadChart => setFiles({ ...files, loadChart })} />}
    </GearFields>;
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const currentCrane = form.entries.find(entry => entry.kind === 'crane');
      const originalCrane = initial.entries.find(entry => entry.kind === 'crane');
      const updated = {
        ...form, davit: form.davit.trim(),
        entries: form.entries.map(entry => files.manuals?.[entry.id] === null ? { ...entry, manualPath: undefined } : entry),
        davitManualPath: files.manuals?.davit === null ? undefined : form.davitManualPath,
        profilePath: files.profile === null ? undefined : form.profilePath,
        planPath: files.plan === null ? undefined : form.planPath,
        loadChartPath: files.loadChart === null || currentCrane?.id !== originalCrane?.id ? undefined : form.loadChartPath,
      };
      onSaved(await saveVesselGearForm(client, vessel.id, updated, files));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Échec de l’enregistrement. Vérifiez la fiche du navire.');
      setBusy(false);
    }
  }

  const winches = form.entries.filter(row => row.kind === 'winch');
  const capstan = form.entries.find(row => row.kind === 'capstan');
  const crane = form.entries.find(row => row.kind === 'crane');
  // The host can itself be the vessel dialog in the navigator. Keep its focus
  // trap and Escape handler separate from this editor.
  return createPortal(<div role="presentation" onKeyDown={event => event.stopPropagation()}>
    <AppDialog title={titles[panel]} eyebrow={vessel.name} size={panel === 'gear' ? 'lg' : 'md'}
      isBusy={busy} onClose={onClose} onSubmit={event => { event.preventDefault(); void save(); }}
      footer={<>
        <button type="button" disabled={busy} className="sp-button sp-button--secondary" onClick={onClose}>Annuler</button>
        <button type="submit" disabled={busy} className="sp-button sp-button--primary">{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
      </>}>
      <fieldset className="vessel-gear-form" disabled={busy}>
        {panel === 'gear' && <>
          <div className="vessel-gear-actions">
            <button type="button" className="sp-button sp-button--secondary" onClick={() => add('winch')}><Plus aria-hidden="true" size={15} />Ajouter un treuil</button>
            {!capstan && <button type="button" className="sp-button sp-button--secondary" onClick={() => add('capstan')}><Plus aria-hidden="true" size={15} />Ajouter un cabestan</button>}
            {!crane && <button type="button" className="sp-button sp-button--secondary" onClick={() => add('crane')}><Plus aria-hidden="true" size={15} />Ajouter une grue</button>}
          </div>
          {winches.map((entry, index) => fields(entry, `Treuil ${index + 1}`))}
          {capstan && fields(capstan, 'Cabestan')}
          {crane && fields(crane, 'Grue')}
        </>}
        {panel === 'lsa' && <>
          <label>Bossoir<textarea rows={4} maxLength={1000} value={form.davit}
            onChange={event => setForm({ ...form, davit: event.currentTarget.value })} /></label>
          {manual('davit', 'Bossoir', form.davitManualPath)}
        </>}
        {panel === 'drawings' && <>
          <Attachment title="Vue de profil" path={form.profilePath} value={files.profile}
            onChange={profile => setFiles({ ...files, profile })} />
          <Attachment title="Vue en plan" path={form.planPath} value={files.plan}
            onChange={plan => setFiles({ ...files, plan })} />
        </>}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
    </AppDialog>
  </div>, document.body);
}
