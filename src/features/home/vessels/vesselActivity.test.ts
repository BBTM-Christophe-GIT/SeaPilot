import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { buildManagerHomeItems, type ManagerHomeViewer } from '../managerHomeData';
import type { ProcessPerformance, ProcessPerformanceTask } from '../processPerformance';
import type { HomeVessel } from './crew/roster';
import type { Incident } from './incidents/incidentQueries';
import { searchVessel } from './searchVessel';
import { activities, fetchOpenPermits, hasCabinet, illustration, visibleActivities, visibleLayers, type ActivitySources, type OpenPermit } from './vesselActivity';

// Dedicated profile fixtures, independent of the admin demo. The mixed input
// deliberately contains other watches and vessels to exercise the UI guards.
const marin: ManagerHomeViewer = { roles: ['marin'], personId: 2 };
const capitaine: ManagerHomeViewer = { roles: ['capitaine'], personId: 1 };
const armement: ManagerHomeViewer = { roles: ['armement'], personId: null };
const ship: HomeVessel = {
  id: 8, name: 'GOURY', lengthOverall: 30.62,
  crew: [
    { personId: 1, name: 'A. Martin', functionLabel: 'Capitaine', station: 'bridge' },
    { personId: 2, name: 'L. Dubois', functionLabel: 'Matelot', station: 'aft', canOpenHr: true, canOpenHours: true },
    { personId: 3, name: 'J. Durand', functionLabel: 'Chef mécanicien', station: 'engine', canOpenHr: true, canOpenHours: false },
  ],
};
const point = { vessel_id: ship.id, zone: 'Pont principal', plan_key: '3d-main', point_x: 0.54, point_y: 0.26, point_height: 1.8 };
const incident: Incident = { ...point, id: 'event-1', title: 'Glissade', kind: 'accident', treatment_status: 'untreated',
  description: 'Sol glissant', occurred_at: '2026-12-24T11:00:00Z' };
const permit: OpenPermit = { ...point, id: 'permit-1', title: 'Travaux à chaud', starts_at: incident.occurred_at,
  exclusion_zones: [], status: 'open' };
const signals: ActivitySources = { items: [], processes: [], permits: [permit], incidents: [incident],
  maintenance: [{ vesselId: ship.id, title: 'Maintenance', detail: '1 tâche', danger: true, to: '/modules/marad?vessel=8' }] };

function processWith(tasks: Array<Partial<ProcessPerformanceTask> & Pick<ProcessPerformanceTask, 'id' | 'to'>>): ProcessPerformance {
  return { key: 'lsa', label: 'LSA', shortLabel: 'LSA', to: '/modules/lsa', score: null, summary: '', criteria: [], unavailableSources: [],
    tasks: tasks.map(task => ({ title: task.id, context: ship.name, dueOn: '2026-12-15', location: '', scheduledOn: '', state: 'overdue', ...task })) };
}

const day = new Date('2026-12-25T12:00:00Z');
const ids = [1, 2, 3, 4];
const crewItems = buildManagerHomeItems({
  assignments: ids.map(id => ({ vessel_id: ship.id, crew_person_id: id, captain_person_id: 1,
    watch_group: id === 4 ? 'B' : 'A', vessels: { name: ship.name } })),
  hrDocuments: ids.map(id => ({ id, person_id: id, person_name: 'Marin', title: 'Brevet', category_key: 'deck',
    medical_unfit: false, status: 'missing', expires_on: null })),
  workingTimeCalculations: ids.map(id => ({ id, person_id: id, local_window_end_date: '2026-12-25', is_compliant: false,
    calculated_at: null, violation_codes: ['rest_24h'], rest_24h_seconds: 900, longest_rest_24h_seconds: 300 })),
  people: [], purchases: [], procedures: [], fleetCertificates: [],
}, day);

