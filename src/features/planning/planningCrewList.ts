import { PLANNING_ASSIGNMENT_NOTE_SOURCE, type PlanningOverview, type PlanningPerson } from './planningQueries';
import { getAllPlanningCrewEvents, normalizePlanningText } from './planningModel';
import { planningEventFunctionOnDate } from './planningFunctions';
import { isPlanningDate } from './planningDates';
import { formatCrewName } from './planningCrewPreferences';

export type PlanningCrewListFormat = 'xlsx' | 'pdf' | 'csv';

export interface PlanningCrewListInput {
  vesselId: number;
  date: string;
  watchGroup: string;
}

export interface PlanningCrewListRow {
  familyName: string;
  firstName: string;
  nationality: string;
  birthDate: string;
  birthPlace: string;
  birthCountry: string;
  identityDocumentType: string;
  identityDocumentNumber: string;
  rank: string;
  visaNumber: string;
}

export interface PlanningCrewListDocument {
  vesselName: string;
  date: string;
  watchGroup: string;
  shipOwnerName: string;
  rows: PlanningCrewListRow[];
  incompleteProfiles: string[];
}

export interface PlanningGeneratedCrewList {
  blob: Blob;
  fileName: string;
}

export type PlanningCrewListOverview = Pick<PlanningOverview, 'vessels' | 'people' | 'assignments' | 'periods' | 'days'>;

function activeOn(date: string, startsOn: string, endsOn: string): boolean {
  return startsOn <= date && endsOn >= date;
}

interface CrewListCandidate {
  personId: number | null;
  crewName: string;
  assignmentRole: string;
  watchGroup: string;
  sailorStatus: string;
  captainPersonId?: number | null;
  captainName?: string;
}

const SHIP_OWNER_NAME = 'Benjamin BON';

