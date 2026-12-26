import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { fetchProcessPerformance, fetchProcessPerformanceDetails, fetchProcessPerformanceDashboard, fetchVesselProcesses } from './processPerformanceQueries';
import { activities } from './vessels/vesselActivity';
import type { ModuleKey } from '../permissions/moduleAccess';

const TODAY = '2026-11-02';
type Row = Record<string, unknown>;
function fixture(tables: Record<string, Row[]>, failedTable?: string) {
  const calls: { table: string; columns: string; filters: [string, string, unknown][] }[] = [];
  const from = vi.fn((table: string) => {
    const read = { table, columns: '', filters: [] as [string, string, unknown][] };
    calls.push(read);
    let start = 0; let end = 499;
    const query = {
      select: (columns: string) => { read.columns = columns; return query; }, order: () => query,
      range: (a: number, b: number) => { start = a; end = b; return query; },
      in: (key: string, value: unknown[]) => { read.filters.push(['in', key, value]); return query; },
      eq: (key: string, value: unknown) => { read.filters.push(['eq', key, value]); return query; },
      lte: (key: string, value: unknown) => { read.filters.push(['lte', key, value]); return query; },
      gte: (key: string, value: unknown) => { read.filters.push(['gte', key, value]); return query; },
      neq: (key: string, value: unknown) => { read.filters.push(['neq', key, value]); return query; },
      then: (resolve: (result: unknown) => unknown) => Promise.resolve({
        data: (tables[table] || []).filter((row) => read.filters.every(([operator, key, value]) => {
          if (operator === 'in') return (value as unknown[]).includes(row[key]);
          if (operator === 'eq') return row[key] === value;
          if (row[key] == null) return true;
          if (operator === 'lte') return String(row[key]) <= String(value);
          if (operator === 'gte') return String(row[key]) >= String(value);
          return row[key] !== value;
        })).slice(start, end + 1), error: table === failedTable ? new Error('unavailable') : null,
      }).then(resolve),
    };
    return query;
  });
  const rpc = vi.fn();
  return { client: { from, rpc } as unknown as SupabaseClient, calls, rpc };
}
const assets = [
  { id: 1, name: 'SUROIT', asset_kind: 'vessel', length_overall: '18.6', active: true },
  { id: 2, name: 'GOURY', asset_kind: 'vessel', length_overall: '30.62', active: true },
  { id: 3, name: 'QUAI LE HAVRE', asset_kind: 'quay', active: true },
  { id: 4, name: 'BUREAUX CHERBOURG', asset_kind: 'office', active: true },
  { id: 5, name: 'Ancien navire', asset_kind: 'vessel', active: false },
];
const person = (id: number) => ({ id, first_name: `Personne ${id}`, last_name: 'TEST', function_label: 'Capitaine', hired_on: '2020-01-01', active: true });
const assignment = (id: number, vessel: number, crew: number, captain: number | null = null, extra: Row = {}) => ({
  id, vessel_id: vessel, crew_person_id: crew, captain_person_id: captain, watch_group: 'Bleu',
  starts_on: '2026-11-01', ends_on: '2026-11-30', confirmation_status: 'confirmed',
  vessels: { name: assets.find((row) => row.id === vessel)?.name }, ...extra,
});

