import { fleetCatalogName } from '../../fleet/fleetDisplay';
import { gouryTankName, gouryTanks } from './gouryTanks';
import { ileDeFranceTanks } from './ileDeFranceTanks';
import { krokdurTanks } from './krokdurTanks';
import { landemerTanks } from './landemerTanks';
import { hirondelleTanks, holennTanks } from './launchTanks';
import { rozelTanks } from './rozelTanks';
import { suroitTanks } from './suroitTanks';
import { vesselTankName, type VesselTank } from './vesselTanks';

export interface TankEntry extends Pick<VesselTank, 'code' | 'use' | 'litres' | 'page' | 'note' | 'deck' | 'plate' | 'approximateVolume'> {
  part?: string;
  fuelNumber?: number;
}

export interface TankCatalog {
  title: string;
  source: string;
  entries: TankEntry[];
  warning?: string;
}

function entries(tanks: readonly VesselTank[]): TankEntry[] {
  return tanks.map(tank => ({ ...tank, part: tank.at ? vesselTankName(tank) : undefined }));
}

const catalog: Record<string, TankCatalog> = {
  GOURY: {
    title: 'Localiser les 18 caisses du GOURY',
    source: 'Dossier de stabilité 568-10-08 B, tables à 100 %.',
    entries: gouryTanks.map(tank => ({
      ...tank, part: gouryTankName(tank.code), page: 'p. ' + tank.page,
      note: tank.code === '10-C' ? 'L’armement confirme l’eau douce. Le tableau p. 45 classe le pic en ballast, les cas de chargement p. 75 et 111 indiquent de l’eau douce.' : undefined,
    })),
  },
  SUROIT: {
    title: 'Caisses du SUROIT',
    source: 'Livret Damen 518503-076-002 A du DMS BEAGLE et plan de sécurité B.',
    warning: 'La fiche retient la caisse 4 (7 546 L) et la 3 (18 865 L de gasoil cargo). La 2 est indiquée vide sur le plan. Le côté du réservoir hydraulique reste à vérifier.',
    entries: entries(suroitTanks),
  },
  LANDEMER: {
    title: 'Caisses du LANDEMER',
    source: 'Livret MDI MD2243-152-1 A, plan p. 75 et tables à 100 % p. 76–80.',
    warning: 'Le ballast arrière est interdit d’utilisation. La caisse à boues est hors service.',
    entries: entries(landemerTanks),
  },
  'LE ROZEL': {
    title: 'Caisses du ROZEL',
    source: 'Dossier de stabilité v4, p. 24–28 du PDF. Volumes nominaux des eaux de cale sur le plan 6103-0000 F.',
    entries: entries(rozelTanks),
  },
  'ILE DE FRANCE': {
    title: 'Caisses de l’ÎLE DE FRANCE',
    source: 'Manuel d’utilisation p. 83 (PDF p. 89) et plans 166 PL 24 B et 166 PL 38.',
    warning: 'Les quatre soutes de gasoil totalisent 10 866 L au débordement, hors journalières. La fiche reprend 12 010 L en trois postes du plan préliminaire 105 AV. Écart à vérifier à bord.',
    entries: entries(ileDeFranceTanks),
  },
  KROKDUR: {
    title: 'Caisses du KROKDUR',
    source: 'Plan Arcor P 51 82 A. Le dossier de stabilité ne contient pas de table de jaugeage.',
    entries: entries(krokdurTanks),
  },
  'HIRONDELLE DE LA MANCHE': {
    title: 'Caisses de l’HIRONDELLE DE LA MANCHE',
    source: 'Plan ST-P120 IPS C et visite du 11 février 2026. Le local gasoil se trouve sous la timonerie, entre les couples 5 et 10.',
    warning: 'Les repères indiquent le côté des remplissages. Les contours des caisses sont inconnus. La visite et le plan donnent 2 × 800 L, la brochure indique 900 L.',
    entries: entries(hirondelleTanks),
  },
  'HOLENN EUSA': {
    title: 'Réservoir de HOLENN EUSA',
    source: 'Manuel du constructeur Delavergne, Taurus 5.90, p. 5. Le repère indique la zone sous le plancher.',
    warning: 'Le constructeur indique environ 120 L et la brochure BBTM 150 L. Capacité actuelle à confirmer à bord.',
    entries: entries(holennTanks),
  },
  'BBTM TENDER 1': {
    title: 'Capacités du BBTM TENDER 1',
    source: 'Aucun plan de réservoir ni barème de jaugeage retrouvé pour cette unité. Position et capacité inconnues.',
    entries: [],
  },
};

export function vesselTankCatalog(name: string) {
  const vessel = fleetCatalogName(name);
  return Object.hasOwn(catalog, vessel) ? catalog[vessel] : undefined;
}
