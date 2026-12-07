import { planningPreviewSignature } from './planningDocumentSignature';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createPlanningPreviewOverview } from './planningPreviewData';
import {
  availablePlanningCrewListBoards,
  buildPlanningCrewList,
  generatePlanningCrewList,
  inferPlanningBirthCountry,
  planningCrewListWatchDetails,
  planningIdentityDocumentLabel,
} from './planningCrewList';

describe('planning crew list', () => {
  it('selects the active board and uses only Planning/Supabase profile fields', () => {
    const overview = createPlanningPreviewOverview('2026-07-14');
    overview.people = overview.people.map((person) => person.id === 101 ? {
      ...person,
      birthDate: '1982-04-12',
      birthPlace: 'Cherbourg',
      identityDocumentType: 'Passeport',
      identityDocumentNumber: 'FR123456',
    } : person);

    expect(availablePlanningCrewListBoards(overview, 1, '2026-07-14')).toEqual(['Bordée 1']);
    const document = buildPlanningCrewList(overview, { vesselId: 1, date: '2026-07-14', watchGroup: 'Bordée 1' });
    expect(document.vesselName).toBe('GOURY');
    expect(document.rows).toHaveLength(5);
    expect(document.rows[0]).toMatchObject({
      familyName: 'LEPRETRE', firstName: 'Pierre', birthDate: '1982-04-12',
      birthPlace: 'Cherbourg', birthCountry: 'FR', nationality: 'FR', identityDocumentType: 'passport',
      identityDocumentNumber: 'FR123456', rank: 'Capitaine', visaNumber: 'N/A',
    });
    expect(document.shipOwnerName).toBe('Benjamin BON');
    expect(document.incompleteProfiles).toHaveLength(4);
  });

  it('normalizes identity documents and infers assigned ISO 3166-1 alpha-2 birth country codes', () => {
    expect(planningIdentityDocumentLabel('CNI')).toBe('ID');
    expect(planningIdentityDocumentLabel('Passeport')).toBe('passport');
    expect(inferPlanningBirthCountry('Dakar')).toBe('SN');
    expect(inferPlanningBirthCountry('Cherbourg-en-Cotentin')).toBe('FR');
    expect(inferPlanningBirthCountry('Cherbourg (50)')).toBe('FR');
    expect(inferPlanningBirthCountry('France')).toBe('FR');
    expect(inferPlanningBirthCountry('Fr')).toBe('FR');
    expect(inferPlanningBirthCountry('Toronto, CA')).toBe('CA');
    expect(inferPlanningBirthCountry('Abidjan (Côte d’Ivoire)')).toBe('CI');
    expect(inferPlanningBirthCountry('Kinshasa - Democratic Republic of the Congo')).toBe('CD');
    expect(inferPlanningBirthCountry('Berlin Allemagne')).toBe('DE');
    expect(inferPlanningBirthCountry('Paris (États-Unis d’Amérique)')).toBe('US');
    expect(inferPlanningBirthCountry('Paris (Texas)')).toBe('');
    expect(inferPlanningBirthCountry('Localité inconnue')).toBe('');
    expect(inferPlanningBirthCountry('Franceville inconnue')).toBe('');
    expect(inferPlanningBirthCountry('XX')).toBe('');
    expect(inferPlanningBirthCountry('')).toBe('');
  });

  it('leaves an unresolved country blank and reports the incomplete crew list profile', () => {
    const date = '2026-07-14';
    const overview = createPlanningPreviewOverview(date);
    overview.people = overview.people.map((person) => person.id === 101 ? {
      ...person, birthDate: '1982-04-12', birthPlace: 'Localité inconnue', identityDocumentType: 'CNI', identityDocumentNumber: '00042',
    } : person);
    const document = buildPlanningCrewList(overview, { vesselId: 1, date, watchGroup: 'Bordée 1' });
    expect(document.rows[0]).toMatchObject({ birthPlace: 'Localité inconnue', birthCountry: '', nationality: 'FR' });
    expect(document.incompleteProfiles).toContain('Pierre LEPRETRE');
  });

  it('identifies the issuer’s watch and uses the captain planned for that day', () => {
    const date = '2026-07-14';
    const overview = createPlanningPreviewOverview(date);
    const first = overview.assignments.find(({ vesselId, crewPersonId }) => vesselId === 1 && crewPersonId === 101)!;
    overview.assignments.push({
      ...first, id: 21_001, crewPersonId: 2_001, crewName: 'Elsa Durand', captainName: 'Personnel remplacé',
      assignmentRole: 'Matelot', watchGroup: 'Bordée 2',
    });
    overview.days.push({
      id: 21_002, vesselId: 1, personId: 2_001, slot365: 'assignment:21001', workDate: date,
      sourceLabel: 'seapilot-assignment-note', functionLabel: 'Capitaine', comments: '', sailorStatus: 'En Mer',
      crewName: 'Elsa DURAND', captainName: '', vesselName: 'GOURY', disembarkOn: '', yearNumber: 2026,
      monthNumber: 7, monthLabel: '', dayNumber: 14, dayStatus: '', rhythmLabel: '', watchGroup: 'Bordée 2',
      departureOn: '', workedHours: null, rest24h: null, cumulative7d: null,
    });
    expect(planningCrewListWatchDetails(overview, 1, date, 2_001)).toEqual([
      { name: 'Bordée 1', captainName: 'Pierre LEPRETRE', includesIssuer: false },
      { name: 'Bordée 2', captainName: 'Elsa DURAND', includesIssuer: true },
    ]);
  });

  it('formats the captain using identity fields when authorized and the published name otherwise', () => {
    const date = '2026-07-14';
    const overview = createPlanningPreviewOverview(date);
    const assignments = overview.assignments.map((assignment) => assignment.crewPersonId === 101
      ? { ...assignment, crewName: 'Jean-Louis DE LA ROCHE' } : assignment);
    const captain = overview.people.find(({ id }) => id === 101)!;
    const ownPerson = overview.people.find(({ id }) => id === 104)!;
    const readByCaptain = { ...overview, assignments, people: [{ ...captain, firstName: 'Jean-Louis', lastName: 'de La Roche' }] };
    const readByMarin = { ...overview, assignments, people: [ownPerson] };
    expect(planningCrewListWatchDetails(readByCaptain, 1, date, 101)).toEqual([
      { name: 'Bordée 1', captainName: 'Jean-Louis DE LA ROCHE', includesIssuer: true },
    ]);
    expect(planningCrewListWatchDetails(readByMarin, 1, date, 104)).toEqual([
      { name: 'Bordée 1', captainName: 'Jean-Louis DE LA ROCHE', includesIssuer: true },
    ]);
  });

  it('keeps the named captain only if no explicit alternate duty or absence rules it out', () => {
    const date = '2026-07-14';
    const overview = createPlanningPreviewOverview(date);
    const assignments = overview.assignments.map((assignment) => assignment.crewPersonId === 101
      ? { ...assignment, assignmentRole: 'Pont' } : assignment);
    expect(planningCrewListWatchDetails({ ...overview, assignments }, 1, date, 104)[0].captainName).toBe('Pierre LEPRETRE');

    const offDuty = assignments.map((assignment) => assignment.crewPersonId === 101
      ? { ...assignment, statusLabel: 'Repos' } : assignment);
    const demoted = assignments.map((assignment) => assignment.crewPersonId === 101
      ? { ...assignment, assignmentRole: 'Matelot' } : assignment);
    expect(planningCrewListWatchDetails({ ...overview, assignments: offDuty }, 1, date, 104)[0].captainName).toBe('');
    expect(planningCrewListWatchDetails({ ...overview, assignments: demoted }, 1, date, 104)[0].captainName).toBe('');
  });

  it('generates a valid styled Excel workbook with an A4 landscape crew-list sheet', async () => {
    const document = buildPlanningCrewList(createPlanningPreviewOverview('2026-07-14'), {
      vesselId: 1, date: '2026-07-14', watchGroup: 'Bordée 1',
    });
    const generated = await generatePlanningCrewList(document, 'xlsx', planningPreviewSignature());
    const zip = await JSZip.loadAsync(await generated.blob.arrayBuffer());
    const sheet = await zip.file('xl/worksheets/sheet1.xml')?.async('string');
    const styles = await zip.file('xl/styles.xml')?.async('string');
    const drawing = await zip.file('xl/drawings/drawing1.xml')?.async('string');
    expect(generated.fileName).toBe('crew-list-goury-bordee-1-2026-07-14.xlsx');
    expect(sheet).toContain('orientation="landscape"');
    expect(sheet).toContain('IMO CREW LIST');
    expect(sheet).toContain('Pierre');
    expect(sheet).not.toContain('Sophie');
    expect(sheet!.indexOf('<autoFilter')).toBeLessThan(sheet!.indexOf('<mergeCells'));
    expect(sheet!.indexOf('<printOptions')).toBeLessThan(sheet!.indexOf('<pageMargins'));
    expect(drawing).toContain('Signature Benjamin BON');
    expect(zip.file('xl/media/signature-benjamin-bon.png')).not.toBeNull();
    expect(styles).not.toMatch(/0C5A82|E8F1F7|103A5F/);
    expect(new DOMParser().parseFromString(styles || '', 'application/xml').querySelector('parsererror')).toBeNull();
  });

  it('generates an A4 landscape PDF crew list', async () => {
    const document = buildPlanningCrewList(createPlanningPreviewOverview('2026-07-14'), {
      vesselId: 1, date: '2026-07-14', watchGroup: 'Bordée 1',
    });
    const generated = await generatePlanningCrewList(document, 'pdf', planningPreviewSignature());
    const bytes = new Uint8Array(await generated.blob.arrayBuffer());
    const content = new TextDecoder('latin1').decode(bytes);
    expect(generated.fileName).toBe('crew-list-goury-bordee-1-2026-07-14.pdf');
    expect(content.startsWith('%PDF-')).toBe(true);
    expect(content).toMatch(/\/MediaBox \[0 0 841\.88\d* 595\.27\d*\]/);
    expect(content).toContain('FAL 5 - Crew list');
    expect(content).toContain('Benjamin BON');
    expect(content).not.toContain('Generated from SeaPilot Planning data');
  });

  it('keeps historical Supabase periods available when no native assignment supersedes them', () => {
    const overview = createPlanningPreviewOverview('2026-07-14');
    overview.assignments = [];
    overview.periods = [{
      id: 1, personId: 101, vesselId: 1, crewName: 'Pierre LEPRETRE', vesselName: 'GOURY', watchGroup: 'Bordée historique',
      functionLabel: 'Capitaine', sailorStatus: 'Embarqué', startsOn: '2026-07-01', endsOn: '2026-07-31', yearNumber: 2026,
      comments: '', slot365SourceId: '1', slot365SourceKey: 'history-1', sourceLabel: 'sharepoint',
    }];
    expect(availablePlanningCrewListBoards(overview, 1, '2026-07-14')).toEqual(['Bordée historique']);
    expect(buildPlanningCrewList(overview, { vesselId: 1, date: '2026-07-14', watchGroup: 'Bordée historique' }).rows[0].rank).toBe('Capitaine');
  });

  it('exports the selected board as a UTF-8 CSV without asking for a signature', async () => {
    const document = buildPlanningCrewList(createPlanningPreviewOverview('2026-07-14'), {
      vesselId: 1, date: '2026-07-14', watchGroup: 'Bordée 1',
    });
    const generated = await generatePlanningCrewList(document, 'csv');
    const bytes = new Uint8Array(await generated.blob.arrayBuffer());
    const lines = new TextDecoder().decode(bytes).split('\r\n');
    expect(generated.fileName).toBe('crew-list-goury-bordee-1-2026-07-14.csv');
    expect(generated.blob.type).toBe('text/csv;charset=utf-8');
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(lines[0]).toBe('"No","Family name","First name","Nationality","Date of birth","Place of birth","Country of birth","Nature of identity document","Number of identity document","Rank or rating","Visa/Residence Permit number"');
    expect(lines).toHaveLength(document.rows.length + 2);
    expect(lines[1]).toMatch(/^"1","LEPRETRE","Pierre","FR",/);
    expect(lines.join('\n')).not.toContain('Sophie');
    expect(lines.at(-1)).toBe('');
  });

  it('escapes CSV fields and keeps identity numbers, country codes and missing entries as text', async () => {
    const document = buildPlanningCrewList(createPlanningPreviewOverview('2026-07-14'), {
      vesselId: 1, date: '2026-07-14', watchGroup: 'Bordée 1',
    });
    document.rows = [{
      familyName: 'Dupont, "Junior"', firstName: 'Élodie\nAnne', nationality: 'FR', birthDate: '2000-09-01',
      birthPlace: 'Cherbourg (FR)', birthCountry: 'FR', identityDocumentType: 'ID', identityDocumentNumber: '00047',
      rank: '  =1+1', visaNumber: '',
    }];
    const generated = await generatePlanningCrewList(document, 'csv');
    const [, row] = (await generated.blob.text()).split('\r\n');
    expect(row).toBe(`"1","Dupont, ""Junior""","Élodie\nAnne","FR","01/09/2000","Cherbourg (FR)","FR","ID","00047","'  =1+1",""`);
    await expect(generatePlanningCrewList(document, 'xlsx')).rejects.toThrow('La signature privée est indisponible.');
  });
});
