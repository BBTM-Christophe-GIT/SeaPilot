import type { FleetFuelTank } from './seaOperationFleetFuelQuery';

export interface TankStabilityPage {
  page: number;
  label?: string;
  aliases?: readonly string[];
  code?: string;
  capacityLiters: number;
  fullHeightMeters?: number;
  bytes: number;
  sha256: string;
}

export interface TankStabilitySource {
  certificateId: number;
  vesselId: number;
  sha256: string;
  tanks: readonly TankStabilityPage[];
}

export function tankStabilityExcerptPath(source: TankStabilitySource, reference: TankStabilityPage) {
  return `documents/sea-operation-stability/${source.sha256}/${reference.page}.pdf`;
}

function normalizedName(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
}

export function matchesTankStabilityPage(reference: TankStabilityPage, tank: FleetFuelTank) {
  if (reference.capacityLiters !== tank.capacityLiters) return false;
  if (reference.code) {
    const suffix = /(?:^|[^A-Z0-9])(\d{2})[\s-]*([PS])$/i.exec(tank.name.trim());
    const code = tank.soundingCode ?? (suffix ? `${suffix[1]}${suffix[2].toUpperCase()}` : undefined);
    return reference.code === code;
  }
  const name = normalizedName(tank.name);
  return reference.aliases?.some(alias => normalizedName(alias) === name) ?? false;
}

export function publishedFullTankHeight(vesselId: number, tank: FleetFuelTank) {
  if (!tank.key.startsWith('main-')) return undefined;
  const source = tankStabilitySources.find(item => item.vesselId === vesselId);
  return source?.tanks.find(reference => matchesTankStabilityPage(reference, tank))?.fullHeightMeters;
}

// Page indexes are physical PDF pages. Labels override the printed page number when it differs.
export const tankStabilitySources: readonly TankStabilitySource[] = [
  {
    certificateId: 28,
    vesselId: 1,
    sha256: 'af97420cb863e6ee4aa7bb6bf36ff660eeb3fabc5326ecc808c4dc1c54a28ef3',
    tanks: [
      {
        code: '20S', page: 46, capacityLiters: 16790,
        bytes: 609707, sha256: 'be1d80d109eeda90976c3ee101e26eae17a4a7046946fee1dd72630489ccb70e',
      },
      {
        code: '25P', page: 47, capacityLiters: 13280,
        bytes: 609051, sha256: '7406fbfe8767adc8db1d734878de0339ff576fff2fcdfece9fc946fd4945ff46',
      },
      {
        code: '30S', page: 49, capacityLiters: 11980,
        bytes: 608479, sha256: '6bd17464f47f8840d875e13b70f70008a4505af4e228df5e1db1b16174bb764d',
      },
      {
        code: '30P', page: 50, capacityLiters: 11980,
        bytes: 608482, sha256: '8373017c8fdea159fbe591c1954be024446b1297764081999257f5993958134e',
      },
      {
        code: '40S', page: 51, capacityLiters: 13040,
        bytes: 608724, sha256: '018d66f0c2f9020dba193ba73939851a81827abc1976f72ea7071ef3ecc4e401',
      },
      {
        code: '40P', page: 52, capacityLiters: 13040,
        bytes: 608730, sha256: 'd0a53d2b2fae279b3e8a5924166882415c6450fc48b6ce5eb228e6a52f829c67',
      },
      {
        code: '60S', page: 56, capacityLiters: 11750,
        bytes: 608590, sha256: '5aeb5fc4c2da9b7ef78c49a18ac1c28a5f554414974f7d77ab68f04248c2c1a4',
      },
      {
        code: '60P', page: 57, capacityLiters: 11750,
        bytes: 608597, sha256: '0cb16a2e60c78b0a7f98bc8a39600edda537a4a8b9efbc874d6401df578bdd9b',
      },
      {
        code: '70S', page: 60, capacityLiters: 6210,
        bytes: 608961, sha256: '4b2e666d4669ff5a12126432d0107e959b53fcf3c4d55384777c97f1d2461b54',
      },
      {
        code: '70P', page: 61, capacityLiters: 6210,
        bytes: 608954, sha256: '5a202d495281f55af3b93b966e1ba1bbad0900072d03ff8ff19df6f775485cfe',
      },
      {
        code: '80P', page: 62, capacityLiters: 2380,
        bytes: 608336, sha256: '5a24c4ae9ba4de8344a2dce903b2a5addab93a3ec932102d66a8feff80bdf6b7',
      },
    ],
  },
  {
    certificateId: 95,
    vesselId: 2,
    sha256: '8534897e5a7992977c874227a3d685326a6c85a75019dd677a89218c7d39348b',
    tanks: [
      {
        aliases: ['Cuve Bâbord'], page: 25, label: '24', capacityLiters: 8377, fullHeightMeters: 1.09,
        bytes: 137544, sha256: '6dd352f815324e3cf5617a8f4be23b576963328e5ef45ab4c30431b61fec4a5e',
      },
      {
        aliases: ['Cuve Tribord'], page: 26, label: '25', capacityLiters: 8192, fullHeightMeters: 1.09,
        bytes: 169563, sha256: '4bb896b13d7cc9a3ff70ef2664819db41c01b17e9e79f25ff27d4484e68f30ed',
      },
    ],
  },
  {
    certificateId: 155,
    vesselId: 11,
    sha256: '74857cf459609650e2595c5c42f5cf87674e204a050a860de418991701da9a2e',
    tanks: [
      {
        aliases: ['Cuve Bâbord'], page: 78, label: '77', capacityLiters: 12357, fullHeightMeters: 2.954,
        bytes: 342494, sha256: '80f9214b151a88d8e2ad8db1ff56932c6751c4cf5281f4eb97f1e7b43af44ed6',
      },
      {
        aliases: ['Cuve Tribord'], page: 79, label: '78', capacityLiters: 12357, fullHeightMeters: 2.954,
        bytes: 342178, sha256: '8eeb981b0b6a29627760f88788f330d63311fd2316e59ec9eaa4e465aa7ee841',
      },
    ],
  },
];
