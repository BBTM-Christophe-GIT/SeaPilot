import { createContext, useContext } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { symbols, type Marker, type SymbolKind } from './towingPlanModel';
import type { MaterialSymbol } from './towingSymbols';

export type SymbolDesigns = Partial<Record<MaterialSymbol, { label?: string; image?: string }>>;
export type SymbolCatalog = { revision: number; designs: SymbolDesigns };
export const SymbolDesignContext = createContext<SymbolDesigns>({});
export const useSymbolDesigns = () => useContext(SymbolDesignContext);

export function symbolLabel(kind: SymbolKind, designs: SymbolDesigns) {
  return (kind !== 'winch' && designs[kind]?.label?.trim()) || symbols[kind];
}

export function markerLabel(row: Marker, designs: SymbolDesigns) {
  const { symbol, name } = row;
  const label = symbolLabel(symbol, designs);
  if (name === symbols[symbol] || (symbol === 'wire' && name === 'Câble')) return label;
  if (symbol === 'shackle' && ['Manille bâbord', 'Manille tribord', 'Manille de sortie', 'Manille de jonction', 'Manille lyre'].includes(name)
    && label !== symbols.shackle) return label + name.slice(symbols.shackle.length);
  return name;
}

// A plan stores just the revision, never a copy of the company's image data.
export async function fetchSymbolCatalog(client: SupabaseClient, companyId: number, revision?: number): Promise<SymbolCatalog> {
  const query = client.from('towing_symbol_catalogs').select('revision,designs').eq('company_id', companyId);
  const { data, error } = await (revision ? query.eq('revision', revision) : query.order('revision', { ascending: false })).limit(1);
  if (error || (revision && data?.[0]?.revision !== revision)) throw new Error('Impossible de charger les symboles du plan.');
  return data?.[0] ?? { revision: 0, designs: {} };
}

export async function saveSymbolCatalog(client: SupabaseClient, companyId: number, previous: number, draft: SymbolDesigns): Promise<SymbolCatalog> {
  const designs: SymbolDesigns = {};
  for (const kind of Object.keys(draft) as MaterialSymbol[]) {
    const label = draft[kind]?.label?.trim();
    const image = draft[kind]?.image;
    if (image || label) designs[kind] = { ...(label && { label }), ...(image && { image }) };
  }
  const revision = previous + 1;
  const { error } = await client.from('towing_symbol_catalogs').insert({ company_id: companyId, revision, designs });
  if (error?.code === '23505') throw new Error('Les symboles ont changé sur un autre poste. Rechargez la page avant de réessayer.');
  if (error) throw new Error('Enregistrement impossible. Vérifiez les noms, les images et vos droits.');
  return { revision, designs };
}
