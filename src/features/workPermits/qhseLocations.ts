import { compareFleetAssets, fleetCatalogName, normalizeFleetName } from '../fleet/fleetDisplay';
import type { PermitLocation } from './workPermitQueries';

const excluded = new Set(['BBTM2710', 'BR71', 'ECREHOUEL', 'TAMARIS']);
const code = (name: string) => normalizeFleetName(name).replace(/[^A-Z0-9]/g, '');

export function qhseLocationChoices(locations: PermitLocation[]) {
  const groups = new Map<string, PermitLocation[]>();
  for (const site of locations) {
    if (site.asset_kind === 'vessel' && (excluded.has(code(site.name)) || excluded.has(code(site.acronym ?? '')))) continue;
    const key = site.asset_kind + ':' + fleetCatalogName(site.name);
    const group = groups.get(key);
    if (group) group.push(site);
    else groups.set(key, [site]);
  }
  // Keep old IDs for reading records, never for a new declaration or permit.
  return [...groups.values()].flatMap(group => {
    const [site] = group.filter(item => item.active).sort((a, b) => Number(b.can_sign) - Number(a.can_sign) || a.id - b.id);
    return site ? [{ ...site, ids: group.map(item => item.id) }] : [];
  }).sort(compareFleetAssets);
}
