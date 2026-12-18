import { validVesselFilePath } from '../fleet/vesselGearFiles';

export type SecondTug = {
  name: string;
  lengthM: number;
  beamM: number;
  side: 'port' | 'starboard';
  offset: number;
  orientation?: 0 | 180;
} & (
  | { kind: 'generic'; id?: never; planPath?: never; profilePath?: never }
  | { kind: 'fleet'; id: number; planPath?: string; profilePath?: string }
);

export function isSecondTug(value: unknown): value is SecondTug {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const tug = value as SecondTug;
  if (typeof tug.name !== 'string' || !tug.name.trim() || tug.name.length > 54
    || !Number.isFinite(tug.lengthM) || tug.lengthM <= 0 || tug.lengthM > 10000
    || !Number.isFinite(tug.beamM) || tug.beamM <= 0 || tug.beamM > tug.lengthM
    || (tug.side !== 'port' && tug.side !== 'starboard')
    || !Number.isFinite(tug.offset) || Math.abs(tug.offset) > 100
    || (tug.orientation !== undefined && tug.orientation !== 0 && tug.orientation !== 180)) return false;
  if (tug.kind === 'generic') return tug.id === undefined && tug.planPath === undefined && tug.profilePath === undefined;
  return tug.kind === 'fleet' && Number.isSafeInteger(tug.id) && tug.id > 0
    && [tug.planPath, tug.profilePath].every(path => path === undefined || validVesselFilePath(path, tug.id));
}
