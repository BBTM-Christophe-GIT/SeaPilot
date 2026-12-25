import { describe, expect, it } from 'vitest';
import {
  DIVING_MEDICAL_KIT, SEA_OPERATION_CHECKS, SEA_OPERATION_SECTIONS, SEA_OPERATION_SUPPLY_ITEMS,
  emptySeaOperation, emptySeaOperationWaypoint, getActiveSeaOperationChecks,
  getSeaOperationAssessment, isSeaOperationPayload, newSeaOperation, validateSeaOperation, seaOperationToday,
  createTransitSeaOperation, seaOperationContextDate, seaOperationProjectId,
} from './seaOperationModel';
import type { SeaOperationCheckId } from './seaOperationModel';
import { COPERNICUS_UKC_PRODUCTS, calculateSeaOperationCopernicusEstimate } from './seaOperationCopernicusModel';

describe('isolated-point symbol boundaries', () => {
  it.each(['buoy', 'pin', 'platform', 'wind-farm', 'mooring', 'anchor'] as const)('accepts %s only on retained isolated points', isolatedPointIcon => {
    const payload = emptySeaOperation(), point = emptySeaOperationWaypoint('isolated');
    payload.locationOverlay = { version: 1, points: [{ ...point, isolatedPointIcon }], zones: [] };
    expect(isSeaOperationPayload(JSON.parse(JSON.stringify(payload)))).toBe(true);
    expect(isSeaOperationPayload({ ...emptySeaOperation(), waypoints: [{ ...point, isolatedPointIcon }] })).toBe(false);
  });
  it('preserves historical absent icons and rejects malformed symbols or icons on zones', () => {
    const point = emptySeaOperationWaypoint('point'), payload = emptySeaOperation();
    payload.locationOverlay = { version: 1, points: [point], zones: [] };
    expect(isSeaOperationPayload(payload)).toBe(true); expect(point).not.toHaveProperty('isolatedPointIcon');
    for (const isolatedPointIcon of [null, 1, '', 'vessel', 'other']) {
      expect(isSeaOperationPayload({ ...payload, locationOverlay: { version: 1, points: [{ ...point, isolatedPointIcon }], zones: [] } })).toBe(false);
    }
    expect(isSeaOperationPayload({ ...emptySeaOperation(), waypoints: [{ ...point, isolatedPointIcon: undefined }] })).toBe(false);
    expect(isSeaOperationPayload({ ...payload, locationOverlay: { version: 1, points: [], zones: [{ id: 'zone', name: '', vertices: [], isolatedPointIcon: 'anchor' }] } })).toBe(false);
  });
});

describe('optional retained operation map frame', () => {
  it('accepts historical automatic absence and keeps exact manual framing through JSON reopening', () => {
    const payload = emptySeaOperation();
    expect(payload).not.toHaveProperty('mapViewport'); expect(isSeaOperationPayload(payload)).toBe(true);
    payload.mapViewport = { centerLatitude: 49.654321, centerLongitude: -1.789012, longitudeSpan: .023456789 };
    const reopened = JSON.parse(JSON.stringify(payload));
    expect(isSeaOperationPayload(reopened)).toBe(true); expect(reopened.mapViewport).toEqual(payload.mapViewport);
    delete payload.mapViewport; expect(isSeaOperationPayload(payload)).toBe(true);
  });
  it('rejects invalid manual data without weakening strict overlays', () => {
    for (const mapViewport of [null, {}, { centerLatitude: 91, centerLongitude: 0, longitudeSpan: 1 },
      { centerLatitude: 0, centerLongitude: 0, longitudeSpan: .01 }, { centerLatitude: 0, centerLongitude: 0, longitudeSpan: 1, extra: true }]) {
      expect(isSeaOperationPayload({ ...emptySeaOperation(), mapViewport })).toBe(false);
    }
    const mapViewport = { centerLatitude: 0, centerLongitude: 0, longitudeSpan: 1 };
    expect(isSeaOperationPayload({ ...emptySeaOperation(), locationOverlay: { version: 1, points: [], zones: [], mapViewport } })).toBe(false);
  });
});

