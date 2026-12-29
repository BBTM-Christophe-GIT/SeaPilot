import { disciplinaryParagraphs, type DisciplinaryTextStyle } from './disciplinaryParagraphs';

export function xmlText(value: string): string {
  // eslint-disable-next-line no-control-regex -- XML 1.0 forbids these control characters.
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** Native Word paragraphs/runs, numbering and links remain editable in Office. */
export function disciplinaryWordBody(value: string) {
  const relationships: string[] = [], numbering: string[] = [], paragraphs: string[] = [];
  const numberedLists = new Set<number>();

  function run(text: string, style: DisciplinaryTextStyle): string {
    const properties = `<w:rFonts w:ascii="${xmlText(style.font)}" w:hAnsi="${xmlText(style.font)}"/><w:sz w:val="${style.size}"/>${style.bold ? '<w:b/>' : ''}${style.italic ? '<w:i/>' : ''}${style.underline || style.href ? '<w:u w:val="single"/>' : ''}${style.href ? '<w:color w:val="0C5598"/>' : ''}`;
    const content = `<w:r><w:rPr>${properties}</w:rPr>${text.split('\n').map((line, index) => `${index ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlText(line)}</w:t>`).join('')}</w:r>`;
    if (!style.href) return content;
    const id = `rIdDisciplinaryLink${relationships.length + 1}`;
    relationships.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xmlText(style.href)}" TargetMode="External"/>`);
    return `<w:hyperlink r:id="${id}">${content}</w:hyperlink>`;
  }

  for (const { runs, style, list } of disciplinaryParagraphs(value)) {
    if (list && !numberedLists.has(list.id)) {
      const { id, ordered } = list;
      numberedLists.add(id);
      numbering.push(`<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${ordered ? 'decimal' : 'bullet'}"/><w:lvlText w:val="${ordered ? '%1.' : '•'}"/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum>`);
      numbering.push(`<w:num w:numId="${id}"><w:abstractNumId w:val="${id}"/></w:num>`);
    }
    const content = runs.map((item) => run(item.text, item.style)).join('');
    const indent = list ? `<w:ind w:left="${(list.depth + 1) * 360}" w:hanging="240"/>` : style.quote ? '<w:ind w:left="360"/>' : '';
    const number = list ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${list.id}"/></w:numPr>` : '';
    paragraphs.push(`<w:p><w:pPr>${style.size > 22 ? '<w:keepNext/>' : ''}${number}<w:jc w:val="${xmlText(style.align)}"/>${indent}<w:spacing w:after="160" w:line="260" w:lineRule="auto"/></w:pPr>${content}</w:p>`);
  }

  // Word requires all abstract definitions before the concrete list instances.
  numbering.sort((a, b) => Number(a.startsWith('<w:num ')) - Number(b.startsWith('<w:num ')));
  return { xml: paragraphs.join(''), relationships: relationships.join(''), numbering: numbering.join('') };
}
