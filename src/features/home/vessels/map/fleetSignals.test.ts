import { expect, it } from 'vitest';
import type { VesselFix } from '../../../seaOperations/seaOperationVesselPositions';
import { vesselSignal } from './fleetSignals';

const now = Date.parse('2026-12-26T14:00:00Z');
const fix: VesselFix = { vessel_id: 1, latitude: null, longitude: null, version: 0, can_edit: true, changed_at: null,
  ais_latitude: 49, ais_longitude: -1, ais_provider: 'vesselfinder', ais_mmsi: '228000001', ais_observed_at: '2026-12-26T13:40:00Z' };

it('date le signal en heure de Paris et distingue position récente et archive au seuil de 30 minutes', () => {
  expect(vesselSignal(fix, now)).toMatchObject({ fresh: true, label: expect.stringContaining('14:40'),
    url: 'https://www.vesselfinder.com/vessels/details/228000001', expires: now + 10 * 60_000 });
  expect(vesselSignal(fix, now + 10 * 60_000)).toMatchObject({ fresh: false });
  expect(vesselSignal(fix, now + 7 * 86400_000)).toBeUndefined();
});

it('ne construit aucun lien ni repère avec une observation incohérente', () => {
  for (const invalid of [{ ais_latitude: 91 }, { ais_longitude: NaN }, { ais_longitude: null },
    { ais_latitude: 0, ais_longitude: 0 }, { ais_observed_at: '2026-12-26T14:01:01Z' },
    { ais_observed_at: '???' }, { ais_mmsi: '../x' }, { ais_provider: null }]) {
    expect(vesselSignal({ ...fix, ...invalid }, now)).toBeUndefined();
  }
});
