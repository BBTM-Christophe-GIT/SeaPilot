import { disciplinaryBodyToHtml } from './disciplinaryRichText';

export interface DisciplinaryTextStyle {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  font: string;
  /** Font size in half-points. */
  size: number;
  href: string;
  align: string;
  quote: boolean;
}

export interface DisciplinaryParagraph {
  style: DisciplinaryTextStyle;
  runs: { text: string; style: DisciplinaryTextStyle }[];
  list?: { id: number; depth: number; ordered: boolean; index: number };
}

function inherited(element: HTMLElement, parent: DisciplinaryTextStyle): DisciplinaryTextStyle {
  const tag = element.tagName;
  const font = element.style.fontFamily.replace(/["']/g, '').trim();
  return {
    bold: parent.bold || ['B', 'STRONG', 'H2', 'H3'].includes(tag),
    italic: parent.italic || ['I', 'EM'].includes(tag),
    underline: parent.underline || tag === 'U',
    font: ['Aptos', 'Arial', 'Times New Roman', 'Segoe UI'].includes(font) ? font : parent.font,
    size: tag === 'H2' ? 28 : tag === 'H3' ? 24 : parent.size,
    href: tag === 'A' ? element.getAttribute('href') || '' : parent.href,
    align: element.style.textAlign || parent.align,
    quote: parent.quote || tag === 'BLOCKQUOTE',
  };
}

/** Both letter exports use the same sanitized text, styles and list boundaries. */
export function disciplinaryParagraphs(value: string): DisciplinaryParagraph[] {
  const template = document.createElement('template');
  template.innerHTML = disciplinaryBodyToHtml(value);
  const paragraphs: DisciplinaryParagraph[] = [];
  const base: DisciplinaryTextStyle = { bold: false, italic: false, underline: false, font: 'Aptos', size: 22, href: '', align: 'left', quote: false };
  let listId = 900;

  function walk(container: DocumentFragment | HTMLElement, parent: DisciplinaryTextStyle, list?: DisciplinaryParagraph['list'], depth = 0) {
    let runs: DisciplinaryParagraph['runs'] = [];
    let pendingList = list;
    function flush(force = false) {
      if (!runs.length && !force) return;
      paragraphs.push({ style: parent, runs, list: pendingList });
      pendingList = undefined;
      runs = [];
    }

    function visit(node: Node, current: DisciplinaryTextStyle) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent) runs.push({ text: node.textContent, style: current });
        return;
      }
      if (!(node instanceof HTMLElement)) return;
      const style = inherited(node, current), tag = node.tagName;
      if (tag === 'BR') {
        runs.push({ text: '\n', style });
      } else if (tag === 'UL' || tag === 'OL') {
        flush();
        const id = listId++, ordered = tag === 'OL';
        let index = 0;
        for (const item of node.children) {
          if (item instanceof HTMLElement && item.tagName === 'LI') {
            walk(item, inherited(item, style), { id, depth, ordered, index: ++index }, depth + 1);
          }
        }
      } else if (['P', 'DIV', 'H2', 'H3', 'BLOCKQUOTE', 'LI'].includes(tag) || node.querySelector('p,div,h2,h3,blockquote,ul,ol,li')) {
        // Pasted inline markup can wrap multiple blocks. Only the first gets a list marker.
        flush();
        walk(node, style, pendingList, depth);
        pendingList = undefined;
      } else {
        for (const child of node.childNodes) visit(child, style);
      }
    }

    for (const node of container.childNodes) visit(node, parent);
    flush(!container.hasChildNodes() || Boolean(pendingList));
  }
  walk(template.content, base);
  return paragraphs;
}
