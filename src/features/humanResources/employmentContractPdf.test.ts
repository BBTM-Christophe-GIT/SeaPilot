// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmploymentContractDraft, employmentContractValues } from './employmentContractModel';
import { generateEmploymentContractPdf, generateEmploymentContractRenewalPdf } from './employmentContractPdf';
import { EMPLOYMENT_CONTRACT_RENEWAL_TITLE, type EmploymentContractRenewalDraft } from './employmentContractRenewal';
import { EMPLOYMENT_CONTRACT_TEXT } from './employmentContractText';
import type { PersonRecord } from './peopleQueries';
import { salaryGridConventionLabel } from './salaryGridModel';
import { employmentContractClauseRuns } from './employmentContractClausesPdf';

const person = {
  id: 7, firstName: 'Éléonore & Alex', lastName: 'd’Exemple', birthDate: '1990-05-04', birthPlace: 'Rouen',
  postalAddress: '1 quai du Port\n76000 Rouen', sailorNumber: '2000123', functionLabel: 'Matelot polyvalent',
  enimCategory: 12, enimFunctionCode: 'AA01A', hiredOn: '2026-11-04', contractType: 'CDI',
} as PersonRecord;
// Synthetic drawing for tests. No personal signature is committed in the source tree.
const signature = { mimeType: 'image/png' as const, bytes: new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAKAAAABACAYAAACdi3yvAAACj0lEQVR4nO2d7W3DMAxEE0NTcIWu1PG6UlfoGin6w4VhOP6QJZF3vPczCJLQfDo6ttI+X6/XQwgvJrd3FkICCm+UgMIVCShckYDCFQkoXJGAwhUJKFyRgMIVCShckYDClfIgwj4+/29s/3x/PX0/jUgl4FK+LBjBgiuM8qE2I+NigxaQqRF3akZecBPL+EFuwtl6GUYuRQJuNWJ+jKUxWU4v4ARkTIGaWlkWHIyA7EmQtVYIAbOkniUSD0bAM/IxjCO7sMgY6oUQMEPyWcLUgxCQXb7s4oUV8GpjEMfRncVlgPXCCKjUy0cYAZnl07gNLmCtfAjjqOXCMoB6oQRkSoa/Wpafn6k2SgGZRu5cC9tOFVoBW8gXYRztbQdr/bksQL1n0z+0gCzJ904+5Jo89mMOFZBBvpGptybSMWu1GXiIgL1OyEc2xFM8C7Tzu3UvC2LqjWyIp3iR6DW9ugqIPnIjyGfOXz5697CbgMjyRRDPm1H9ay5g7wuwPRMhu3jmcB2zqYBKPczxa44X0Et2+TKnngW4c1OQ5GuZCFnFs2AX0Kdsybf+gfeaKDVY4/G7rHv9mr1qPnO5rDoBEXd7IIjXmnVA7InY4j2uUlBS785ByyaebYTDXfGOJBu2GQFp5PY6aL2xSlHe9ebK641erIVRvr3Tgztbh6JiB+LtPb7FyONTEM73alfw1vOZ5LOKH7OffX4YARlSDwk7WGxX+xH9OBR0+VjEO6KmFwjHYlfA+dtT1EIQFshdjLzGZ/T/mL41klhTz4LdpUjzu+CzsIq3BXNtkAKyj6IMtcGN4EyJl5WwfyVf8uUgfAIq9bgJLaDgJ+wIFjmQgMIVCShckYDCFQkoXJGAwhUJKB6e/ALhezv3ppuZKgAAAABJRU5ErkJggg==', 'base64')) };

function draft(type: 'CDI' | 'CDD') {
  return { ...createEmploymentContractDraft(person, type, {
    socialSecurityNumber: '190057612345678', vesselNames: 'GOURY & THÉRÈSE', grossMonthlySalary: '3250,50',
    collectiveAgreement: 'CONVENTION COLLECTIVE PERSONNELS EXECUTION', endDate: '2027-05-03',
  }), signatureDate: '2020-01-01', employerRepresentative: 'Ancien représentant' };
}

async function pdfText(bytes: Uint8Array) {
  const task = getDocument({ data: bytes.slice(), useSystemFonts: true });
  const pdf = await task.promise;
  const pages: string[] = [];
  for (let page = 1; page <= pdf.numPages; page++) {
    const content = await (await pdf.getPage(page)).getTextContent();
    pages.push(content.items.map((item) => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' '));
  }
  await task.destroy();
  return pages;
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('BBTM maritime CDD renewals', () => {
  const renewal: EmploymentContractRenewalDraft = {
    personId: person.id, firstName: person.firstName, lastName: person.lastName, sailorNumber: person.sailorNumber,
    renewalNumber: 1, originalStartDate: '2026-07-14', previousEndDate: '2026-12-31', renewalStartDate: '2027-01-01',
    renewedEndDate: '2027-04-30', reason: 'Poursuite de la campagne en cours.', signatureDate: '2026-12-18', signaturePlace: 'Cherbourg',
  };

  async function mockLogo() {
    const logo = await readFile('public/bbtm-report-logo.png');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(logo))));
  }

  it('prints only the renewal terms, parties and signatures on one page', async () => {
    await mockLogo();
    const blob = await generateEmploymentContractRenewalPdf(renewal, signature);
    expect(blob.type).toBe('application/pdf');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(1);
    expect(document.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).keys()).toHaveLength(2);
    const [page] = await pdfText(bytes);
    expect(page).toContain(EMPLOYMENT_CONTRACT_RENEWAL_TITLE);
    expect(page).toContain('RENOUVELLEMENT N° 1 DU CONTRAT');
    expect(page).toContain('Cherbourg');
    expect(page).toContain('15 impasse du Pou, 50340 Le Rozel');
    expect(page).toContain('SIRET 884 601 170 00019');
    expect(page).toContain('Éléonore & Alex D’EXEMPLE');
    expect(page).toContain(renewal.sailorNumber);
    expect(page).toContain('14/07/2026');
    expect(page).toContain('31/12/2026 inclus');
    expect(page).toContain('du 01/01/2027 au 30/04/2027 inclus');
    expect(page).toContain(renewal.reason);
    expect(page).toContain('restent inchangées');
    expect(page).toContain('un ensemble à lire conjointement');
    expect(page).toContain('Aucun nouvel essai ne commence.');
    expect(page).not.toContain('continuent de s’appliquer');
    expect(page).toContain('vendredi 18 décembre 2026');
    expect(page).toContain('Signature du marin');
    expect(page).toContain('Benjamin BON');
    expect(page).not.toMatch(/salaire|rémunération|sécurité sociale|période d’essai/i);
  });

  it('fits a long name and a 400-character reason and omits optional fields when blank', async () => {
    await mockLogo();
    const input = { ...renewal, firstName: 'Alexandre-Louis', lastName: 'de la Roche Saint Clair', sailorNumber: '', reason: 'W'.repeat(396) + ' FIN' };
    for (const reason of [input.reason, '', '  \n\t\u00a0  ']) {
      const blob = await generateEmploymentContractRenewalPdf({ ...input, reason }, signature);
      const [page] = await pdfText(new Uint8Array(await blob.arrayBuffer()));
      expect(page).toContain('Alexandre-Louis DE LA ROCHE SAINT CLAIR');
      expect(page).not.toContain('N° de marin');
      if (reason.trim()) {
        expect(page).toContain('Motif du renouvellement');
        expect(page.replace(/\s/g, '')).toContain(reason.replace(/\s/g, ''));
      } else {
        expect(page).not.toContain('Motif du renouvellement');
        expect(page).toContain('ARTICLE 2 — DISPOSITIONS INCHANGÉES');
      }
    }
  });

  it('prevents issuance with wrong dates, an illegible signature or a clipped name', async () => {
    await mockLogo();
    await expect(generateEmploymentContractRenewalPdf({ ...renewal, renewedEndDate: renewal.previousEndDate }, signature))
      .rejects.toThrow('nouvelle date de fin');
    await expect(generateEmploymentContractRenewalPdf(renewal, { ...signature, bytes: new Uint8Array([0]) }))
      .rejects.toThrow('signature enregistrée');
    await expect(generateEmploymentContractRenewalPdf({ ...renewal, lastName: 'M'.repeat(180) }, signature))
      .rejects.toThrow('trop long');
  });
});

