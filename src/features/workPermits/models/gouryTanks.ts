// COPREXMA 568-10-08 B, pp. 45–62. Volume at 100%, no trim or heel.
// The loading cases use masses and must not overwrite these capacities.
interface Tank {
  code: string;
  use: string;
  litres: number;
  page: number;
  deck: 'main' | 'below';
  fuelNumber?: number;
}

const entries = [
  { code: '25-P', use: 'Gasoil avant', litres: 13280, page: 47, deck: 'below', fuelNumber: 1 },
  { code: '20-S', use: 'Gasoil avant', litres: 16790, page: 46, deck: 'below', fuelNumber: 2 },
  { code: '30-P', use: 'Gasoil sous cale avant', litres: 11980, page: 50, deck: 'below', fuelNumber: 3 },
  { code: '30-S', use: 'Gasoil sous cale avant', litres: 11980, page: 49, deck: 'below', fuelNumber: 4 },
  { code: '40-P', use: 'Gasoil sous cale arrière', litres: 13040, page: 52, deck: 'below', fuelNumber: 5 },
  { code: '40-S', use: 'Gasoil sous cale arrière', litres: 13040, page: 51, deck: 'below', fuelNumber: 6 },
  { code: '60-P', use: 'Gasoil arrière', litres: 11750, page: 57, deck: 'below', fuelNumber: 7 },
  { code: '60-S', use: 'Gasoil arrière', litres: 11750, page: 56, deck: 'below', fuelNumber: 8 },
  { code: '70-P', use: 'Gasoil arrière', litres: 6210, page: 61, deck: 'below', fuelNumber: 9 },
  { code: '70-S', use: 'Gasoil arrière', litres: 6210, page: 60, deck: 'below', fuelNumber: 10 },
  { code: '80-P', use: 'Gasoil journalier', litres: 2380, page: 62, deck: 'main', fuelNumber: 0 },
  { code: '50-P', use: 'Eau douce machine', litres: 8090, page: 54, deck: 'below' },
  { code: '50-S', use: 'Eau douce machine', litres: 7920, page: 53, deck: 'below' },
  { code: '10-C', use: 'Pic avant · ballast / eau douce à confirmer', litres: 10150, page: 45, deck: 'below' },
  { code: '28-P', use: 'Eaux usées', litres: 3510, page: 48, deck: 'below' },
  { code: '55-S', use: 'Huile hydraulique en service', litres: 2770, page: 55, deck: 'below' },
  { code: '65-P', use: 'Réserve d’huile hydraulique', litres: 1830, page: 59, deck: 'below' },
  { code: '65-S', use: 'Réserve d’huile de lubrification moteur', litres: 1830, page: 58, deck: 'below' },
] as const satisfies readonly Tank[];

export type GouryTankCode = typeof entries[number]['code'];
export const gouryTanks: readonly (Tank & { code: GouryTankCode })[] = entries;

export function gouryTankName(code: GouryTankCode) {
  const tank = gouryTanks.find(t => t.code === code)!;
  const title = tank.fuelNumber === undefined ? tank.use + ' · '
    : tank.fuelNumber === 0 ? 'Gasoil · Caisse journalière ' : 'Gasoil · Caisse ' + tank.fuelNumber + ' - ';
  const digits = tank.litres.toLocaleString('fr-FR').replace(/\s/g, ' ');
  return title + code + ' · ' + digits + ' L';
}