describe('standalone Transit context', () => {
  it('creates independent manual forms without a Projects row or an inferred vessel/client/captain', () => {
    const first = createTransitSeaOperation('2026-10-27'), second = createTransitSeaOperation('2026-10-28');
    expect(first).toMatchObject({ project: 'Transit', transit: { date: '2026-10-27', captainPersonId: '' }, client: '', vessel: { id: '', captainName: '', etd: '' } });
    expect(first).not.toHaveProperty('planning'); expect(first).not.toHaveProperty('clientId');
    expect(seaOperationProjectId(first)).toBe(''); expect(isSeaOperationPayload(first)).toBe(true);
    first.waypoints.push(emptySeaOperationWaypoint('point')); expect(second.waypoints).toEqual([]);
  });
  it('uses the explicit business day for Transit and project contexts, independently of manual ETD', () => {
    const transit = createTransitSeaOperation('2026-10-27'); transit.vessel.etd = '2026-11-03T10:00';
    expect(seaOperationContextDate(transit)).toBe('2026-10-27');
    const project = emptySeaOperation(); project.planning = { date: '2026-10-28', projectId: '2', operationId: '4:1', captainPersonId: '' };
    expect(seaOperationContextDate(project)).toBe('2026-10-28'); expect(seaOperationProjectId(project)).toBe('2');
    expect(seaOperationProjectId(emptySeaOperation())).toBeUndefined();
  });
  it('rejects mixed, malformed or forged contexts and invalid catalogue identities', () => {
    const transit = createTransitSeaOperation('2026-10-27');
    for (const value of [{ ...transit, planning: { date: '2026-10-27', projectId: '2', operationId: '4:1', captainPersonId: '' } },
      { ...transit, transit: { date: '2026-02-30', captainPersonId: '' } }, { ...transit, transit: { date: '0026-10-27', captainPersonId: '' } },
      { ...transit, transit: { date: '2026-10-27', captainPersonId: 'captain' } }, { ...transit, transit: { date: '2026-10-27', captainPersonId: '', projectId: 'fake' } },
      { ...transit, clientId: '0' }, { ...transit, clientId: 1 }, { ...transit, clientId: '9223372036854775808' }]) expect(isSeaOperationPayload(value)).toBe(false);
    expect(isSeaOperationPayload({ ...transit, clientId: '9223372036854775807', transit: { date: '2026-10-27', captainPersonId: '4' } })).toBe(true);
  });
});

describe('independent optional project overlay in sea operations', () => {
  it('rejects extra overlay captures and keys just like the retained geometry SQL guard', () => {
    const payload = emptySeaOperation();
    const point = emptySeaOperationWaypoint('isolated');
    for (const overlay of [
      { version: 1, points: [], zones: [], weather: {} },
      { version: 1, points: [{ ...point, radio: {} }], zones: [] },
      { version: 1, points: [{ ...point, ukcForecast: {} }], zones: [] },
    ]) expect(isSeaOperationPayload({ ...payload, locationOverlay: overlay })).toBe(false);
  });
  it('accepts historical absence and editable incomplete points/zones, but rejects malformed or colliding identities', () => {
    const payload = emptySeaOperation(); expect(isSeaOperationPayload(payload)).toBe(true);
    payload.locationOverlay = { version: 1, points: [{ ...emptySeaOperationWaypoint('point'), number: 'P1' }], zones: [{ id: 'zone', name: 'Travail', vertices: [{ latitude: '', longitude: '' }] }] };
    expect(isSeaOperationPayload(payload)).toBe(true);
    payload.waypoints = [{ ...emptySeaOperationWaypoint('point'), number: '1' }];
    expect(isSeaOperationPayload(payload)).toBe(false);
    payload.waypoints[0].id = 'route';
    expect(isSeaOperationPayload(payload)).toBe(true);
    expect(isSeaOperationPayload({ ...payload, locationOverlay: { ...payload.locationOverlay, version: 2 } })).toBe(false);
    expect(isSeaOperationPayload({ ...payload, locationOverlay: null })).toBe(false);
  });
});

