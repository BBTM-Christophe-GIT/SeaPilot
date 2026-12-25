import type { SupabaseClient } from '@supabase/supabase-js';
import type { ShipPlacement } from '../workPermits/vesselPlans';
import type { CabinetRow } from './lsaCabinets';
import { demoFleetVessels } from '../lifting/liftingPreview';
import { todayLocal } from '../lifting/liftingModel';
import { LSA_DEFAULT_DESIGNATIONS, blankLsaDraft, lsaTypeKey, numberedLsaTitle, type LsaCatalog, type LsaItem } from './lsaModel';

// Synthetic inventory only: production records and files are never bundled in previews.
export function createLsaPreviewClient(showcase = false): SupabaseClient {
  const cabinets: CabinetRow[] = [];
  const vessels = demoFleetVessels.filter((vessel) => !vessel.name.startsWith('YARD'));
  const stamp = () => new Date().toISOString();
  const dateAt = (days: number) => {
    const date = new Date(`${todayLocal()}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const catalog: LsaCatalog = {
    types: LSA_DEFAULT_DESIGNATIONS.map((group, index) => ({ id: index + 1, name: group.name, legacy_key: group.legacy_key, active: true, updated_at: stamp() })),
    designations: LSA_DEFAULT_DESIGNATIONS.flatMap((group, index) => group.designations.map((name, offset) => ({ id: index * 10 + offset + 1, name, equipment_type_id: index + 1, active: true, updated_at: stamp() }))),
  };
  const items: LsaItem[] = vessels.flatMap((vessel, index) => [2, 13, 24, 31].map((id, offset) => {
    const designation = catalog.designations.find((entry) => entry.id === id)!;
    const type = catalog.types.find((entry) => entry.id === designation.equipment_type_id)!;
    return {
      plan_positions: {} as Record<string, ShipPlacement>,
      ...blankLsaDraft(), id: 90000 + index * 10 + offset, company_id: 1, vessel_id: vessel.id, vessel_name: vessel.name,
      category_key: lsaTypeKey(type.id), category_label: type.name, title: numberedLsaTitle(designation.name, 1),
      document_title: numberedLsaTitle(designation.name, 1), designation_id: id, item_number: 1, original_designation: null,
      issued_on: null, planned_on: null, provider_name: null, visit_location: null, renewal_notes: null,
      expires_on: offset === 0 ? dateAt(15) : offset === 1 ? dateAt(31) : offset === 2 ? dateAt(-1) : null, status: 'valid', workflow_status: 'not_started',
      file_name: null, storage_bucket: null, storage_path: null, file_url: null, source_label: 'Démonstration', updated_at: stamp(),
    };
  }));
  if (showcase) {
    for (const row of items.filter(item => item.designation_id === 2)) {
      function add(title: string, model = '', notes = '', designation: number | null = null, number = 1) {
        const label = numberedLsaTitle(title, number);
        items.push({ ...row, id: 95000 + items.length, plan_positions: {}, designation_id: designation,
          title: label, document_title: label, item_number: number, model, notes,
          category_label: designation || title === 'Radeau de survie' ? 'Survie' : 'Incendie',
          category_key: designation || title === 'Radeau de survie' ? lsaTypeKey(3) : 'incendie' });
      }
      if (row.vessel_name === 'LE ROZEL') {
        add('Extincteurs', '', 'Ensemble de l’extinction portatif');
        add('Radeau de survie', '', '', null, 1);
        add('Radeau de survie', '', '', null, 2);
      }
      if (row.vessel_name === 'LANDEMER') {
        add('Feu à retournement', '', '', 22);
        const units = [['CO₂ 2 kg','passerelle'], ['Poudre 6 kg','passerelle'], ['CO₂ 2 kg','cuisine'],
          ['Mousse 6 l','cabine avant'], ['CO₂ 5 kg','machine'], ['Poudre 9 kg','machine']];
        units.forEach(([model, room], i) => add('Extincteurs', model, 'Extincteur ' + room, null, i+1));
      }
    }
  }
  const counters = new Map(items.map((item) => [`${item.vessel_id}:${item.designation_id}`, item.item_number!]));
  return {
    from: (table: string) => {
      const source = table === 'lsa_items' ? items : table === 'lsa_plan_cabinets' ? cabinets :
        table === 'lsa_equipment_types' ? catalog.types : table === 'lsa_designations' ? catalog.designations : [];
      let selected = [...source] as unknown as Record<string, unknown>[];
      const chain = {
        select: () => chain,
        eq: (key: string, value: unknown) => { selected = selected.filter((row) => row[key] === value); return chain; },
        in: (key: string, values: unknown[]) => { selected = selected.filter((row) => values.includes(row[key])); return chain; },
        is: (key: string, value: unknown) => { selected = selected.filter((row) => value === null ? row[key] == null : row[key] === value); return chain; },
        lte: (key: string, value: string) => { selected = selected.filter((row) => row[key] != null && String(row[key]) <= value); return chain; },
        order: () => chain,
        range: (from: number, to: number) => { selected = selected.slice(from, to + 1); return chain; },
        then: (resolve: (value: unknown) => void) => Promise.resolve({ data: structuredClone(selected), error: null }).then(resolve),
      };
      return chain;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === 'lsa_available_vessels') return { data: vessels, error: null };
      if (name === 'lsa_can_add_item') return { data: vessels.some((vessel) => vessel.id === args.p_vessel_id), error: null };
      if (name === 'lsa_next_item_number') return { data: (counters.get(`${args.p_vessel_id}:${args.p_designation_id}`) || 0) + 1, error: null };
      if (name === 'save_lsa_cabinet_position') {
        const index = cabinets.findIndex(row => row.vessel_id === args.p_vessel_id && row.cabinet === args.p_cabinet);
        if ((cabinets[index]?.updated_at ?? null) !== args.p_expected_updated_at) {
          return { error: { message: 'Coffret modifié. Rechargez le registre.' } };
        }
        const row = { vessel_id: args.p_vessel_id, cabinet: args.p_cabinet, placement: args.p_position, updated_at: stamp() } as CabinetRow;
        cabinets[index < 0 ? cabinets.length : index] = row;
        return { data: row, error: null };
      }
      if (name === 'save_lsa_plan_position') {
        const row = items.find(item => item.id === args.p_id && item.vessel_id === args.p_vessel_id);
        if (!row || row.updated_at !== args.p_expected_updated_at) return { error: { message: 'Fiche modifiée. Rechargez le registre.' } };
        const positions = { ...row.plan_positions };
        if (args.p_position) positions[String(args.p_slot)] = args.p_position as ShipPlacement;
        else delete positions[String(args.p_slot)];
        row.plan_positions = positions;
        row.updated_at = stamp();
        return { data: { plan_positions: positions, updated_at: row.updated_at }, error: null };
      }
      if (name === 'update_lsa_item_expiry' || name === 'delete_lsa_item') {
        const index = items.findIndex((item) => item.id === args.p_id);
        const item = items[index];
        if (!item || item.updated_at !== args.p_expected_updated_at) return { data: null, error: { message: 'Fiche modifiée ou inaccessible. Rechargez le registre avant de réessayer.' } };
        if (name === 'delete_lsa_item') items.splice(index, 1);
        else {
          if (!args.p_expires_on) return { data: null, error: { message: 'Renseignez une date d’échéance.' } };
          item.expires_on = String(args.p_expires_on);
          item.updated_at = stamp();
        }
        return { data: item.id, error: null };
      }
      if (name === 'save_lsa_catalog_entry') {
        const entry = args.p_entry as Record<string, unknown>;
        const collection = args.p_kind === 'type' ? catalog.types : catalog.designations;
        const existing = collection.find((row) => row.id === entry.id);
        if (existing) {
          Object.assign(existing, entry, { updated_at: stamp() });
          if (args.p_kind === 'designation') items.filter((item) => item.designation_id === existing.id).forEach((item) => {
            item.title = item.document_title = numberedLsaTitle(existing.name, item.item_number!);
          });
        } else collection.push({ ...entry, id: Math.max(0, ...collection.map((row) => row.id)) + 1, updated_at: stamp() } as never);
        return { data: null, error: null };
      }
      if (name !== 'save_lsa_item') return { data: null, error: { message: 'Action indisponible en démonstration.' } };
      const vessel = vessels.find((row) => row.id === args.p_vessel_id)!;
      const draft = args.p_item as Record<string, unknown>;
      const existing = items.find((item) => item.id === args.p_id);
      const designation = catalog.designations.find((entry) => entry.id === draft.designation_id)!;
      const type = catalog.types.find((entry) => entry.id === designation?.equipment_type_id);
      const key = `${vessel.id}:${draft.designation_id}`;
      const number = existing?.designation_id === draft.designation_id ? existing?.item_number : (counters.get(key) || 0) + 1;
      const title = existing?.designation_id === draft.designation_id ? existing?.document_title : numberedLsaTitle(designation.name, number!);
      if (number) counters.set(key, Math.max(counters.get(key) || 0, number));
      const changes = { ...draft, item_number: number, title, document_title: title, category_key: type ? lsaTypeKey(type.id) : existing?.category_key, category_label: type?.name || existing?.category_label, updated_at: stamp() };
      if (existing) Object.assign(existing, changes);
      else items.push({ ...items[0], ...changes, plan_positions: {}, id: Math.max(...items.map((item) => item.id)) + 1, vessel_id: vessel.id, vessel_name: vessel.name } as LsaItem);
      return { data: null, error: null };
    },
  } as unknown as SupabaseClient;
}
