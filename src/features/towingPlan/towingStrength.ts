import { junctionParts } from './towingJunction';
import { bridleAngle, bridleError, bridleLimitExceeded, symbols, type Marker } from './towingPlanModel';

export type TrainStrength =
  | { tonnes: number; weakest: string; reason?: never }
  | { reason: string; tonnes?: never; weakest?: never };

// Registry snapshots use French decimal commas and narrow non-breaking spaces.
// Require force units even for manual values. A bare "t" is not explicit.
function tonnesForce(raw: string) {
  const match = /^(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)([.,]\d+)?[ \u00a0\u202f]*(tf|kN)$/.exec(raw.trim());
  if (!match) return;
  const n = Number(match[1].replace(/\s/g, '') + (match[2] ?? '').replace(',', '.'));
  const tf = match[3] === 'kN' ? n / 9.80665 : n;
  return Number.isFinite(tf) && tf > 0 ? tf : undefined;
}

// One taut, planar line under steady axial tension. DNV-RP-H103 §7.2.9
// with no yaw gives T_leg = T_line / (2 cos(included angle / 2)).
// This estimates a static threshold from declared component MBLs only.
// It cannot rate the complete installation or account for snatch loads.
export function trainStrength(rows: Marker[]): TrainStrength {
  const first = rows[0];
  const junction = first?.symbol === 'bridle' ? junctionParts(rows) : undefined;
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
    // The registry has no certified value for a shackle joining two loaded legs.
    if (plate?.junction === 'shackle') return { reason: 'Manille de jonction · résistance à vérifier pour ce montage à deux brins.' };
    if (!port || !starboard) return { reason: 'Sélectionnez un matériel du registre pour chaque brin.' };
    if ((port.bridleSide && port.bridleSide !== 'port') || (starboard.bridleSide && starboard.bridleSide !== 'starboard')) {
      return { reason: 'Vérifiez l’affectation des brins bâbord et tribord.' };
    }
    if (first.breaking.trim()) return { reason: 'Retirez la MBL globale de la patte d’oie pour utiliser celle de chaque brin.' };
    if (!plate) return { reason: 'Identifiez la plaque triangulaire dans l’assemblage.' };
    factor = 2 * Math.cos(angle * Math.PI / 360);
  }

  const seen = new Set<number>();
  let weakest = '';
  let tonnes = Infinity;
  for (const [index, row] of rows.entries()) {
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
      if (item.mbl?.trim()) values.push({ label, raw: item.mbl });
      else if (!manual || row.items.length > 1) return { reason: 'MBL manquante · ' + label };
    }
    // A lower documented value always governs, even in a legacy draft with
    // both a manual MBL and a registry MBL on the same marker.
    if (manual) values.push({ label: name, raw: manual });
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
