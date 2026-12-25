export interface VesselTank {
  code: string;
  use: string;
  litres: number | null;
  page: string;
  fluid: 'fuel' | 'water' | 'waste' | 'oil' | 'ballast' | 'other';
  deck: 'below' | 'main';
  // Centre de la plaque en coordonnées de la maquette. Absent si non localisée.
  at?: [number, number, number];
  // Centre de la base, longueur, hauteur et largeur du volume indicatif.
  box?: [number, number, number, number, number, number];
  plate?: string;
  approximateVolume?: boolean;
  note?: string;
}

const number = new Intl.NumberFormat('fr-FR');

export function tankVolume(litres: number | null, approximate = false) {
  return litres === null ? 'Volume non établi' : (approximate ? '≈ ' : '') + number.format(litres).replace(/\s/g, ' ') + ' L';
}

export function vesselTankName(tank: VesselTank) {
  return [tank.use, tank.code, tankVolume(tank.litres, tank.approximateVolume)].join(' · ');
}
