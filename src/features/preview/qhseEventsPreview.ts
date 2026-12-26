import { compareFleetAssets, fleetLength, fleetCatalogName } from '../fleet/fleetDisplay';
import { planningDateFromTimestamp } from '../planning/planningDates';
import type { PermitLocation } from '../workPermits/workPermitQueries';

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string } | null };
const success = (data: unknown): Result => ({ data: structuredClone(data), error: null });
const failure = (message: string): Result => ({ data: null, error: { message } });
const actor = 'preview-user';
const pointDefaults = { plan_key: null, point_x: null, point_y: null, point_height: null };
const unsigned = { status: 'draft', captain_signed_at: null, captain_signer_name: null };
const scope = ['title', 'permit_type', 'zone', 'plan_key', 'starts_at', 'checklist_answers', 'exclusion_zones'];
const permitFields = [...scope, 'point_x', 'point_y', 'point_height', 'closing_answers'];
const eventFields = ['title', 'zone', 'kind', 'description', 'occurred_at', ...Object.keys(pointDefaults)];
const dateKey = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
  ? planningDateFromTimestamp(value) : '';
const revision = (previous: unknown) => new Date(Math.max(Date.now(), Date.parse(String(previous)) + 1)).toISOString();
const validText = (value: unknown, limit: number) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= limit;

// Same keys as private.qhse_plan_keys, without eagerly loading 3D assets in the app shell.
function planKeys(name: string) {
  switch (fleetCatalogName(name)) {
    case 'GOURY': return ['pont-principal', 'pont-superieur', 'sous-pont-principal', 'profil', '3d-wh', '3d-shelter', '3d-main', '3d-below'];
    case 'YARD LE HAVRE': case 'YARD DU HAVRE': return ['yard-3d', '3d-main'];
    case 'SUROIT': case 'LE ROZEL': return ['3d-top', '3d-bridge', '3d-main', '3d-below'];
    case 'LANDEMER': case 'ILE DE FRANCE': return ['3d-top', '3d-main', '3d-below'];
    case 'KROKDUR': case 'HIRONDELLE DE LA MANCHE': case 'HOLENN EUSA': case 'BBTM TENDER 1': return ['3d-main'];
    default: return [];
  }
}

