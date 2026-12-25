import type { VesselTank } from './vesselTanks';

// Livret MDI MD2243-152-1 A, pagination imprimée. Volumes à 100 %,
// assiette et gîte nulles. Les plaques suivent le plan MD2243-105-1 p. 75.
// Les caissons dessinent des volumes intérieurs simplifiés, sans jaugeage.
export const landemerTanks: VesselTank[] = [
  {
    code: 'Fuel Oil Prt', use: 'Gasoil bâbord', litres: 12357, page: 'p. 77',
    fluid: 'fuel', deck: 'below', at: [10.36, .88, -2.45],
    box: [10.36, -.34, -2.45, 1.56, 1.04, .59],
  },
  {
    code: 'Fuel Oil Stb', use: 'Gasoil tribord', litres: 12357, page: 'p. 78',
    fluid: 'fuel', deck: 'below', at: [10.36, .88, 2.45],
    box: [10.36, -.34, 2.45, 1.56, 1.04, .59],
  },
  {
    code: 'Fresh Water', use: 'Eau douce', litres: 2425, page: 'p. 76',
    fluid: 'water', deck: 'below', at: [13.45, .88, 0], plate: 'FW',
    box: [13.45, -1.62, 0, .8, 1.16, 1.84],
  },
  {
    code: 'Black Water', use: 'Eaux noires', litres: 739, page: 'p. 79',
    fluid: 'waste', deck: 'below', at: [8.75, .88, -.5],
    box: [9, -1.74, 0, .7, .49, 1.36],
  },
  {
    code: 'Water Ballast', use: 'Ballast arrière hors service', litres: 1976, page: 'p. 80',
    fluid: 'ballast', deck: 'below', at: [.64, .88, 0], plate: 'WB · HS',
    box: [.43, -.29, 0, .76, .99, 1.4],
    note: 'Eau de mer. Le livret interdit son utilisation dans toutes les conditions de chargement (p. 12 et 28).',
  },
  {
    code: 'Hyd Oil', use: 'Huile hydraulique', litres: null, page: 'p. 29, 36 et 74',
    fluid: 'oil', deck: 'below', at: [8.75, .88, -2.45],
    box: [9, -.85, -2.45, .68, .7, .4],
    note: 'Le navire lège inclut 0,416 t au niveau de service. Le livret ne chiffre pas la capacité à 100 %.',
  },
  {
    code: 'Sludge Tank', use: 'Boues hors service', litres: null, page: 'p. 29 et 74',
    fluid: 'waste', deck: 'below', at: [6.25, .88, 0], plate: 'Boues · HS',
    box: [6.25, -1.47, 0, .76, .23, 1.36],
    note: 'Caisse inutilisée. Le livret ne chiffre pas sa capacité.',
  },
];
