import { describe, expect, it, vi } from 'vitest';
import { fetchFleetCertificates, type FleetCertificateRecord } from '../fleetCertificates/fleetCertificateQueries';
import { fetchPortCallCaptainContact, fetchPortCallCertificates, fetchPortCallProjects } from './portCallData';

vi.mock(import('../fleetCertificates/fleetCertificateQueries'), async (importOriginal) => ({
  ...await importOriginal(),
  fetchFleetCertificates: vi.fn(),
}));

describe('données de la demande d’escale', () => {
  it('demande uniquement les coordonnées du capitaine de la bordée sélectionnée', async () => {
    const request = { projectId: 7, vesselId: 11, date: '2026-12-02', watchGroup: 'Bordée 2' };
    const rpc = vi.fn().mockResolvedValueOnce({ data: [{ phone: ' +33 1 11 11 11 11 ', email: null }], error: null })
      .mockResolvedValueOnce({ data: [], error: null });
    const client = { rpc } as never;
    await expect(fetchPortCallCaptainContact(client, request)).resolves.toEqual({ phone: '+33 1 11 11 11 11', email: '' });
    expect(rpc).toHaveBeenLastCalledWith('port_call_captain_contact', {
      p_project_id: 7, p_vessel_id: 11, p_date: '2026-12-02', p_watch_group: 'Bordée 2',
    });
    await expect(fetchPortCallCaptainContact(client, request)).resolves.toBeNull();
    await expect(fetchPortCallCaptainContact(client, { ...request, watchGroup: '' })).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('sépare le quai indiqué et préserve le nom des ports composés', async () => {
    const shared = { label: 'Projet', starts_on: '2026-12-02', ends_on: '2026-12-03', departure_port: 'Brest',
      vessels: [{ id: 2, name: 'Suroit', lengthOverall: '18.60', phone: '', email: '' },
        { id: 1, name: 'Landemer', lengthOverall: '19.50', phone: '', email: 'landemer@example.invalid' }] };
    const rpc = vi.fn().mockResolvedValue({ data: [
      { ...shared, id: 1, arrival_port: 'Le Havre (Quai de l’Europe)' },
      { ...shared, id: 2, arrival_port: 'Nantes – Saint-Nazaire' },
      { ...shared, id: 3, arrival_port: 'Le Havre — Quai d’Asie (A)' },
    ], error: null });
    const rows = await fetchPortCallProjects({ rpc } as never);
    expect(rpc).toHaveBeenCalledWith('port_call_projects');
    expect(rows).toMatchObject([
      { arrivalPort: 'Le Havre', arrivalQuay: 'Quai de l’Europe', vessels: [{ id: 1 }, { id: 2 }] },
      { arrivalPort: 'Nantes – Saint-Nazaire', arrivalQuay: '' },
      { arrivalPort: 'Le Havre', arrivalQuay: 'Quai d’Asie (A)' },
    ]);
  });

  it('priorise le certificat actuel et sélectionne toutes les assurances de la catégorie', async () => {
    function certificate(id: number, title: string, categoryKey = '03-titres') {
      return {
        id, title, documentTitle: title, storageBucket: 'fleet-certificates',
        storagePath: `test/${id}.pdf`, status: 'valid', issuedOn: '2026-01-01', expiresOn: '',
        categoryKey, categoryLabel: '', updatedAt: '2026-01-02T10:00:00Z',
      } as FleetCertificateRecord;
    }
    const current = certificate(1, 'Certificat d’enregistrement de navire');
    const previous = certificate(2, 'Acte de Francisation');
    const insurance = certificate(3, 'Responsabilité civile', '04-assurance');
    const other = certificate(4, 'Flottabilité');
    const client = {} as never;
    vi.mocked(fetchFleetCertificates).mockResolvedValue([previous, insurance, other, current]);
    await expect(fetchPortCallCertificates(client, 23)).resolves.toMatchObject([
      { id: 1, kind: 'registration', available: true },
      { id: 3, kind: 'insurance', available: true },
    ]);
    vi.mocked(fetchFleetCertificates).mockResolvedValue([previous, { ...current, storagePath: '' }]);
    await expect(fetchPortCallCertificates(client, 23)).resolves.toMatchObject([
      { id: 2, kind: 'registration', name: 'Acte de Francisation', available: true },
    ]);
    expect(fetchFleetCertificates).toHaveBeenCalledWith(client, 23);
  });
});
