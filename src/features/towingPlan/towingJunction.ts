import { marker, markerDetails, ropeSymbols, symbols, type Equipment, type Marker, type RopeSymbol } from './towingPlanModel';
import { symbolLabel, type SymbolDesigns } from './towingSymbolCatalog';

export interface Junction {
  bridle: Marker;
  port: Equipment | undefined;
  starboard: Equipment | undefined;
  left: RopeSymbol;
  right: RopeSymbol;
  portPin?: Marker;
  starboardPin?: Marker;
  // The central fitting occupies the plate's historical slot. When omitted,
  // old plans show an unnumbered plate before the optional outlet shackle.
  plate?: Marker;
  outlet?: Marker;
  tow?: Marker;
  rest: Marker[];
}

export function junctionParts(rows: Marker[]): Junction {
  const bridle = rows[0];
  let n = 1;
  const portPin = rows[n]?.leg === 'port' ? rows[n++] : undefined;
  const starboardPin = rows[n]?.leg === 'starboard' ? rows[n++] : undefined;
  const plate = rows[n]?.symbol === 'plate' || rows[n]?.junction === 'shackle' ? rows[n++] : undefined;
  const outlet = rows[n]?.symbol === 'shackle' ? rows[n++] : undefined;
  // A separately named fuse or other intermediary has its own function.
  const next = rows[n];
  const tow = next && (next.symbol === 'wire' || next.symbol === 'dyneema' || next.symbol === 'dyneema_eye'
    || (ropeSymbols.includes(next.symbol as RopeSymbol) && next.name === symbols[next.symbol])) ? rows[n++] : undefined;
  const [first, second] = bridle.items;
  const starboardFirst = first?.bridleSide === 'starboard';
  return {
    bridle, port: starboardFirst ? second : first, starboard: starboardFirst ? first : second,
    left: bridle.legSymbols?.[0] ?? 'line', right: bridle.legSymbols?.[1] ?? 'line',
    portPin, starboardPin, plate, outlet, tow, rest: rows.slice(n),
  };
}

export function assembleJunction(parts: Junction): Marker[] {
  const { bridle, port, starboard, left, right, portPin, starboardPin, plate, outlet, tow, rest } = parts;
  const items: Equipment[] = [];
  if (port) items.push({ ...port, bridleSide: 'port' });
  if (starboard) items.push({ ...starboard, bridleSide: 'starboard' });
  const changed = items.length !== bridle.items.length || items.some((item, i) => item.id !== bridle.items[i].id);
  const updated: Marker = {
    ...bridle, items, legSymbols: [left, right], manualSymbol: true,
    ...(changed ? { capacity: '', breaking: '', details: '' } : {}),
  };
  return [updated, ...[portPin, starboardPin, plate, outlet, tow].filter((row): row is Marker => !!row), ...rest];
}

export function junctionShackle(side?: 'port' | 'starboard'): Marker {
  const label = side === 'port' ? 'Manille bâbord' : side === 'starboard' ? 'Manille tribord' : 'Manille de sortie';
  return { ...marker('shackle', label), leg: side, manualSymbol: true };
}

// A change of connector requires a new equipment choice and load data.
export function junctionConnector(type: 'plate' | 'shackle'): Marker {
  return type === 'plate' ? { ...marker('plate'), manualSymbol: true }
    : { ...marker('shackle', 'Manille de jonction'), manualSymbol: true, junction: 'shackle' };
}

export function bridleDescription(row: Marker, designs: SymbolDesigns = {}) {
  const [a, b] = row.legSymbols ?? [];
  if (!a || !b) return markerDetails(row);
  return ['Bâbord ' + symbolLabel(a, designs) + ' / Tribord ' + symbolLabel(b, designs), markerDetails(row)].filter(Boolean).join(' · ');
}
