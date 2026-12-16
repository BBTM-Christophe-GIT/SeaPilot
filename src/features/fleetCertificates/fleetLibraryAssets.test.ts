import { describe, expect, it } from 'vitest';
import type { FleetVessel } from '../fleet/fleetQueries';
import type { FleetCertificateRecord } from './fleetCertificateQueries';
import { filterFleetLibraryAssets } from './fleetLibraryAssets';

const vessel = {
  id: 1, companyId: 7, name: "L'ÎLE DE FRANCE", acronym: 'IDF', lengthOverall: '16', assetKind: 'vessel', active: true,
  registrationPort: 'Sète', registrationNumber: 'ST-135', imoNumber: '7654321',
} as FleetVessel;
const empty = { ...vessel, id: 2, name: 'ZÉPHYR', acronym: 'ZEP', lengthOverall: '30.5' };
const report = {
  id: 11, companyId: 7, vesselId: 1, vesselName: vessel.name, vesselAcronym: 'IDF',
  categoryLabel: '08 - Levage', documentTitle: 'Vérification des remorques',
  fileName: 'LEV-287.pdf', originalFileName: 'Contrôle octobre.pdf',
} as FleetCertificateRecord;
const permit = { ...report, id: 12, documentTitle: 'Permis', categoryLabel: 'Navigation', fileName: 'PER.pdf', originalFileName: '' };
const filters = {
  assets: [vessel, empty], certificates: [report, permit], kind: 'vessel',
  search: '', includeArchived: false, documentsOnly: false,
} as const;

describe('filterFleetLibraryAssets', () => {
  it('conserve les navires sans document, par longueur décroissante, sauf si un filtre documentaire est actif', () => {
    expect(filterFleetLibraryAssets(filters).assets).toEqual([empty, vessel]);
    expect(filterFleetLibraryAssets({ ...filters, search: 'zephyr' })).toEqual({ assets: [empty], certificates: [] });
    expect(filterFleetLibraryAssets({ ...filters, documentsOnly: true }).assets).toEqual([vessel]);
    expect(filterFleetLibraryAssets({ ...filters, documentsOnly: true, search: 'zephyr' }).assets).toEqual([]);
  });

  it.each(['l’ile', 'idf', 'sete', 'st 135', 'IMO 7654321'])('retrouve tout le dossier par la fiche (%s)', (search) => {
    expect(filterFleetLibraryAssets({ ...filters, assets: [vessel], search }))
      .toEqual({ assets: [vessel], certificates: [report, permit] });
  });

  it.each(['verification', 'levage', 'lev-287', 'controle octobre'])('limite les résultats aux pièces correspondantes (%s)', (search) => {
    expect(filterFleetLibraryAssets({ ...filters, search })).toEqual({ assets: [vessel], certificates: [report] });
  });

  it('privilégie l’identifiant et rattache un ancien nom unique de la même société sans modifier les données', () => {
    const renamed = Object.freeze({ ...report, vesselName: empty.name });
    const legacy = Object.freeze({ ...permit, vesselId: null, vesselName: ' l’ile-de-france ' });
    const otherCompany = { ...vessel, id: 3, companyId: 8 };
    const result = filterFleetLibraryAssets({ ...filters, assets: [vessel, empty, otherCompany], certificates: [renamed, legacy] });
    expect(result.certificates).toEqual([report, permit]);
  });

  it('conserve les pièces sans fiche et ne résout ni les homonymes ni les identifiants absents du référentiel', () => {
    const archived = { ...vessel, active: false, id: 3 };
    const orphans = [
      { ...report, vesselId: null }, { ...permit, vesselId: 99 },
      { ...report, id: 13, companyId: 9 }, { ...permit, id: 14, vesselId: null, companyId: 9 },
    ];
    expect(filterFleetLibraryAssets({ ...filters, assets: [vessel, archived], certificates: orphans, documentsOnly: true }))
      .toEqual({ assets: [], certificates: orphans });
  });

  it('respecte les onglets et la visibilité des éléments retirés, y compris les pièces sans fiche', () => {
    const office = { ...vessel, id: 3, name: 'Siège', assetKind: 'office', active: false } as const;
    const officeDocument = { ...report, vesselId: 3, vesselName: office.name };
    const quayDocument = { ...permit, vesselId: null, vesselName: 'Yard - Le Havre' };
    const input = { ...filters, assets: [vessel, office], certificates: [officeDocument, quayDocument] };
    expect(filterFleetLibraryAssets(input)).toEqual({ assets: [vessel], certificates: [] });
    expect(filterFleetLibraryAssets({ ...input, kind: 'office' })).toEqual({ assets: [], certificates: [] });
    expect(filterFleetLibraryAssets({ ...input, kind: 'office', includeArchived: true }))
      .toEqual({ assets: [office], certificates: [officeDocument] });
    expect(filterFleetLibraryAssets({ ...input, kind: 'quay' })).toEqual({ assets: [], certificates: [quayDocument] });
  });
});
