import { Box3, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BBTM_FLEET_PHOTOS } from '../../fleet/fleetPhotoCatalog';
import { lsaLocations } from '../../lsa/lsaLocations';
import type { LsaItem } from '../../lsa/lsaModel';
import { shipTestScene } from '../../workPermits/models/shipTestScene';
import { locateShipFocus } from '../../workPermits/shipScene';
import { shipLoader, shipPosition, type ShipHit } from '../../workPermits/vesselPlans';
import { chartMarkers, markerHits, positionLabels, type Chart } from './chartMarkers';
import type { HomeVessel } from './crew/roster';
import { buildOnboardObjects } from './onboardObjects';
import { hasCabinet, visibleLayers, type Activity } from './vesselActivity';

const scope = visibleLayers({ roles: ['admin'], personId: null });
const crew: HomeVessel['crew'] = [
  { personId: 1, station: 'bridge', name: 'Commandant', functionLabel: 'Capitaine' },
  { personId: 2, station: 'aft', name: 'Second', functionLabel: 'Second capitaine' },
  { personId: 3, station: 'aft', name: 'Pont', functionLabel: 'Matelot' },
  { personId: 4, station: 'engine', name: 'Machine', functionLabel: 'Chef mécanicien' },
];
const fire: Activity = { id: 'lsa-45', layer: 'lsa', title: 'Extincteur', detail: 'Échu', tone: 'danger', itemId: 45, to: '/modules/lsa' };

async function fixture(name: string) {
  const vessel = { name, id: 1, crew, lengthOverall: null };
  const model = await shipLoader(name)!();
  let parts: ReturnType<typeof buildOnboardObjects> | undefined;
  const { meshes } = shipTestScene({ levels: model.levels, buildShip: () => {
    parts = buildOnboardObjects(model, vessel, scope);
    return parts.ship;
  } });
  const scene = { locate: focus => locateShipFocus(meshes, model.levels, focus) } as Chart['scene'];
  return { vessel, chart: { ...parts!, scene, decks: model.levels }, meshes, direction: model.overviewDirection };
}