// ISO 3166-1 assigned alpha-2 codes. Intl.DisplayNames alone also accepts non-country regions.
const BIRTH_COUNTRY_CODES = new Set(`AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM
PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(/\s+/));

const BIRTH_COUNTRY_NAMES = new Map<string, string>();
for (const locale of ['fr', 'en']) {
  const displayNames = new Intl.DisplayNames(locale, { type: 'region' });
  for (const code of BIRTH_COUNTRY_CODES) {
    const name = displayNames.of(code);
    if (name) BIRTH_COUNTRY_NAMES.set(normalizedLookupValue(name), code);
  }
}
const LEGACY_COUNTRY_LABELS = new Map([
  ['angleterre', 'GB'], ['congo', 'CG'], ['etats unis d amerique', 'US'], ['federation de russie', 'RU'],
  ['ivory coast', 'CI'], ['rd congo', 'CD'], ['republique democratique du congo', 'CD'],
  ['republic of the congo', 'CG'], ['democratic republic of the congo', 'CD'], ['usa', 'US'],
]);

const BIRTH_CITY_COUNTRIES = new Map([
  ['abidjan', 'CI'], ['alger', 'DZ'], ['antananarivo', 'MG'], ['bamako', 'ML'], ['barcelone', 'ES'],
  ['bruxelles', 'BE'], ['caen', 'FR'], ['casablanca', 'MA'], ['cherbourg', 'FR'], ['cherbourg en cotentin', 'FR'],
  ['cherbourg octeville', 'FR'], ['conakry', 'GN'], ['cotonou', 'BJ'], ['dakar', 'SN'], ['douala', 'CM'],
  ['fecamp', 'FR'], ['geneve', 'CH'], ['granville', 'FR'], ['kinshasa', 'CD'], ['le havre', 'FR'],
  ['libreville', 'GA'], ['lisbonne', 'PT'], ['lome', 'TG'], ['londres', 'GB'], ['madrid', 'ES'],
  ['monaco', 'MC'], ['montreal', 'CA'], ['oran', 'DZ'], ['ouagadougou', 'BF'], ['paris', 'FR'],
  ['rabat', 'MA'], ['rome', 'IT'], ['rouen', 'FR'], ['saint lo', 'FR'], ['sfax', 'TN'], ['tunis', 'TN'],
  ['yaounde', 'CM'],
]);

function normalizedLookupValue(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr-FR').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function inferPlanningBirthCountry(birthPlace: string): string {
  const parts = birthPlace.split(/[,;()[\]]|\s+[-–—]\s+/u).map(normalizedLookupValue).filter(Boolean);
  const last = parts.at(-1);
  if (!last) return '';
  const explicitCode = last.toUpperCase();
  if (BIRTH_COUNTRY_CODES.has(explicitCode)) return explicitCode;
  const words = last.split(' ');
  for (let offset = 0; offset < words.length; offset += 1) {
    const suffix = words.slice(offset).join(' ');
    const code = LEGACY_COUNTRY_LABELS.get(suffix) ?? BIRTH_COUNTRY_NAMES.get(suffix);
    if (code) return code;
  }
  // A suffix other than a department/postal code may disambiguate a city, e.g. Paris (Texas).
  const city = parts.length === 1 ? last : /^\d{2,5}$/.test(last) ? parts.at(-2) : undefined;
  return BIRTH_CITY_COUNTRIES.get(city?.replace(/\s+\d{2,5}$/, '') ?? '') ?? '';
}

export function planningIdentityDocumentLabel(value: string): string {
  const normalized = normalizedLookupValue(value);
  if (normalized === 'cni' || normalized.includes('carte nationale')) return 'ID';
  if (normalized === 'passeport' || normalized === 'passport') return 'passport';
  return value;
}

function crewListCandidates(overview: PlanningCrewListOverview, vesselId: number, date: string): CrewListCandidate[] {
  const eventsByAssignmentId = new Map(getAllPlanningCrewEvents(overview)
    .filter((event) => event.assignmentId).map((event) => [event.assignmentId, event]));
  const assignmentStatuses = new Map(overview.days
    .filter((day) => day.workDate === date && day.sourceLabel === PLANNING_ASSIGNMENT_NOTE_SOURCE)
    .map((day) => [day.slot365, day.sailorStatus.trim()]));
  const assignments: CrewListCandidate[] = overview.assignments
    .filter((assignment) => assignment.vesselId === vesselId && assignment.confirmationStatus !== 'cancelled' && activeOn(date, assignment.startsOn, assignment.endsOn))
    .map((assignment) => ({
      personId: assignment.crewPersonId,
      crewName: assignment.crewName,
      assignmentRole: eventsByAssignmentId.has(assignment.id)
        ? planningEventFunctionOnDate(eventsByAssignmentId.get(assignment.id)!, date) : assignment.assignmentRole,
      watchGroup: assignment.watchGroup || 'Affectation',
      sailorStatus: assignmentStatuses.get(`assignment:${assignment.id}`) || assignment.statusLabel,
      captainPersonId: assignment.captainPersonId,
      captainName: assignment.captainName === '-' ? '' : assignment.captainName,
    }));
  const nativeKeys = new Set(assignments.map((assignment) => assignment.personId ? `person:${assignment.personId}` : `name:${assignment.crewName}`));
  const periods: CrewListCandidate[] = overview.periods
    .filter((period) => period.vesselId === vesselId && activeOn(date, period.startsOn, period.endsOn))
    .filter((period) => !nativeKeys.has(period.personId ? `person:${period.personId}` : `name:${period.crewName}`))
    .map((period) => ({
      personId: period.personId,
      crewName: period.crewName,
      assignmentRole: period.functionLabel,
      watchGroup: period.watchGroup || 'Affectation',
      sailorStatus: period.sailorStatus,
    }));
  return [...assignments, ...periods];
}

export function availablePlanningCrewListBoards(overview: PlanningCrewListOverview, vesselId: number, date: string): string[] {
  return [...new Set(crewListCandidates(overview, vesselId, date).map((assignment) => assignment.watchGroup))]
    .sort((left, right) => left.localeCompare(right, 'fr', { numeric: true }));
}

function captainIsOnDuty(member: CrewListCandidate): boolean {
  return !member.sailorStatus.trim() || ['ENMER', 'ATERRE', 'EMBARQUE'].includes(normalizePlanningText(member.sailorStatus));
}

function formatWatchCaptainName(person: PlanningPerson | undefined, source: string, date: string): string {
  if (person && (!person.active || (person.hiredOn && person.hiredOn > date) || (person.departedOn && person.departedOn < date))) {
    return '';
  }
  if (person?.firstName.trim() && person.lastName.trim()) return formatCrewName(person, 'first_last');
  // The published assignment has a full name in this order even when the recipient cannot read the HR record.
  const name = source.trim().replace(/\s+/g, ' ');
  if (!name || name === '-' || /^(?:marin|capitaine) #\d+$/i.test(name)) return '';
  const words = name.split(' ');
  return words.length === 2 ? formatCrewName({ firstName: words[0], lastName: words[1] }, 'first_last') : name;
}

function watchCaptainName(members: CrewListCandidate[], people: Map<number, PlanningPerson>, date: string): string {
  const captains = members.filter((member) => captainIsOnDuty(member)
    && /^(?:capitaine|captain|commandant)$/i.test(member.assignmentRole.trim()))
    .map((member) => ({ id: member.personId, name: member.crewName }));
  // Match the named-captain fallback used by the port call contact reader.
  const genericRoles = /^(?:crew|[eé]quipage|marin|officier|pont|machine|m[eé]canique)?$/i;
  const candidates = captains.length ? captains : members
    .filter(({ captainPersonId, captainName }) => (captainPersonId || captainName) && !members.some((recorded) =>
      captainPersonId != null && recorded.personId === captainPersonId
      && (!genericRoles.test(recorded.assignmentRole.trim()) || !captainIsOnDuty(recorded))))
    .map((member) => ({ id: member.captainPersonId, name: member.captainName || '' }));
  if (new Set(candidates.map(({ id, name }) => id ?? name)).size !== 1) return '';
  return candidates.map(({ id, name }) => formatWatchCaptainName(id == null ? undefined : people.get(id), name, date))
    .find(Boolean) || '';
}

export function planningCrewListWatchDetails(
  overview: PlanningCrewListOverview, vesselId: number, date: string, issuerPersonId: number | null,
): Array<{ name: string; captainName: string; includesIssuer: boolean }> {
  const people = new Map(overview.people.map((person) => [person.id, person]));
  const watches = new Map<string, CrewListCandidate[]>();
  for (const candidate of crewListCandidates(overview, vesselId, date)) {
    const watch = watches.get(candidate.watchGroup);
    if (watch) watch.push(candidate);
    else watches.set(candidate.watchGroup, [candidate]);
  }
  return [...watches].sort(([left], [right]) => left.localeCompare(right, 'fr', { numeric: true }))
    .map(([name, members]) => ({
      name,
      captainName: watchCaptainName(members, people, date),
      includesIssuer: issuerPersonId !== null && members.some(({ personId }) => personId === issuerPersonId),
    }));
}

function personMissingCrewListData(person: PlanningPerson, birthCountry: string): boolean {
  return !person.birthDate || !person.birthPlace || !birthCountry || !person.identityDocumentType || !person.identityDocumentNumber;
}

export function buildPlanningCrewList(overview: PlanningCrewListOverview, input: PlanningCrewListInput): PlanningCrewListDocument {
  const vessel = overview.vessels.find((item) => item.id === input.vesselId);
  if (!vessel) throw new Error('Sélectionnez un navire valide.');
  if (!isPlanningDate(input.date)) throw new Error('Sélectionnez une date valide.');

  const assignments = crewListCandidates(overview, input.vesselId, input.date)
    .filter((assignment) => !input.watchGroup || assignment.watchGroup === input.watchGroup);
  if (!assignments.length) throw new Error('Aucun marin affecté ne correspond à cette sélection.');

  const peopleById = new Map(overview.people.map((person) => [person.id, person]));
  const uniqueAssignments = [...new Map(assignments.map((assignment) => [assignment.personId ? `person:${assignment.personId}` : `name:${assignment.crewName}`, assignment])).values()];
  const incompleteProfiles: string[] = [];
  const rows = uniqueAssignments.map((assignment) => {
    const person = assignment.personId ? peopleById.get(assignment.personId) : undefined;
    const birthCountry = inferPlanningBirthCountry(person?.birthPlace || '');
    if (!person || personMissingCrewListData(person, birthCountry)) incompleteProfiles.push(person ? `${person.firstName} ${person.lastName}`.trim() : assignment.crewName);
    return {
      familyName: person?.lastName || assignment.crewName.split(' ').slice(-1)[0] || '',
      firstName: person?.firstName || assignment.crewName.split(' ').slice(0, -1).join(' '),
      nationality: 'FR',
      birthDate: person?.birthDate || '',
      birthPlace: person?.birthPlace || '',
      birthCountry,
      identityDocumentType: planningIdentityDocumentLabel(person?.identityDocumentType || ''),
      identityDocumentNumber: person?.identityDocumentNumber || '',
      rank: assignment.assignmentRole,
      visaNumber: 'N/A',
    } satisfies PlanningCrewListRow;
  });

  return {
    vesselName: vessel.name,
    date: input.date,
    watchGroup: input.watchGroup,
    shipOwnerName: SHIP_OWNER_NAME,
    rows,
    incompleteProfiles,
  };
}

function xmlEscape(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function inlineCell(reference: string, value: unknown, style = 0): string {
  return `<c r="${reference}" s="${style}" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`;
}

function rowXml(index: number, cells: string[], height?: number): string {
  return `<row r="${index}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells.join('')}</row>`;
}

