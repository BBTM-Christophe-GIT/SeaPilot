import { describe, expect, it } from 'vitest';
import { disciplinaryParagraphs } from './disciplinaryParagraphs';
import { disciplinaryWordBody } from './disciplinaryWordBody';

describe('Paragraphs shared by PDF and Word', () => {
  it('keeps plain text literal and separates line breaks from paragraph breaks', () => {
    const paragraphs = disciplinaryParagraphs('A & <exemple>\nB\n\nC');
    expect(paragraphs.map(({ runs }) => runs.map(({ text }) => text))).toEqual([['A & <exemple>', '\n', 'B'], ['C']]);
    expect(paragraphs[0].style).toMatchObject({ font: 'Aptos', size: 22, align: 'left' });
  });

  it('inherits styles and only forwards sanitized links to both renderers', () => {
    const html = '<h2 style="text-align:center">Objet</h2><blockquote><p><font face="Times New Roman"><em><u>Faits</u></em></font><br><a href="https://example.org/">Dossier</a><a href="javascript:alert(1)">Texte</a></p></blockquote>';
    const [title, body] = disciplinaryParagraphs(html);
    expect(title.style).toMatchObject({ size: 28, bold: true, align: 'center' });
    expect(body.style.quote).toBe(true);
    expect(body.runs).toMatchObject([
      { text: 'Faits', style: { font: 'Times New Roman', italic: true, underline: true, quote: true } },
      { text: '\n' },
      { text: 'Dossier', style: { href: 'https://example.org/' } },
      { text: 'Texte', style: { href: '' } },
    ]);
    expect(disciplinaryWordBody(html).relationships).toContain('Target="https://example.org/"');
  });

  it('numbers each list independently and only marks the first paragraph of an item', () => {
    const html = '<ol><li><p>A</p><p>B</p><ul><li>C</li><li>D</li></ul></li><li>E</li></ol><ol><li>F</li></ol>';
    const paragraphs = disciplinaryParagraphs(html);
    expect(paragraphs.map(({ runs }) => runs.map(({ text }) => text).join(''))).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(paragraphs.map(({ list }) => list)).toEqual([
      { id: 900, depth: 0, ordered: true, index: 1 },
      undefined,
      { id: 901, depth: 1, ordered: false, index: 1 },
      { id: 901, depth: 1, ordered: false, index: 2 },
      { id: 900, depth: 0, ordered: true, index: 2 },
      { id: 902, depth: 0, ordered: true, index: 1 },
    ]);
    const { xml, numbering } = disciplinaryWordBody(html);
    expect(xml.match(/<w:numPr>/g)).toHaveLength(5);
    expect(xml.match(/w:left="720"/g)).toHaveLength(2);
    expect(numbering.match(/<w:num w:numId=/g)).toHaveLength(3);
    expect(numbering.lastIndexOf('<w:abstractNum ')).toBeLessThan(numbering.indexOf('<w:num '));
  });
});

describe('Word rich text compatibility', () => {
  it('keeps legacy plain letters, angle brackets and line breaks readable', () => {
    const body = disciplinaryWordBody('Premier paragraphe & <exemple>.\nDeuxième ligne.\n\nDernier paragraphe.');
    expect(body.xml).toContain('&amp; &lt;exemple&gt;');
    expect(body.xml).toContain('<w:br/>');
    expect(body.xml.match(/<w:p>/g)).toHaveLength(2);
    expect(body.numbering).toBe('');
  });
  it('retains formatting across nested paragraphs and strips executable links', () => {
    const body = disciplinaryWordBody('<div style="text-align:right;font-family:Arial"><p><b>Premier</b></p><p><em>Deuxième</em></p><blockquote>Citation</blockquote><a href="javascript:alert(1)">Libellé</a></div>');
    expect(body.xml.match(/<w:p>/g)).toHaveLength(4);
    expect(body.xml).toContain('w:ascii="Arial"'); expect(body.xml).toContain('w:val="right"');
    expect(body.xml).toContain('<w:b/>'); expect(body.xml).toContain('<w:i/>'); expect(body.xml).toContain('<w:ind w:left="360"/>');
    expect(body.relationships).toBe(''); expect(body.xml).not.toContain('javascript:');
  });
});
