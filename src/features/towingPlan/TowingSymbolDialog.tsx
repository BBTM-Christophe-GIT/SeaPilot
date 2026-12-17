import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppDialog } from '../../components/AppDialog';
import type { TowingPlanInventory } from './towingPlanQueries';
import { SymbolSample } from './TowingSymbolSample';
import { TowingSymbolEditor } from './TowingSymbolEditor';
import { saveSymbolCatalog, symbolLabel, type SymbolCatalog, type SymbolDesigns } from './towingSymbolCatalog';
import { materialSymbols, registerCategories, saveSymbols, symbolChoice, type SymbolMap } from './towingSymbols';

interface Props {
  client: SupabaseClient;
  inventory: TowingPlanInventory;
  settings: SymbolMap;
  catalog: SymbolCatalog;
  onCatalog: (catalog: SymbolCatalog) => void;
  onClose: () => void;
  onSave: (settings: SymbolMap) => void;
}

export function TowingSymbolDialog({ client, inventory, settings, catalog, onCatalog, onClose, onSave }: Props) {
  const [changes, setChanges] = useState<SymbolMap>({});
  const [draft, setDraft] = useState<SymbolDesigns>();
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const locked = saving || reading;
  const merged = { ...settings, ...changes };
  function back() {
    if (locked) return;
    setError('');
    if (draft) setDraft(undefined);
    else onClose();
  }
  async function save() {
    if (locked) return;
    setSaving(true);
    setError('');
    try {
      if (draft) {
        const updated = await saveSymbolCatalog(client, inventory.vessel.company_id, catalog.revision, draft);
        onCatalog(updated);
        setDraft(undefined);
        if (!Object.keys(changes).length) onClose();
        return;
      }
      await saveSymbols(client, inventory.vessel.company_id, changes);
      onSave(merged);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Échec de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  }
  return <AppDialog key={draft ? 'designs' : 'categories'} title={draft ? 'Noms et images des symboles' : 'Symboles des registres'} size="lg" onClose={back}
    description={draft ? 'Les modifications s’appliquent au plan ouvert et aux nouveaux plans de la société. Les versions enregistrées gardent leurs symboles.'
      : 'Associez un symbole à chaque catégorie. Le choix sera repris lors des prochaines sélections de matériel.'}
    onSubmit={event => { event.preventDefault(); void save(); }}
    footer={<div className="app-dialog__actions">
      <button type="button" className="is-secondary" disabled={locked} onClick={back}>Annuler</button>
      <button type="submit" className="is-primary" disabled={locked || draft === catalog.designs}>
        {saving ? 'Enregistrement…' : draft ? 'Enregistrer les noms et images' : 'Enregistrer les symboles'}
      </button>
    </div>}>
    {error && <p role="alert" className="form-error">{error}</p>}
    {draft ? <TowingSymbolEditor designs={draft} onChange={setDraft} onReading={setReading} disabled={saving}/> : <div className="tp-fields">
      <div><button type="button" className="sp-button sp-button--secondary" disabled={locked} onClick={() => {
        setError('');
        setDraft(catalog.designs);
      }}>Modifier les noms et les images</button></div>
      {registerCategories(inventory).map(group => <section key={group.title}>
        <h3>{group.title}</h3>
        {group.rows.map(({ key, label }) => {
          const value = symbolChoice(key, merged);
          return <label className="tp-symbol-row" key={key}>
            <span>{label}</span>
            {value === 'default' ? <span/> : <SymbolSample symbol={value} designs={catalog.designs}/>}
            <select value={value} disabled={saving} onChange={event => setChanges({ ...changes, [key]: event.target.value as SymbolMap[string] })}>
              <option value="default">Conserver le symbole du repère</option>
              {materialSymbols.map(s => <option value={s} key={s}>{symbolLabel(s, catalog.designs)}</option>)}
            </select>
          </label>;
        })}
      </section>)}
    </div>}
  </AppDialog>;
}
