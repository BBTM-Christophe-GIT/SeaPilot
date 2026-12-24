import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import JSZip from 'jszip';
import { emptyProjectLocationPlan } from './projectLocation';
import { emptySeaOperationWaypoint } from '../seaOperations/seaOperationModel';
import * as projectLocationPdf from './projectLocationPdf';
import { describe, expect, it, vi } from 'vitest';
import type { ClientRecord, ProjectContractRecord, ProjectRecord } from './projectQueries';
import { COMMERCIAL_QUOTE_DURATION_DAYS_KEY } from './projectCommercialOffer';
import { QUOTE_FUEL_INCLUDED } from './projectQuoteTerms';
import {
  buildGeneratedDocumentFileName,
  buildBareboatTemplateFields,
  buildProjectBimcoP144PdfFields,
  buildProjectOfferRows,
  buildProjectSupplytimePdfFields,
  buildTowageTemplateFields,
  formatOfferGenerationDate,
  generateProjectDocument,
  PROJECT_OFFER_TRANSLATIONS,
} from './projectDocumentGeneration';

vi.mock('./projectPdfRichText', () => ({
  renderProjectPdfRichText: vi.fn(async () => ({
    height: 120,
    toDataURL: () => 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4XmP4DwQACfsD/YcUtbcAAAAASUVORK5CYII=',
    width: 960,
  })),
}));

const project: ProjectRecord = {
  id: 901,
  title: 'Campagne / Atlantique',
  projectCode: 'P1107',
  clientId: 50,
  clientSharePointItemId: '50',
  clientName: 'Ifremer',
  primaryVesselId: 12,
  primaryVesselSharePointItemId: '12',
  primaryVesselName: 'COTENTIN',
  secondaryVesselId: null,
  secondaryVesselSharePointItemId: '',
  secondaryVesselName: '',
  startsOn: '2026-07-01',
  endsOn: '2026-07-15',
  deliveryAt: '2026-07-01T08:00:00+02:00',
  redeliveryAt: '2026-07-15T18:00:00+02:00',
  charterStartsAt: '2026-07-01T08:00:00+02:00',
  charterEndsAt: '2026-07-15T18:00:00+02:00',
  deliveryPort: 'Brest',
  redeliveryPort: 'Nantes - Saint-Nazaire',
  contractType: 'SUPPLYTIME 2017',
  operationArea: 'Atlantique Nord',
  isRovSupport: true,
  isDivingSupport: false,
  status: 'Offre transmise',
  description: 'Campagne bathymétrique',
  sourceLabel: 'sharepoint',
  sharePointListTitle: 'BBTM - Projets',
  sharePointItemId: '901',
  sourceModifiedAt: '2026-07-14T12:00:00Z',
  archivedAt: '',
  updatedAt: '2026-07-16T08:00:00Z',
};