describe('Vessel activity permissions', () => {
  it.each([
    { viewer: marin, hr: [2], hours: [2], medical: false },
    { viewer: capitaine, hr: [1, 2, 3], hours: [1, 2], medical: true },
    { viewer: armement, hr: [1, 2, 3], hours: [1, 2, 3], medical: false },
  ])('limits crew activity for $viewer.roles', ({ viewer, hr, hours, medical }) => {
    const rows = activities(ship, viewer, { ...signals, items: crewItems });
    const people = (module: string) => rows.filter(row => row.to.startsWith('/modules/' + module)).map(row => row.personId).sort();
    expect(people('humanResources')).toEqual(hr);
    expect(people('workingTime')).toEqual(hours);
    expect(visibleLayers(viewer).includes('medicalLogbook')).toBe(medical);
  });

  it.each([marin, capitaine, armement])('hides only working time by default for $roles and restores it with the crew filter', viewer => {
    const all = activities(ship, viewer, { ...signals, items: crewItems });
    const hours = all.filter(item => item.to.startsWith('/modules/workingTime'));
    const defaults = visibleActivities(all, []);
    expect(hours.length).toBeGreaterThan(0);
    expect(defaults).toEqual(all.filter(item => !hours.includes(item)));
    expect(defaults.some(item => item.layer === 'crew')).toBe(true);
    expect(visibleActivities(all, ['crew'])).toEqual(all.filter(item => item.layer === 'crew'));
    expect(visibleActivities(all, ['crew', 'accident'])).toEqual(expect.arrayContaining([...hours, expect.objectContaining({ id: incident.id })]));
    expect(visibleActivities(all, [])).toEqual(defaults);
  });

  it('respects disabled modules even for crew with active day permissions', () => {
    const viewer: ManagerHomeViewer = { ...capitaine, moduleKeys: ['humanResources', 'procedures', 'lifting'] };
    expect(visibleLayers(viewer).sort()).toEqual(['crew', 'procedures', 'winch']);
    const rows = activities(ship, viewer, { ...signals, items: crewItems, processes: [processWith([
      { id: 'drug', to: '/modules/pharmacy?vessel=8&item=20' },
      { id: 'tow', to: '/modules/lifting/remorques?vessel=8&item=20' },
    ])] });
    expect(rows.map(row => row.layer).sort()).toEqual(['crew', 'crew', 'crew', 'winch']);
    expect(activities(ship, { ...armement, moduleKeys: [] }, { ...signals, items: crewItems })).toEqual([]);
  });
});

