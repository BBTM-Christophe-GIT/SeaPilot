import type { VesselTank } from './vesselTanks';

// Damen 518503, § 3.2 et 3.3. Les centres LCG et TCG donnent x et z.
// Les boîtes sont des repères réduits dans la coque, sans fonction de jauge.
const page = 'p. 7 (§ 3.2)';
export const suroitTanks: VesselTank[] = [
  {
    code: '1', use: 'Ballast du pic avant', litres: 10185, page,
    fluid: 'ballast', deck: 'below', at: [17.279, 2.4, 0],
    box: [17.279, 1.91, 0, .9, .43, 4.8],
    note: 'Le plan de sécurité indique 9 m³. La capacité maximale vient du tableau du livret.',
  },
  {
    code: '2', use: 'Compartiment avant à confirmer', litres: null, page: 'p. 7 (§ 3.2) et plan de sécurité p. 1',
    fluid: 'other', deck: 'below', at: [14.624, .69, 0],
    note: 'Le livret indique 27 740 L de gasoil cargo. Le plan de sécurité indique un espace vide et la fiche navire ne recense que les caisses 3 et 4. Hors réserve de gasoil.',
  },
  {
    code: '3', use: 'Gasoil cargo', litres: 18865, page,
    fluid: 'fuel', deck: 'below', at: [11.5, 2.25, 0],
    box: [11.5, .65, 0, 2.38, 1.54, 3.18],
  },
  {
    code: '4', use: 'Gasoil', litres: 7546, page,
    fluid: 'fuel', deck: 'below', at: [9.75, 2.25, 0],
    box: [9.75, .65, 0, .84, 1.54, 3.18],
  },
  {
    code: '5', use: 'Ballast arrière bâbord', litres: 7001, page,
    fluid: 'ballast', deck: 'below', at: [2.67, 2.32, -3.123],
    box: [2.67, 1.09, -3.123, 2.07, 1.17, 1.16],
  },
  {
    code: '6', use: 'Eau douce arrière', litres: 14782, page,
    fluid: 'water', deck: 'below', at: [2.662, 2.32, 0],
    box: [2.662, 1.09, 0, 2.07, 1.17, 3.2],
  },
  {
    code: '7', use: 'Ballast arrière tribord', litres: 6234, page,
    fluid: 'ballast', deck: 'below', at: [2.664, 2.32, 3.068],
    box: [2.664, 1.09, 3.068, 2.07, 1.17, 1.16],
    note: 'Le plan de sécurité indique 7 m³ à tribord. Le livret donne des capacités différentes pour les deux bords.',
  },
  {
    code: '10', use: 'Eaux usées bâbord', litres: 958, page,
    fluid: 'waste', deck: 'below', at: [6.006, 1.15, -3.55],
    box: [6.006, .65, -3.55, 1.34, .44, .42],
  },
  {
    code: '12', use: 'Huile de lubrification tribord', litres: 807, page,
    fluid: 'oil', deck: 'below', at: [7.375, 1.15, 3.55],
    box: [7.375, .65, 3.55, 1.1, .44, .42],
  },
  {
    code: '13', use: 'Huile usagée tribord', litres: 958, page,
    fluid: 'oil', deck: 'below', at: [6.006, 1.15, 3.55],
    box: [6.006, .65, 3.55, 1.34, .44, .42],
  },
  {
    code: 'Hyd.', use: 'Huile hydraulique bâbord', litres: 600, page: 'Plan de sécurité B, p. 1',
    fluid: 'oil', deck: 'below', at: [8.64, 1.29, -3.53],
    box: [8.64, .65, -3.53, 1.12, .58, .42],
    note: 'Capacité nominale du plan de sécurité. Le plan général du livret (p. 5) situe le réservoir à tribord. Emplacement à confirmer à bord, aucun numéro attribué.',
  },
];