describe('ship alerts without the full radar', () => {
  const grants: ModuleKey[] = ['humanResources', 'annualReviews', 'procedures', 'purchaseRequests', 'certificates',
    'internalAudits', 'emergencyExercises', 'lifting'];
  const counts = { fireCount: 0, abandonCount: 0, counts: { 'fire-protection': 0, 'abandon-ship': 0 }, tbtCount: 0, presenceDays: 2 };

  it.each(['marin', 'capitaine', 'armement', 'direction', 'admin'] as const)('keeps the same vessel and crew alerts for %s', async role => {
    const personId = role === 'marin' ? 11 : 12;
    const data = fixture({
      planning_assignments: [assignment(1, 1, 11, 12), assignment(2, 2, 13)],
      internal_audit_sites: assets.slice(0, 2).map(asset => ({ id: 'site-' + asset.id, kind: 'vessel', vessel_id: asset.id, name: asset.name })),
      people: [person(11), person(12)],
      purchase_requests: [{ id: 8, title: 'Commande', vessel_id: 1, vessel_name: 'SUROIT', requested_on: '2026-01-01', status: 'submitted' }],
      fleet_certificates: [{ id: 3, vessel_id: 1, vessel_name: 'SUROIT', status: 'expired', expires_on: '2025-01-01' }],
    });
    const scope = role === 'marin' ? 'self' : role === 'capitaine' ? 'watch' : 'fleet';
    data.rpc.mockImplementation(async (name: string) => {
      if (name === 'assigned_vessel_read_scope') return { data: [1] };
      if (name === 'lifting_available_vessels') return { data: assets.slice(0, 2) };
      if (name !== 'emergency_exercises_performance') throw new Error(name);
      return { data: {
        schemaVersion: 2, year: 2026, asOf: TODAY, scope, vessels: assets.slice(0, 2), crewDays: [],
        exerciseTypes: [{ key: 'fire-protection', label: 'Incendie', cadenceMonths: 1 },
          { key: 'abandon-ship', label: 'Abandon', cadenceMonths: 1 }],
        personMonths: [11, 12, 13].map(id => ({ ...counts, month: 10, personId: id, personName: 'Marin ' + id,
          units: [{ ...counts, vesselId: id === 13 ? 2 : 1 }] })),
      } };
    });
    const processes = await fetchVesselProcesses(data.client, [role], TODAY, personId, grants);
    expect(processes.map(p => p.key)).toEqual(['internalAudits', 'emergencyExercises', 'lifting']);
    expect(data.calls.map(c => c.table)).not.toContain('people');
    expect(data.calls.every(c => c.table.startsWith('internal_audit') || ['lifting_inventory', 'planning_assignments'].includes(c.table))).toBe(true);
    const reads = data.calls.length, rpcCount = data.rpc.mock.calls.length;
    const full = await fetchProcessPerformance(data.client, [role], TODAY, personId, grants);
    expect(full.some(p => p.key === 'humanResources')).toBe(true);
    expect(data.calls.slice(reads).every(c => !c.table.startsWith('internal_audit') && c.table !== 'lifting_inventory')).toBe(true);
    expect(data.rpc).toHaveBeenCalledTimes(rpcCount);
    const vessel = { id: 1, name: 'SUROIT', lengthOverall: 18.6, crew: [11, 12].map(id =>
      ({ personId: id, name: 'Marin ' + id, station: 'aft' as const, functionLabel: 'Matelot' })) };
    const alerts = (list: typeof processes) => activities(vessel, { roles: [role], personId, moduleKeys: grants },
      { processes: list, items: [], incidents: [], permits: [], maintenance: [] }, '2026');
    expect(alerts(processes)).toEqual(alerts(full));
    expect(alerts(processes).map(a => a.layer)).toEqual(expect.arrayContaining(['internalAudits', 'emergencyExercises', 'winch']));
    expect(new Set(alerts(processes).filter(a => a.layer === 'emergencyExercises').map(a => a.personId)))
      .toEqual(new Set(scope === 'self' ? [11] : [11, 12]));
    if (scope !== 'fleet') expect(processes.flatMap(p => p.tasks).some(task => task.location === 'GOURY' || task.to.includes('person=13'))).toBe(false);
  });
});

