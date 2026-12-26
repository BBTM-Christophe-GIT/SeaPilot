import type { LsaLocation } from '../../lsa/lsaLocations';
import type { createShipScene } from '../../workPermits/shipScene';
import type { Deck, ShipHit } from '../../workPermits/vesselPlans';
import { planPins } from '../../workPermits/workPermitPlans';
import type { HomeVessel } from './crew/roster';
import { equipmentLabel, equipmentSection } from './equipment/equipmentModel';
import { tankPart } from './fuel/tankLocations';
import type { buildOnboardObjects } from './onboardObjects';
import { layers, registers, type Activity, type Layer } from './vesselActivity';

export type Chart = Omit<ReturnType<typeof buildOnboardObjects>, 'ship'> & {
  scene: ReturnType<typeof createShipScene>;
  decks: Deck[];
};
export interface Marker {
  id: string;
  layer: Layer;
  label: string;
  hit: ShipHit;
  alert?: Activity;
  personId?: number;
  equipment?: string;
  related?: string[];
}

export function markerHits(chart: Chart, item: Activity, lsa?: Map<number, LsaLocation>, lines?: Map<number, string>): ShipHit[] {
  if (item.tank) {
    const part = tankPart(item.tank.vessel, item.tank.row);
    const hit = part && chart.scene.locate(part);
    return hit ? [hit] : [];
  }
  const pos = item.location;
  if (pos) {
    const [pin] = planPins([{ ...pos, id: item.id }]);
    const deck = pin && chart.decks.find(level => '3d-' + level.key === pin.key);
    if (!deck) return [];
    return [{ name: (pin.approximate ? 'Position indicative · ' : '') + pos.zone, key: pin.key, point: pin.point,
      height: pos.point_height ?? deck.draw?.(pin.point.x * 45 - 5) ?? deck.y }];
  }
  if (item.layer === 'lsa') {
    const targets = lsa?.get(item.itemId ?? -1)?.targets;
    if (!item.itemId) return [];
    return (targets ?? []).flatMap(target => chart.scene.locate(target) ?? []);
  }
  if (item.layer === 'winch' && item.itemId) {
    const part = lines?.get(item.itemId);
    const deck = part && chart.modelNames.get(part);
    const hit = part && deck && chart.scene.locate({ deck, part });
    return hit ? [hit] : [];
  }
  const anchor = chart.anchors.get(item.personId ? 'person-' + item.personId : item.layer);
  return anchor ? [anchor] : [];
}

export function chartMarkers(chart: Chart, vessel: HomeVessel, activity: Activity[], selected: Layer[], level: string,
  current?: string, lsa?: Map<number, LsaLocation>, lines?: Map<number, string>, focusedPart?: string): Marker[] {
  if (focusedPart) {
    const deck = chart.modelNames.get(focusedPart);
    const layer = equipmentSection(focusedPart);
    const hit = deck && chart.scene.locate({ deck, part: focusedPart });
    if (!hit || !layer || (level && hit.key !== '3d-' + level)) return [];
    return [{ id: 'machine-' + focusedPart, layer, label: equipmentLabel(focusedPart), hit, equipment: focusedPart }];
  }
  const pins: Marker[] = [];
  const visible = (layer: Layer) => !selected.length || selected.includes(layer);
  const onDeck = (hit: ShipHit) => !level || hit.key === '3d-' + level;
  const byPosition = new Map<string, Marker>();
  const alertsOnly = !selected.length && !current;
  for (const alert of activity) {
    if (alert.layer === 'emergencyExercises' && !current) continue; // One name above each crew member below.
    if ((!visible(alert.layer) && !(alert.layer === 'emergencyExercises' && visible('crew')))
      || (current && current !== alert.id) || (alertsOnly && alert.tone === 'info')) continue;
    const hits = markerHits(chart, alert, lsa, lines);
    hits.forEach((hit, i) => {
      if (!onDeck(hit)) return;
      const key = [hit.key, hit.point.x, hit.point.y, hit.height].join('/');
      const existing = byPosition.get(key);
      if (existing) {
        existing.related ??= [existing.alert!.id];
        if (!existing.related.includes(alert.id)) existing.related.push(alert.id);
        existing.label = existing.layer === alert.layer && existing.label !== 'Alertes' ? layers[alert.layer] : 'Alertes';
        return;
      }
      const pin = { id: 'notice-' + alert.id + '-' + i, label: alert.title, layer: alert.layer, hit, alert };
      byPosition.set(key, pin);
      if (alert.layer !== 'crew' || current) pins.push(pin);
    });
  }
  if (current) return pins;
  if (visible('crew') || visible('emergencyExercises')) for (const person of vessel.crew) {
    const id = 'person-' + person.personId;
    const hit = chart.anchors.get(id);
    const alert = activity.find(item => item.personId === person.personId && (visible('crew') || item.layer === 'emergencyExercises'));
    if (hit && onDeck(hit) && (alert || (!alertsOnly && visible('crew')))) pins.push({ id, label: person.name, layer: 'crew', personId: person.personId, hit, alert });
  }
  if (alertsOnly) return pins;
  for (const layer of registers) {
    const hit = chart.anchors.get(layer);
    if (!hit || !visible(layer) || !onDeck(hit)) continue;
    pins.push({ id: layer, label: layers[layer], layer, hit });
  }
  const machines = new Set<string>();
  if (selected.length) for (const [part, deck] of chart.modelNames) {
    const layer = equipmentSection(part);
    if (!layer || !visible(layer)) continue;
    const label = equipmentLabel(part);
    if (machines.has(label)) continue;
    const hit = chart.scene.locate({ deck, part });
    if (hit && onDeck(hit)) {
      machines.add(label);
      pins.push({ id: 'machine-' + part, label, layer, hit, equipment: part });
    }
  }
  const priority = (pin: Marker) => pin.personId ? 0 : pin.alert ? 1 : pin.layer === 'winch' ? 2 : 3;
  return pins.sort((a,b) => priority(a) - priority(b));
}

