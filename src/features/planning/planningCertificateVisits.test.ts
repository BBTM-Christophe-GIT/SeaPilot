import { describe, expect, it } from 'vitest';
import { planningCertificateVisits, type CertificateVisitRow } from './planningCertificateVisits';

const vessel = { id: 8, name: 'LE ROZEL', acronym: 'LRZ', active: true };
const certificate = { vessel_id: 8, vessel_name: 'LE ROZEL', document_title: 'Extincteurs', title: 'Rapport', is_active_fleet: true };
const visit: CertificateVisitRow = {
  id: 13, certificate_id: 912, certificate, status: 'planned', location: null,
  scheduled_start: '2026-01-02T23:30:00Z', scheduled_end: null, assignments: null,
};

describe('Visits from fleet certificates', () => {
  it('keeps only ongoing plans on visible ships and skips missing or hidden relations', () => {
    const rows = [
      { ...visit, certificate: null },
      { ...visit, certificate: { ...certificate, is_active_fleet: false } },
      { ...visit, certificate: [{ ...certificate, vessel_id: 9 }] },
      { ...visit, status: 'completed' }, { ...visit, status: 'cancelled' },
      { ...visit, scheduled_start: 'invalid' },
      { ...visit, scheduled_end: '2026-01-01T23:30:00Z' },
    ];
    expect(planningCertificateVisits(rows, [vessel], false)).toEqual([]);
    expect(planningCertificateVisits([visit], [{ ...vessel, active: false }], false)).toEqual([]);
  });

  it('uses the parent date in France for a legacy certificate without a provider or vessel ID only on a unique name match', () => {
    const legacy = { ...visit, certificate: [{ ...certificate, vessel_id: null, vessel_name: 'Le Rozel' }] };
    expect(planningCertificateVisits([legacy], [vessel], false)).toMatchObject([
      { startsOn: '2026-01-03', endsOn: '2026-01-03', vesselId: 8, appointments: [{ provider: '' }] },
    ]);
    expect(planningCertificateVisits([legacy], [vessel, { ...vessel, id: 9 }], false)).toEqual([]);
  });

  it('groups same-day providers by visit without filling the days between separate appointments', () => {
    const assignments = [
      { scheduled_start: '2026-01-06T09:00:00Z', scheduled_end: '2026-01-06T10:00:00Z', provider: null },
      { scheduled_start: '2026-01-03T08:30:00Z', scheduled_end: '2026-01-03T10:00:00Z', provider: [{ name: 'B' }] },
      { scheduled_start: '2026-01-02T23:30:00Z', scheduled_end: '2026-01-03T08:00:00Z', provider: { name: 'A' } },
    ];
    const markers = planningCertificateVisits([{ ...visit, assignments }], [vessel], false);
    expect(markers).toMatchObject([
      { startsOn: '2026-01-03', endsOn: '2026-01-03', appointments: [{ provider: 'A' }, { provider: 'B' }] },
      { startsOn: '2026-01-06', endsOn: '2026-01-06', appointments: [{ provider: '' }] },
    ]);
    expect(markers[0].key).not.toBe(markers[1].key);
  });
});
