import type { VesselTank } from './vesselTanks';

// ST-P120 IPS. Les cloisons 5 et 10 délimitent le local. Les deux bords sont
// ceux des remplissages, sans supposer de correspondance avec une jauge.
const diesel = {
  use: 'Gasoil · côté du remplissage', litres: 800, page: 'Visite p. 5 et 7',
  fluid: 'fuel', deck: 'main',
} as const;

export const hirondelleTanks: VesselTank[] = [
  { ...diesel, code: 'GO bâbord', at: [5.625, 4.24, -1.19] },
  { ...diesel, code: 'GO tribord', at: [5.625, 4.24, 1.19] },
  {
    code: 'Eau douce', use: 'Remplissage bâbord', litres: null, page: 'Visite p. 4',
    fluid: 'water', deck: 'main', at: [7.77, 4.24, -1.04],
    note: 'Bouchon sur le rouf, à l’avant de la timonerie. Position de la caisse inconnue.',
  },
];

// Manuel du TAURUS, p. 5 et plan p. 25. Projection de la travée 5–6,
// sans attribuer au réservoir la position du nable situé devant la console.
export const holennTanks: VesselTank[] = [
  {
    code: 'C5–6', use: 'Gasoil sous le plancher', litres: 120, approximateVolume: true,
    page: 'Manuel p. 5', fluid: 'fuel', deck: 'main', at: [3.91, 1.13, 0],
    note: 'Entre les couples 5 et 6. Le remplissage est à l’avant de la console.',
  },
];
