// Repères schématiques des sept renvois du plan 6103-1600 F du 30/05/2022.
// X depuis l'extrémité arrière, Y au-dessus de la ligne de base, Z positif à tribord.
// Les hauteurs de pose et les écarts aux cloisons ne sont pas cotés sur le plan.
export const rozelExtinguishers = [
  { name: 'Extincteur à mousse 9 l (accès machine)', deck: 'main', x: 9.91, y: 2.78, z: -0.1, type: 'mousse 9 l' },
  { name: 'Extincteur à mousse 9 l (arrière machine)', deck: 'below', x: 2.75, y: 1.64, z: -0.48, type: 'mousse 9 l' },
  { name: 'Extincteur à poudre 6 kg (descente machine)', deck: 'below', x: 9.54, y: 0.73, z: 1.60, type: 'poudre 6 kg' },
  { name: 'Extincteur à poudre 6 kg (local CO₂)', deck: 'below', x: 9.54, y: 0.73, z: 1.95, type: 'poudre 6 kg' },
  { name: 'Extincteur à mousse 9 l (coursive avant)', deck: 'below', x: 15.71, y: 1.12, z: 0.52, type: 'mousse 9 l' },
  // Renvoi commun avec la couverture incendie, contre la paroi tribord de la timonerie.
  { name: 'Extincteur à poudre 6 kg (timonerie tribord)', deck: 'bridge', x: 11.25, y: 4.03, z: 1.56, type: 'poudre 6 kg' },
  { name: 'Extincteur CO₂ 5 kg (timonerie tribord)', deck: 'bridge', x: 11.59, y: 4.03, z: 1.53, type: 'CO₂ 5 kg' },
] as const;