describe('authorized entity radar comparisons', () => {
  it('keeps unassigned RH global, maps only current assignments and uses the same criteria for every entity', async () => {
    const data = fixture({ vessels: assets, people: [person(11), person(12), person(13)], planning_assignments: [
      assignment(1, 1, 11), assignment(2, 2, 12), assignment(3, 1, 13, null, { ends_on: '2025-12-31' }),
      assignment(4, 4, 13, null, { starts_on: '2027-01-01', ends_on: '2027-12-31' }),
      assignment(5, 2, 13, null, { confirmation_status: 'cancelled' }),
    ], hr_documents: [11, 12, 13].map((id) => ({ id, person_id: id, title: `Certificat ${id}`, category_key: 'certificate', status: 'expired', expires_on: '2026-01-01' })) });
    const result = await fetchProcessPerformanceDetails(data.client, ['direction'], TODAY, 99, ['humanResources']);
    expect(result.scopeLabel).toBe('Périmètre compagnie');
    expect(result.entities.find((entity) => entity.id === 1)?.processes[0].scopeNote).toBe('Affectations du jour · 1 personne');
    expect(result.entities.map((entity) => [entity.id, entity.assetKind])).toEqual([[2, 'vessel'], [1, 'vessel'], [3, 'quay'], [4, 'office']]);
    expect(result.processes[0].tasks.some((task) => task.title === 'Certificat 13')).toBe(true);
    expect(result.entities.find((entity) => entity.id === 1)?.processes[0].tasks.filter((task) => task.id.startsWith('hr-document')).map((task) => task.title)).toEqual(['Certificat 11']);
    expect(result.entities.find((entity) => entity.id === 2)?.processes[0].tasks.filter((task) => task.id.startsWith('hr-document')).map((task) => task.title)).toEqual(['Certificat 12']);
    expect(result.entities.find((entity) => entity.id === 4)?.processes[0].score).toBeNull();
    expect(result.entities.every((entity) => entity.processes[0].criteria.map((criterion) => criterion.id).join() === result.processes[0].criteria.map((criterion) => criterion.id).join())).toBe(true);
    for (const table of ['people', 'hr_documents', 'hr_action_plans', 'planning_assignments', 'vessels']) {
      expect(data.calls.filter((call) => call.table === table)).toHaveLength(1);
    }
  });

  it('matches office and quay audit sites by exact normalized name without accepting foreign IDs or partial names', async () => {
    const data = fixture({ vessels: assets, internal_audit_sites: [
      { id: 'office', name: 'BUREAUX CHERBOURG', vessel_id: null },
      { id: 'quay', name: 'QUAI LE HAVRE', vessel_id: null },
      { id: 'partial', name: 'BUREAUX CHERBOURG ANNEXE', vessel_id: null },
      { id: 'foreign', name: 'BUREAUX CHERBOURG', vessel_id: 999 },
    ] });
    const result = await fetchProcessPerformanceDetails(data.client, ['admin'], TODAY, 99, ['internalAudits']);
    const office = result.entities.find((entity) => entity.id === 4)!.processes[0];
    const quay = result.entities.find((entity) => entity.id === 3)!.processes[0];
    expect(office.tasks.map((task) => task.id)).toEqual(['audit-cycle-office']);
    expect(quay.tasks.map((task) => task.id)).toEqual(['audit-cycle-quay']);
    expect(result.entities.find((entity) => entity.id === 1)!.processes[0].score).toBeNull();
    expect(data.calls.filter((call) => call.table === 'internal_audit_sites')).toHaveLength(1);
  });

  it('keeps real captain entities and RH inside the current watch and suppresses hidden medical/review data', async () => {
    const data = fixture({ vessels: assets, planning_assignments: [assignment(1, 1, 2, 1), assignment(2, 1, 3, 4, { watch_group: 'Rouge' }), assignment(3, 2, 5, 6)],
      people: [person(1), person(2), person(3), person(5)],
      hr_visibility_rules: [{ scope: 'document_type', item_key: 'medical_visit', item_label: 'Medical', visible_to_roles: ['admin'] }],
      hr_documents: [{ id: 11, person_id: 2, category_key: 'certificate', title: 'Bordée autorisée', status: 'expired', expires_on: '2026-01-01' },
        { id: 12, person_id: 3, category_key: 'certificate', title: 'AUTRE BORDÉE SECRET', status: 'expired', expires_on: '2026-01-01' },
        { id: 13, person_id: 2, category_key: 'medical_visit', title: 'MEDICAL SECRET', status: 'expired', expires_on: '2026-01-01' }],
    });
    const result = await fetchProcessPerformanceDetails(data.client, ['capitaine'], TODAY, 1, ['humanResources', 'medicalLogbook']);
    expect(result.entities.map((entity) => entity.id)).toEqual([1]);
    expect(result.entities[0].processes[0].scopeNote).toBe('Bordée actuelle · 2 personnes');
    expect(result.entities[0].processes[0].tasks.map((task) => task.title)).toEqual(['Bordée autorisée']);
    expect(JSON.stringify(result)).not.toContain('SECRET');
    expect(result.entities[0].processes[0].criteria.some((criterion) => criterion.id === 'medical')).toBe(false);
    expect(data.calls.map((call) => call.table)).not.toContain('annual_reviews');
    expect(data.calls.map((call) => call.table).some((table) => /medical_log|patient|consultation/.test(table))).toBe(false);
    expect(data.rpc).not.toHaveBeenCalled();
  });

  it('retains sailor self-only RH on its assigned entity and never substitutes the whole vessel crew', async () => {
    const data = fixture({ vessels: assets, planning_assignments: [assignment(1, 1, 2, 1)], people: [person(1), person(2)],
      hr_documents: [1, 2].map((id) => ({ id, person_id: id, title: `Personne ${id}`, category_key: 'certificate', status: 'expired', expires_on: '2026-01-01' })),
    });
    const result = await fetchProcessPerformanceDetails(data.client, ['marin'], TODAY, 2, ['humanResources', 'annualReviews']);
    expect(result.entities).toHaveLength(1);
    expect(result.entities[0].processes[0].scopeNote).toBe('Mon dossier');
    expect(result.entities[0].processes[0].tasks.filter((task) => task.id.startsWith('hr-document')).map((task) => task.title)).toEqual(['Personne 2']);
    expect(data.calls.map((call) => call.table)).not.toContain('annual_reviews');
  });

  it.each([{ role: 'marin', personId: 2 }, { role: 'capitaine', personId: 1 }] as const)('limits the MARAD-visible $role to current vessel membership', async ({ role, personId }) => {
    const data = fixture({ vessels: assets, planning_assignments: [
      assignment(1, 1, 2, 1), assignment(2, 2, 5, 6),
      assignment(3, 2, 2, 1, { ends_on: '2026-10-31' }),
    ] });
    const result = await fetchProcessPerformanceDetails(data.client, [role], TODAY, personId, ['marad'], { includeEntities: false });
    expect(result.maradAvailable).toBe(true);
    expect(result.entities.map(({ id }) => id)).toEqual([1]);
    expect(data.calls.find(({ table }) => table === 'vessels')?.filters).toContainEqual(['in', 'id', [1]]);
  });

  it('marks entity RH unavailable when assignment membership fails instead of copying company personnel', async () => {
    const data = fixture({ vessels: assets, people: [person(1)] }, 'planning_assignments');
    const result = await fetchProcessPerformanceDetails(data.client, ['direction'], TODAY, 99, ['humanResources']);
    expect(result.entities[0].processes[0].score).toBeNull();
    expect(result.entities[0].processes[0].unavailableSources).toContain('Collaborateurs');
  });

  it('does not query entity catalogs for unauthorized modules or profiles without an active assignment', async () => {
    const data = fixture({ vessels: assets, planning_assignments: [] });
    expect(await fetchProcessPerformanceDetails(data.client, [], TODAY, 99, ['humanResources'])).toEqual({ processes: [], scopeLabel: '', entities: [] });
    const result = await fetchProcessPerformanceDetails(data.client, ['marin'], TODAY, 2, ['purchaseRequests']);
    expect(result.entities).toEqual([]);
    expect(data.calls.map((call) => call.table)).not.toContain('vessels');
    expect(data.calls.map((call) => call.table)).not.toContain('people');
  });
});

