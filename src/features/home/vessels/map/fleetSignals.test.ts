import { expect, it } from 'vitest';
import type { VesselFix } from '../../../seaOperations/seaOperationVesselPositions';
import { marineTrafficUrl, shiptrailUrl, vesselSignal } from './fleetSignals';

const now = Date.parse('2026-12-26T14:00:00Z');
const fix: VesselFix = { vessel_id: 1, latitude: null, longitude: null, version: 0, can_edit: true, changed_at: null,
  ais_latitude: 49, ais_longitude: -1, ais_provider: 'vesselfinder', ais_mmsi: '228000001', ais_observed_at: '2026-12-26T13:40:00Z' };

it('date le signal en heure de Paris et distingue position récente et archive au seuil de 30 minutes', () => {
  expect(vesselSignal(fix, now)).toMatchObject({ fresh: true, label: expect.stringContaining('14:40'),
    url: 'https://www.vesselfinder.com/vessels/details/228000001', freshUntil: now + 10 * 60_000 });
  expect(vesselSignal(fix, now + 10 * 60_000)).toMatchObject({ fresh: false });
  expect(vesselSignal(fix, now + 70 * 86400_000)).toMatchObject({ fresh: false, date: '26/12/26', latitude: 49, longitude: -1 });
});

it('ne construit aucun lien ni repère avec une observation incohérente', () => {
  for (const invalid of [{ ais_latitude: 91 }, { ais_longitude: NaN }, { ais_longitude: null },
    { ais_latitude: 0, ais_longitude: 0 }, { ais_observed_at: '2026-12-26T14:01:01Z' },
    { ais_observed_at: '1970-01-01T00:00:00Z' }, { ais_observed_at: '???' }, { ais_mmsi: '../x' }, { ais_provider: null }]) {
    expect(vesselSignal({ ...fix, ...invalid }, now)).toBeUndefined();
  }
});

it('compare les heures de mesure GPS et AIS et rejette un GPS invalide sans perdre le signal radio', () => {
  const gps = { gps_latitude: 50, gps_longitude: 0.4, gps_observed_at: '2026-12-26T13:59:00Z' };
  expect(vesselSignal({ ...fix, ...gps }, now)).toMatchObject({
    kind: 'GPS', latitude: 50, longitude: 0.4, fresh: true, aisLabel: expect.stringContaining('14:40'),
  });
  expect(vesselSignal({ ...fix, ...gps, ais_mmsi: null }, now + 31 * 60_000))
    .toMatchObject({ kind: 'GPS', fresh: false, aisLabel: undefined });
  for (const invalid of [{ gps_observed_at: '2026-12-26T13:39:00Z' }, { gps_observed_at: '2026-12-26T14:10:00Z' },
    { gps_latitude: 92 }, { gps_latitude: 0, gps_longitude: 0 }, { gps_observed_at: fix.ais_observed_at }]) {
    expect(vesselSignal({ ...fix, ...gps, ...invalid }, now)).toMatchObject({ kind: 'AIS', latitude: 49 });
  }
});

it.each(['marinetraffic', 'kpler'] as const)('conserve le GPS plus récent et donne priorité à %s à heure égale', ais_provider => {
  const signals = { ...fix, ais_provider, gps_latitude: 50, gps_longitude: 1 };
  expect(vesselSignal({ ...signals, gps_observed_at: '2026-12-26T13:41:00Z' }, now)).toMatchObject({ kind: 'GPS', latitude: 50 });
  expect(vesselSignal({ ...signals, gps_observed_at: fix.ais_observed_at }, now)).toMatchObject({
    kind: 'AIS', latitude: 49, provider: ais_provider === 'marinetraffic' ? 'MarineTraffic' : 'Kpler AIS',
  });
});

it('ouvre la fiche Shiptrail directement par MMSI et ignore les noms ou identifiants invalides', () => {
  const url = 'https://shiptrail.io/vessel/228000001';
  expect(shiptrailUrl(' 228000001 ')).toBe(url);
  expect(vesselSignal({ ...fix, ais_provider: 'shiptrail', ais_mmsi: ' 228000001 ' }, now)?.url).toBe(url);
  for (const invalid of [undefined, null, '', 'GOURY', 228000001, '228 000 001', '../228000001', '228000001?', '922000000']) {
    expect(shiptrailUrl(invalid)).toBeUndefined();
  }
});

it('ouvre la carte MarineTraffic du bon MMSI et ignore les identifiants invalides', () => {
  expect(marineTrafficUrl('228467700')).toContain('/shipid:402837/');
  expect(marineTrafficUrl('227485930')).toContain('/shipid:4927515/');
  expect(marineTrafficUrl('228505800')).toContain('/shipid:190052/');
  expect(marineTrafficUrl('228000001')).toContain('/mmsi:228000001');
  expect(marineTrafficUrl('228505800?')).toBeUndefined();
});