describe('optional location in every supported contract PDF', () => {
  it('forwards the retained manual map frame and commercial ports to the appendix without changing the saved plan', async () => {
    const logo = await readFile(resolve('public/bbtm-report-logo.png'));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(logo, { status: 200 }));
    const appendix = new Blob(['appendix fixture'], { type: 'application/pdf' });
    const append = vi.spyOn(projectLocationPdf, 'appendProjectLocationPdf').mockResolvedValue(appendix);
    const plan = { ...emptyProjectLocationPlan(), includeInPdf: true, mapViewport: { centerLatitude: 49.654321, centerLongitude: -1.789012, longitudeSpan: .023456789 },
      points: [{ ...emptySeaOperationWaypoint('isolated-only'), latitude: '49.65', longitude: '-1.62' }] };
    const original = structuredClone(plan);
    try {
      const result = await generateProjectDocument('offer', { project: { ...project, locationPlan: plan } });
      expect(result.blob).toBe(appendix);
      expect(append).toHaveBeenCalledWith(expect.any(Blob), plan, expect.objectContaining({ departurePort: project.deliveryPort, arrivalPort: project.redeliveryPort }));
      expect(append.mock.calls[0][1]).toEqual(expect.objectContaining({ mapViewport: plan.mapViewport }));
      expect(plan).toEqual(original);
    } finally { append.mockRestore(); fetchMock.mockRestore(); }
  });
  it.each(['offer', 'towage_contract', 'bareboat_charter', 'bimco_supplytime'] as const)('appends only after explicit opt-in (%s)', async kind => {
    const logo = await readFile(resolve('public/bbtm-report-logo.png'));
    const partTwo = await readFile(resolve('public/templates/bimco-p144-part-ii.pdf'));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => new Response(String(url).endsWith('bimco-p144-part-ii.pdf') ? partTwo : logo, { status: 200 }));
    const plan = emptyProjectLocationPlan();
    plan.points = [{ ...emptySeaOperationWaypoint('isolated-only'), number: '1', descriptionVhf: 'POINT-ANNEXE', latitude: '49.65', longitude: '-1.62' }];
    try {
      const absent = await generateProjectDocument(kind, { project });
      const unchecked = await generateProjectDocument(kind, { project: { ...project, locationPlan: plan } });
      const checked = await generateProjectDocument(kind, { project: { ...project, locationPlan: { ...plan, includeInPdf: true } } });
      const documents = await Promise.all([absent, unchecked, checked].map(async result => PDFDocument.load(await result.blob.arrayBuffer())));
      expect(documents[1].getPageCount()).toBe(documents[0].getPageCount());
      expect(documents[2].getPageCount()).toBeGreaterThan(documents[0].getPageCount());
      expect(documents[2].getPages().at(-1)!.getWidth()).toBeGreaterThan(documents[2].getPages().at(-1)!.getHeight());
      expect(checked.fileName).toBe(absent.fileName);
      expect(documents[2].getPages().slice(0, documents[0].getPageCount()).map(page => page.getSize())).toEqual(documents[0].getPages().map(page => page.getSize()));
    } finally { fetchMock.mockRestore(); }
  }, 20_000);
});

const contract: ProjectContractRecord = {
  id: 1,
  projectId: 901,
  ownerIdentity: 'BBTM, Cherbourg',
  vesselAssignmentLimit: '',
  extensionCount: 2,
  extensionDuration: 5,
  extensionUnit: 'jours',
  autoExtensionPeriod: 'Voyage',
  maxExtensionDays: 10,
  mobilisationFee: 2000,
  demobilisationFee: 1000,
  feeCurrency: 'EUR',
  charterHire: 12000,
  extensionHire: 13000,
  hireCurrency: 'EUR',
  hireUnit: 'jour',
  maxAuditPeriod: '30 jours',
  supplytimeSchemaVersion: 'supplytime-2017-v1',
  supplytimeData: {
    box02_charterers: 'Ifremer, Brest',
    box09_period: '15 jours fermes',
    box19_special_fuel: "A la charge de l'affréteur",
    box20_charter_hire: 'ancienne valeur',
    box22_invoice_remittance: 'Facturation mensuelle',
    box23_payment: '30 jours fin de mois',
  },
  sourceLabel: 'sharepoint',
  sharePointListTitle: 'BBTM - Projets',
  sharePointItemId: '901',
  sourceModifiedAt: '2026-07-14T12:00:00Z',
  archivedAt: '',
};

const client = { id: 50, name: 'Ifremer', representedBy: 'Claire MARTIN' } as ClientRecord;