function completePayload() {
  const payload = emptySeaOperation();
  Object.assign(payload, {
    project: 'P144 – Travaux en mer', client: 'Client maritime', clientContact: 'Chef de projet, +33 2 00 00 00 00',
    description: 'Transit et opération de remorquage.', charts: '7420 / 7421', decision: 'GO',
  });
  payload.dapaq = { method: 'nomade', preparedBy: 'captain', agentName: '', agentContact: '' };
  payload.vessel = {
    id: '42', name: 'Navire 42', registrationImo: 'IMO 1234567', captainName: 'Camille Martin',
    departurePort: 'Le Havre', departureQuay: 'Quai 1', arrivalPort: 'Caen', arrivalQuay: 'Quai 2',
    etd: '2026-10-16T08:00', eta: '2026-10-16T17:00',
  };
  payload.applicability = { towing: 'yes', cargo: 'yes', divingSupport: 'yes', supplies: 'yes' };
  for (const check of SEA_OPERATION_CHECKS) payload.checks[check.id] = 'yes';
  payload.towedVesselBoarding.required = 'no';
  payload.portServices = ['none'];
  payload.supplies = {
    delegated: 'yes', shipchandlerName: 'Fournisseur maritime', shipchandlerContact: '+33 2 00 00 00 01',
    items: ['provisions'], suppliers: '', customerAccountsPrepared: false,
  };
  payload.waypoints = [{
    ...emptySeaOperationWaypoint('point-1'), number: '1', descriptionVhf: 'Sortie port, VHF 12',
    latitude: '49°29.00 N', longitude: '000°06.00 E', ukc: '2 m', eta: '09:00',
  }];
  payload.signature = { captainName: 'Camille Martin', date: '2026-10-16', place: 'Le Havre', acknowledged: true };
  return payload;
}

