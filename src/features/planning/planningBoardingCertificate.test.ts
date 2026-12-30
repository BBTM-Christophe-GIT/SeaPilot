// @vitest-environment node
import { planningPreviewSignature } from './planningDocumentSignature';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import {
  buildBoardingCertificateData,
  generateBoardingCertificate,
} from './planningBoardingCertificate';
import { EMPTY_PLANNING_OVERVIEW } from './usePlanningOverview';
import { planningServicePeriods, prepareBoardingPeriod, removeBoardingPeriod, visibleBoardingPeriods } from './boardingCertificatePeriods';

const overview = {
  ...EMPTY_PLANNING_OVERVIEW,
  people: [{
    id: 10,
    firstName: 'Adrien',
    lastName: 'BOIS',
    functionLabel: '2nd Capitaine',
    gradeLabel: '',
    roleLabel: '',
    sailorNumber: '20136866',
    contractType: 'CDI',
    hiredOn: '',
    departedOn: '',
    birthDate: '1995-12-02',
    deckCertificateLabel: '10598177',
    engineCertificateLabel: '',
    active: true,
  }],
  vessels: [
    { id: 2, name: 'GOURY', acronym: 'GY', registrationNumber: '934968', active: true },
    { id: 3, name: 'COTENTIN', acronym: 'CTN', registrationNumber: '123456', active: true },
  ],
  assignments: [
    { id: 1, vesselId: 2, vesselName: 'GOURY', captainPersonId: null, captainName: '', crewPersonId: 10, crewName: 'Adrien BOIS', startsOn: '2026-07-28', endsOn: '2026-08-11', startsAt: '', endsAt: '', assignmentRole: '2nd Capitaine', statusLabel: 'En Mer', confirmationStatus: 'confirmed' as const, watchGroup: 'A', comments: '', sourceLabel: 'test' },
    { id: 2, vesselId: 2, vesselName: 'GOURY', captainPersonId: null, captainName: '', crewPersonId: 10, crewName: 'Adrien BOIS', startsOn: '2026-07-01', endsOn: '2026-07-05', startsAt: '', endsAt: '', assignmentRole: '2nd Capitaine', statusLabel: 'En Mer', confirmationStatus: 'confirmed' as const, watchGroup: 'A', comments: '', sourceLabel: 'test' },
    { id: 3, vesselId: 3, vesselName: 'COTENTIN', captainPersonId: null, captainName: '', crewPersonId: 10, crewName: 'Adrien BOIS', startsOn: '2026-06-01', endsOn: '2026-06-03', startsAt: '', endsAt: '', assignmentRole: 'Lieutenant', statusLabel: 'En Mer', confirmationStatus: 'confirmed' as const, watchGroup: 'B', comments: '', sourceLabel: 'test' },
  ],
  hrDocuments: [
    { id: 41, personId: 10, personName: 'Adrien BOIS', categoryKey: 'deck', title: 'Capitaine 200, Chef de Quart 500', status: 'valid', expiresOn: '', requiresCaptainValidation: false, medicalRestriction: '', medicalUnfit: false, fileUrl: '' },
    { id: 42, personId: 10, personName: 'Adrien BOIS', categoryKey: 'engine', title: 'Mécanicien 250 kW', status: 'valid', expiresOn: '', requiresCaptainValidation: false, medicalRestriction: '', medicalUnfit: false, fileUrl: '' },
  ],
};

const input = {
  personId: 10,
  vesselIds: [2],
  startsOn: '2026-07-01',
  endsOn: '2026-08-31',
  generatedOn: '2026-12-31',
};

async function template(name: string): Promise<ArrayBuffer> {
  const buffer = await readFile(resolve(process.cwd(), 'public', 'templates', name));
  return Uint8Array.from(buffer).buffer;
}

const longHistory = {
  ...overview,
  assignments: Array.from({ length: 39 }, (_, index) => ({
    ...overview.assignments[0],
    id: 100 + index,
    startsOn: new Date(Date.UTC(2026, 0, index * 3 + 1)).toISOString().slice(0, 10),
    endsOn: new Date(Date.UTC(2026, 0, index * 3 + 2)).toISOString().slice(0, 10),
  })),
};
const longInput = { personId: 10, vesselIds: [2], generatedOn: '2026-05-04' };
const closingTexts = [
  'Durée totale du service en mer', 'Pour servir et valoir ce que de droit.',
  'Date de délivrance', 'Benjamin BON', 'Président BBTM',
];

