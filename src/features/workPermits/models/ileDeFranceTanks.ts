import type { VesselTank } from './vesselTanks';

const manual = 'Manuel p. 89 (impr. 83) · 166 PL 24 B';
const spill = 'Maximum au débordement, à ne pas utiliser comme objectif de remplissage.';
const aft = spill + ' Le plan 105 AV et la fiche SeaPilot regroupent l’arrière en un seul poste de 5 150 L.';
const day = 'Encastrée dans la soute arrière. Le manuel répète les chiffres des soutes avant. Capacité à confirmer.';
const heater = 'Le plan indique 150 L par ballon Thermor et la fiche technique 200 L. Capacité à confirmer.';
const lubrication = 'Tableau des graissages p. 1';
const cooling = 'Plan 166 PL 44 · expertise p. 115';

// The fuel circuit numbers supersede the preliminary 105 AV layout. Tank bodies
// mark compartments on the 2018 survey, not a reconstruction of shell volumes.
export const ileDeFranceTanks: VesselTank[] = [
  {
    code: 'GO1', use: 'Soute à gazole avant tribord', fluid: 'fuel', deck: 'below',
    litres: 3600, page: manual, at: [10.23, 1.58, 2.81],
    box: [10.23, 0.37, 2.81, 6.2, 1.17, 0.62],
    note: spill + ' Le plan 105 AV et la fiche SeaPilot indiquent 3 430 L à tribord.',
  },
  {
    code: 'GO2', use: 'Soute à gazole avant bâbord', fluid: 'fuel', deck: 'below',
    litres: 3580, page: manual, at: [10.23, 1.58, -2.81],
    box: [10.23, 0.37, -2.81, 6.2, 1.17, 0.62],
    note: spill + ' Le plan 105 AV et la fiche SeaPilot indiquent 3 430 L à bâbord.',
  },
  {
    code: 'GO3', plate: 'G3', use: 'Soute à gazole arrière tribord', fluid: 'fuel', deck: 'below',
    litres: 1843, page: manual, at: [6.39, 1.73, 2.77],
    box: [6.365, 0.37, 2.77, 0.53, 1.32, 0.72], note: aft,
  },
  {
    code: 'GO4', plate: 'G4', use: 'Soute à gazole arrière bâbord', fluid: 'fuel', deck: 'below',
    litres: 1843, page: manual, at: [6.39, 1.73, -2.77],
    box: [6.365, 0.37, -2.77, 0.53, 1.32, 0.72], note: aft,
  },
  {
    code: 'CJ1', plate: 'J1', use: 'Gazole journalier bâbord', fluid: 'fuel', deck: 'below',
    litres: null, page: manual, at: [7, 1.65, -2.77],
    box: [6.88, 0.37, -2.77, 0.43, 1.24, 0.72], note: day,
  },
  {
    code: 'CJ2', plate: 'J2', use: 'Gazole journalier tribord', fluid: 'fuel', deck: 'below',
    litres: null, page: manual, at: [7, 1.65, 2.77],
    box: [6.88, 0.37, 2.77, 0.43, 1.24, 0.72], note: day,
  },
  {
    code: 'EG', use: 'Égouttures de gazole', fluid: 'waste', deck: 'below',
    litres: null, page: 'Manuel p. 88 (impr. 82) · 166 PL 24 B',
    note: 'Le manuel situe la sortie de pompe sans préciser la position de la caisse.',
  },
  {
    code: 'ED5', use: 'Caisse à eau douce arrière tribord', fluid: 'water', deck: 'below',
    litres: 1000, page: 'Plan 166 PL 38', at: [1.55, 1.59, 2.62],
    box: [1.55, 1, 2.62, 0.76, 0.55, 0.49],
  },
  {
    code: 'ED6', use: 'Caisse à eau douce arrière bâbord', fluid: 'water', deck: 'below',
    litres: 1000, page: 'Plan 166 PL 38', at: [1.55, 1.59, -2.62],
    box: [1.55, 1, -2.62, 0.76, 0.55, 0.49],
    note: 'N° 6 sur le plan d’eau douce de 1997. N° 4 sur le plan préliminaire 105 AV.',
  },
  {
    code: 'EU', use: 'Caisse à eaux usées avant', fluid: 'waste', deck: 'below',
    litres: 1000, page: 'Plan 105 AV · fiche technique p. 1', at: [17.56, 1.49, 0],
    box: [17.56, 0.43, 0, 0.92, 1.02, 1.44],
    note: 'Caisse d’eaux noires au droit des couples 34 à 36 sur la vue sous pont de l’expertise p. 20.',
  },
  {
    code: 'ECS1', use: 'Ballon d’eau chaude 1', fluid: 'water', deck: 'below',
    litres: null, page: 'Plan 166 PL 38 · fiche technique p. 1', note: heater,
  },
  {
    code: 'ECS2', use: 'Ballon d’eau chaude 2', fluid: 'water', deck: 'below',
    litres: null, page: 'Plan 166 PL 38 · fiche technique p. 1', note: heater,
  },
  {
    code: 'HYD', use: 'Hydrophore d’eau douce', fluid: 'water', deck: 'below',
    litres: null, page: 'Plan 166 PL 38 · expertise p. 98–99', note: 'ENAG LSMA 5 BT.',
  },
  {
    code: 'DEG', use: 'Bac de dégraissage EVAC', fluid: 'waste', deck: 'below',
    litres: null, page: 'Plan 166 PL 39', note: 'Repère 3 du circuit de dalotage.',
  },
  {
    code: 'V1', use: 'Caisse en charge Voith 1', fluid: 'oil', deck: 'below',
    litres: 40, page: lubrication, note: 'Valeur de graissage. L’expertise p. 111 estime 40 à 50 L par caisse.',
  },
  {
    code: 'V2', use: 'Caisse en charge Voith 2', fluid: 'oil', deck: 'below',
    litres: 40, page: lubrication, note: 'Valeur de graissage. L’expertise p. 111 estime 40 à 50 L par caisse.',
  },
  {
    code: 'GR', use: 'Huile de la centrale hydraulique de grue', fluid: 'oil', deck: 'below',
    litres: 160, page: lubrication, note: 'Valeur de graissage Hydro Armor. Réservoir visible dans l’expertise p. 115.',
  },
  {
    code: 'VE-B', use: 'Vase d’expansion du moteur bâbord', fluid: 'other', deck: 'below',
    litres: null, page: cooling, note: 'Liquide de refroidissement. Dans le tambour machine.',
  },
  {
    code: 'VE-T', use: 'Vase d’expansion du moteur tribord', fluid: 'other', deck: 'below',
    litres: null, page: cooling, note: 'Liquide de refroidissement. Dans le tambour machine.',
  },
  {
    code: 'VE-A', use: 'Vase d’expansion du moteur auxiliaire', fluid: 'other', deck: 'below',
    litres: null, page: cooling, note: 'Liquide de refroidissement du groupe électrogène.',
  },
];