function signatureDrawingXml(signatureRow: number): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:oneCellAnchor>
    <xdr:from><xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${signatureRow + 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:ext cx="1600000" cy="1061947"/>
    <xdr:pic>
      <xdr:nvPicPr><xdr:cNvPr id="2" name="Signature Benjamin BON" descr="Signature de Benjamin BON"/><xdr:cNvPicPr/></xdr:nvPicPr>
      <xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
      <xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1600000" cy="1061947"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></xdr:spPr>
    </xdr:pic>
    <xdr:clientData/>
  </xdr:oneCellAnchor>
</xdr:wsDr>`;
}

const CREW_LIST_HEADERS = [
  'No', 'Family name', 'First name', 'Nationality', 'Date of birth', 'Place of birth',
  'Country of birth', 'Nature of identity document', 'Number of identity document',
  'Rank or rating', 'Visa/Residence Permit number',
];

function crewListRowValues(row: PlanningCrewListRow, index: number): Array<string | number> {
  return [
    index + 1, row.familyName, row.firstName, row.nationality,
    row.birthDate ? row.birthDate.split('-').reverse().join('/') : '', row.birthPlace,
    row.birthCountry, row.identityDocumentType, row.identityDocumentNumber, row.rank, row.visaNumber,
  ];
}

function worksheetXml(document: PlanningCrewListDocument): string {
  const firstColumnStyles = [5, 6];
  const bodyRows = document.rows.map((item, index) => rowXml(index + 4, crewListRowValues(item, index).map((value, column) =>
    inlineCell(`${String.fromCharCode(65 + column)}${index + 4}`, value, firstColumnStyles[column] ?? 7),
  ), 23)).join('');
  const signatureRow = Math.max(20, document.rows.length + 7);
  const printEndRow = signatureRow + 7;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <dimension ref="A1:K${printEndRow}"/>
  <sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  <cols><col min="1" max="1" width="5" customWidth="1"/><col min="2" max="3" width="18" customWidth="1"/><col min="4" max="4" width="11" customWidth="1"/><col min="5" max="5" width="14" customWidth="1"/><col min="6" max="7" width="17" customWidth="1"/><col min="8" max="8" width="23" customWidth="1"/><col min="9" max="9" width="25" customWidth="1"/><col min="10" max="10" width="18" customWidth="1"/><col min="11" max="11" width="25" customWidth="1"/></cols>
  <sheetData>
    ${rowXml(1, [inlineCell('A1', 'IMO CREW LIST', 1), inlineCell('D1', document.vesselName, 2), inlineCell('H1', document.watchGroup || 'Toutes les bordées', 3), inlineCell('J1', 'DATE', 2), inlineCell('K1', document.date.split('-').reverse().join('/'), 3)], 30)}
    ${rowXml(2, [], 10)}
    ${rowXml(3, CREW_LIST_HEADERS.map((header, index) => inlineCell(`${String.fromCharCode(65 + index)}3`, header, 4)), 38)}
    ${bodyRows}
    ${rowXml(signatureRow, [inlineCell(`B${signatureRow}`, 'Ship owner:', 8)], 22)}
    ${rowXml(signatureRow + 1, [inlineCell(`B${signatureRow + 1}`, document.shipOwnerName, 9)], 22)}
  </sheetData>
  <autoFilter ref="A3:K${Math.max(4, document.rows.length + 3)}"/>
  <mergeCells count="5"><mergeCell ref="A1:C1"/><mergeCell ref="D1:G1"/><mergeCell ref="H1:I1"/><mergeCell ref="B${signatureRow}:F${signatureRow}"/><mergeCell ref="B${signatureRow + 1}:F${signatureRow + 1}"/></mergeCells>
  <printOptions horizontalCentered="1"/>
  <pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.15" footer="0.15"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1" horizontalDpi="300" verticalDpi="300"/>
  <drawing r:id="rId1"/>
</worksheet>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4"><font><sz val="10"/><color rgb="FF000000"/><name val="Arial"/></font><font><b/><sz val="16"/><color rgb="FF000000"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FF000000"/><name val="Arial"/></font><font><i/><sz val="10"/><color rgb="FF000000"/><name val="Arial"/></font></fonts>
  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
  <borders count="3"><border/><border><left style="thin"><color rgb="FF000000"/></left><right style="thin"><color rgb="FF000000"/></right><top style="thin"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom></border><border><bottom style="medium"><color rgb="FF000000"/></bottom></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="10"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

async function crewListXlsxBlob(document: PlanningCrewListDocument, signature: Uint8Array): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const signatureRow = Math.max(20, document.rows.length + 7);
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>');
  zip.folder('_rels')!.file('.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.folder('xl')!.file('workbook.xml', `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="CREW LIST" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'CREW LIST'!$A$1:$K$${signatureRow + 7}</definedName></definedNames></workbook>`);
  zip.folder('xl')!.folder('_rels')!.file('workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.folder('xl')!.folder('worksheets')!.file('sheet1.xml', worksheetXml(document));
  zip.folder('xl')!.folder('worksheets')!.folder('_rels')!.file('sheet1.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>');
  zip.folder('xl')!.folder('drawings')!.file('drawing1.xml', signatureDrawingXml(signatureRow));
  zip.folder('xl')!.folder('drawings')!.folder('_rels')!.file('drawing1.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/signature-benjamin-bon.png"/></Relationships>');
  zip.folder('xl')!.folder('media')!.file('signature-benjamin-bon.png', signature);
  zip.folder('xl')!.file('styles.xml', STYLES_XML);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

async function crewListPdfBlob(document: PlanningCrewListDocument, signature: Uint8Array): Promise<Blob> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ compress: false, orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  pdf.setTextColor(0, 0, 0);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.text('IMO CREW LIST', 15, 19);
  pdf.setFontSize(10);
  pdf.text(document.vesselName, 72, 19);
  pdf.text(document.watchGroup || 'Toutes les bordées', 148, 19);
  pdf.text(document.date.split('-').reverse().join('/'), pageWidth - 15, 19, { align: 'right' });
  pdf.setDrawColor(0, 0, 0);
  pdf.line(10, 25, pageWidth - 10, 25);
  autoTable(pdf, {
    startY: 30,
    head: [[
      'No', 'Family name', 'First name', 'Nationality', 'Date of birth', 'Place of birth',
      'Country of birth', 'Identity document', 'Document number', 'Rank or rating', 'Visa / permit',
    ]],
    body: document.rows.map(crewListRowValues),
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 6.5, cellPadding: 1.5, fillColor: [255, 255, 255], lineColor: [0, 0, 0], lineWidth: 0.15, textColor: [0, 0, 0], valign: 'middle' },
    headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: [255, 255, 255] },
    columnStyles: { 0: { cellWidth: 9, halign: 'center' }, 4: { cellWidth: 20 }, 7: { cellWidth: 31 }, 8: { cellWidth: 31 }, 10: { cellWidth: 27 } },
    margin: { left: 10, right: 10 },
  });
  const finalY = (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 55;
  let signatureY = finalY + 12;
  if (signatureY > 160) {
    pdf.addPage('a4', 'landscape');
    signatureY = 20;
  }
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(9);
  pdf.setFont('helvetica', 'bold');
  pdf.text(`Ship owner: ${document.shipOwnerName}`, 15, signatureY);
  pdf.addImage(signature, 'PNG', 15, signatureY + 5, 38, 25);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(0, 0, 0);
  pdf.text('FAL 5 - Crew list', pageWidth - 15, pageHeight - 8, { align: 'right' });
  return pdf.output('blob');
}

function safeFilePart(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
}

function crewListCsvCell(value: string | number): string {
  const text = String(value);
  // Spreadsheet readers can treat profile fields as formulas even when those fields are quoted.
  const safe = /^(?:[\t\r\n]|\s*[=+@-])/.test(text.normalize('NFKC')) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function crewListCsvBlob(document: PlanningCrewListDocument): Blob {
  const lines = [CREW_LIST_HEADERS, ...document.rows.map(crewListRowValues)].map((row) => row.map(crewListCsvCell).join(','));
  return new Blob(['\ufeff', lines.join('\r\n'), '\r\n'], { type: 'text/csv;charset=utf-8' });
}

export async function generatePlanningCrewList(document: PlanningCrewListDocument, format: PlanningCrewListFormat, signature?: Uint8Array): Promise<PlanningGeneratedCrewList> {
  const board = document.watchGroup ? `-${safeFilePart(document.watchGroup)}` : '';
  const fileName = `crew-list-${safeFilePart(document.vesselName)}${board}-${document.date}.${format}`;
  if (format === 'csv') return { blob: crewListCsvBlob(document), fileName };
  if (!signature?.length) throw new Error('La signature privée est indisponible.');
  const blob = format === 'xlsx' ? await crewListXlsxBlob(document, signature) : await crewListPdfBlob(document, signature);
  return { blob, fileName };
}
