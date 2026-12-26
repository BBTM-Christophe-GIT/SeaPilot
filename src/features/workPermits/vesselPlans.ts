import type { Group } from 'three';
import { fleetCatalogName } from '../fleet/fleetDisplay';
import type { PlanPoint } from './workPermitQueries';

export interface Deck {
  key: string;
  label: string;
  y: number;
  cut: number;
  draw?: (x: number) => number;
}

export interface ShipModel {
  quay?: boolean;
  overviewDirection?: [number, number, number];
  levels: Deck[];
  buildShip(): Group;
}

const loaders: Record<string, () => Promise<ShipModel>> = {
  'YARD LE HAVRE': () => import('./models/yard'),
  'YARD DU HAVRE': () => import('./models/yard'),
  GOURY: () => import('./models/goury.js'),
  SUROIT: () => import('./models/suroit.js'),
  LANDEMER: () => import('./models/landemer.js'),
  'LE ROZEL': () => import('./models/rozel'),
  'ILE DE FRANCE': () => import('./models/ileDeFrance'),
  KROKDUR: () => import('./models/krokdur'),
  'HIRONDELLE DE LA MANCHE': () => import('./models/hirondelle'),
  'HOLENN EUSA': () => import('./models/holenn'),
  'BBTM TENDER 1': () => import('./models/tender'),
};

export function shipLoader(name: string) {
  const vessel = fleetCatalogName(name);
  return Object.hasOwn(loaders, vessel) ? loaders[vessel] : undefined;
}

export function exteriorOnly(name: string) {
  return ['KROKDUR', 'HOLENN EUSA', 'HIRONDELLE DE LA MANCHE', 'BBTM TENDER 1'].includes(fleetCatalogName(name));
}

// Repère fixe en mètres, indépendant du cadrage et des accessoires de chaque maquette.
// Les deux axes horizontaux restent au format normalisé des plans historiques.
export function planPoint(x: number, z: number): PlanPoint {
  return { x: (x + 5) / 45, y: (z + 10) / 20 };
}

export function shipPosition(point: PlanPoint, deck: Deck, height?: number | null) {
  const x = point.x * 45 - 5;
  return { x, y: height ?? deck.draw?.(x) ?? deck.y, z: point.y * 20 - 10 };
}

export interface ShipPin {
  id: string;
  label: string;
  key: string;
  point: PlanPoint;
  height?: number | null;
  selected?: boolean;
  incident?: boolean;
  approximate?: boolean;
}

// A room centre is only a zone. For identified equipment use the built mesh,
// after the ship's own wall clearances and support adjustments.
export interface ShipPlacement {
  deck: string;
  part: string;
  x: number;
  y: number;
  height: number;
}
export type ShipFocus = ShipPlacement | { deck: string; part: string } | { deck: string; zone: string; x: number; z: number };

export interface ShipHit {
  equipment?: { id: number; index: number };
  name: string;
  key: string;
  point: PlanPoint;
  height: number;
}

export interface PlanSelection {
  level: string;
  hit?: ShipHit;
}
