import { readFileSync } from 'node:fs';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { generateLetter, initialForm, type DisciplinaryLetter } from './disciplinaryModel';
import { buildDisciplinaryPdf } from './disciplinaryPdf';

const template = new Uint8Array(readFileSync('public/templates/disciplinary-letterhead-bbtm.pdf'));
// Synthetic 12 × 5 black rectangles in each accepted signature format.
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAwAAAAFCAAAAABUEVLzAAAADElEQVR4nGNgoBAAAABBAAEWiOBiAAAAAElFTkSuQmCC';
const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAAFAAwBAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AJ/H/9k=';
const form = {
  ...initialForm({ id: 1, companyId: 1, firstName: 'Salarié', lastName: 'TEST', postalAddress: '1 quai Exemple', functionLabel: '', hiredOn: '', departedOn: '', contractType: 'CDI' }),
  facts: '<h2>Éléments vérifiés</h2><ol><li><b>Rapport signé</b><ul><li><i>Pièce jointe</i></li></ul></li><li><u>Deuxième constat</u></li></ol>',
  evidence: 'Document de démonstration', rules: 'Consigne de test', interviewAt: '2026-10-12T10:00', interviewPlace: 'Salle de test',
};
const emitter = { name: 'Émetteur TEST', function: 'Direction' };

async function inspect(letter: DisciplinaryLetter, draft: boolean) {
  const blob = await buildDisciplinaryPdf(letter, draft, template);
  expect(blob.type).toBe('application/pdf');
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.map((item) => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ');
      const images = (await page.getOperatorList()).fnArray.filter((op) => op === OPS.paintImageXObject).length;
      pages.push({ text, images });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

describe('BBTM disciplinary PDF letters', () => {
  it.each([
    { kind: 'convocation', signature: png, draft: true },
    { kind: 'notification', signature: jpeg, draft: false },
  ] as const)('paginates the $kind with a single signature and the BBTM letterhead on every page', async ({ kind, signature, draft }) => {
    const lines = Array.from({ length: 95 }, (_, i) => `Observation n° ${i + 1}.`);
    const letter = generateLetter({ ...form, facts: form.facts + `<p>${lines.join('<br>')}</p>` }, kind, { ...emitter, signature });
    const pages = await inspect(letter, draft);
    expect(pages.length).toBeGreaterThan(2);
    for (const [index, page] of pages.entries()) {
      expect(page.text).toContain('BENJAMIN BON TRAVAUX MARITIMES');
      expect(page.text).toContain(`${index + 1} / ${pages.length}`);
      expect(page.text.includes('PROJET')).toBe(draft);
      expect(page.images).toBe(index === pages.length - 1 ? 3 : 2);
    }
    const text = pages.map((page) => page.text).join(' ');
    expect(pages[0].text).toContain(letter.employeeName);
    expect(pages[0].text).toContain(letter.address);
    expect(text).toContain(letter.subject);
    expect(text).toContain('Éléments vérifiés');
    expect(text).toMatch(/1\.\s*Rapport signé\s*•\s*Pièce jointe\s*2\.\s*Deuxième constat/);
    expect(text.match(/Observation n° \d+\./g)).toEqual(lines);
    expect(pages.at(-1)?.text).toContain('salutations distinguées');
    expect(pages.at(-1)?.text).toContain(emitter.name);
    expect(pages.at(-1)?.text).toContain(emitter.function);
    expect(text).not.toContain('Signature à ajouter');
  });

  it('marks unsigned drafts and leaves room for the signature', async () => {
    const pages = await inspect(generateLetter(form, 'convocation', emitter), true);
    expect(pages.at(-1)?.text).toContain('Signature à ajouter');
    for (const page of pages) {
      expect(page.text).toContain('PROJET');
      expect(page.images).toBe(2);
    }
  });

  it.each(['', 'data:image/png;base64,AAAA'])('refuses validated letters with missing or unreadable signatures (%#)', async (signature) => {
    const letter = generateLetter(form, 'notification', { ...emitter, signature });
    await expect(buildDisciplinaryPdf(letter, false, template)).rejects.toThrow(/signature/i);
  });
});