describe('Plan d’accueil', () => {
  it.each(BBTM_FLEET_PHOTOS.map(item => item.name).filter(name => !name.startsWith('YARD')))(
    'place les registres et garde les quatre marins visibles sur leurs ponts sur %s', async name => {
      const { chart, vessel, meshes, direction } = await fixture(name);
      expect(chart.anchors.has('certificates')).toBe(hasCabinet(name));
      for (const key of ['pharmacy', 'procedures', 'emergencyExercises', 'medicalLogbook', 'chemicals']) {
        const hit = chart.anchors.get(key)!;
        expect(chart.decks.some(deck => '3d-' + deck.key === hit.key)).toBe(true);
        expect(Number.isFinite(hit.height)).toBe(true);
      }
      const visible = meshes.filter(mesh => {
        for (let node: typeof mesh.parent = mesh; node; node = node.parent) if (!node.visible) return false;
        return true;
      });
      const pins = chartMarkers(chart, vessel, [], ['crew'], '');
      expect(pins.map(pin => pin.label)).toEqual(crew.map(member => member.name));
      for (const { hit, personId } of pins) {
        const deck = chart.decks.find(d => '3d-' + d.key === hit.key)!;
        const figure = visible.find(mesh => mesh.userData.part?.name === hit.name)!;
        const bounds = new Box3().setFromObject(figure);
        const anchor = shipPosition(hit.point, deck, hit.height);
        expect(hit.height).toBeLessThan(deck.cut);
        expect(hit.height).toBeGreaterThan(bounds.max.y);
        expect(anchor.x).toBeCloseTo(figure.position.x);
        expect(anchor.z).toBeCloseTo(figure.position.z);
        const head = new Vector3(anchor.x, bounds.min.y + (bounds.max.y - bounds.min.y) * .86, anchor.z);
        function pick(from: Vector3, cut = Infinity) {
          const ray = new Raycaster(head.clone().addScaledVector(from, 25), from.negate().normalize());
          return ray.intersectObjects(visible, false).find(crossing => crossing.point.y <= cut)?.object.userData.part?.name;
        }
        expect(pick(new Vector3(.26, 1.65, 1), deck.cut)).toBe('home/person-' + personId);
        // Deckhands must also be selectable without a cut, clear of the gantry.
        if (personId === 2 || personId === 3 || (name === 'GOURY' && personId === 1)) {
          expect(pick(new Vector3(...(direction ?? [.58, .62, 1])))).toBe(hit.name);
        }
      }
    });
  it('places each person by duty and keeps winch identities separate on GOURY', async () => {
    const { chart, vessel } = await fixture('GOURY');
    const markers = chartMarkers(chart, vessel, [], ['crew'], '');
    const equipment = chartMarkers(chart, vessel, [], ['machinery'], '').map(pin => pin.label);
    expect(equipment).toEqual(expect.arrayContaining(['Échappée de la plage avant', 'Hélice', 'Safran']));
    expect(markers.map(marker => marker.hit.key)).toEqual(['3d-wh','3d-shelter','3d-shelter','3d-below']);
    expect(markers[1].hit.point).not.toEqual(markers[2].hit.point);
    const line: Activity = { ...fire, layer: 'winch' };
    expect(markerHits(chart, line)).toEqual([]);
    const [winch] = markerHits(chart, line, undefined, new Map([[45,'Treuil de pont bâbord']]));
    expect(winch.name).toBe('Treuil de pont bâbord');
    expect(chartMarkers(chart, vessel, [fire], ['winch'], '').every(marker => marker.layer === 'winch')).toBe(true);
  });
  it('groups exercise alerts above the sailor and leaves the exercise book unmarked', async () => {
    const { chart, vessel } = await fixture('GOURY');
    const first: Activity = { id: 'exercise-1', layer: 'emergencyExercises', personId: 2, title: 'Évacuation',
      detail: 'En retard', tone: 'danger', to: '/modules/emergencyExercises?person=2' };
    const alerts: Activity[] = [first, { ...first, id: 'exercise-2', title: 'Incendie', tone: 'warning' }];
    const anchor = chart.anchors.get('person-2');
    expect(markerHits(chart, first)).toEqual([anchor]);
    expect(chartMarkers(chart, vessel, alerts, [], '')).toMatchObject([
      { personId: 2, hit: anchor, label: 'Second', alert: first },
    ]);
    const filtered = chartMarkers(chart, vessel, alerts, ['emergencyExercises'], '');
    expect(filtered.filter(pin => pin.alert)).toMatchObject([{ personId: 2, hit: anchor }]);
    expect(filtered.find(pin => pin.id === 'emergencyExercises')?.alert).toBeUndefined();
    expect(chartMarkers(chart, vessel, alerts, ['crew'], '', first.id)).toMatchObject([{ hit: anchor }]);
  });
  it('resolves a LANDEMER extinguisher via LSA and honours a saved position', async () => {
    const { chart, vessel } = await fixture('LANDEMER');
    const item = { id: 45, vessel_id: 1, vessel_name: vessel.name, designation_id: null, title: 'Extincteurs', notes: 'Extincteur machine', model: 'CO₂ 5 kg' } as LsaItem;
    const locations = lsaLocations(vessel, [item], { types: [], designations: [] });
    const [pin] = chartMarkers(chart, vessel, [fire], ['lsa'], '', fire.id, locations);
    expect(pin.hit.name).toMatch(/extincteur/i);
    expect(pin.alert?.tone).toBe('danger');
    expect(markerHits(chart, fire, new Map())).toEqual([]);
    locations.set(45, { note: '', scope: 'equipment', targets: [{ part: 'Cloison', deck: 'main', height: 2, x: .32, y: .53 }] });
    expect(markerHits(chart, fire, locations)[0].point).toEqual({ x: .32, y: .53 });
  });
  it('uses the original location of a permit and never infers depth from a profile', async () => {
    const { chart } = await fixture('GOURY');
    const permit: Activity = { ...fire, layer: 'permits', location: {
      title: 'Soudage', zone: 'Portique', plan_key: '3d-main', point_height: 4.5, point_x: .3, point_y: .45 } };
    expect(markerHits(chart, permit)[0]).toMatchObject({ height: 4.5, point: { x: .3, y: .45 } } satisfies Partial<ShipHit>);
    expect(markerHits(chart, { ...permit, location: { ...permit.location!, plan_key: 'profil' } })).toEqual([]);
  });
  it('keeps only grouped alerts and active reports on the initial plan', async () => {
    const { chart, vessel } = await fixture('GOURY');
    const location = { title: 'Quai', zone: 'Portique', plan_key: '3d-main', point_height: 4.5, point_x: .3, point_y: .45 };
    const activity: Activity[] = [
      { ...fire, layer: 'accident', location }, { ...fire, id: 'second', layer: 'hazard', location },
      { ...fire, id: 'permit', layer: 'permits', tone: 'info', location: { ...location, point_x: .4 } },
      { ...fire, id: 'document', layer: 'crew', personId: 2 },
    ];
    const initial = chartMarkers(chart, vessel, activity, [], '');
    expect(initial.map(pin => pin.layer)).toEqual(['accident', 'crew']);
    expect(initial[0].related).toEqual(['lsa-45', 'second']);
    expect(initial[1].label).toBe('Second');
    expect(chartMarkers(chart, vessel, [], [], '')).toEqual([]);
    expect(chartMarkers(chart, vessel, activity, ['permits'], '')[0].alert?.id).toBe('permit');
    const winch = 'Treuil de pont bâbord';
    expect(chartMarkers(chart, vessel, activity, [], '', undefined, undefined, undefined, winch)[0].equipment).toBe(winch);
  });
  it('separates labels sharing a screen position and leaves room for controls', () => {
    const elements = crew.map(() => {
      const node = document.createElement('div');
      node.dataset.half = '70';
      node.style.left = '50%';
      node.style.top = '50%';
      return node;
    });
    positionLabels(elements, 390, 350);
    expect(elements.every(node => !node.hidden)).toBe(true);
    expect(new Set(elements.map(node => node.style.cssText)).size).toBe(4);
  });
  it.each([[390, 275], [1050, 770]])('keeps neighbouring crew names above head level on %d × %d', (width, height) => {
    const labels = crew.map((_, i) => {
      const element = document.createElement('div');
      element.className = 'layer-crew';
      element.style.left = (43 + 4 * i) + '%';
      element.style.top = '68%';
      element.dataset.half = '72';
      return element;
    });
    positionLabels(labels, width, height);
    const boxes = labels.map(element => ({
      x: parseFloat(element.style.left) * width / 100 + parseFloat(element.style.getPropertyValue('--dx')),
      y: parseFloat(element.style.getPropertyValue('--dy')),
    }));
    expect(labels.every(label => !label.hidden)).toBe(true);
    for (const [i, box] of boxes.entries()) {
      expect(box.y).toBeLessThan(-24);
      expect(box.x).toBeGreaterThan(72);
      expect(box.x).toBeLessThan(width - 72);
      expect(boxes.slice(0, i).every(other => Math.abs(box.x - other.x) > 144 || Math.abs(box.y - other.y) > 30)).toBe(true);
    }
  });
});