describe('Vessel activity sources', () => {
  it('searches names, reports, books and machines without accents or disabled modules', () => {
    const rows = activities(ship, capitaine, signals);
    const parts = ['Treuil de pont bâbord', 'Moteur tribord', 'Pompe'];
    const search = (text: string) => searchVessel(text, rows, ship.crew, ['accident', 'crew', 'winch', 'emergencyExercises'], parts);
    expect(search('eQUIPAGE mecani').people.map(person => person.personId)).toEqual([3]);
    expect(search('non traite glissant').results.map(item => item.id)).toEqual(['event-1']);
    expect(search('treuil babord').machinery.size).toBe(1);
    expect(search('exerc').books).toEqual(['emergencyExercises']);
    expect(search('pompe').total).toBe(0);
    expect(search('soudage').total).toBe(0);
  });

  it('never promotes a green deadline to an alert on the default plan', () => {
    const rows = activities(ship, armement, { ...signals, items: [{ ...crewItems[0], tone: 'success', urgent: false }] });
    expect(rows.some(item => item.layer === 'crew')).toBe(false);
  });

  it.each([
    { viewer: marin, personId: 2 },
    { viewer: capitaine, personId: 3 },
    { viewer: armement, personId: 3 },
  ])('attaches exercises to the current crew member regardless of past vessels for $viewer.roles', ({ viewer, personId }) => {
    const personal = '/modules/emergencyExercises?person=' + personId;
    const annual = '/modules/emergencyExercises?year=2026&person=' + personId;
    const processes = [processWith([
      { id: 'shared', to: personal, vesselIds: [9, 10] },
      { id: 'single', to: annual + '&vessel=9', vesselIds: [9] },
      { id: 'off-board', to: '/modules/emergencyExercises?person=4&vessel=8', vesselIds: [8] },
      { id: 'unknown', to: '/modules/emergencyExercises?vessel=8', vesselIds: [8] },
    ])];
    const exercises = (vessel: HomeVessel, profile = viewer) => activities(vessel, profile, { ...signals, processes }, '2026')
      .filter(row => row.layer === 'emergencyExercises');
    const member = ship.crew.find(person => person.personId === personId)!;
    expect(exercises(ship)).toMatchObject([
      { personId, to: personal, detail: expect.stringContaining(member.name) },
      { personId, to: annual, detail: expect.stringContaining(member.name) },
    ]);
    expect(exercises({ ...ship, id: 9, crew: ship.crew.filter(member => member.personId !== personId) })).toEqual([]);
    expect(exercises(ship, { ...viewer, moduleKeys: [] })).toEqual([]);
    if (personId !== marin.personId) expect(exercises(ship, marin)).toEqual([]);
  });

  it('resets only exercise alerts by year, including shared tasks with the same monthly ID', () => {
    const processes = [processWith([
      { id: 'lsa', to: '/modules/lsa?vessel=8', dueOn: '2025-01-15' },
      ...['2026', '2027'].map(year => ({
        id: 'exercise-abandon-3-1', to: '/modules/emergencyExercises?year=' + year + '&person=3',
        dueOn: year + '-01-31', vesselIds: [8, 9], state: year === '2026' ? 'overdue' as const : 'unplanned' as const,
      })),
    ])];
    const rows = (year: string) => activities(ship, armement, { ...signals, processes }, year);
    const exercises = (year: string) => visibleActivities(rows(year), ['emergencyExercises']);
    expect(exercises('2026')).toMatchObject([{ tone: 'danger', detail: expect.stringContaining('31/01/2026') }]);
    expect(exercises('2027')).toMatchObject([{ tone: 'warning', detail: expect.stringContaining('31/01/2027') }]);
    expect(exercises('2026')[0].id).not.toBe(exercises('2027')[0].id);
    expect(exercises('2028')).toEqual([]);
    expect(rows('2028').map(item => item.id)).toEqual(expect.arrayContaining(['lsa', permit.id, incident.id]));
  });

  it('never exposes another sailor’s exercises to a Marin on the same watch', () => {
    const processes = [processWith([2, 3].map(person => ({
      id: 'fire-' + person, to: '/modules/emergencyExercises?person=' + person + '&vessel=8',
    })))];
    const rows = activities(ship, marin, { ...signals, processes }, '2026');
    expect(visibleActivities(rows, ['crew'])).toMatchObject([{ personId: 2, layer: 'emergencyExercises' }]);
  });

  it('prefers explicit IDs, accepts a known vessel alias and rejects unrelated audit, purchase and maintenance rows', () => {
    const subject = { ...ship, name: 'L’Île-de-France' };
    const receipt = { ...crewItems[0], personId: undefined, to: '/modules/purchaseRequests?requestId=31' };
    const rows = activities(subject, armement, {
      ...signals, permits: [], incidents: [],
      items: [
        { ...receipt, id: 'other', vessels: [{ key: 'vessel:9', name: subject.name }] },
        { ...receipt, id: 'unknown', vessels: [] },
        { ...receipt, id: 'matched', vessels: [{ key: 'name:ile de france', name: 'ILE DE FRANCE' }] },
      ],
      processes: [processWith([
        { id: 'audit', to: '/modules/internalAudits?site=42', location: 'ILE DE FRANCE' },
        { id: 'foreign', to: '/modules/internalAudits?site=42&vessel=9', location: subject.name },
        { id: 'outside', to: '/modules/chemicals?vessel=9&product=abc', location: subject.name },
      ])],
      maintenance: [...signals.maintenance, { ...signals.maintenance[0], vesselId: 9, title: 'Hidden' }],
    });
    expect(rows.map(row => row.layer).sort()).toEqual(['internalAudits', 'marad', 'purchaseRequests']);
    expect(rows.some(row => row.id === 'matched')).toBe(true);
    expect(rows.some(row => row.title === 'Hidden')).toBe(false);
  });

  it('merges queue and radar duplicates without losing a stock shortage or collapsing IDs from different registers', () => {
    const certificate = { id: 3, vessel_id: ship.id, vessel_name: ship.name, title: null, document_title: 'Certificat',
      planned_on: null, workflow_status: null, is_active_fleet: true, status: 'expired', expires_on: '2026-12-10' };
    const drug = { id: 'item-3', vessel_id: ship.id, vessel_name: ship.name, kind: 'item' as const, item_id: 3,
      title: 'Article', expires_on: '2026-12-30', days_until_expiry: 5 };
    const items = buildManagerHomeItems({
      people: [], purchases: [], procedures: [], hrDocuments: [], workingTimeCalculations: [],
      fleetCertificates: [certificate, { ...certificate, register: 'lsa', document_title: 'Extincteur' }],
      pharmacyNotifications: [drug, { ...drug, id: 'control-16', item_id: null, kind: 'control', title: 'Contrôle' }],
    }, day);
    const rows = activities(ship, armement, {
      items, permits: [], incidents: [], maintenance: [],
      processes: [processWith([
        { id: 'lsa-3', to: '/modules/lsa?vessel=8&item=3' },
        { id: 'pharmacy-3', to: '/modules/pharmacy?vessel=8&item=3&filter=expiry', context: 'GOURY · Péremption proche · Stock insuffisant' },
        { id: 'pharmacy-control-8', to: '/modules/pharmacy?vessel=8', state: 'unplanned' },
        { id: 'lifting-3', to: '/modules/lifting/remorques?vessel=8&item=3' },
      ])],
    });
    expect(rows.map(row => row.layer).sort()).toEqual(['certificates', 'lsa', 'pharmacy', 'pharmacy', 'winch']);
    expect(rows.find(row => row.layer === 'lsa')).toMatchObject({ title: 'Extincteur', tone: 'danger', itemId: 3 });
    expect(rows.find(row => row.layer === 'pharmacy' && row.itemId === 3)).toMatchObject({
      detail: expect.stringContaining('Stock insuffisant'), tone: 'danger',
    });
  });

  it('locates active incidents and permits while excluding other vessels and closed records', () => {
    const rows = activities(ship, marin, {
      ...signals, maintenance: [],
      incidents: [incident, { ...incident, id: 'event-2', kind: 'near_miss', treatment_status: 'ongoing' },
        { ...incident, id: 'event-3', kind: 'hazard' }, { ...incident, id: 'closed', treatment_status: 'closed' },
        { ...incident, id: 'other', vessel_id: 9 }],
      permits: [permit, { ...permit, id: 'paused', status: 'paused' }, { ...permit, id: 'draft', status: 'draft' },
        { ...permit, id: 'closed', status: 'closed' }, { ...permit, id: 'other', vessel_id: 9 }],
    });
    expect(rows.map(row => row.layer)).toEqual(['accident', 'near_miss', 'hazard', 'permits', 'permits']);
    expect(rows[0]).toMatchObject({ tone: 'danger', location: point, detail: expect.stringContaining('Non traité') });
    expect(rows[1]).toMatchObject({ tone: 'warning', detail: expect.stringContaining('En cours') });
    expect(rows[3]).toMatchObject({ tone: 'info', location: point, to: '/modules/workPermits?vessel=8&permit=permit-1' });
  });

  it('does not request unscoped permits and reads each active page in full', async () => {
    const first = Array.from({ length: 500 }, (_, i) => ({ ...permit, id: String(i) }));
    const range = vi.fn().mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: [permit] });
    const query = { select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range };
    const from = vi.fn(() => query);
    const client = { from } as unknown as SupabaseClient;
    expect(await fetchOpenPermits(client, [])).toEqual([]);
    expect(from).not.toHaveBeenCalled();
    expect(await fetchOpenPermits(client, [8])).toHaveLength(501);
    expect(from).toHaveBeenCalledWith('qhse_work_permits');
    expect(query.in).toHaveBeenCalledWith('vessel_id', [8]);
    expect(query.in).toHaveBeenCalledWith('status', ['open', 'paused']);
    expect(range.mock.calls).toEqual([[0, 499], [500, 999]]);
  });

  it('uses the 3D catalogue names and omits the certificate cabinet on both small boats', () => {
    expect(illustration("L'Île de France")).toBe('/vessels/models/ile-de-france.webp');
    expect(illustration('Inconnu')).toBeUndefined();
    expect(hasCabinet('GOURY')).toBe(true);
    for (const name of ['HOLENN EUSA', 'Tender 1', 'BBTM TENDER 1']) expect(hasCabinet(name)).toBe(false);
  });
});
