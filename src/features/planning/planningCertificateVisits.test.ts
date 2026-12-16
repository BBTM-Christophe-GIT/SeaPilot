import { describe, expect, it } from 'vitest';
import { planningCertificateVisits, type CertificateVisitRow } from './planningCertificateVisits';

const vessel = { id: 8, name: 'LE ROZEL', acronym: 'LRZ', active: true };
const certificate = { vessel_id: 8, vessel_name: 'LE ROZEL', document_title: 'Extincteurs', title: 'Rapport', is_active_fleet: true };
const visit: CertificateVisitRow = {
  id: 13, certificate_id: 912, updated_at: '2025-12-10T11:22:33.123456Z', certificate, status: 'planned', location: null,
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
      { startsOn: '2026-01-03', endsOn: '2026-01-03', vesselId: 8, appointments: [{ provider: '', contactName: '', contactPhone: '', contactEmail: '' }] },
    ]);
    expect(planningCertificateVisits([legacy], [vessel, { ...vessel, id: 9 }], false)).toEqual([]);
  });

  it.each([
    ['  élise   de la tour  ', 'Élise DE LA TOUR'],
    ['jean-pierre Martin', 'Jean-Pierre MARTIN'],
    ['Anna Maria LE GALL', 'Anna Maria LE GALL'],
    ['LE GALL Élodie', 'Élodie LE GALL'],
    ['Dupont, maëlys', 'Maëlys DUPONT'],
  ])('formats the assigned contact %s without losing accents, compound names or the phone prefix', (full_name, contactName) => {
    const assignments = [{
      scheduled_start: visit.scheduled_start, scheduled_end: null, provider: { name: 'SERVAUX' },
      contact: { full_name, phone: ' +33 6 00 00 00 00 ', email: ' agent@example.test ' },
    }];
    const [marker] = planningCertificateVisits([{ ...visit, assignments }], [vessel], false);
    expect(marker.appointments[0]).toMatchObject({
      provider: 'SERVAUX', contactName, contactPhone: '+33 6 00 00 00 00', contactEmail: 'agent@example.test',
    });
  });

  it('keeps each contact on its own slot and keeps the visit when the contact is hidden', () => {
    const slot = { scheduled_start: visit.scheduled_start, scheduled_end: null };
    const assignments = [
      { ...slot, provider: { name: 'A' }, contact: [{ full_name: 'Louis Durand', phone: null, email: 'agent@example.test' }] },
      { ...slot, provider: { name: 'B' }, contact: null },
      { ...slot, provider: null, contact: [] },
    ];
    const [marker] = planningCertificateVisits([{ ...visit, assignments }], [vessel], false);
    expect(marker.appointments).toMatchObject([
      { provider: 'A', contactName: 'Louis DURAND', contactPhone: '', contactEmail: 'agent@example.test' },
      { provider: 'B', contactName: '', contactPhone: '', contactEmail: '' },
      { provider: '', contactName: '', contactPhone: '', contactEmail: '' },
    ]);
  });

  it('uses the general provider channels only when no contact was selected', () => {
    const provider = { name: 'A', phone: ' +33 2 00 00 00 00 ', company_email: ' desk@example.test ' };
    const slot = { scheduled_start: visit.scheduled_start, scheduled_end: null, contact: null, provider };
    const assignments = [
      { ...slot, contact_id: null },
      { ...slot, contact_id: 3 },
      { ...slot, contact_id: 5, contact: { full_name: 'Marie GALL', phone: null, email: 'marie@example.test' } },
      { ...slot, contact_id: null, provider: null },
    ];
    const [marker] = planningCertificateVisits([{ ...visit, assignments }], [vessel], false);
    expect(marker.appointments).toMatchObject([
      { contactName: 'Contact général', contactPhone: '+33 2 00 00 00 00', contactEmail: 'desk@example.test' },
      { contactName: '', contactPhone: '', contactEmail: '' },
      { contactName: 'Marie GALL', contactPhone: '', contactEmail: 'marie@example.test' },
      { contactName: '', contactPhone: '', contactEmail: '' },
    ]);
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
    expect(markers.every((marker) => marker.visitId === visit.id && marker.updatedAt === visit.updated_at)).toBe(true);
  });
});
