import { componentLoad, tonnesForce, tonnesLabel } from './towingLoads';
import { junctionParts } from './towingJunction';
import { bridleAngle, bridleError, bridleLimitExceeded, markerBreaking, symbols, type Marker } from './towingPlanModel';

export type TrainStrength =
  | { tonnes: number; weakest: string; reason?: never }
  | { reason: string; tonnes?: never; weakest?: never };

// A documented two-leg rating is already a resultant. In its absence the
// in-line value is only a theoretical ceiling, never a certified rating for
// an angled connection. Only the two legs (and their pins) are projected.
export function junctionRating(row: Marker, angle: number | null): TrainStrength {
  const [item] = row.items;
  const name = 'Manille de jonction' + (item?.reference ? ' · ' + item.reference : '');
  if (row.symbol !== 'shackle' || row.junction !== 'shackle' || row.leg || row.items.length !== 1 || item.kind !== 'lifting'
    || (item.bridleMbl != null && (!Number.isFinite(item.bridleMbl) || item.bridleMbl <= 0))) {
    return { reason: name + ' · MBL à deux brins manquante dans le registre de levage.' };
  }
  const limit = item.bridleMblAngle;
  if (limit != null) {
    if (!Number.isFinite(limit) || limit <= 0 || limit >= 180) return { reason: name + ' · limite fabricant invalide.' };
    if (angle != null && angle > limit + 1e-8) {
      return { reason: name + ' · l’angle dépasse la limite fabricant de ' + limit.toLocaleString('fr-FR', { maximumSignificantDigits: 17 }) + '°.' };
    }
  }
  const tf = tonnesForce(componentLoad(row, item).breaking);
  if (!tf) return { reason: name + ' · MBL manquante pour la jonction à deux brins.' };
  return { tonnes: item.bridleMbl == null ? tf : Math.min(tf, item.bridleMbl), weakest: name };
}

function projection(bridle: Marker) {
  const angle = bridleAngle(bridle);
  if (angle == null || !Number.isFinite(angle) || angle <= 0 || angle >= 180
    || bridle.bridle?.port !== bridle.bridle?.starboard || bridleError(bridle) || bridleLimitExceeded(bridle)) return;
  return 2 * Math.cos(angle * Math.PI / 360);
}

export function projectedBridle(bridle: Marker) {
  const factor = projection(bridle);
  if (!factor || bridle.items.length !== 2 || bridle.breaking.trim()) return;
  const [a, b] = bridle.items;
  if (a.id === b.id || (a.bridleSide && a.bridleSide === b.bridleSide)) return;
  const port = tonnesForce(componentLoad(bridle, a).breaking);
  const starboard = tonnesForce(componentLoad(bridle, b).breaking);
  if (port && starboard) return Math.min(port, starboard) * factor;
}

// Show the projected pair on its own row. Never present that resultant as
// the breaking load of a single leg or apply the factor to the central fitment.
export function planBreaking(row: Marker, bridle?: Marker): string {
  if (row.symbol === 'winch') return '';
  if (row.symbol === 'bridle') {
    const tf = projectedBridle(row);
    return tf && Number.isFinite(tf) ? '≈ ' + tonnesLabel(tf) : '';
  }
  if (row.junction) {
    const rating = junctionRating(row, bridle ? bridleAngle(bridle) : null);
    if (!rating.tonnes) return '';
    return (row.items[0].bridleMbl == null ? '≈ ' : '') + tonnesLabel(rating.tonnes);
  }
  return markerBreaking(row);
}

// One taut, planar line under steady axial tension. DNV-RP-H103 §7.2.9
// with no yaw gives T_leg = T_line / (2 cos(included angle / 2)).
// This estimates a static threshold from the entered or estimated component MBLs.
// It cannot rate the complete installation or account for snatch loads.
export function trainStrength(rows: Marker[]): TrainStrength {
  const first = rows[0];
  const junction = first?.symbol === 'bridle' ? junctionParts(rows) : undefined;
  const seen = new Set<number>();
  let weakest = '';
  let tonnes = Infinity;
  let factor = 1;
  if (junction) {
    const { port, starboard, plate } = junction;
    const angle = bridleAngle(first);
    if (angle == null || !Number.isFinite(angle) || angle <= 0 || angle >= 180) {
      return { reason: 'Vérifiez la longueur des brins et leur écartement.' };
    }
    if (first.bridle?.port !== first.bridle?.starboard) return { reason: 'Les brins ont des longueurs différentes.' };
    if (bridleError(first)) return { reason: 'Limite d’angle invalide.' };
    if (bridleLimitExceeded(first)) return { reason: 'La patte d’oie dépasse la limite d’angle saisie.' };
    if (plate?.junction === 'shackle') {
      const rating = junctionRating(plate, angle);
      if (rating.tonnes == null) return rating;
      tonnes = rating.tonnes;
      weakest = rating.weakest;
      seen.add(plate.items[0].id);
    }
    if (!port || !starboard) return { reason: 'Sélectionnez un matériel du registre pour chaque brin.' };
    if ((port.bridleSide && port.bridleSide !== 'port') || (starboard.bridleSide && starboard.bridleSide !== 'starboard')) {
      return { reason: 'Vérifiez l’affectation des brins bâbord et tribord.' };
    }
    if (first.breaking.trim()) return { reason: 'Retirez la MBL globale de la patte d’oie pour utiliser celle de chaque brin.' };
    if (!plate) return { reason: 'Identifiez la plaque triangulaire dans l’assemblage.' };
    factor = projection(first)!;
  }

  for (const [index, row] of rows.entries()) {
    if (row.junction && row === junction?.plate) continue;
    // The last fixed point's "breaking" field is a brake setting, not a component MBL.
    if (row.symbol === 'winch' && index === rows.length - 1) continue;
    if (row.symbol === 'winch' || (row.symbol === 'bridle' && index > 0)
      || row.junction || (row.leg && row !== junction?.portPin && row !== junction?.starboardPin)) {
      return { reason: 'Vérifiez l’ordre des éléments et des manilles de la patte d’oie.' };
    }

    const name = row.name.trim() || symbols[row.symbol];
    const onLeg = row.symbol === 'bridle' || !!row.leg;
    const manual = row.breaking.trim();
    const values: { label: string; raw: string }[] = [];
    for (const item of row.items) {
      const part = row.symbol !== 'bridle' ? name : item === junction?.port ? 'Brin bâbord' : 'Brin tribord';
      const label = item.reference ? part + ' · ' + item.reference : part;
      if (seen.has(item.id)) return { reason: 'Matériel utilisé plusieurs fois · ' + label };
      seen.add(item.id);
      const { breaking } = componentLoad(row, item);
      if (breaking.trim()) values.push({ label, raw: breaking });
      else if (!manual || row.items.length > 1) return { reason: 'MBL manquante · ' + label };
    }
    // A lower documented value always governs, even in a legacy draft with
    // both a manual MBL and a registry MBL on the same marker.
    if (manual) values.push({ label: name, raw: manual });
    else if (!row.items.length) {
      const { breaking } = componentLoad(row);
      if (breaking) values.push({ label: name, raw: breaking });
    }
    if (!values.length) return { reason: 'MBL manquante · ' + name };
    for (const { label, raw } of values) {
      const tf = tonnesForce(raw);
      const load = tf && (onLeg ? tf * factor : tf);
      if (!load || !Number.isFinite(load)) return { reason: 'MBL positive en tf ou kN requise · ' + label };
      if (load < tonnes) {
        tonnes = load;
        weakest = label;
      }
    }
  }
  return weakest ? { tonnes, weakest } : { reason: 'Aucun élément de remorquage.' };
}
