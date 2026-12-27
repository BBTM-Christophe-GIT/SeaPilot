import { describe, expect, it } from 'vitest';
import { validSfiCode } from '../equipmentSfi';
import { findSfiCodes, labels } from './catalogue';

describe('Catalogue SFI français', () => {
  it('conserve les familles, groupes et sous-codes du PDF, y compris les zéros initiaux', () => {
    const codes = Object.keys(labels);
    expect([2, 3, 7].map(size => codes.filter(code => code.length === size).length)).toEqual([74, 426, 3572]);
    expect(codes.filter(code => !validSfiCode(code) || !labels[code].trim()
      || !labels[code.slice(0, 2)] || !labels[code.slice(0, 3)])).toEqual([]);
    expect(findSfiCodes('')).toEqual(codes.sort());
    expect(labels).toMatchObject({
      '323.001': 'Ponts roulants complets', '345.057': 'Réservoirs de stockage d’huile hydraulique',
      '351.062': 'Silencieux', '351.063': 'Filtres à air', '414.004': 'Écrans de visualisation',
      '634.029': 'Paliers de butée', '803.001': 'Pompes de cale', '813.001': 'Pompes incendie',
    });
  });

  it('recherche par code, mot, synonyme ou combinaison, sans accents ni distinction de casse', () => {
    expect(findSfiCodes('803.001')).toEqual(['803.001']);
    expect(findSfiCodes('803001')).toEqual(['803.001']);
    expect(findSfiCodes('SFI 803 pompe')).toContain('803.001');
    expect(findSfiCodes('803.0')).toContain('803.010');
    expect(findSfiCodes('Pompe cale')[0]).toBe('803.001');
    expect(findSfiCodes('POMPE D’ASSECHEMENT')[0]).toBe('803.001');
    expect(findSfiCodes('helice propulsion')[0]).toBe('631.001');
    expect(findSfiCodes('pompe gasoil')).toContain('701.025');
    expect(findSfiCodes('co2')).toContain('815.001');
    expect(findSfiCodes('extincteur')).toContain('505.001');
    expect(findSfiCodes('inexistantzz')).toEqual([]);
  });

  it('épingle le code en cours sans doublon et garde tous les choix pour un code local', () => {
    const codes = findSfiCodes('', '803.001');
    expect(codes[0]).toBe('803.001');
    expect(new Set(codes).size).toBe(4072);
    expect(codes).toHaveLength(4072);
    expect(findSfiCodes('', '999.010')).toEqual(findSfiCodes(''));
  });
});
