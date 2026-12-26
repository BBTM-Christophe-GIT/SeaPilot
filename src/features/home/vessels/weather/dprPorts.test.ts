// @vitest-environment node
import { expect, it } from 'vitest';
import { seaOperationPortPositionIndex } from '../../../seaOperations/seaOperationMapPlaces';
import { dprPortPosition } from './dprPorts';
import locationsJson from './dprPortLocations.json?raw';

it('garde le même périmètre et les mêmes coordonnées que la carte des opérations en mer', () => {
  expect(JSON.parse(locationsJson)).toEqual(seaOperationPortPositionIndex());
});

it.each([
  ['Port de Cherbourg', 49.646288, -1.616874],
  ['  CHERBOURG  ', 49.646288, -1.616874],
  ['Port du Havre', 49.486858, 0.115342],
  ['Le Havre', 49.486858, 0.115342],
  ['Port de Caen-Ouistreham', 49.279309, -0.249036],
  ['Port de Dieppe', 49.926557, 1.080533],
  ['FECAMP', 49.761481, 0.367817],
  ['Fécamp', 49.761481, 0.367817],
] as const)('retrouve la position de référence du port DPR %s', (name, latitude, longitude) => {
  expect(dprPortPosition(name)).toEqual({ latitude, longitude });
});

it.each(['', 'Port de Saint-Pierre', 'Millbay Docks', 'FRCER', 'Port inconnu', 'constructor'])(
  'ne déduit aucune position pour une escale ambiguë ou non référencée (%s)',
  name => expect(dprPortPosition(name)).toBeUndefined(),
);
