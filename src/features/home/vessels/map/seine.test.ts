import { describe, expect, it } from 'vitest';
import { seine } from './seine';

describe('Seine sur la carte de la flotte', () => {
  it('remonte de l’estuaire à la source par les méandres et les villes du fleuve', () => {
    const landmarks = [
      [0.12, 49.437], [0.724, 49.522], // Estuaire, Caudebec-en-Caux
      [1.09, 49.436], [1.482, 49.095], // Rouen, Vernon
      [2.35, 48.854], [4.086, 48.3], [4.717, 47.486], // Paris, Troyes, Source-Seine
    ];
    let previous = -1;
    for (const [longitude, latitude] of landmarks) {
      const current = seine.findIndex(([x, y]) => Math.abs(x - longitude) < 0.01 && Math.abs(y - latitude) < 0.01);
      expect(current).toBeGreaterThan(previous);
      previous = current;
    }
  });

  it('garde une ligne compacte et continue, sans saut entre deux bras', () => {
    expect(seine.length).toBeLessThan(1000);
    for (let i = 1; i < seine.length; i++) {
      const [x, y] = seine[i - 1];
      const gapKm = Math.hypot((seine[i][0] - x) * 73, (seine[i][1] - y) * 111);
      expect(gapKm).toBeGreaterThan(0);
      expect(gapKm).toBeLessThan(8);
    }
  });
});