/** Volatile demo records only. Uses the existing demo account, assignments and signature. */
export function createQhseEventsPreview(rows: (table: string) => Row[], certificateVessels: Row[]) {
  const permits: Row[] = [];
  const events: Row[] = [];
  const updates: Row[] = [];
  const files = new Map<string, Blob>();
  const storage = {
    upload: async (path: string, file: Blob) => {
      if (files.has(path) || !events.some(event => event.id === path.split('/')[0] && event.treatment_status !== 'closed')) {
        return failure('Téléversement impossible.');
      }
      files.set(path, file);
      return success({ path });
    },
    download: async (path: string) => files.has(path) ? { data: files.get(path), error: null } : failure('Fichier indisponible.'),
    remove: async (paths: string[]) => {
      for (const path of paths) if (!updates.some(item => item.storage_path === path)) files.delete(path);
      return success([]);
    },
  };
  const captain = () => rows('people').find(person => person.user_id === actor && person.active && person.function_label === 'Capitaine');

  function locations() {
    const person = captain();
    const today = dateKey(new Date().toISOString());
    const assigned = new Set(rows('planning_assignments').filter(a => person && a.crew_person_id === person.id
      && a.captain_person_id === person.id && a.confirmation_status === 'confirmed'
      && String(a.starts_on) <= today && today <= String(a.ends_on)).map(a => a.vessel_id));
    const assets = new Map<number, PermitLocation>();
    // The certificate catalogue includes LANDEMER and L'ILE DE FRANCE, absent from the demo vessel table.
    const tender: Row = { id: 14, name: 'BBTM TENDER 1', overall_length_m: '4.20 m' };
    for (const vessel of [...certificateVessels, tender, ...rows('vessels')]) {
      if (vessel.asset_kind && !['vessel', 'quay'].includes(String(vessel.asset_kind))) continue;
      const id = Number(vessel.id), name = String(vessel.name);
      const length = vessel.length_overall || vessel.overall_length_m || (vessel.acronym === 'IDF' ? 22 : fleetLength({ name }));
      assets.set(id, { id, name, asset_kind: vessel.asset_kind === 'quay' ? 'quay' : 'vessel',
        active: vessel.active !== false, acronym: String(vessel.acronym ?? ''),
        length_overall: length ? String(length) : null, can_sign: assigned.has(id) });
    }
    return [...assets.values()].sort(compareFleetAssets);
  }

  function rpc(name: string, args: Row): Result | null {
    if (name === 'list_work_permit_locations_with_lengths' || name === 'list_work_permit_locations') return success(locations());
    if (name === 'qhse_event_followup' || name === 'append_qhse_event_update') {
      const event = events.find(item => item.id === args.p_event_id);
      if (!event) return failure('Déclaration inaccessible.');
      if (name === 'append_qhse_event_update') {
        if (event.treatment_status === 'closed') return failure('Cette déclaration est déjà soldée.');
        const kind = String(args.p_kind);
        const path = String(args.p_storage_path);
        if (!['comment','action','proof','media','closed'].includes(kind)
          || (['comment','action'].includes(kind) && !validText(args.p_body, 5000))
          || (['proof','media'].includes(kind) && (!files.has(path) || path.split('/')[0] !== event.id))) {
          return failure('Suivi incorrect.');
        }
        updates.unshift({ id: crypto.randomUUID(), event_id: event.id, kind, created_at: new Date().toISOString(),
          author_name: rows('profiles').find(profile => profile.id === actor)?.display_name,
          body: args.p_body, file_name: args.p_file_name, storage_path: args.p_storage_path });
        if (kind === 'closed') event.treatment_status = 'closed';
        if (kind === 'comment') event.treatment_status = 'ongoing';
      }
      return success({ treatment_status: event.treatment_status, can_close: event.treatment_status !== 'closed',
        entries: updates.filter(item => item.event_id === event.id) });
    }
    const action = /^(sign|pause|resume|close|delete)_work_permit$/.exec(name)?.[1];
    if (!action) return null;
    const permit = permits.find(item => item.id === args.p_permit_id);
    if (!permit) return failure('Ce permis est inaccessible.');
    if (permit.updated_at !== args.p_expected_updated_at) return failure('Le permis a été modifié. Actualisez-le avant de continuer.');
    if (action === 'delete') {
      permits.splice(permits.indexOf(permit), 1);
      return success(null);
    }
    const now = new Date().toISOString();
    if (action === 'sign') {
      const signer = captain();
      if (!signer || !locations().some(site => site.id === permit.vessel_id && site.can_sign)) return failure('Seul le capitaine affecté peut signer ce permis.');
      if (permit.status !== 'draft' || !String(permit.zone).trim()) return failure('Seul un brouillon avec une zone de travaux peut être signé.');
      if (!rows('working_time_profile_signatures').some(s => s.person_id === signer.id && String(s.valid_from) <= now && !s.valid_to)) {
        return failure('Enregistrez une signature active dans votre dossier RH avant de valider un permis.');
      }
      Object.assign(permit, { status: 'open', captain_signed_at: now, captain_signer_name: `${signer.first_name} ${signer.last_name}` });
    } else if (Date.parse(String(permit.starts_at)) > Date.now()) {
      return failure('Cette action est disponible à partir de l’heure de début.');
    } else if (action === 'pause' && permit.status === 'open') {
      Object.assign(permit, { status: 'paused', paused_at: now });
    } else if ((action === 'resume' && permit.status === 'paused') || (action === 'close' && ['open', 'paused'].includes(String(permit.status)))) {
      if (typeof permit.paused_at === 'string') {
        permit.paused_seconds = Number(permit.paused_seconds) + (Date.now() - Date.parse(permit.paused_at)) / 1000;
        (permit.pause_history as Row[]).push({ started_at: permit.paused_at, started_by: actor, ended_at: now, ended_by: actor, ended_with: action });
        permit.paused_at = null;
      }
      Object.assign(permit, action === 'close' ? { status: 'closed', ends_at: now, closed_at: now } : { status: 'open' });
    } else return failure('Cette action est incompatible avec l’état du permis.');
    permit.updated_at = revision(permit.updated_at);
    return success(permit);
  }

  function from(table: string) {
    if (table !== 'qhse_work_permits' && table !== 'qhse_events') return null;
    const isPermit = table === 'qhse_work_permits';
    const records = isPermit ? permits : events;
    const filters = new Map<string, unknown>();
    const predicates: ((row: Row) => boolean)[] = [];
    const order: [string, number][] = [];
    let start = 0, end = Infinity, single = false;
    let insertion: Row | undefined, patch: Row | undefined;

    function run(): Result {
      const selected = records.filter(record => [...filters].every(([key, value]) => record[key] === value)
        && predicates.every(matches => matches(record)));
      if (!insertion && !patch) {
        selected.sort((a, b) => {
          for (const [key, direction] of order) {
            const difference = String(a[key]).localeCompare(String(b[key]));
            if (difference) return difference * direction;
          }
          return 0;
        });
        return success(single ? selected[start] ?? null : selected.slice(start, end));
      }
      if (patch && !isPermit) return failure('Les signalements de démonstration ne sont pas modifiables.');
      const previous = patch && selected[0];
      if (patch && (!previous || previous.status === 'closed' || !filters.has('id') || !filters.has('updated_at'))) return success(null);
      const values = patch || insertion!;
      const allowed = isPermit ? permitFields : eventFields;
      if (Object.keys(values).some(key => !allowed.includes(key) && !(insertion && key === 'vessel_id'))) return failure('Champ non modifiable.');
      const now = new Date().toISOString();
      const defaults = isPermit
        ? { ...unsigned, ends_at: null, closed_at: null, paused_at: null, paused_seconds: 0, pause_history: [],
          checklist_answers: {}, closing_answers: {}, exclusion_zones: [] }
        : { description: '', treatment_status: 'untreated' };
      const record: Row = { ...pointDefaults, ...defaults, zone: '', created_at: now, id: crypto.randomUUID(), ...previous, ...values };
      const location = locations().find(site => site.id === record.vessel_id);
      if (!location) return failure('Lieu inaccessible.');
      if (!validText(record.title, isPermit ? 250 : 200)) return failure('Titre invalide.');
      const plans = planKeys(location.name);
      if (record.plan_key !== null && !plans.includes(String(record.plan_key))) return failure('Ce plan ne correspond pas au lieu choisi.');
      if ((!isPermit && record.plan_key !== null) || record.point_x !== null || record.point_y !== null || record.point_height !== null) {
        const height = record.point_height;
        const is3d = String(record.plan_key).startsWith('3d-');
        if (!record.plan_key || ![record.point_x, record.point_y].every(n => typeof n === 'number' && n >= 0 && n <= 1)
          || (!isPermit && is3d && height === null)
          || (height !== null && !(is3d && typeof height === 'number' && height >= -10 && height <= 40))) return failure('Coordonnées invalides.');
      }
      if (isPermit) {
        if (!Array.isArray(record.exclusion_zones) || record.exclusion_zones.length > 30
          || record.exclusion_zones.some(zone => !plans.includes(zone?.planKey))) return failure('Zone de danger invalide.');
        if (dateKey(record.starts_at) !== dateKey(previous?.starts_at ?? now)) return failure('La date du permis est fixe.');
        if (previous && previous.status !== 'draft' && scope.some(key => JSON.stringify(previous[key]) !== JSON.stringify(record[key]))) {
          if (previous.status === 'paused' || (previous.pause_history as Row[]).length) return failure('Le périmètre signé d’un permis déjà suspendu ne peut plus être modifié.');
          Object.assign(record, unsigned);
        }
        record.updated_at = previous ? revision(previous.updated_at) : now;
      } else if (!['accident', 'near_miss', 'hazard'].includes(String(record.kind)) || !dateKey(record.occurred_at)
        || !validText(record.zone, 250) || !validText(record.description, 5000)) {
        return failure('Informations du signalement invalides.');
      }
      if (previous) Object.assign(previous, record);
      else records.push(record);
      return success(single ? record : [record]);
    }

    const query = {
      select: () => query,
      insert: (row: Row) => { insertion = structuredClone(row); return query; },
      update: (row: Row) => { patch = structuredClone(row); return query; },
      eq: (key: string, value: unknown) => { filters.set(key, value); return query; },
      neq: (key: string, value: unknown) => { predicates.push(row => row[key] !== value); return query; },
      in: (key: string, values: readonly unknown[]) => { predicates.push(row => values.includes(row[key])); return query; },
      order: (key: string, options?: { ascending?: boolean }) => { order.push([key, options?.ascending === false ? -1 : 1]); return query; },
      range: (first: number, last: number) => { start = first; end = last + 1; return query; },
      single: () => { single = true; return query; },
      maybeSingle: () => { single = true; return query; },
      then: (resolve: (result: Result) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
    };
    return query;
  }

  return { from, rpc, storage };
}
