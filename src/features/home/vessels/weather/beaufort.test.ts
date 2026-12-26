import { expect, it } from 'vitest';
import { beaufort } from './beaufort';

it('affiche la force Beaufort du vent arrondi au nœud dans le planning et sur la vignette', () => {
  expect(beaufort(0)).toBe(0);
  [1, 4, 7, 11, 17, 22, 28, 34, 41, 48, 56, 64].forEach((threshold, i) => {
    expect(beaufort(threshold - .51)).toBe(i);
    expect(beaufort(threshold - .49)).toBe(i + 1);
  });
  expect(beaufort(100)).toBe(12);
});
