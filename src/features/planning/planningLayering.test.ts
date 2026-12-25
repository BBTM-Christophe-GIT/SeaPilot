import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('planning timeline layering', () => {
  const css = [
    'src/styles/index.css',
    'src/features/planning/planningColumnHighlights.css',
    'src/features/planning/planningCollectiveBands.css',
    'src/features/planning/planningHolidayCells.css',
  ].map(path => readFileSync(resolve(process.cwd(), path), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g));

  function layerFor(selector: string) {
    const rule = rules.find((match) => {
      const selectors = match[1].split(',').map((candidate) => candidate.trim());
      return selectors.includes(selector) && /z-index:\s*\d+/.test(match[2]);
    });
    const zIndex = rule?.[2].match(/z-index:\s*(\d+)/)?.[1];
    expect(zIndex, `missing z-index for ${selector}`).toBeDefined();
    return { zIndex: Number(zIndex), styles: rule?.[2] };
  }

  const zIndexFor = (selector: string) => layerFor(selector).zIndex;

  it('keeps the holiday hatch non-interactive and behind missions, statuses and drag previews', () => {
    const holiday = layerFor('.planning-timeline-row > .planning-holiday-cell');
    const highlight = layerFor('.planning-column-highlights .planning-timeline-row::after');
    expect(holiday.styles).toMatch(/pointer-events:\s*none/);
    expect(highlight.styles).toMatch(/pointer-events:\s*none/);
    for (const selector of [
      '.planning-project-bar', '.planning-mission-caption', '.planning-crew-bar',
      '.planning-assignment-note-cell', '.planning-absence-bar', '.planning-move-preview',
      '.has-collective-bands .planning-timeline-row::before',
    ]) {
      expect(zIndexFor(selector), selector).toBeGreaterThan(Math.max(holiday.zIndex, highlight.zIndex));
    }
  });

  it('keeps fixed labels above timeline bars and below sticky calendar headers', () => {
    const header = zIndexFor('.planning-calendar-days');
    const corner = zIndexFor('.planning-calendar-corner');
    const rowLabel = zIndexFor('.planning-row-label');
    const absence = zIndexFor('.planning-absence-bar');
    const movePreview = zIndexFor('.planning-move-preview');

    expect(rowLabel).toBeGreaterThan(absence);
    expect(rowLabel).toBeGreaterThan(movePreview);
    expect(header).toBeGreaterThan(rowLabel);
    expect(corner).toBeGreaterThan(header);
  });
});
