import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppDialog } from '../../components/AppDialog';
import type { TowingPlanInventory } from './towingPlanQueries';
import { symbols, type SymbolKind } from './towingPlanModel';
import { bowCurves, bowStart } from './towingShackle';
import { materialSymbols, registerCategories, saveSymbols, symbolChoice, type SymbolMap } from './towingSymbols';

// The key follows the strokes used on the A3 sheet, including the shape of the braid.
const glyphs = {
  line: <><path d="M1 10H51" strokeWidth="5"/><path d="M1 10H51" stroke="white" strokeDasharray="4 3"/></>,
  dyneema: <><path d="M1 10H51" strokeWidth="8"/><path d="M8 6l4 4-4 4m8-8 4 4-4 4m8-8 4 4-4 4m8-8 4 4-4 4m8-8 4 4-4 4" stroke="white"/></>,
  chain: <>{[2, 20, 38].map(x => <rect key={x} x={x} y="6" width="12" height="8" rx="4"/>)}<path d="M10 10H24M28 10H42"/></>,
  wire: <path d="M1 10H22M30 10H51M19 17l8-14M25 17l8-14"/>,
  hook: <><path d="M31 4C13 -4 10 20 25 17Q30 16 34 10H38"/><circle cx="41" cy="10" r="3"/><path d="M30 5L35 11" stroke="var(--sp-primary)"/></>,
  plate: <><path d="M13 1L41 10 13 19Z" fill="var(--sp-primary-soft)"/><circle cx="17" cy="6" r="1.5"/><circle cx="17" cy="14" r="1.5"/><circle cx="32" cy="10" r="1.5"/></>,
  bridle: <><ellipse cx="9" cy="4" rx="5" ry="2.5"/><ellipse cx="9" cy="16" rx="5" ry="2.5"/><path d="M14 4L34 8M14 16L34 12" strokeDasharray="4 2"/><path d="M34 4L45 10 34 16Z"/></>,
  shackle: <g transform="translate(36 10) scale(-2.6 2.6)">
    <path d={'M' + bowStart.join(' ') + bowCurves.map(c => 'C' + c.join(' ')).join('')} strokeWidth=".94"/>
    <path d="M0 -2.58V2.58" stroke="var(--sp-text)" strokeWidth=".66"/>
    <path d="M-.57 -1.84H.57M-.57 1.84H.57" strokeWidth="1.06" strokeLinecap="round"/>
    <circle cx="0" cy="-2.99" r=".55" strokeWidth=".46"/>
  </g>,
  winch: <><circle cx="26" cy="10" r="7"/><circle cx="26" cy="10" r="3"/><path d="M5 10H19"/></>,
};

export function SymbolSample({ symbol }: { symbol: SymbolKind }) {
  return <svg viewBox="0 0 52 20" width="52" height="20" className={'tp-symbol tp-symbol-' + symbol}
    aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">{glyphs[symbol]}</svg>;
}

interface Props {
  client: SupabaseClient;
  inventory: TowingPlanInventory;
  settings: SymbolMap;
  onClose: () => void;
  onSave: (settings: SymbolMap) => void;
}

export function TowingSymbolDialog({ client, inventory, settings, onClose, onSave }: Props) {
  const [changes, setChanges] = useState<SymbolMap>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const merged = { ...settings, ...changes };
  async function save() {
    setSaving(true);
    try {
      await saveSymbols(client, inventory.vessel.company_id, changes);
      onSave(merged);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Échec de l’enregistrement.');
      setSaving(false);
    }
  }
  return <AppDialog title="Symboles des registres" size="lg" onClose={() => { if (!saving) onClose(); }}
    description="Ces correspondances s’appliquent aux prochaines sélections de matériel pour tous les administrateurs de la société. Les plans déjà composés conservent leurs symboles."
    onSubmit={event => { event.preventDefault(); void save(); }}
    footer={<div className="app-dialog__actions">
      <button type="button" className="is-secondary" disabled={saving} onClick={onClose}>Annuler</button>
      <button type="submit" className="is-primary" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer les symboles'}</button>
    </div>}>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="tp-fields">
      {registerCategories(inventory).map(group => <section key={group.title}>
        <h3>{group.title}</h3>
        {group.rows.map(({ key, label }) => {
          const value = symbolChoice(key, merged);
          return <label className="tp-symbol-row" key={key}>
            <span>{label}</span>
            {value === 'default' ? <span/> : <SymbolSample symbol={value}/>}
            <select value={value} disabled={saving} onChange={event => setChanges({ ...changes, [key]: event.target.value as SymbolMap[string] })}>
              <option value="default">Conserver le symbole du repère</option>
              {materialSymbols.map(s => <option value={s} key={s}>{symbols[s]}</option>)}
            </select>
          </label>;
        })}
      </section>)}
    </div>
  </AppDialog>;
}
