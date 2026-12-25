import type { VesselTank } from './vesselTanks';

// The tapered body of the forepeak follows the hull in rozel.ts.
export const rozelFreshWater: VesselTank = {
  code: 'FW', use: 'Eau douce avant', fluid: 'water', deck: 'below',
  litres: 4431, page: 'p. 27–28 (impr. 26–27)', at: [16.487, 2.3, 0],
  note: 'Fresh water. Une seule caisse, dont la table se poursuit sur la page suivante.',
};

const bilge = 'Volume nominal « Bilge » du plan d’ensemble. Aucune table à 100 % dans le dossier.';

export const rozelTanks: VesselTank[] = [
  // The drawing uses positive TCG to port. The model uses positive Z to starboard.
  // Labels sit on the unobstructed part of the engine room floor above the double bottom.
  {
    code: 'MDO-P', use: 'Gazole bâbord', fluid: 'fuel', deck: 'below',
    litres: 8377, page: 'p. 25 (impr. 24)', at: [8.75, 0.735, -1.15],
    box: [10.902, 0.33, -0.952, 5.85, 0.27, 1.6],
    note: 'MDO Portside. Capacité totale du double fond sous le plancher.',
  },
  {
    code: 'MDO-S', use: 'Gazole tribord', fluid: 'fuel', deck: 'below',
    litres: 8192, page: 'p. 26 (impr. 25)', at: [8.75, 0.735, 1.15],
    box: [11.008, 0.33, 0.943, 5.85, 0.27, 1.6],
    note: 'MDO Starboard. Capacité totale du double fond sous le plancher.',
  },
  rozelFreshWater,
  {
    code: 'BILGE-P', plate: 'B-P', use: 'Eaux de cale bâbord', fluid: 'waste', deck: 'below',
    litres: 250, page: 'p. 11–12 (impr. 10–11)', at: [10.14, 0.735, -2.18],
    box: [10.14, 0.33, -2.18, 0.72, 0.27, 0.57], note: bilge,
  },
  {
    code: 'BILGE-S', plate: 'B-S', use: 'Eaux de cale tribord', fluid: 'waste', deck: 'below',
    litres: 250, page: 'p. 11–12 (impr. 10–11)', at: [10.14, 2.29, 2.18],
    box: [10.14, 0.33, 2.18, 0.72, 0.27, 0.57],
    note: bilge + ' Plaque projetée au-dessus du compartiment CO₂.',
  },
];
