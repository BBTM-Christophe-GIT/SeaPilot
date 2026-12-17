import { expect, it } from 'vitest';
import { isTowedShape, schematicSvg, schematicUrl, towedShape, type TowedShape } from './towedSchematic';

const barge: TowedShape = { v: 1, length: 30, breadth: 10, draft: .8, bow: false, spud: false };
const svg = (shape: TowedShape, view: 'plan' | 'profile') => {
  const raw = decodeURIComponent(schematicUrl(shape, view).split(',')[1]);
  const dom = new DOMParser().parseFromString(raw, 'image/svg+xml');
  expect(dom.querySelector('parsererror')).toBeNull();
  expect(dom.querySelector('script, image, foreignObject, text')).toBeNull();
  expect(raw).not.toMatch(/NaN|Infinity|undefined/);
  return dom.documentElement;
};

it('uses full length for both views and distinguishes freeboard from the scaled draft', () => {
  expect(svg(barge, 'plan').getAttribute('viewBox')).toBe('0 0 1200 400');
  const profile = svg(barge, 'profile');
  const h = Number(profile.getAttribute('viewBox')?.split(' ')[3]);
  const water = profile.querySelector('path[stroke-dasharray="45 7 6 7"]')?.getAttribute('d');
  expect(water).toBe('M0 ' + (h - 1200 * .8 / 30) + 'H1200');
  expect(svg({ ...barge, draft: null }, 'profile').querySelector('[stroke-dasharray="45 7 6 7"]')).toBeNull();
  expect(schematicSvg({ ...barge, draft: 1 }, 'plan')).toBe(schematicSvg(barge, 'plan'));
});

it.each(['plan', 'profile'] as const)('shows a distinct bow, unknown values and spuds in %s', view => {
  const plain = svg(barge, view);
  const unknown = svg({ ...barge, bow: null, spud: null }, view);
  expect(unknown.querySelector('desc')?.textContent).toContain('spuds (inconnu)');
  expect(unknown.querySelectorAll('g[transform]')).toHaveLength(0);
  expect(plain.querySelector('path')?.getAttribute('d')).not.toContain('Q');
  const equipped = svg({ ...barge, bow: true, spud: true }, view);
  expect(equipped.querySelector('path')?.getAttribute('d')).toContain('Q');
  expect(equipped.querySelectorAll('g[transform]')).toHaveLength(2);
  expect(Number(equipped.getAttribute('width'))).toBe(2400);
  expect(Number(equipped.getAttribute('height'))).toBeLessThanOrEqual(2400);
});

it('treats unknown fields separately from negative answers and rejects malformed snapshots', () => {
  const asset = { lengthOverallM: 13, breadthOverallM: 13, maxDraftM: 0, hasBow: null, hasSpud: false };
  const square = towedShape(asset);
  expect(square).toEqual({ v: 1, length: 13, breadth: 13, draft: null, bow: null, spud: false });
  expect(svg(square!, 'plan').getAttribute('viewBox')).toBe('0 0 1200 1200');
  expect(towedShape({ ...asset, lengthOverallM: null })).toBeUndefined();
  for (const data of [{ v: 2 }, { length: 0 }, { length: Infinity }, { breadth: 31 }, { breadth: NaN },
    { bow: undefined }, { spud: 'false' }, { draft: -1 }, { length: '30<script>' }]) {
    expect(isTowedShape({ ...barge, ...data })).toBe(false);
  }
});