// One pass after Three has projected the anchors. No React renders while
// orbiting. Keep the leader attached even when a label has to move sideways.
export function positionLabels(elements: HTMLElement[], width: number, height: number) {
  const occupied: { x: number; y: number; half: number }[] = [];
  const weather = elements[0]?.parentElement?.querySelector('.hv-weather');
  const heads = elements.filter(el => !el.hidden && el.classList.contains('layer-crew'))
    .map(el => ({ x: parseFloat(el.style.left) * width / 100, y: parseFloat(el.style.top) * height / 100, half: Number(el.dataset.half) }));
  for (const element of elements) {
    if (element.hidden) continue;
    const x = parseFloat(element.style.left) * width / 100;
    const y = parseFloat(element.style.top) * height / 100;
    const half = Number(element.dataset.half);
    const clamp = (v: number) => Math.min(width - half - 5, Math.max(half + 5, v));
    let placed = false;
    const crew = element.classList.contains('layer-crew');
    const adjacent = crew ? heads.filter(head => Math.abs(head.x - x) < half + head.half + 5 && Math.abs(head.y - y) < 34) : [];
    const middle = adjacent.length > 1 ? adjacent.reduce((sum, head) => sum + head.x, 0) / adjacent.length : width / 2;
    const direction = x < middle ? -1 : 1;
    const offset = direction * (half + 18);
    const places = [x, x + offset, x - offset, x + 2 * offset, x - 2 * offset];
    if (adjacent.length > 1) places.unshift(middle + direction * (half + 4));
    const gap = crew ? Math.min(52, Math.max(32, height * .09)) : Math.min(115, Math.max(42, height * .14));
    for (let i = 0; i < 16; i++) {
      // Try four rows above the head before looking below, including on short screens.
      const step = crew ? i % 4 + Math.floor(i / 8) * 4 : Math.floor(i / 2);
      const below = crew ? i % 8 >= 4 : i % 2;
      const dy = (below ? 1 : -1) * ((crew && below ? 52 : gap) + step * 36);
      const py = y + dy;
      if (py < 66 || py > height - 34) continue;
      for (const place of places) {
        const px = clamp(place);
        if (weather && py > height - 76 && px + half > width - 390) continue;
        if (heads.some(head => Math.abs(px - head.x) < half + 9 && py > head.y - 24 && py < head.y + 42)) continue;
        if (occupied.some(box => Math.abs(py-box.y) < 34 && Math.abs(px-box.x) < half+box.half+5)) continue;
        occupied.push({ x: px, y: py, half });
        element.style.setProperty('--dx', px-x + 'px');
        element.style.setProperty('--dy', py-y + 'px');
        element.style.setProperty('--line', Math.hypot(px-x, py-y) + 'px');
        element.style.setProperty('--angle', Math.atan2(py-y, px-x) + 'rad');
        placed = true;
        break;
      }
      if (placed) break;
    }
    element.hidden = !placed;
  }
}
