import type { VesselTank } from './vesselTanks';

// Arcor P 51 82 A, coupe et vue en plan. Le plan distingue les bords sans numéroter les caisses.
// Le modèle extérieur ne comporte pas de cale. Seul un repère est projeté sur le pont.
const source = {
  use: 'Gasoil sous le pont',
  fluid: 'fuel',
  litres: 900,
  page: 'Plan Arcor P 51 82 A, p. 1',
  deck: 'main',
  note: 'Repère projeté au-dessus de la caisse, à l’arrière de la cale. Capacité nominale du plan de 1982.',
} as const;

export const krokdurTanks: VesselTank[] = [
  { ...source, code: 'GO bâbord', at: [8.04, 3.2, -2] },
  { ...source, code: 'GO tribord', at: [8.04, 3.2, 2] },
];