async function inspectPdf(blob: Blob) {
  const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), useSystemFonts: true });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const items = content.items.filter(item => 'str' in item);
      const text = items.map(item => item.str).join(' ').replace(/\s+/g, ' ');
      // Only the synthetic signature is 1×1. The company logo belongs on every page.
      const ops = await page.getOperatorList();
      const signatures = ops.fnArray.filter((op, i) => op === OPS.paintImageXObject
        && ops.argsArray[i][1] === 1 && ops.argsArray[i][2] === 1);
      const verticalBorders = ops.argsArray
        .filter((_, i) => ops.fnArray[i] === OPS.constructPath)
        .map(args => args[2] as Float32Array)
        .filter(box => box && box[0] === box[2] && box[1] < box[3]);
      pages.push({ text, items, verticalBorders, signatureCount: signatures.length });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

describe('Attestation d’Embarquement', () => {
  it('builds inclusive periods from newest to oldest and totals their days', () => {
    const data = buildBoardingCertificateData(overview, input);
    expect(data).toMatchObject({
      personName: 'Adrien BOIS',
      sailorNumber: '20136866',
      certificates: 'Capitaine 200, Chef de Quart 500, Mécanicien 250 kW',
      birthDate: '1995-12-02',
      totalDays: 20,
      generatedOn: '2026-12-31',
    });
    expect(data.periods).toEqual([
      expect.objectContaining({ startsOn: '2026-07-28', endsOn: '2026-08-11', vesselName: 'GOURY', registrationNumber: '934968', dayCount: 15 }),
      expect.objectContaining({ startsOn: '2026-07-01', endsOn: '2026-07-05', vesselName: 'GOURY', registrationNumber: '934968', dayCount: 5 }),
    ]);
  });

  it('keeps consecutive services grouped when several vessels are selected', () => {
    const overlappingVessels = {
      ...overview,
      assignments: overview.assignments.map((assignment, index) => index === 2
        ? { ...assignment, startsOn: '2026-07-02', endsOn: '2026-07-03' }
        : assignment),
    };
    const data = buildBoardingCertificateData(overlappingVessels, {
      ...input,
      vesselIds: [2, 3],
    });
    expect(data.periods).toEqual([
      expect.objectContaining({ startsOn: '2026-07-28', endsOn: '2026-08-11', vesselName: 'GOURY', dayCount: 15 }),
      expect.objectContaining({ startsOn: '2026-07-01', endsOn: '2026-07-05', vesselName: 'GOURY', dayCount: 5 }),
      expect.objectContaining({ startsOn: '2026-07-02', endsOn: '2026-07-03', vesselName: 'COTENTIN', dayCount: 2 }),
    ]);
  });

  it('uses every recorded En Mer period when no date range is provided', () => {
    const data = buildBoardingCertificateData(overview, {
      personId: 10,
      vesselIds: [2, 3],
      generatedOn: '2026-12-31',
    });

    expect(data.totalDays).toBe(23);
    expect(data.periods).toEqual([
      expect.objectContaining({ startsOn: '2026-07-28', endsOn: '2026-08-11', vesselName: 'GOURY', dayCount: 15 }),
      expect.objectContaining({ startsOn: '2026-07-01', endsOn: '2026-07-05', vesselName: 'GOURY', dayCount: 5 }),
      expect.objectContaining({ startsOn: '2026-06-01', endsOn: '2026-06-03', vesselName: 'COTENTIN', dayCount: 3 }),
    ]);
  });

  it('clips an ongoing service inclusively at a start date with no upper bound', () => {
    const data = buildBoardingCertificateData(overview, { personId: 10, vesselIds: [2, 3], startsOn: '2026-08-01' });
    expect(data.periods).toEqual([expect.objectContaining({ startsOn: '2026-08-01', endsOn: '2026-08-11' })]);
    expect(data.totalDays).toBe(11);
    expect(() => buildBoardingCertificateData(overview, { ...input, startsOn: '2026-08-12' }))
      .toThrow('Aucune période en mer à partir du 12/08/2026');
    expect(() => buildBoardingCertificateData(overview, { ...input, startsOn: '2026-02-30' }))
      .toThrow('La date de début est invalide');
  });

  it('accepts a manual start on the final day and checks conflicts only on the retained days', () => {
    const draft = { ...planningServicePeriods(overview, 10).find(row => row.startsOn === '2026-07-28')!, manual: true };
    const selection = { ...input, startsOn: '2026-08-11' };
    const previous = { ...draft, endsOn: '2026-08-10', dayCount: 14 };
    expect(prepareBoardingPeriod([previous], selection, draft)).toMatchObject({
      startsOn: '2026-08-11', endsOn: '2026-08-11', dayCount: 1,
    });
    expect(prepareBoardingPeriod([draft], selection, draft)).toMatch(/existe déjà/);
    expect(prepareBoardingPeriod([], selection, previous)).toMatch(/se termine avant/);
  });

  it('prints the retained dates and inclusive total in Word and PDF across a month boundary', async () => {
    const selection = { ...input, startsOn: '2026-07-30', functionLabel: '2nd Capitaine' };
    const signature = planningPreviewSignature().buffer as ArrayBuffer;
    const word = await generateBoardingCertificate('docx', overview, selection, {
      docx: await template('attestation-embarquement.docx'), signature,
    });
    const archive = await JSZip.loadAsync(await word.blob.arrayBuffer());
    const xml = await archive.file('word/document.xml')!.async('string');
    const pdf = await generateBoardingCertificate('pdf', overview, selection, {
      pdf: await template('attestation-embarquement.pdf'), signature,
    });
    for (const text of [xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), (await inspectPdf(pdf.blob))[0].text]) {
      expect(text).toContain('30/07/2026 au 11/08/2026');
      expect(text).toContain('Durée totale du service en mer 13');
      expect(text).not.toContain('28/07/2026');
      expect(text).not.toContain('01/07/2026');
    }
  });

  it('recovers historical service without double counting overlapping assignments or using a namesake', () => {
    const base = overview.assignments[1];
    const data = buildBoardingCertificateData({
      ...overview,
      assignments: [
        { ...base, id: 1, crewPersonId: 11, assignmentRole: 'Lieutenant' },
        { ...base, id: 2, startsOn: '2026-07-04', endsOn: '2026-07-08' },
        { ...base, id: 3, crewPersonId: 12, endsOn: '2026-07-31' },
      ],
    }, { personId: 10, aliasPersonIds: [11], vesselIds: [2], startsOn: '2026-07-02' });
    expect(data.periods).toMatchObject([
      { startsOn: '2026-07-04', endsOn: '2026-07-08', functionLabel: '2nd Capitaine', dayCount: 5 },
      { startsOn: '2026-07-02', endsOn: '2026-07-03', functionLabel: 'Lieutenant', dayCount: 2 },
    ]);
    expect(data.totalDays).toBe(7);
    expect(data.sailorNumber).toBe(overview.people[0].sailorNumber);
  });

  it('intersects contracts without gaps or duplicate boundary days and keeps edits across filter changes', () => {
    const contracts = [
      { hiredOn: '2026-08-08', departedOn: '' },
      { hiredOn: '2026-07-31', departedOn: '2026-08-02' },
      { hiredOn: '2026-07-28', departedOn: '2026-07-31' },
    ];
    const source = planningServicePeriods(overview, 10);
    const selection = { ...input, contracts };
    const rows = visibleBoardingPeriods(source, selection);
    expect(rows.map(p => p.dayCount)).toEqual([4, 2, 4]);
    expect(buildBoardingCertificateData(overview, selection).totalDays).toBe(10);
    const edited = removeBoardingPeriod(source, rows[1]);
    expect(buildBoardingCertificateData(overview, { ...selection, periods: edited }).totalDays).toBe(8);
    expect(buildBoardingCertificateData(overview, { ...input, periods: edited }).totalDays).toBe(18);
    expect(prepareBoardingPeriod(edited, selection, rows[1])).toEqual(rows[1]);
    expect(prepareBoardingPeriod(edited, selection, { ...rows[1], endsOn: '2026-08-04' })).toMatch(/contrats sélectionnés/);
  });

  it('prevents a filtered manual service from overlapping a hidden role on the same vessel', () => {
    const source = planningServicePeriods(overview, 10);
    const existing = source.find(row => row.startsOn === '2026-07-28')!;
    const manual = { ...existing, manual: true, functionLabel: 'Lieutenant' };
    const selection = { ...input, functionLabel: 'Lieutenant' };
    expect(visibleBoardingPeriods(source, selection)).toEqual([]);
    expect(prepareBoardingPeriod(source, selection, manual)).toContain('Toutes les fonctions');
    expect(prepareBoardingPeriod([], selection, manual)).toEqual(manual);
  });

  it('uses imported BBTM periods for the attestation', () => {
    const importedOverview = {
      ...overview,
      assignments: [],
      periods: [{
        id: 71,
        personId: 10,
        vesselId: 2,
        crewName: 'Adrien BOIS',
        vesselName: 'GOURY',
        watchGroup: 'Bordée 1',
        functionLabel: '2nd Capitaine',
        sailorStatus: 'En Mer',
        startsOn: '2024-04-10',
        endsOn: '2024-04-15',
        yearNumber: 2024,
        comments: 'Import BBTM',
        slot365SourceId: 'BBTM - PLANNING 2024.xlsx',
        slot365SourceKey: 'bbtm:71',
        sourceLabel: 'bbtm-planning-xlsx-v1',
      }],
    };

    expect(buildBoardingCertificateData(importedOverview, {
      personId: 10,
      vesselIds: [2],
      startsOn: '2024-01-01',
      endsOn: '2024-12-31',
      generatedOn: '2026-12-31',
    })).toMatchObject({
      totalDays: 6,
      periods: [expect.objectContaining({
        startsOn: '2024-04-10',
        endsOn: '2024-04-15',
        functionLabel: '2nd Capitaine',
        vesselName: 'GOURY',
      })],
    });
  });

  it('uses the Pont and Machine document titles instead of a numeric legacy certificate value', () => {
    const arnaudOverview = {
      ...overview,
      people: [{ ...overview.people[0], firstName: 'Arnaud', lastName: 'HAUTEMANIERE' }],
      hrDocuments: [
        { ...overview.hrDocuments[1], title: 'Mécanicien 750 kW' },
        { ...overview.hrDocuments[0], title: 'Capitaine 200' },
      ],
    };

    expect(buildBoardingCertificateData(arnaudOverview, input).certificates).toBe('Capitaine 200, Mécanicien 750 kW');
  });

  it('patches the retained Word template while preserving its header, footer and images', async () => {
    const originalBytes = await template('attestation-embarquement.docx');
    const original = await JSZip.loadAsync(originalBytes);
    const privateSignature = Uint8Array.from([...planningPreviewSignature(), 0]);
    const result = await generateBoardingCertificate('docx', overview, input, { docx: originalBytes, signature: privateSignature.buffer as ArrayBuffer });
    expect(result.fileName).toBe("Attestation d'embarquement - Adrien BOIS - 31-12-2026.docx");
    const generated = await JSZip.loadAsync(await result.blob.arrayBuffer());
    expect(await generated.file('word/media/image1.png')!.async('uint8array')).toEqual(privateSignature);
    const xml = await generated.file('word/document.xml')!.async('string');
    expect(xml).toContain('Adrien BOIS');
    expect(xml).toContain('20136866');
    expect(xml).toContain('Capitaine 200, Chef de Quart 500, Mécanicien 250 kW');
    expect(xml).toContain('28/07/2026 au 11/08/2026');
    expect(xml).toContain('31/12/2026');
    expect(xml).not.toMatch(/<w:t>10<\/w:t>/);
    const preserveOnlyParts = Object.keys(original.files).filter((part) => part !== 'word/document.xml' && part !== 'word/media/image1.png' && !original.files[part].dir);
    for (const part of preserveOnlyParts) {
      await expect(generated.file(part)!.async('uint8array')).resolves.toEqual(await original.file(part)!.async('uint8array'));
    }
  });

  it('prints only matching planned and manual services and their combined Word total', async () => {
    const periods = planningServicePeriods(overview, 10).map(period => period.startsOn === '2026-07-28'
      ? { ...period, functionLabel: 'Chef mécanicien' }
      : period);
    const manual = {
      ...periods.find(period => period.vesselId === 2)!,
      startsOn: '2026-07-07', endsOn: '2026-07-09', dayCount: 3, functionLabel: 'Chef mécanicien', manual: true,
    };
    const result = await generateBoardingCertificate('docx', overview, {
      ...input, periods: [...periods, manual], functionLabel: '  CHEF   MECANICIEN  ',
    }, {
      docx: await template('attestation-embarquement.docx'), signature: planningPreviewSignature().buffer as ArrayBuffer,
    });
    const archive = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const xml = await archive.file('word/document.xml')!.async('string');
    expect(xml).toContain('28/07/2026 au 11/08/2026');
    expect(xml).toContain('07/07/2026 au 09/07/2026');
    expect(xml).toContain('Chef mécanicien');
    expect(xml).not.toContain('01/07/2026 au 05/07/2026');
    expect(xml).not.toContain('2nd Capitaine');
    expect(xml).toContain('<w:t>18</w:t>');
  });

  it('keeps an eleven-day manual service distinct from the Word issue-date placeholder', async () => {
    const manual = { ...planningServicePeriods(overview, 10)[0], startsOn: '2026-07-07', endsOn: '2026-07-17',
      functionLabel: 'Chef de quart', vesselId: 2, manual: true };
    const result = await generateBoardingCertificate('docx', overview, { ...input, periods: [manual] }, {
      docx: await template('attestation-embarquement.docx'), signature: planningPreviewSignature().buffer as ArrayBuffer,
    });
    const archive = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const xml = await archive.file('word/document.xml')!.async('string');
    expect(xml).toContain('07/07/2026 au 17/07/2026');
    expect(xml).toContain('Chef de quart');
    expect(xml).not.toContain('28/07/2026 au 11/08/2026');
    expect(xml.match(/<w:t>11<\/w:t>/g)).toHaveLength(2);
    expect(xml).toContain('31/12/2026');
  });

  it('generates the PDF from the retained one-page template', async () => {
    const result = await generateBoardingCertificate('pdf', overview, input, {
      pdf: await template('attestation-embarquement.pdf'),
      signature: planningPreviewSignature().buffer as ArrayBuffer,
    });
    expect(result.fileName).toBe("Attestation d'embarquement - Adrien BOIS - 31-12-2026.pdf");
    const pages = await inspectPdf(result.blob);
    expect(pages).toHaveLength(1);
    expect(pages[0].text).toContain('Adrien BOIS');
    expect(pages[0].text).toContain('Durée totale du service en mer 20');
    expect(pages[0].text).toContain('Date de délivrance : 31/12/2026');
    for (const phrase of closingTexts) expect(pages[0].text.split(phrase)).toHaveLength(2);
    expect(pages[0].signatureCount).toBe(1);
  });

  it('wraps HIRONDELLE DE LA MANCHE inside the PDF vessel column without covering the registration', async () => {
    const vessel = { ...overview.vessels[0], name: 'HIRONDELLE DE LA MANCHE' };
    const assignmentRole = 'Officier de positionnement dynamique – DPO';
    const records = { ...overview, vessels: [vessel], assignments: [{ ...overview.assignments[0], vesselName: vessel.name, assignmentRole }] };
    const result = await generateBoardingCertificate('pdf', records, input, {
      pdf: await template('attestation-embarquement.pdf'),
      signature: planningPreviewSignature().buffer as ArrayBuffer,
    });
    const [{ items, verticalBorders }] = await inspectPdf(result.blob);
    const heading = (label: string) => items.find(item => item.str.trim() === label)!;
    expect(heading('Numéro').transform[5]).toBeCloseTo(heading('Nombre').transform[5]);
    expect(heading('d’immatriculation').transform[5]).toBeCloseTo(heading('de jours').transform[5]);
    const lines = items.filter(item => /HIRONDELLE|MANCHE/.test(item.str)).sort((a, b) => b.transform[5] - a.transform[5]);
    expect(lines).toHaveLength(2);
    expect(lines.map(line => line.str.trim()).join(' ')).toBe(vessel.name);
    expect(lines[0].transform[5]).toBeGreaterThan(lines[1].transform[5]);
    // The same six lines must frame both the labels and the service data.
    const borders = verticalBorders.filter(box => box[3] > heading('Période').transform[5] && box[1] < lines[1].transform[5])
      .map(box => box[0]).sort((a, b) => a - b);
    expect(borders).toHaveLength(6);
    const role = items.filter(item => /Officier|DPO/.test(item.str));
    expect(role.map(item => item.str.trim()).join(' ')).toBe(assignmentRole);
    for (const line of role) {
      expect(line.transform[4]).toBeGreaterThanOrEqual(borders[1] + 1);
      expect(line.transform[4] + line.width).toBeLessThanOrEqual(borders[2] - 1);
    }
    for (const line of [heading('Navire'), ...lines]) {
      expect(line.transform[4]).toBeGreaterThanOrEqual(borders[2] + 1);
      expect(line.transform[4] + line.width).toBeLessThanOrEqual(borders[3] - 1);
    }
    const registration = items.find(item => item.str.trim() === vessel.registrationNumber)!;
    expect(registration.transform[4]).toBeGreaterThanOrEqual(borders[3] + 1);
    expect(registration.transform[4] + registration.width).toBeLessThanOrEqual(borders[4] - 1);
  });

  it('keeps a wrapped vessel and its registration aligned with the repeating Word header', async () => {
    const period = { ...buildBoardingCertificateData(overview, input).periods[0], vesselName: 'HIRONDELLE DE LA MANCHE' };
    const result = await generateBoardingCertificate('docx', overview, { ...input, periods: [period] }, {
      docx: await template('attestation-embarquement.docx'), signature: planningPreviewSignature().buffer as ArrayBuffer,
    });
    const archive = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const xml = await archive.file('word/document.xml')!.async('string');
    const table = xml.match(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g)!.find(value => value.includes('HIRONDELLE'))!;
    expect(table).toMatch(/<w:tblLayout\b[^>]*w:type="fixed"/);
    const widths = [...table.matchAll(/<w:gridCol\b[^>]*w:w="(\d+)"/g)].map(match => match[1]);
    expect(widths).toHaveLength(5);
    const [header, service] = table.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)!;
    expect(header).toMatch(/<w:tblHeader\b/);
    const cells = (row: string) => row.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g)!;
    for (const row of [cells(header), cells(service)]) {
      expect(row.map(cell => cell.match(/<w:tcW\b[^>]*w:w="(\d+)"/)?.[1])).toEqual(widths);
      for (const cell of row) expect(cell).toMatch(/<w:vAlign\b[^>]*w:val="center"/);
    }
    const [, , vessel, registration] = cells(service);
    expect(vessel).toMatch(/<w:jc\b[^>]*w:val="center"/);
    const text = (value: string) => value.replace(/<[^>]+>/g, '').trim();
    const lines = vessel.split(/<w:br\b[^>]*\/>/).map(text);
    expect(lines).toHaveLength(2);
    expect(lines.join(' ')).toBe(period.vesselName);
    expect(text(registration)).toBe(period.registrationNumber);
  });

  it('places a single Word total and signed closing after all service rows', async () => {
    const result = await generateBoardingCertificate('docx', longHistory, longInput, {
      docx: await template('attestation-embarquement.docx'),
      signature: planningPreviewSignature().buffer as ArrayBuffer,
    });
    const archive = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const xml = await archive.file('word/document.xml')!.async('string');
    const rows = xml.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)!;
    const text = (value: string) => value.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    const services = rows.filter(row => text(row).includes(' au '));
    expect(services).toHaveLength(39);
    const total = rows.find(row => text(row).includes(closingTexts[0]))!;
    expect(rows.indexOf(total)).toBe(rows.indexOf(services.at(-1)!) + 1);
    expect(services.at(-1)).toContain('<w:keepNext/>');
    expect(total).toContain('<w:keepNext/>');
    expect(total).toContain('<w:t>78</w:t>');
    const closing = rows.at(-1)!;
    expect(rows.indexOf(closing)).toBeGreaterThan(rows.indexOf(total));
    expect(closing).toContain('<w:cantSplit/>');
    expect(closing).toContain('<wp:inline ');
    for (const phrase of closingTexts) expect(text(xml).split(phrase)).toHaveLength(2);
    for (const phrase of closingTexts.slice(1)) expect(text(closing)).toContain(phrase);
    expect(text(closing)).toContain('Date de délivrance : 04/05/2026');
    expect(xml.match(/<a:blip\b/g)).toHaveLength(1);
    expect(closing).toContain('<a:blip ');
  });

  it('prints the PDF total and signed closing only once on the final page', async () => {
    const result = await generateBoardingCertificate('pdf', longHistory, longInput, {
      pdf: await template('attestation-embarquement.pdf'),
      signature: planningPreviewSignature().buffer as ArrayBuffer,
    });
    const pages = await inspectPdf(result.blob);
    expect(pages).toHaveLength(3);
    let serviceCount = 0;
    for (const [index, { text, signatureCount }] of pages.entries()) {
      const dates = text.match(/\d{2}\/\d{2}\/\d{4} au \d{2}\/\d{2}\/\d{4}/g) ?? [];
      expect(dates.length).toBeGreaterThan(0);
      serviceCount += dates.length;
      const expected = index === pages.length - 1 ? 1 : 0;
      for (const phrase of closingTexts) expect(text.split(phrase).length - 1).toBe(expected);
      expect(text.match(/\b78\b/g) ?? []).toHaveLength(expected);
      expect(signatureCount).toBe(expected);
    }
    expect(serviceCount).toBe(39);
    const last = pages.at(-1)!.text;
    expect(last.indexOf('Durée totale du service en mer 78')).toBeGreaterThan(last.lastIndexOf(' au '));
    expect(last).toContain('Date de délivrance : 04/05/2026');
  });
});
