import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { buildLsaModel } from './buildLsaModel';
import { LSA_DEFAULT_DESIGNATIONS } from './lsaModel';
import { lsaModels, lsaModelFor, type LsaModel } from './lsaModels';

describe('Catalogue des modèles LSA', () => {
  it('couvre le catalogue initial et isole les désignations inconnues', () => {
    const lookup = (title: string, model = '') => lsaModelFor({ title, document_title: title, notes: '', model });
    for (const entry of LSA_DEFAULT_DESIGNATIONS.flatMap(group => group.designations)) {
      expect(lookup(entry + ' - 01'), entry).not.toBe('unknown');
    }
    expect(lookup('HRU EPIRB')).toBe('epirbRelease');
    expect(lookup('HRU EPIRB - Ocean Signal - HR1E')).toBe('epirbRelease');
    expect(lookup('Largueur hydrostatique de radeau')).toBe('release');
    expect(lookup('Coffret incendie')).toBe('fireCabinet');
    expect(lookup('Feu à retournement')).toBe('light');
    expect(lookup('Fusée du lance amarre')).toBe('lineRocket');
    expect(lookup('Extincteurs - 02', '2 kg CO₂')).toBe('co2Small');
    expect(lookup('Extincteurs - 03', 'CO₂ 5kg')).toBe('co2');
    expect(lookup('Extincteurs - 04', 'Poudre 9 kg')).toBe('largePowder');
    expect(lookup('Extincteurs', 'Référence inconnue')).toBe('portable');
    expect(lookup('Carton SART')).toBe('unknown');
    expect(lookup('VFI 90 N')).toBe('unknown');
  });

  it.each(Object.keys(lsaModels) as LsaModel[])('construit un volume coloré, centré et posé au sol pour %s', kind => {
    const { geometry, material, name } = buildLsaModel(kind);
    expect(name).toBe(lsaModels[kind]);
    const bounds = geometry.boundingBox!;
    const size = bounds.getSize(new Vector3());
    if (kind === 'epirbRelease') {
      expect(size.x).toBeGreaterThan(size.y * 1.3);
      expect(size.z).toBeLessThan(size.y);
    }
    if (kind === 'fireCabinet') {
      expect(size.x).toBeCloseTo(.48, 3);
      expect(size.y).toBeCloseTo(.58, 3);
      expect(size.z).toBeCloseTo(.20, 3);
    }
    for (const value of size.toArray()) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThan(3);
    }
    expect(bounds.min.y).toBeCloseTo(0, 5);
    expect(bounds.max.x + bounds.min.x).toBeCloseTo(0, 5);
    expect(bounds.max.z + bounds.min.z).toBeCloseTo(0, 5);
    const count = geometry.attributes.position.count;
    expect(count % 3).toBe(0);
    for (const key of ['position','normal','color']) {
      const attr = geometry.attributes[key];
      expect(attr.count).toBe(count);
      expect((attr.array as Float32Array).every(Number.isFinite)).toBe(true);
    }
    geometry.dispose();
    material.dispose();
  });
});