describe('shared ship scores and separate RLS detail lists', () => {
  function shipFixture(safety?: Record<string, unknown>) {
    const data = fixture({ vessels: assets, people: [person(1), person(2), person(3)],
      planning_assignments: [assignment(1, 1, 2, 1), assignment(2, 1, 3, null, { watch_group: 'Rouge' })] });
    data.rpc.mockImplementation(async (name: string) => {
      if (name === 'emergency_exercises_performance') return { data: {
        schemaVersion: 2, year: 2026, asOf: TODAY, scope: 'self', personMonths: [], crewDays: [],
        vessels: [{ id: 1, name: 'SUROIT' }],
        exerciseTypes: [{ key: 'fire-protection', label: 'Incendie', cadenceMonths: 1 },
          { key: 'abandon-ship', label: 'Abandon', cadenceMonths: 1 }],
      } };
      if (name === 'assigned_vessel_read_scope') return { data: [1] };
      if (name === 'radar_safety_scores') return safety ? { data: safety } : { error: new Error('RPC unavailable') };
      return { data: { 1: {
        humanResources: { score: 69, people: 3 },
        emergencyExercises: { score: 20, covered: 96, closed: 482, people: 17, tbt: 193,
          criteria: { 'fire-protection': 44, 'abandon-ship': 38 }, weights: { 'fire-protection': 16.6, 'abandon-ship': 16.6 } },
        internalAudits: { score: 75, criteria: { cycles: 100, findings: 0 } },
        fleet: { score: 73, criteria: { documents: 73 } },
        purchases: { score: 94, criteria: { workflow: 94 } },
        procedures: { score: 100, criteria: { reviews: 100 } },
      }, 2: { humanResources: { score: null, people: 0 } } } };
    });
    return data;
  }

  it.each(['admin', 'direction', 'armement', 'capitaine', 'marin'] as const)('applies the same aggregate safety score to the ship for %s', async (role) => {
    const { client, rpc, calls } = shipFixture({ scope: { tfScore: 100, tgScore: 100 }, 1: { tfScore: 80, tgScore: 80 } });
    const result = await fetchProcessPerformanceDashboard(client, [role], TODAY, role === 'marin' ? 2 : 1,
      ['emergencyExercises'], { entityIds: [1] });
    const safety = result.entities.find((entity) => entity.id === 1)!.processes[0];
    expect(safety).toMatchObject({ label: 'Sécurité', score: 50, exerciseTotals: { covered: 96, closed: 482 } });
    expect(safety.safetyRegisters?.[0].criteria[0]).toMatchObject({ id: 'fire-protection', score: 44, weight: 16.6 });
    expect(safety.criteria.slice(-2).map(({ id, weight, score }) => [id, weight, score])).toEqual([['tf', 25, 80], ['tg', 25, 80]]);
    expect(result.processes[0].score).toBe(role === 'marin' || role === 'capitaine' ? 50 : 100);
    expect(calls.some(({ table }) => table.startsWith('hse_'))).toBe(false);
    expect(rpc.mock.calls.filter(([name]) => name === 'radar_safety_scores')).toEqual([
      ['radar_safety_scores', { target_vessel_ids: [1] }],
    ]);
  });

  it.each(['admin', 'direction', 'armement', 'capitaine', 'marin'] as const)('uses the same ship KPIs for %s', async (role) => {
    const { client, rpc } = shipFixture();
    const aboard = role === 'capitaine' || role === 'marin';
    const id = role === 'marin' ? 2 : 1;
    const result = await fetchProcessPerformanceDashboard(client, [role], TODAY, id,
      ['humanResources', 'emergencyExercises', 'internalAudits', 'procedures', 'purchaseRequests', 'certificates'], { entityIds: [1] });
    const ship = result.entities.find((entity) => entity.id === 1)!;
    const scores = (items: typeof ship.processes) => Object.fromEntries(items.map((item) => [item.key, item.score]));
    expect(scores(ship.processes)).toEqual({ humanResources: 69, emergencyExercises: 20, internalAudits: 75,
      fleet: 73, purchases: 94, procedures: 100 });
    const exercise = ship.processes.find((item) => item.key === 'emergencyExercises')!;
    expect(exercise.label).toBe('Sécurité');
    expect(exercise.summary).toContain('TF et TG indisponibles');
    expect(exercise.scopeNote).toBe('Toutes les bordées · 17 personnes évaluées');
    expect(exercise.summary).toContain('96/482');
    expect(exercise.safetyRegisters?.[0].criteria[0]).toMatchObject({ score: 44, weight: 16.6 });
    expect(rpc.mock.calls.filter(([name]) => name === 'vessel_radar_scores')).toEqual([
      ['vessel_radar_scores', { target_vessel_ids: [1] }],
    ]);
    if (aboard) {
      expect(result.scopeLabel).toBe('Votre périmètre · SUROIT · Toutes les bordées');
      expect(scores(result.processes)).toEqual(scores(ship.processes));
      expect(JSON.stringify(result)).not.toContain('Personne 3');
      expect(ship.processes[0].criteria.map((criterion) => criterion.id)).toEqual(['crew']);
      const firstView = await fetchProcessPerformanceDashboard(client, [role], TODAY, id,
        ['humanResources', 'emergencyExercises'], { includeEntities: false });
      expect(scores(firstView.processes)).toEqual({ humanResources: 69, emergencyExercises: 20 });
    } else {
      expect(result.scopeLabel).toBe('Périmètre compagnie');
      expect(result.processes[0].vesselScore).toBeUndefined();
    }
  });

  it('batches selected ships, preserves shore scores and does not retrieve the fleet for a company view', async () => {
    const { client, rpc } = shipFixture();
    await fetchProcessPerformanceDashboard(client, ['admin'], TODAY, null, ['humanResources'], { includeEntities: false });
    expect(rpc).not.toHaveBeenCalled();
    const result = await fetchProcessPerformanceDashboard(client, ['admin'], TODAY, null, ['humanResources']);
    expect(rpc.mock.calls).toEqual([['vessel_radar_scores', { target_vessel_ids: [2, 1] }]]);
    const item = (id: number) => result.entities.find((entity) => entity.id === id)!.processes[0];
    expect(item(1).score).toBe(69);
    expect(item(2).score).toBeNull();
    expect(item(2).unavailableSources).toEqual([]);
    expect(item(3).vesselScore).toBeUndefined();
    expect(item(4).vesselScore).toBeUndefined();
  });

  it('never presents a private percentage as the ship score when the server cannot confirm access', async () => {
    const { client, rpc } = shipFixture();
    rpc.mockResolvedValue({ error: new Error('denied') });
    const result = await fetchProcessPerformanceDashboard(client, ['marin'], TODAY, 2, ['humanResources']);
    for (const item of [result.processes[0], result.entities[0].processes[0]]) {
      expect(item.score).toBeNull();
      expect(item.criteria).toEqual([]);
      expect(item.unavailableSources).toEqual(['Indicateurs du navire']);
    }
  });
});
