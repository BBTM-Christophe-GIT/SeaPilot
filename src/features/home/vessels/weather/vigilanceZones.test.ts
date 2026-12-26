import { expect, it } from 'vitest';
import { departmentName, vigilanceZones } from './vigilanceZones';

it.each([
  ['centre du parc de Dieppe – Le Tréport', 50.149727, 1.128467, '76', 'Seine-Maritime', true],
  ['littoral de la Somme', 50.3, 1.32, '80', 'Somme', true],
  ['Cherbourg', 49.643, -1.621, '50', 'Manche', false],
  ['au large de Cherbourg', 49.75, -1.6, '50', 'Manche', true],
  ['Nantes', 47.217, -1.55, '44', 'Loire-Atlantique', false],
  ['au large de la Loire', 47.18, -2.42, '44', 'Loire-Atlantique', true],
  ['Loire', 45.643, 4.155, '42', 'Loire', false],
  ['bassin d’Arcachon', 44.69, -1.12, '33', 'Gironde', true],
  ['Ajaccio', 41.925, 8.733, '2A', 'Corse-du-Sud', false],
  ['au large d’Ajaccio', 41.85, 8.49, '2A', 'Corse-du-Sud', true],
  ['Bastia', 42.69, 9.451, '2B', 'Haute-Corse', false],
  ['au large de Bastia', 42.719, 9.63, '2B', 'Haute-Corse', true],
  ['enclave des Papes dans la Drôme', 44.38, 5.043, '84', 'Vaucluse', false],
  ['Drôme près de l’enclave', 44.384, 5.074, '26', 'Drôme', false],
] as const)('identifie le département et le périmètre vagues-submersion à %s', (_, latitude, longitude, department, name, coastal) => {
  expect(vigilanceZones({ latitude, longitude })).toEqual({ department, name, coastal });
  expect(departmentName(department)).toBe(name);
});

it.each([
  [49.66, -1.624], // Gap between the two official contours in the roadstead.
  [48.6, -8], [51.5, -.12], [16.24, -61.53], [0, 0], [NaN, 1], [49, Infinity],
])('ne rattache pas une position hors périmètre au littoral le plus proche (%s, %s)', (latitude, longitude) => {
  expect(vigilanceZones({ latitude, longitude })).toBeUndefined();
});

it('conserve les codes à deux caractères et exclut les autres territoires', () => {
  expect(departmentName('06')).toBe('Alpes-Maritimes');
  for (const code of ['6', '20', '7610', '971', 'toString', '__proto__']) expect(departmentName(code)).toBeUndefined();
});