describe('BBTM employment PDFs', () => {
  it.each(['CDI', 'CDD'] as const)('fills %s on its original three pages with today’s date and the private final signature', async (type) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-03T23:30:00Z'));
    const template = new Uint8Array(await readFile(`public/templates/employment-contract-${type.toLowerCase()}-bbtm.pdf`));
    const blob = await generateEmploymentContractPdf(draft(type), signature, template);
    expect(blob.type).toBe('application/pdf');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(3);
    const pages = await pdfText(bytes);
    expect(pages.every((page) => page.includes('04/11/2026'))).toBe(true);
    expect(pages[0]).toContain('Éléonore & Alex');
    expect(pages[0]).toContain('1 quai du Port'); expect(pages[0]).toContain('76000 Rouen');
    expect(pages[0]).toContain('190057612345678');
    expect(pages[0]).toContain('GOURY & THÉRÈSE');
    expect(pages[0]).toContain('3 250,50 €');
    expect(pages.at(-1)).toContain('Benjamin BON');
    expect(pages.at(-1)).toContain('Éléonore & Alex D’EXEMPLE');
    expect(pages.at(-1)).toContain('mercredi 4 novembre 2026');
    expect(pages.join(' ')).not.toMatch(/SPFIELD|Ancien représentant|2020-01-01/);
    expect(pages.join(' ')).not.toMatch(/l[’']employé/i);
    expect(pages.slice(1).join(' ')).not.toContain('« Éléonore & Alex D’EXEMPLE »');
    expect(pages[1]).toContain('Entre Éléonore & Alex D’EXEMPLE et l’entreprise Benjamin Bon Travaux Maritimes');
    expect(pages[1]).not.toContain('défini au 2,3,4,5');
    const body = pages.slice(1).join(' ');
    expect(body).toContain('représentée par Benjamin BON, président.');
    expect(body).toContain('Le Rozel, le 04/11/2026.');
    expect(body.match(/Remise du contrat/g)).toHaveLength(1);
    expect(body).toContain('Chaque partie reçoit un exemplaire signé avant embarquement.');
    expect(body).toContain('Le capitaine conserve à bord une copie à disposition du marin.');
    expect(body).not.toMatch(/Fin du contrat après essai|Motif du CDD initial|Poste et affectation/);
    if (type === 'CDD') {
      expect(body).toContain('Durée et échéance');
      expect(body).toContain('Si le terme survient en voyage');
      expect(body).toContain('Tout renouvellement autorisé');
      expect(body).toContain('Il ne crée aucun nouvel essai.');
      expect(body).toContain('Politique et Manuels QSSE de la compagnie');
    } else {
      expect(body).not.toMatch(/Durée et échéance|Tout renouvellement autorisé|Si le terme survient en voyage/);
    }
    const clauses = EMPLOYMENT_CONTRACT_TEXT[type].slice(EMPLOYMENT_CONTRACT_TEXT[type].indexOf('CLAUSES GÉNÉRALES') + 1);
    for (const paragraph of clauses.filter((text) => text.length > 65 && !text.includes('{{') && !/l[’']employé|\((1a|1b|1|9|10|11|12|13|14)\)/i.test(text))) {
      // Word's preserved font runs may insert extraction-only spaces inside words.
      expect(pages.join(' ').replace(/\s+/g, '')).toContain(paragraph.replace(/\s+/g, ''));
    }
    const firstImages = document.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).keys();
    const finalImages = document.getPage(document.getPageCount() - 1).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).keys();
    expect(firstImages).toHaveLength(2); // BBTM logo plus the same private signature below the date.
    const task = getDocument({ data: bytes.slice(), useSystemFonts: true });
    const page = await (await task.promise).getPage(1);
    const items = (await page.getTextContent()).items.flatMap(item => 'str' in item ? [item] : []);
    const prefix = items.find(item => item.str.trim() === 'Le')!;
    const date = items.find(item => item.str.includes('mercredi 4 novembre 2026'))!;
    expect(date.transform[5]).toBeCloseTo(prefix.transform[5], 2);
    expect(date.transform[4]).toBeGreaterThan(prefix.transform[4] + prefix.width);
    await task.destroy();
    expect(finalImages).toHaveLength(2); // BBTM logo plus the supplied private signature.
  });

  it.each([
    ['CDI', 'Officier'], ['CDD', 'Officier'], ['CDI', 'PEX'], ['CDD', 'PEX'],
  ] as const)('reflows %s clauses for a long name and %s, replacing actual first-page references', async (type, ccn) => {
    const fullName = 'Alexandre-Louis DE LA ROCHE SAINT CLAIR';
    const input = { ...draft(type), firstName: 'Alexandre-Louis', lastName: 'de la Roche Saint Clair', functionLabel: 'Capitaine',
      collectiveAgreement: salaryGridConventionLabel({ ccn }) };
    const template = new Uint8Array(await readFile(`public/templates/employment-contract-${type.toLowerCase()}-bbtm.pdf`));
    const blob = await generateEmploymentContractPdf(input, signature, template);
    const pages = await pdfText(new Uint8Array(await blob.arrayBuffer()));
    expect(pages).toHaveLength(3);
    const clauses = pages.slice(1).join(' '), compact = clauses.replace(/\s+/g, '');
    expect(compact).toContain(`${fullName} est embauché au poste Capitaine sur GOURY & THÉRÈSE correspondant à la fonction ENIM AA01A et à la catégorie 12.`.replace(/\s+/g, ''));
    expect(compact).toContain(`${fullName} percevra la rémunération mensuelle brute de 3 250,50 €`.replace(/\s+/g, ''));
    if (type === 'CDD') {
      expect(clauses).toContain('du 04/11/2026 au 03/05/2027 inclus.');
      expect(clauses).toContain('1 jour par semaine prévue au contrat dans la limite de');
    } else {
      expect(compact).toContain(`${fullName} est embauché à compter de la date stipulée au 04/11/2026 et pour une durée indéterminée.`.replace(/\s+/g, ''));
      expect(clauses).toContain('trois (3) mois de navigation effective');
    }
    expect(clauses).not.toMatch(/\((1a|1b|1|9|10|11|12|13|14)\)|l[’']employé/i);
    expect(clauses).toContain(input.collectiveAgreement);
    expect(compact).toContain('à l’occupation du poste défini au Capitaine au cours de cette période'.replace(/\s+/g, ''));
    expect(clauses).not.toMatch(/le\(s\) navire\(s\) définis au|fonction ENIM défini au|brute prévue au|défini au 2,3,4,5/);
    expect(pages.at(-1)).toContain('Benjamin BON');
    expect(pages.at(-1)).toContain(fullName);
    const values = { ...employmentContractValues(input), fullName, grossMonthlySalary: '3 250,50 €' };
    const intro = employmentContractClauseRuns(type, values).find((clause) => clause.kind === 'intro')!;
    const nameRuns = intro.runs.filter((run) => run.text === fullName);
    expect(nameRuns).toHaveLength(1);
    expect(nameRuns[0].bold).toBe(true);
    const introText = intro.runs.map((run) => run.text).join('');
    expect(introText.startsWith(`Entre ${fullName} et l’entreprise Benjamin Bon Travaux Maritimes`)).toBe(true);
    expect(introText.split(fullName)).toHaveLength(2);
  });

  it.each([
    ['CDI', 'Officier'], ['CDD', 'Officier'], ['CDI', 'PEX'], ['CDD', 'PEX'],
  ] as const)('fits the complete %s agreement selected from the %s salary grid', async (type, ccn) => {
    const collectiveAgreement = salaryGridConventionLabel({ ccn });
    const template = new Uint8Array(await readFile(`public/templates/employment-contract-${type.toLowerCase()}-bbtm.pdf`));
    const blob = await generateEmploymentContractPdf({ ...draft(type), collectiveAgreement }, signature, template);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const pages = await pdfText(bytes);
    expect(pages.length).toBeGreaterThanOrEqual(3);
    expect(pages[0]).toContain(collectiveAgreement);
    if (type === 'CDI') expect(pages.slice(1).join(' ')).toContain(`La ${collectiveAgreement}.`);
    expect(pages[0]).toContain('3 250,50 €');
    expect(pages.slice(1).join(' ')).toContain('Le code des transports - partie Travail Maritime.');
  });

  it('keeps the selected place and literal initial CDD reason separate from template references and renewals', async () => {
    const input = { ...draft('CDD'), signaturePlace: 'Brest', initialReason: 'Mission (14) au port, équipe (9).' };
    const template = await readFile('public/templates/employment-contract-cdd-bbtm.pdf');
    const blob = await generateEmploymentContractPdf(input, signature, new Uint8Array(template));
    const body = (await pdfText(new Uint8Array(await blob.arrayBuffer()))).slice(1).join(' ');
    expect(body).toContain('Brest, le ');
    expect(body).toContain('Motif du CDD initial — ' + input.initialReason);
    expect(body).not.toContain('Motif du renouvellement');
  });

  it('rejects overflowing profile values without clipping or losing text', async () => {
    const template = new Uint8Array(await readFile('public/templates/employment-contract-cdi-bbtm.pdf'));
    await expect(generateEmploymentContractPdf({ ...draft('CDI'), postalAddress: 'Adresse très longue '.repeat(50) }, signature, template))
      .rejects.toThrow('Adresse : le texte est trop long');
  });

  it('requires a valid private signature rather than producing an unsigned document', async () => {
    const template = new Uint8Array(await readFile('public/templates/employment-contract-cdi-bbtm.pdf'));
    await expect(generateEmploymentContractPdf(draft('CDI'), { ...signature, bytes: new Uint8Array() }, template)).rejects.toThrow('signature enregistrée');
    await expect(generateEmploymentContractPdf(draft('CDI'), { ...signature, bytes: new Uint8Array([1, 2, 3]) }, template)).rejects.toThrow('signature enregistrée');
  });
});