describe('projectDocumentGeneration', () => {
  it('rebuilds the historical SharePoint offer headings from canonical BBTM values', () => {
    const rows = Object.fromEntries(buildProjectOfferRows({ client, contract, project }).map((row) => [row.label, row.value]));
    expect(rows).toMatchObject({
      Client: 'Ifremer',
      'Represented by': 'Claire MARTIN',
      Project: 'P1107 - Campagne / Atlantique',
      'Contract form': 'SUPPLYTIME 2017',
      Duties: 'Campagne bathymétrique',
      'Port of Delivery': 'Brest\nFR BES',
      'Port of Redelivery': 'Nantes - Saint-Nazaire\nFR NTE',
      'Mobilization costs HT': '2 000 € HT',
      'Demobilization costs HT': '1 000 € HT',
      'Day rate extension': '13 000 € HT / Jour',
      'Durées optionnelles': '2 x 5 jours',
      Fuel: "A la charge de l'affréteur",
      'Invoicing period': 'Facturation mensuelle',
      'Payment terms': '30 jours fin de mois',
    });
  });

  it.each([0, 1700])('keeps positive standby rates only on the BIMCO contract (standby %s)', (standbyHire) => {
    const input = {
      client,
      contract: {
        ...contract,
        hirePeriods: [{
          id: 1,
          projectId: project.id,
          contractId: contract.id,
          startsOn: '2026-07-01',
          endsOn: '',
          charterHire: 2200,
          standbyHire,
          weatherStandbyHire: 2500,
          hireCurrency: 'EUR',
          hireUnit: 'jour',
        }],
      },
      project,
    };
    const rows = buildProjectOfferRows(input);
    const dayRate = rows.find((row) => row.label === 'Day rate normal')?.value;

    expect(dayRate).toBe('En Opération : 2 200 € HT / Jour.');
    const bimcoRate = buildProjectBimcoP144PdfFields(input).p144_box20_charter_hire;
    expect(bimcoRate).toBe('En Opération : 2 200 € HT / Jour.\nWeather Stand-by : 2 500 € HT / Jour.'
      + (standbyHire ? '\nStand-by : 1 700 € HT / Jour.' : ''));
    expect(rows.every((row) => row.value && !row.value.startsWith('Non renseign'))).toBe(true);
  });

  it('adds only non-empty included-service descriptions to the offer rows', () => {
    const rows = buildProjectOfferRows({
      client,
      contract: {
        ...contract,
        supplytimeData: {
          ...contract.supplytimeData,
          commercial_charter_hire_service_description: 'Navire, équipage et matériel de pont.',
          commercial_demobilisation_service_description: '   ',
          commercial_mobilisation_service_description: 'Préparation et transit vers Brest.',
        },
      },
      project,
    });
    const rowValues = Object.fromEntries(rows.map((row) => [row.label, row.value]));

    expect(rowValues['Charter hire included services']).toBe('Navire, équipage et matériel de pont.');
    expect(rowValues['Mobilization included services']).toBe('Préparation et transit vers Brest.');
    expect(rowValues).not.toHaveProperty('Demobilization included services');
  });

  it('uses canonical project and typed contract values in the SPFx SUPPLYTIME overlay', () => {
    const values = buildProjectSupplytimePdfFields(project, {
      ...contract,
      hirePeriods: [{
        id: 1,
        projectId: project.id,
        contractId: contract.id,
        startsOn: '2026-07-01',
        endsOn: '',
        charterHire: 12000,
        standbyHire: 9000,
        weatherStandbyHire: 6000,
        hireCurrency: 'EUR',
        hireUnit: 'jour',
      }],
    });
    expect(values.box01_owners).toBe('BBTM, Cherbourg');
    expect(values.box03_vessel).toContain('COTENTIN');
    expect(values.box06_port_delivery).toBe('Brest');
    expect(values.box20_charter_hire).toContain('12');
    expect(values.box20_charter_hire).toContain('Stand-by');
    expect(values.box20_charter_hire).toContain('Weather Stand-by');
    expect(values.box20_charter_hire).not.toBe('ancienne valeur');
  });

  it('creates safe and explicit offer and contract filenames', () => {
    expect(buildGeneratedDocumentFileName('offer', project)).toBe('P1107 - Offre - R1.pdf');
    expect(buildGeneratedDocumentFileName('offer', project, 'en')).toBe('P1107 - Commercial Offer - R1.pdf');
    expect(buildGeneratedDocumentFileName('bimco_supplytime', { ...project, projectCode: '' })).toBe(
      'Campagne - Atlantique - BIMCO - R1.pdf',
    );
    expect(buildGeneratedDocumentFileName('bareboat_charter', project)).toBe(
      "P1107 - Contrat d'Affretement Coque Nue - R1.pdf",
    );
    expect(buildGeneratedDocumentFileName('bareboat_charter', { ...project, contractType: "Contrat d'Affrètement" })).toBe(
      "P1107 - Contrat d'Affretement a Temps - R1.pdf",
    );
  });

  it('formats the commercial offer generation date for the PDF footer', () => {
    expect(formatOfferGenerationDate(new Date('2026-08-20T12:00:00Z'))).toBe('20/08/2026');
    expect(formatOfferGenerationDate(new Date('2026-08-20T12:00:00Z'), 'en')).toBe('20/08/2026');
    expect(PROJECT_OFFER_TRANSLATIONS.en.title).toBe('COMMERCIAL OFFER');
    expect(PROJECT_OFFER_TRANSLATIONS.en.includedServices).toBe('SERVICES INCLUDED IN THE COMMERCIAL TERMS');
  });

  it('generates an English commercial-offer draft with translated static copy', async () => {
    const logo = await readFile(resolve('public/bbtm-report-logo.png'));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(logo, { headers: { 'content-type': 'image/png' }, status: 200 }),
    );

    try {
      const generated = await generateProjectDocument('offer', {
        client,
        contract: {
          ...contract,
          supplytimeData: {
            ...contract.supplytimeData,
            commercial_conditions_description: '<p><strong>Lump sum</strong> including transit.</p>',
            commercial_conditions_mode: 'free_text',
          },
        },
        language: 'en',
        project,
      });

      expect(generated.fileName).toBe('P1107 - Commercial Offer - R1.pdf');
      const generatedBytes = new Uint8Array(await generated.blob.arrayBuffer());
      expect(new TextDecoder('latin1').decode(generatedBytes.slice(0, 5))).toBe('%PDF-');
    } finally {
      fetchMock.mockRestore();
    }
  });

  describe.each(['fr', 'en'] as const)('commercial-offer firm duration (%s)', (language) => {
    it.each([
      { startsOn: '', endsOn: '', days: null },
      { startsOn: '2026-07-01', endsOn: '', days: null },
      { startsOn: '', endsOn: '2026-07-15', days: null },
      { startsOn: '2026-07-01', endsOn: '2026-07-15', days: 15 },
      { startsOn: '2026-07-01', endsOn: '2026-07-01', days: 1 },
    ])('only prints a firm duration with both dates: %j', async ({ startsOn, endsOn, days }) => {
      const logo = await readFile(resolve('public/bbtm-report-logo.png'));
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(logo, { headers: { 'content-type': 'image/png' }, status: 200 }),
      );

      try {
        const generated = await generateProjectDocument('offer', {
          client, contract, language, project: { ...project, startsOn, endsOn },
        });
        const pdf = await PDFDocument.load(await generated.blob.arrayBuffer());
        const content = pdf.getPage(0).node.lookup(PDFName.of('Contents'));
        if (!(content instanceof PDFRawStream)) throw new Error('Expected a PDF content stream');
        const pageCommands = Buffer.from(decodePDFRawStream(content).decode()).toString('latin1');
        const copy = PROJECT_OFFER_TRANSLATIONS[language];
        expect(pageCommands).toContain(copy.operationalFramework);
        expect(pageCommands).toContain(copy.fuel.toLocaleUpperCase('fr-FR'));
        expect(pageCommands).toContain(copy.extension.toLocaleUpperCase('fr-FR'));
        if (days === null) {
          expect(pageCommands).not.toContain(copy.firmDuration.toLocaleUpperCase('fr-FR'));
          expect(pageCommands).not.toContain(copy.calendarDays);
        } else {
          expect(pageCommands).toContain(copy.firmDuration.toLocaleUpperCase('fr-FR'));
          expect(pageCommands).toContain(`${days} ${copy.calendarDays}`);
        }
      } finally {
        fetchMock.mockRestore();
      }
    });
  });

  it.each([null, 13000])('excludes standby rates when reissuing a quote from Projects (extension %s)', async (extensionHire) => {
    const logo = await readFile(resolve('public/bbtm-report-logo.png'));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(logo));

    try {
      const generated = await generateProjectDocument('offer', {
        project,
        contract: {
          ...contract,
          extensionHire,
          hirePeriods: [{
            id: 1, projectId: project.id, contractId: contract.id, startsOn: '2026-07-01', endsOn: '',
            charterHire: 12000, standbyHire: 9000, weatherStandbyHire: 6000, hireCurrency: 'EUR', hireUnit: 'jour',
          }],
          supplytimeData: { [COMMERCIAL_QUOTE_DURATION_DAYS_KEY]: '4', box19_special_fuel: QUOTE_FUEL_INCLUDED },
        },
      });
      const pdf = await PDFDocument.load(await generated.blob.arrayBuffer());
      const content = pdf.getPage(0).node.lookup(PDFName.of('Contents'));
      if (!(content instanceof PDFRawStream)) throw new Error('Expected a PDF content stream');
      const pageCommands = Buffer.from(decodePDFRawStream(content).decode()).toString('latin1');
      expect(pageCommands).toContain('4 jours');
      expect(pageCommands).toContain('12 000');
      expect(pageCommands).not.toMatch(/stand[ -]?by|9 000|6 000/i);
      if (extensionHire === null) {
        expect(pageCommands).not.toContain('EXTENSION');
      } else {
        expect(pageCommands).toContain('EXTENSION');
        expect(pageCommands).toContain('13 000');
      }
      expect(pageCommands).toContain('TOTAL HT DU DEVIS');
      expect(pageCommands).toContain('51 000');
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('generates an offer PDF with the BBTM logo asset', async () => {
    const logo = await readFile(resolve('public/bbtm-report-logo.png'));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(logo, { headers: { 'content-type': 'image/png' }, status: 200 }),
    );

    try {
      const generated = await generateProjectDocument('offer', {
        client,
        contract: {
          ...contract,
          supplytimeData: {
            ...contract.supplytimeData,
            commercial_charter_hire_service_description: 'Navire, équipage et matériel de pont.',
          },
        },
        emitter: {
          firstName: 'Christophe',
          functionLabel: 'Directeur commercial',
          lastName: 'MINASSIAN',
          signatureMimeType: 'image/png',
          signatureUrl: 'https://signature.test/current.png',
        },
        project,
      });
      const bytes = new Uint8Array(await generated.blob.arrayBuffer());
      const document = await PDFDocument.load(bytes);

      expect(generated.fileName).toBe('P1107 - Offre - R1.pdf');
      expect(generated.mimeType).toBe('application/pdf');
      expect(new TextDecoder('latin1').decode(bytes.slice(0, 5))).toBe('%PDF-');
      expect(bytes.byteLength).toBeGreaterThan(10_000);
      expect(document.getPageCount()).toBe(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('generates the styled towage contract with the numbered business fields', async () => {
    const template = await readFile(resolve('public/bbtm-report-logo.png'));
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(template, {
        headers: { 'content-type': 'application/pdf' },
        status: 200,
      }),
    );

    try {
      const input = {
        client,
        contract: {
          ...contract,
          charterHire: 34_000,
          supplytimeData: {
            departure_window: 'Du 03/08 au 07/08/2026',
            connection_time: '2 heures',
            disconnection_time: '1 heure',
          },
        },
        emitter: {
          firstName: 'Christophe',
          functionLabel: 'Directeur commercial',
          lastName: 'MINASSIAN',
          signatureMimeType: '',
          signatureUrl: '',
        },
        occurrence: {
          id: 44,
          projectId: project.id,
          primaryVesselId: 12,
          primaryVesselName: 'LE ROZEL',
          startsOn: '2026-08-03',
          endsOn: '2026-08-07',
          status: 'Planifié',
          description: 'Remorquage de test',
          charterHire: 12_000,
          hireCurrency: 'EUR',
          hireUnit: 'jour',
          sourceLabel: 'seapilot',
          createdAt: '2026-07-21T12:00:00Z',
        },
        project,
        towedAsset: {
          id: 1,
          projectId: project.id,
          name: 'ELAN',
          assetType: 'Vedette de surveillance désarmée',
          lengthOverallM: 41,
          breadthOverallM: 7.5,
          maxDraftM: 2.6,
          lightDisplacementT: 305,
          hasBow: null,
          hasSpud: null,
          flag: 'FR',
          classificationSociety: '-',
          registrationNumber: '-',
          ownerName: 'MARINE NATIONALE',
          hullMachineryInsurer: '',
          liabilityInsurer: '',
          photoUrl: '',
          photoStoragePath: '',
          active: true,
        },
        vessel: {
          id: 12,
          name: 'LE ROZEL',
          acronym: 'LRZ',
          active: true,
          fleetExitOn: '',
          sharePointItemId: '12',
          lengthOverall: '19,20 m',
          bollardPullTonnes: 12,
          deckEquipment: 'Treuil de remorquage 16T + remorque 350m DN26',
          mainEngine: '2 x 325 kW',
          mainEnginePowerKw: 650,
          classificationLabel: 'Bureau Veritas',
          flagState: 'France',
          registrationNumber: '937905',
          liabilityInsurer: "Shipowner’s Club",
        },
      };
      const fields = buildTowageTemplateFields(input);
      const generated = await generateProjectDocument('towage_contract', input);
      const bytes = new Uint8Array(await generated.blob.arrayBuffer());
      const document = await PDFDocument.load(bytes);

      expect(generated.fileName).toBe('P1107 - Contrat de remorquage - R1.pdf');
      expect(generated.mimeType).toBe('application/pdf');
      expect(new TextDecoder('latin1').decode(bytes.slice(0, 5))).toBe('%PDF-');
      expect(document.getPageCount()).toBeGreaterThan(2);
      expect(fields.CHARTERER).toContain('Ifremer');
      expect(fields.TOWED_VESSEL).toContain('Nom : ELAN');
      expect(fields.TUG).toContain('Nom : LE ROZEL');
      expect(fields.TUG).toContain("Assureur RC (P&I) : Shipowner’s Club");
      expect(fields.TOWED_CONDITIONS).toContain('Bonne condition de partance');
      expect(fields.OPTIONAL_COSTS).toContain('3400€ HT / 24h');
      expect(fields.PAYMENT_TERMS).toContain('A 30 jours réception de facture : 100%');
      expect(fields.SPECIAL_CONDITIONS).toBe('TVA 20%');
      expect(fields.CHARTERER_SIGNATORY).toBe('Claire MARTIN');
      expect(fields.OWNER_SIGNATORY).toBe('Christophe MINASSIAN');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      fetchMock.mockRestore();
    }
  });

  it.each([
    ["Contrat d'Affrètement à Temps", "P1107 - Contrat d'Affretement a Temps - R1.pdf"],
    ["Contrat d'Affrètement Coque Nue", "P1107 - Contrat d'Affretement Coque Nue - R1.pdf"],
  ])('generates %s preserving the shared model fields', async (contractType, expectedFileName) => {
    const [template, editableTemplate] = await Promise.all([
      readFile(resolve('public/bbtm-report-logo.png')),
      readFile(resolve('public/templates/contrat-affretement-bbtm.docx')),
    ]);
    const archive = await JSZip.loadAsync(editableTemplate);
    const templateXml = (await Promise.all(
      Object.values(archive.files)
        .filter((entry) => !entry.dir && entry.name.endsWith('.xml'))
        .map((entry) => entry.async('string')),
    )).join('\n');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(template, {
        headers: { 'content-type': 'application/pdf' },
        status: 200,
      }),
    );
    const input = {
      client: {
        ...client,
        address: '162 rue du Large',
        postalCode: '29280',
        city: 'Plouzané',
        country: 'France',
        siret: '123 456 789 00010',
      },
      contract: {
        ...contract,
        ownerIdentity: '',
        supplytimeData: {
          bareboat_contract_date: '2026-09-01',
          bareboat_contract_place: 'Cherbourg-En-Cotentin',
          bareboat_delivery_by_truck: 'true',
          bareboat_extension_options: 'Deux prolongations de cinq jours',
          bareboat_last_admin_visit: '2026-06-12',
          bareboat_navigation_permit: '3e catégorie',
          bareboat_manning_permit: 'Minimum 2 personnes',
          bareboat_insured_value: '400 000 €',
        },
      },
      emitter: {
        firstName: 'Christophe',
        functionLabel: 'Directeur commercial',
        lastName: 'MINASSIAN',
        signatureMimeType: '',
        signatureUrl: '',
      },
      project: { ...project, contractType },
      vesselCertificates: [
        {
          id: 127,
          vesselId: 12,
          documentTitle: 'Certificat de Classification',
          title: 'Certificat de Classification',
          status: 'valid',
          issuedOn: '2026-08-12',
          expiresOn: '2028-08-16',
          updatedAt: '2026-08-18T14:59:43Z',
        },
        {
          id: 100,
          vesselId: 12,
          documentTitle: 'Permis de Navigation',
          title: 'Permis de Navigation',
          status: 'valid',
          issuedOn: '2025-05-29',
          expiresOn: '2027-05-29',
          updatedAt: '2026-08-11T12:14:13Z',
        },
        {
          id: 99,
          vesselId: 12,
          documentTitle: "Permis d'Armement",
          title: "Permis d'Armement",
          status: 'valid',
          issuedOn: '2023-12-26',
          expiresOn: '',
          updatedAt: '2026-08-19T12:06:19Z',
        },
      ],
      vessel: {
        id: 12,
        name: 'LE ROZEL',
        acronym: 'LRZ',
        active: true,
        fleetExitOn: '',
        sharePointItemId: '12',
        registrationNumber: '937905',
        registrationPort: 'Cherbourg',
        flagState: 'France',
        classificationLabel: 'Bureau Veritas',
        builtYear: 2018,
        navigationCategory: '3e catégorie',
      },
    };

    try {
      const fields = buildBareboatTemplateFields(input);
      const generated = await generateProjectDocument('bareboat_charter', input);
      const bytes = new Uint8Array(await generated.blob.arrayBuffer());
      const document = await PDFDocument.load(bytes);

      expect(generated.fileName).toBe(expectedFileName);
      expect(generated.mimeType).toBe('application/pdf');
      expect(document.getPageCount()).toBeGreaterThan(2);
      expect(fields.CHARTERER).toContain('Ifremer');
      expect(fields.CHARTERER).toContain('Siret : 123 456 789 00010');
      expect(fields.VESSEL_IDENTITY).toContain("Port d’immatriculation : Cherbourg");
      expect(fields.VESSEL_DETAILS).toContain('Année de construction : 2018');
      expect(fields.MINIMUM_DURATION).toBe('15 jours');
      expect(fields.CONTRACT_PLACE).toBe('Cherbourg-En-Cotentin');
      expect(fields.CONTRACT_DATE_LONG).toBe('1 septembre 2026');
      expect(fields.LAST_ADMIN_VISIT).toBe('12 août 2026');
      expect(fields.NAVIGATION_TITLES).toContain('Permis de navigation : 29 mai 2027');
      expect(fields.NAVIGATION_TITLES).toContain('Permis d’armement : Illimité');
      expect(fields.DELIVERY).toContain('1 juillet 2026 à 08 h 00 · Brest');
      expect(fields.DELIVERY).toContain('Sur camion – Déchargement à la charge de l’affréteur');
      expect(fields.REDELIVERY).toBe('15 juillet 2026 à 18 h 00 · Nantes - Saint-Nazaire');
      expect(fields.EXTENSIONS).toBe('Deux prolongations de cinq jours');
      expect(fields.CHARTER_HIRE).not.toContain('Loyer journalier');
      expect(fields.APPLICABLE_LAW).toBe('Française');
      expect(fields.JURISDICTION).toBe('Tribunal maritime du Havre');
      expect(fields.OWNER_SIGNATORY).toBe('Christophe MINASSIAN');
      ['HOLENN EUSA', 'P242', 'ETMF', '22 janvier 2026', 'Marteen ENDEL'].forEach((executedValue) => {
        expect(templateXml).not.toContain(executedValue);
      });
      expect(archive.file('word/media/image1.jpeg')).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      fetchMock.mockRestore();
    }
  });
});
