import { describe, expect, it } from 'vitest';
import { fetchPlanningCertificates } from '../planning/planningQueries';
import { fetchProjectVesselCertificates } from '../projects/projectQueries';
import { fetchFleetCertificates } from './fleetCertificateQueries';

function fleetClient() {
  const vessel = { vessel_id: 7, vessel_name: 'Navire A', is_active_fleet: true };
  const lifting = { ...vessel, category_key: '08-3-accessoires-levage', title: 'Registre des Accessoires de Levage' };
  const towing = { ...vessel, category_key: '08-5-remorques', title: 'Registre de suivi des remorques' };
  const rows = [
    { ...lifting, id: 1, is_active_fleet: false },
    { ...lifting, id: 2 },
    { ...towing, id: 3, is_active_fleet: false },
    { ...towing, id: 4 },
    { ...lifting, id: 5, title: 'Certificat individuel de manille' },
    { ...lifting, id: 6, vessel_id: 8, vessel_name: 'Navire B' },
  ];
  return {
    from(table: string) {
      expect(table).toBe('fleet_certificates');
      return {
        data: rows,
        error: null,
        select() { return this; },
        order() { return this; },
        eq(field: keyof typeof rows[number], value: unknown) {
          this.data = this.data.filter((row) => row[field] === value);
          return this;
        },
      };
    },
  };
}

describe('current inspection reports in the fleet library', () => {
  it('excludes superseded reports from certificate links, the library and planning alerts', async () => {
    const client = fleetClient();
    const certificates = await fetchFleetCertificates(client as never);
    const planning = await fetchPlanningCertificates(client as never);
    expect(certificates.map(({ id }) => id)).toEqual([2, 4, 5, 6]);
    expect(planning.map(({ id }) => id)).toEqual([2, 4, 5, 6]);
  });

  it('keeps both active registers and unrelated certificates on the selected vessel only', async () => {
    const client = fleetClient();
    const certificates = await fetchFleetCertificates(client as never, 7);
    const project = await fetchProjectVesselCertificates(client as never, 7);
    expect(certificates.map(({ id }) => id)).toEqual([2, 4, 5]);
    expect(project.map(({ id }) => id)).toEqual([2, 4, 5]);
  });
});