describe('sea operation form model', () => {
  it('retains optional ETA edit modes while accepting historical unmarked values and rejecting malformed modes', () => {
    const payload = completePayload();
    expect(isSeaOperationPayload(payload)).toBe(true);
    for (const etaMode of ['automatic', 'manual'] as const) {
      payload.waypoints[0].etaMode = etaMode;
      expect(isSeaOperationPayload(JSON.parse(JSON.stringify(payload)))).toBe(true);
    }
    for (const invalid of ['auto', '', null, false, 1, {}]) {
      const malformed = structuredClone(payload) as unknown as { waypoints: Array<{ etaMode: unknown }> };
      malformed.waypoints[0].etaMode = invalid; expect(isSeaOperationPayload(malformed)).toBe(false);
    }
  });
  it('uses a retained automatic UKC for completeness without replacing manual text or deciding GO', () => {
    const payload = completePayload();
    payload.planning = { date: '2026-10-27', projectId: '12', operationId: '12:42', captainPersonId: '7' };
    payload.vessel.etd = '2026-10-27T08:00';
    payload.vessel.eta = '2026-10-27T17:00';
    payload.vessel.draftMeters = 3;
    const point = { ...payload.waypoints[0], latitude: '49.65', longitude: '-1.62', eta: '2026-10-27T12:05', ukc: '', ukcMode: 'automatic' as const };
    point.ukcForecast = calculateSeaOperationCopernicusEstimate({ projectId: '12', pointId: point.id, vesselId: '42', latitude: 49.65,
      longitude: -1.62, eta: point.eta, draftMeters: 3 }, { status: 'available', message: '',
      source: { model: 'NWS', ...COPERNICUS_UKC_PRODUCTS.NWS, datum: 'model-geoid', referenceTimeUtc: null,
        sourceUrl: 'https://data.marine.copernicus.eu/product/NWSHELF_ANALYSISFORECAST_PHY_004_013/description' },
      cell: { latitude: 49.65, longitude: -1.62, bounds: { west: -1.635, east: -1.605, south: 49.643243, north: 49.656757 },
        resolutionMeters: 2200, depthMeters: 20, depthMinMeters: null, depthMaxMeters: null },
      waterLevel: { timeBeforeUtc: '2026-10-27T11:00:00Z', timeAfterUtc: '2026-10-27T11:15:00Z', heightBeforeMeters: 2, heightAfterMeters: 5 } }, '2026-10-26T08:00:00Z');
    payload.waypoints = [point];
    expect(isSeaOperationPayload(payload)).toBe(true);
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    expect(point.ukc).toBe(''); expect(payload.decision).toBe('GO');
    point.ukcForecast = { ...point.ukcForecast, status: 'unavailable', estimate: null, message: 'Hors horizon' };
    expect(isSeaOperationPayload(payload)).toBe(true);
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    point.ukcThresholdMeters = 5;
    expect(isSeaOperationPayload(payload)).toBe(true);
    point.ukcThresholdMeters = 6;
    expect(isSeaOperationPayload(payload)).toBe(true);
    point.ukcThresholdMeters = 8;
    expect(isSeaOperationPayload(payload)).toBe(false);
    delete point.ukcThresholdMeters;
    delete point.ukcForecast;
    delete payload.vessel.draftMeters;
    expect(validateSeaOperation(payload, 'GO')).toContain('L’UKC du point n° 1 est obligatoire.');
    payload.waypoints[0] = { ...point, ukcMode: 'manual', ukc: '5 m, vérifié sur la carte nautique' };
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    payload.checks.nauticalDocumentation = 'no';
    expect(validateSeaOperation(payload, 'GO')).toContain('NO GO automatique : La documentation nautique est à jour.');
    expect(payload.decision).toBe('GO');
  });

  it('defaults the signature date to today in Paris, including the UTC day boundary', () => {
    expect(emptySeaOperation().signature.date).toBe(seaOperationToday());
    expect(seaOperationToday(new Date('2026-10-16T22:30:00Z'))).toBe('2026-10-17');
    expect(seaOperationToday(new Date('2026-01-16T23:30:00Z'))).toBe('2026-01-17');
  });
  it('starts with an independent unanswered draft and never implies a GO', () => {
    const first = emptySeaOperation();
    const second = emptySeaOperation();
    expect(validateSeaOperation(first)).toEqual([]);
    expect(getSeaOperationAssessment(first)).toMatchObject({ status: 'incomplete', canGo: false, completedChecks: 0 });
    first.checks.weather = 'yes';
    first.applicability.towing = 'no';
    first.specialPersonnel.push({ name: 'Personne', phone: '0123' });
    expect(second.checks.weather).toBe('');
    expect(second.applicability.towing).toBe('');
    expect(second.specialPersonnel).toEqual([]);
  });

  it('starts a new mission with optional sections off and affirmative checks while leaving its decision explicit', () => {
    const draft = newSeaOperation();
    expect(isSeaOperationPayload(draft)).toBe(true);
    expect(Object.values(draft.checks)).toEqual(Array(26).fill('yes'));
    expect(draft.applicability).toEqual({ towing: 'no', cargo: 'no', divingSupport: 'no', supplies: 'no' });
    expect(draft.towedVesselBoarding.required).toBe('yes');
    expect(draft.supplies.delegated).toBe('yes');
    expect(draft).toMatchObject({ decision: '', mandatoryServicesNotified: false,
      signature: { captainName: '', acknowledged: false }, supplies: { customerAccountsPrepared: false, items: [] } });
    expect(validateSeaOperation(draft, 'DRAFT')).toEqual([]);
    expect(getSeaOperationAssessment(draft)).toMatchObject({ status: 'incomplete', canGo: false, completedChecks: 18, totalChecks: 18 });
    expect(validateSeaOperation(draft, 'GO')).toContain('Le Capitaine doit confirmer sa signature et sa décision.');
  });

  it('creates independent new mission defaults without overwriting a previous mission or neutral legacy payload', () => {
    const previous = newSeaOperation();
    previous.checks.weather = 'no';
    previous.applicability.towing = 'yes';
    previous.towedVesselBoarding.required = 'no';
    previous.supplies.delegated = 'no';
    previous.decision = 'NO_GO';
    previous.signature.acknowledged = true;
    previous.justifications.navigationEquipment = 'Explication de l’ancienne mission';
    previous.waypoints.push({ ...emptySeaOperationWaypoint('old'), eta: '09:00' });
    const restored = JSON.parse(JSON.stringify(previous)) as typeof previous;
    const neutral = emptySeaOperation();
    const next = newSeaOperation();
    expect(next).toMatchObject({ checks: { weather: 'yes' }, applicability: { towing: 'no', cargo: 'no', divingSupport: 'no', supplies: 'no' },
      towedVesselBoarding: { required: 'yes' }, supplies: { delegated: 'yes' }, decision: '', signature: { acknowledged: false }, waypoints: [] });
    expect(next.justifications.navigationEquipment).toBe('');
    expect(isSeaOperationPayload(restored)).toBe(true);
    expect(restored).toEqual(previous);
    expect(restored.waypoints[0].eta).toBe('09:00');
    expect(neutral.checks.weather).toBe('');
    expect(neutral.applicability.towing).toBe('');
  });

  it('rejects malformed JSON and unrecognized answer values even in drafts', () => {
    expect(isSeaOperationPayload({})).toBe(false);
    expect(validateSeaOperation({} as ReturnType<typeof emptySeaOperation>, 'DRAFT')).toHaveLength(1);
    const payload = completePayload();
    expect(isSeaOperationPayload(payload)).toBe(true);
    const malformed = structuredClone(payload) as unknown as { checks: Record<string, unknown> };
    malformed.checks.weather = true;
    expect(isSeaOperationPayload(malformed)).toBe(false);
    malformed.checks.weather = 'yes';
    malformed.checks.provisions = 'confirmed';
    expect(isSeaOperationPayload(malformed)).toBe(false);
    expect(isSeaOperationPayload({ ...payload, planning: { date: '2026-10-16', operationId: '1:42', projectId: '7', captainPersonId: '5' } })).toBe(true);
    expect(isSeaOperationPayload({ ...payload, planning: { date: 20261016, operationId: '1:42', projectId: '7', captainPersonId: '5' } })).toBe(false);
    expect(isSeaOperationPayload({ ...payload, planning: null })).toBe(false);
  });

  it('preserves all source sections, controls and medical kit entries', () => {
    expect(SEA_OPERATION_SECTIONS.map((section) => section.id)).toEqual(['2.1', '2.2', '2.3', '2.4', '2.5', '2.6', '2.7', '2.8', '2.9']);
    expect(new Set(SEA_OPERATION_CHECKS.map((check) => check.id)).size).toBe(26);
    expect(SEA_OPERATION_CHECKS.filter((check) => check.blocking)).toHaveLength(12);
    expect(SEA_OPERATION_CHECKS.filter((check) => check.yesOnly).map((check) => check.id)).toEqual(['provisions', 'water', 'fuel', 'standingOrders']);
    expect(SEA_OPERATION_SUPPLY_ITEMS).toHaveLength(10);
    expect(DIVING_MEDICAL_KIT).toHaveLength(6);
    expect(DIVING_MEDICAL_KIT[0].detail).toContain('200 bars');
    expect(DIVING_MEDICAL_KIT.every((item) => item.quantity === 1)).toBe(true);
  });

  it('accepts a completed applicable form with the captain’s positive standing orders attestation', () => {
    const payload = completePayload();
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    expect(getSeaOperationAssessment(payload)).toMatchObject({ status: 'GO', canGo: true, completedChecks: 26, totalChecks: 26 });
  });

  it.each(SEA_OPERATION_CHECKS.filter((check) => check.blocking))('prevents departure for the source blocking negative: $id', (check) => {
    const payload = completePayload();
    payload.checks[check.id] = 'no';
    const assessment = getSeaOperationAssessment(payload);
    expect(assessment.status).toBe('NO_GO');
    expect(assessment.blockingChecks.map((item) => item.id)).toEqual([check.id]);
    expect(assessment.canGo).toBe(false);
    expect(validateSeaOperation(payload, 'GO')).toContain(`NO GO automatique : ${check.label}.`);
    payload.risks = 'Non-conformité identifiée, opération reportée pour correction.';
    expect(validateSeaOperation(payload, 'NO_GO')).toEqual([]);
  });

  it('ignores stale answers and explanations in inapplicable sections', () => {
    const payload = completePayload();
    payload.applicability = { towing: 'no', cargo: 'no', divingSupport: 'no', supplies: 'no' };
    payload.checks.divingMedicalKit = 'no';
    payload.checks.towingAuthorization = 'no';
    payload.checks.cargoStability = 'no';
    payload.supplies.delegated = '';
    payload.towedVesselBoarding.required = '';
    expect(getActiveSeaOperationChecks(payload)).toHaveLength(18);
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    expect(getSeaOperationAssessment(payload).blockingChecks).toEqual([]);
  });

  it.each(SEA_OPERATION_CHECKS.filter((check) => check.justifyNo))('requires an Armement explanation for the source negative: $id', (check) => {
    const payload = completePayload();
    payload.checks[check.id] = 'no';
    expect(getSeaOperationAssessment(payload).missingJustifications.map((item) => item.id)).toContain(check.id);
    expect(validateSeaOperation(payload, 'GO').some((error) => error.startsWith('Une justification'))).toBe(true);
    payload.justifications[check.id] = 'Solution alternative définie et communiquée à l’Armement.';
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    expect(getSeaOperationAssessment(payload).blockingChecks).toEqual([]);
  });

  it('does not invent blocking negatives for non-red towing answers or a non-dangerous cargo', () => {
    const payload = completePayload();
    for (const id of ['towingLimits', 'towingPlan', 'towingInsurance', 'dangerousGoods'] as SeaOperationCheckId[]) payload.checks[id] = 'no';
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
  });

  it('keeps an unanswered active control incomplete', () => {
    const payload = completePayload();
    payload.checks.towingPlan = '';
    expect(getSeaOperationAssessment(payload)).toMatchObject({ status: 'incomplete', canGo: false, completedChecks: 25 });
    expect(getSeaOperationAssessment(payload).unansweredChecks.map((check) => check.id)).toEqual(['towingPlan']);
  });

  it('requires affirmative stock and standing orders confirmations without creating extra automatic NO GO rules', () => {
    const payload = completePayload();
    payload.checks.standingOrders = 'no';
    const assessment = getSeaOperationAssessment(payload);
    expect(assessment.status).toBe('incomplete');
    expect(assessment.blockingChecks).toEqual([]);
    expect(assessment.canGo).toBe(false);
  });

  it.each(SEA_OPERATION_CHECKS.filter((check) => check.yesOnly))('persists a negative $id answer but requires a positive answer for GO', (check) => {
    const payload = completePayload();
    payload.checks[check.id] = 'no';
    expect(isSeaOperationPayload(payload)).toBe(true);
    expect(validateSeaOperation(payload, 'DRAFT')).toEqual([]);
    expect(validateSeaOperation(payload, 'GO')).toContain(`À confirmer : ${check.label}.`);
    expect(getSeaOperationAssessment(payload)).toMatchObject({ canGo: false, status: 'incomplete', blockingChecks: [] });
    payload.risks = 'Ravitaillement ou vérification complémentaire nécessaire.';
    expect(validateSeaOperation(payload, 'NO_GO')).toEqual([]);
  });

  it('allows an interrupted inspection to be signed NO GO with mission, vessel, risks and captain identity', () => {
    const payload = emptySeaOperation();
    payload.project = 'P144';
    payload.vessel.id = '42';
    payload.vessel.name = 'Navire 42';
    payload.risks = 'Dégradation météo, appareillage annulé avant inspection.';
    payload.signature = { captainName: 'Camille Martin', date: '2026-10-16', place: 'Le Havre', acknowledged: true };
    expect(validateSeaOperation(payload, 'NO_GO')).toEqual([]);
    expect(validateSeaOperation(payload, 'GO').length).toBeGreaterThan(0);
    payload.signature.acknowledged = false;
    expect(validateSeaOperation(payload, 'NO_GO')).toContain('Le Capitaine doit confirmer sa signature et sa décision.');
    payload.signature.acknowledged = true;
    payload.risks = ' ';
    expect(validateSeaOperation(payload, 'NO_GO').some((error) => error.includes('motif de NO GO'))).toBe(true);
  });

  it('preserves S-WING through serialization and validates its DAPAQ responsibility', () => {
    const payload = completePayload();
    payload.dapaq = { method: 's_wing', preparedBy: 'captain', agentName: '', agentContact: '' };
    const stored = JSON.parse(JSON.stringify(payload));
    expect(isSeaOperationPayload(stored)).toBe(true);
    expect(validateSeaOperation(stored, 'GO')).toEqual([]);
    payload.dapaq.preparedBy = 'agent';
    expect(validateSeaOperation(payload, 'GO')).toContain('Les coordonnées de l’agent consignataire sont obligatoires.');
    payload.dapaq.agentName = 'Agent'; payload.dapaq.agentContact = 'agent@example.test';
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
  });

  it('accepts Client with a Non applicable DAPAQ and rejects contradictory stored values', () => {
    const payload = completePayload();
    payload.dapaq = { method: 'not_applicable', preparedBy: 'client', agentName: '', agentContact: '' };
    const stored = JSON.parse(JSON.stringify(payload));
    expect(isSeaOperationPayload(stored)).toBe(true);
    expect(validateSeaOperation(stored, 'GO')).toEqual([]);
    payload.dapaq.method = 's_wing';
    expect(isSeaOperationPayload(payload)).toBe(false);
  });

  it('requires the agent contact only when an agent prepares an email DAPAQ', () => {
    const payload = completePayload();
    payload.dapaq = { method: 'email', preparedBy: 'agent', agentName: '', agentContact: '' };
    expect(validateSeaOperation(payload, 'GO')).toEqual(expect.arrayContaining([
      'Le nom de l’agent consignataire est obligatoire.', 'Les coordonnées de l’agent consignataire sont obligatoires.',
    ]));
    payload.dapaq.agentName = 'Agent';
    payload.dapaq.agentContact = 'agent@example.test';
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    payload.dapaq.method = 'nomade';
    expect(validateSeaOperation(payload, 'GO')).toContain('La DAPAQ dans NOMADE doit être préparée par l’Armement ou le Capitaine.');
  });

  it('requires specific remorqué measures only when boarding is needed', () => {
    const payload = completePayload();
    payload.towedVesselBoarding = { required: 'yes', measures: 'specific', details: '' };
    expect(validateSeaOperation(payload, 'GO')).toContain('Le détail des mesures spécifiques sur le remorqué est obligatoire.');
    payload.towedVesselBoarding.details = 'Ronde de sécurité, balisage des zones et EPI vérifiés.';
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    payload.towedVesselBoarding = { required: 'yes', measures: 'sms', details: '' };
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
  });

  it('keeps no-service exclusive and requires required port services to have been notified', () => {
    const payload = completePayload();
    payload.portServices = ['pilotage'];
    expect(validateSeaOperation(payload, 'GO')).toContain('Le Capitaine doit confirmer que les services portuaires obligatoires ont été prévenus.');
    payload.mandatoryServicesNotified = true;
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    payload.portServices.push('none');
    expect(validateSeaOperation(payload, 'DRAFT')).toContain('L’absence de service portuaire ne peut pas être combinée avec un service.');
  });

  it('validates supply ownership and supplier details only for a declared need', () => {
    const payload = completePayload();
    payload.supplies = { delegated: 'no', shipchandlerName: '', shipchandlerContact: '', items: ['drinkingWater'], suppliers: '', customerAccountsPrepared: false };
    expect(validateSeaOperation(payload, 'GO')).toContain('La liste des fournisseurs est obligatoire.');
    payload.supplies.suppliers = 'Eau potable : fournisseur du port';
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    payload.supplies.items = [];
    expect(validateSeaOperation(payload, 'GO')).toContain('Au moins un besoin d’approvisionnement / avitaillement doit être identifié.');
  });

  it('requires complete special-personnel contacts only for inserted people', () => {
    const payload = completePayload();
    payload.specialPersonnel = [{ name: 'Personne embarquée', phone: '' }];
    expect(validateSeaOperation(payload, 'GO')).toContain('Le téléphone du personnel spécial n° 1 est obligatoire.');
    payload.specialPersonnel[0].phone = '+33 6 00 00 00 00';
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
  });

  it('requires passage-plan points and accepts the source same-day ETA time', () => {
    const payload = completePayload();
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    payload.waypoints[0].eta = '25:00';
    expect(validateSeaOperation(payload, 'GO').some((error) => error.includes('HH:mm'))).toBe(true);
    payload.waypoints[0].eta = '2026-10-16T09:00';
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    payload.waypoints = [];
    expect(validateSeaOperation(payload, 'GO')).toContain('Le Passage Plan doit comporter au moins un point.');
  });

  it('rejects reversed voyage times and impossible signature dates', () => {
    const payload = completePayload();
    payload.vessel.eta = '2026-10-15T17:00';
    expect(validateSeaOperation(payload, 'DRAFT')).toContain('L’ETA ne peut pas précéder l’ETD.');
    payload.signature.date = '2026-02-31';
    expect(validateSeaOperation(payload, 'GO')).toContain('La date de signature doit être valide.');
  });

  it.each([['95° N', '0 E'], ['49 N', '181° O'], ['49°60 N', '1 O'], ['49 W', '1 E']])('rejects invalid coordinates %s, %s for GO only', (latitude, longitude) => {
    const payload = completePayload();
    Object.assign(payload.waypoints[0], { latitude, longitude });
    payload.risks = 'Route non vérifiée';
    expect(validateSeaOperation(payload, 'GO')).toEqual([expect.stringMatching(/latitude|longitude/)]);
    expect(validateSeaOperation(payload, 'DRAFT')).toEqual([]);
    expect(validateSeaOperation(payload, 'NO_GO')).toEqual([]);
    expect(isSeaOperationPayload(JSON.parse(JSON.stringify(payload)))).toBe(true);
    expect(payload.decision).toBe('GO');
  });

  it.each([
    ['08:00', '13:00', '12:00', '17:00'],
    ['2026-10-16T08:00', '2026-10-16T13:00', '2026-10-16T12:00', '2026-10-16T17:00'],
    ['2026-10-16T06:00Z', '2026-10-16T11:00Z', '2026-10-16T12:00+02:00', '2026-10-16T17:00'],
  ])('checks every intermediate leg from %s in actual chronological order', (...times) => {
    const payload = completePayload();
    payload.waypoints = times.map((eta, index) => ({ ...payload.waypoints[0], id: String(index), eta }));
    payload.risks = 'Route non vérifiée';
    expect(validateSeaOperation(payload, 'GO').join(' ')).toContain('point n° 3');
    expect(validateSeaOperation(payload, 'DRAFT')).toEqual([]);
    expect(validateSeaOperation(payload, 'NO_GO')).toEqual([]);
  });

  it('supports ordered offsets, equal minutes and legacy times across midnight without guessing a day on longer voyages', () => {
    const payload = completePayload();
    payload.vessel.etd = '2026-10-16T22:00'; payload.vessel.eta = '2026-10-17T03:00';
    payload.waypoints = ['23:55', '00:05', '2026-10-16T22:05Z', '2026-10-17T01:00+02:00'].map((eta, index) => ({ ...payload.waypoints[0], id: String(index), eta }));
    expect(validateSeaOperation(payload, 'GO')).toEqual([]);
    expect(payload.waypoints[1].eta).toBe('00:05');
    payload.waypoints = [payload.waypoints[1]];
    payload.vessel.eta = '2026-10-18T03:00';
    expect(validateSeaOperation(payload, 'GO').join(' ')).toContain('précisez le jour');
  });

  it.each(['2026-03-29T02:30', '2026-10-25T02:30', '2026-02-30T12:00', '2026-10-16T24:00', '2026-10-16T12:00+15:00'])('refuses impossible or ambiguous dates %s on a GO', eta => {
    const payload = completePayload();
    payload.waypoints[0].eta = eta;
    expect(validateSeaOperation(payload, 'GO').join(' ')).toContain('non ambiguës');
    payload.vessel.etd = eta;
    expect(validateSeaOperation(payload, 'GO').join(' ')).toContain('L’ETD');
  });

  it.each(['2026-10-16T07:59', '2026-10-16T17:01', '2026-10-16T15:01Z'])('requires the full waypoint ETA %s to fall within the voyage', eta => {
    const payload = completePayload();
    payload.waypoints[0].eta = eta;
    expect(validateSeaOperation(payload, 'GO')).toHaveLength(1);
  });
});
