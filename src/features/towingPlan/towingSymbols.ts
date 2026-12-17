import type { SupabaseClient } from '@supabase/supabase-js';
import { inspectionCategories, liftingCategoryCode, TOWING_TYPES } from '../lifting/liftingControls';
import { symbols, type SymbolKind } from './towingPlanModel';
import type { TowingPlanInventory, TowingPlanItem } from './towingPlanQueries';

export type MaterialSymbol = Exclude<SymbolKind, 'winch'>;
export type SymbolMap = Record<string, MaterialSymbol | 'default'>;
export const materialSymbols = (Object.keys(symbols) as SymbolKind[]).filter(s => s !== 'winch');

const defaults: Partial<SymbolMap> = {
  'lifting:SH': 'shackle', 'lifting:CH': 'chain', 'lifting:WI': 'wire', 'lifting:HK': 'hook',
  'lifting:RO': 'line', 'lifting:SL': 'line',
  'towing:chain_bridle': 'bridle', 'towing:textile_bridle': 'bridle', 'towing:textile_line': 'line',
  'towing:towing_wire': 'wire', 'towing:winch_wire': 'wire',
};

export function registerCategories(inventory: TowingPlanInventory) {
  return [
    { title: 'Accessoires de levage', rows: (inventory.categories ?? inspectionCategories()).map(c =>
      ({ key: 'lifting:' + c.accessory_code, label: c.name_fr })) },
    { title: 'Remorques', rows: TOWING_TYPES.map(c => ({ key: 'towing:' + c.key, label: c.fr })) },
  ];
}

export function symbolChoice(key: string, settings: SymbolMap) {
  return settings[key] ?? defaults[key] ?? 'default';
}

export function itemSymbol(item: TowingPlanItem, settings: SymbolMap) {
  const key = item.kind === 'lifting' ? liftingCategoryCode(item) : item.towing_type;
  return key ? symbolChoice(item.kind + ':' + key, settings) : 'default';
}

export async function fetchSymbols(client: SupabaseClient, companyId: number): Promise<SymbolMap> {
  const { data, error } = await client.from('towing_category_symbols').select('category,symbol').eq('company_id', companyId);
  if (error) throw new Error('Impossible de charger les symboles de la société.');
  return Object.fromEntries((data ?? []).map(row => [row.category, row.symbol]));
}

export async function saveSymbols(client: SupabaseClient, companyId: number, patch: SymbolMap) {
  const rows = Object.entries(patch).map(([category, symbol]) => ({ company_id: companyId, category, symbol }));
  if (!rows.length) return;
  const { data, error } = await client.from('towing_category_symbols')
    .upsert(rows, { onConflict: 'company_id,category' }).select('category');
  if (error || data?.length !== rows.length) throw new Error('Impossible de sauvegarder les réglages de la société. Réessayez.');
}
