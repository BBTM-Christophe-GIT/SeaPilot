import { Box3, Mesh, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { rozelExtinguishers } from '../workPermits/models/rozelSafety';
import { shipTestScene } from '../workPermits/models/shipTestScene';
import { locateShipFocus } from '../workPermits/shipScene';
import { planPoint, shipLoader, type ShipHit } from '../workPermits/vesselPlans';
import { lsaObjects } from './lsaEquipment';
import { createLsaLayer } from './lsaLayer';
import { lsaLocations } from './lsaLocations';
import { fetchCabinets, saveCabinet } from './lsaCabinets';
import { createLsaPreviewClient } from './lsaPreview';
import { demoFleetVessels } from '../lifting/liftingPreview';
import { fetchLsaRegister } from './lsaQueries';
import type { LsaItem } from './lsaModel';

const catalog = { types: [], designations: [] };
const rozel = 'LE ROZEL';
const landemer = 'LANDEMER';
const collective = { title: 'Extincteurs', notes: 'Ensemble de l’extinction portatif' };
const manual = { deck: 'main', part: 'Pont principal', ...planPoint(5, -1.25), height: 2.7 };
const hit: ShipHit = { key: '3d-main', name: manual.part, point: { x: manual.x, y: manual.y }, height: manual.height };

function item(name: string, id: number, fields: Partial<LsaItem>): LsaItem {
  return { id, vessel_id: 42, vessel_name: name, designation_id: null, title: 'Matériel', ...fields } as LsaItem;
}

function objects(name: string, items: LsaItem[], preview?: Parameters<typeof lsaObjects>[3]) {
  const locations = lsaLocations({ name, id: 42 }, items, catalog);
  return lsaObjects(items, locations, catalog, preview);
}

async function scene(name: string) {
  const model = await shipLoader(name)!();
  const { meshes } = shipTestScene(model);
  const layer = createLsaLayer(meshes, model.levels);
  const source = (part: string) => meshes.filter(mesh => mesh.userData.part?.name === part);
  return { layer, meshes, source, levels: model.levels };
}

describe('Objets 3D du registre LSA', () => {
  it('déplace un seul coffret sans créer de certificat et restaure le plan G2', async () => {
    const client = createLsaPreviewClient();
    const vessel = demoFleetVessels.find(v => v.name === landemer)!;
    const before = await fetchLsaRegister(client, vessel.id);
    const { layer, source } = await scene(landemer);
    const update = async () => {
      const entries = await fetchCabinets(client, vessel);
      layer.update(lsaObjects(entries, lsaLocations(vessel, entries, catalog), catalog));
      expect(layer.root.children).toHaveLength(2);
      return entries;
    };
    const [main] = await update();
    const [upper, lower] = layer.root.children;
    expect(lower.rotation.y).toBeCloseTo(Math.PI);
    expect(upper.rotation.y).toBeCloseTo(0);
    const [body, sign] = source('Manche à incendie avec lance (pont)');
    expect(body.visible).toBe(false);
    expect(sign.visible).toBe(true);
    await saveCabinet(client, main, manual);
    const [moved] = await update();
    expect(sign.visible).toBe(false);
    expect(layer.root.children[0].position.x).toBeCloseTo(5);
    expect(layer.root.children[1].position.equals(lower.position)).toBe(true);
    await expect(saveCabinet(client, main, manual)).rejects.toMatchObject({ message: expect.stringContaining('modifié') });
    await saveCabinet(client, moved, null);
    await update();
    expect(sign.visible).toBe(true);
    expect(layer.root.children[0].position.equals(upper.position)).toBe(true);
    expect(await fetchLsaRegister(client, vessel.id)).toEqual(before);
    layer.dispose();
    expect(body.visible).toBe(true);
  });

  it('remplace les sept appareils du Rozel à leur base sans modifier les volumes d’origine', async () => {
    const { layer, source } = await scene(rozel);
    const equipment = objects(rozel, [item(rozel, 7, collective)]);
    expect(equipment.map(e => e.kind)).toEqual(['largeFoam', 'largeFoam', 'powder', 'powder', 'largeFoam', 'powder', 'co2']);
    layer.update(equipment);
    expect(layer.root.children).toHaveLength(7);
    for (const [index, slot] of rozelExtinguishers.entries()) {
      const original = source(slot.name);
      expect(original.length).toBeGreaterThan(0);
      expect(original.every(mesh => !mesh.visible)).toBe(true);
      const model = layer.root.children.find(child => layer.hit(child)?.equipment?.index === index)!;
      expect(layer.hit(model)).toMatchObject({
        equipment: { id: 7, index }, key: '3d-' + slot.deck, name: slot.name,
      });
      const bounds = new Box3().setFromObject(model);
      const center = bounds.getCenter(new Vector3());
      expect(center.x).toBeCloseTo(slot.x, 5);
      expect(center.z).toBeCloseTo(slot.z, 5);
      expect(bounds.min.y).toBeCloseTo(slot.y, 5);
    }
    const first = layer.root.children[0] as Mesh;
    const second = layer.root.children[1] as Mesh;
    expect(first.geometry).toBe(second.geometry);
    const release = vi.spyOn(first.geometry, 'dispose');
    layer.update(equipment);
    expect(layer.root.children).toHaveLength(7);
    expect(layer.hit(first)).toBeUndefined();
    expect(release).not.toHaveBeenCalled();
    layer.dispose();
    expect(release).toHaveBeenCalledOnce();
    expect(layer.root.children).toHaveLength(0);
    for (const slot of rozelExtinguishers) expect(source(slot.name).every(mesh => mesh.visible)).toBe(true);
  });

  it('prévisualise, enregistre et rétablit un seul des sept extincteurs sans masquer le pont cible', async () => {
    const { layer, source } = await scene(rozel);
    const row = item(rozel, 10, collective);
    const initial = objects(rozel, [row]);
    const preview = objects(rozel, [row], { id: row.id, index: 6, hit });
    expect(preview.slice(0, 6)).toEqual(initial.slice(0, 6));
    expect(preview[6]).toMatchObject({ kind: 'co2', target: manual, origin: initial[6].target });
    expect(row.plan_positions).toBeUndefined();
    layer.update(preview);
    const moved = layer.root.children.find(child => layer.hit(child)?.equipment?.index === 6)!;
    expect(layer.hit(moved)).toEqual({ ...hit, equipment: { id: 10, index: 6 } });
    expect(moved.position.x).toBeCloseTo(5);
    expect(moved.position.z).toBeCloseTo(-1.25);
    expect(new Box3().setFromObject(moved).min.y).toBeCloseTo(manual.height);
    expect(source(manual.part).some(mesh => mesh.visible)).toBe(true);
    expect(source(rozelExtinguishers[6].name).some(mesh => mesh.visible)).toBe(false);

    const saved = { ...row, plan_positions: { 'ext-6': manual } };
    expect(objects(rozel, [saved])).toEqual(preview);
    // A changed description can cancel the automatic association. The surviving
    // slot is index 0 in the picker but still refers to physical extinguisher 6.
    const revised = objects(rozel, [{ ...saved, notes: 'Description modifiée' }]);
    expect(revised).toEqual([{ ...preview[6], index: 0 }]);
    layer.update(revised);
    expect(layer.root.children).toHaveLength(1);
    expect(source(rozelExtinguishers[0].name).every(mesh => mesh.visible)).toBe(true);
    expect(source(rozelExtinguishers[6].name).every(mesh => !mesh.visible)).toBe(true);
    layer.update(initial);
    expect(layer.hit(moved)).toBeUndefined();
    expect(layer.root.children).toHaveLength(7);
    const restored = layer.root.children.find(child => layer.hit(child)?.equipment?.index === 6)!;
    expect(restored.position.x).toBeCloseTo(rozelExtinguishers[6].x);
    expect(restored.position.z).toBeCloseTo(rozelExtinguishers[6].z);
    layer.dispose();
  });

  it('remplace et cible la lampe du Landemer indépendamment de la bouée et de ses bandes', async () => {
    const { layer, source, meshes, levels } = await scene(landemer);
    const row = item(landemer, 3, { title: 'Feu à retournement' });
    const [equipment] = objects(landemer, [row]);
    const parts = source('Bouée avec lampe à éclat (tribord)');
    const lamp = parts.find(mesh => mesh.geometry.type === 'CylinderGeometry')!;
    const rings = parts.filter(mesh => mesh.geometry.type === 'TorusGeometry');
    expect(rings.length).toBeGreaterThan(1);
    const center = new Box3().setFromObject(lamp).getCenter(new Vector3());
    layer.update([equipment]);
    expect(layer.root.children).toHaveLength(1);
    expect(lamp.visible).toBe(false);
    expect(rings.every(mesh => mesh.visible)).toBe(true);
    const located = locateShipFocus(meshes, levels, equipment.target)!;
    const selected = layer.hit(layer.root.children[0])!;
    for (const point of [located.point, selected.point]) {
      expect(point.x).toBeCloseTo(planPoint(center.x, center.z).x, 6);
      expect(point.y).toBeCloseTo(planPoint(center.x, center.z).y, 6);
    }
    layer.update(objects(landemer, [{ ...row, plan_positions: { item: manual } }]));
    expect(layer.root.children).toHaveLength(1);
    expect(lamp.visible).toBe(false);
    expect(rings.every(mesh => mesh.visible)).toBe(true);
    layer.update([]);
    expect(lamp.visible).toBe(true);
    expect(rings.every(mesh => mesh.visible)).toBe(true);
    layer.dispose();
  });

  it('ne déduit aucun appareil d’un local, d’un rangement collectif, de fiches ambiguës ou d’un autre navire', () => {
    const rows = [
      item(rozel, 1, { title: 'Extinction fixe' }),
      item(rozel, 2, { title: 'Radeau de survie' }),
      item(rozel, 3, { title: 'SART' }), item(rozel, 4, { title: 'SART' }),
      item(rozel, 5, { title: 'Fusée à parachute' }),
      item(rozel, 6, { title: 'Brassière SOLAS' }),
      item(landemer, 7, { title: 'EPIRB', plan_positions: { item: manual } }),
      item(rozel, 8, { vessel_id: 999, title: 'EPIRB', plan_positions: { item: manual } }),
    ];
    expect(objects(rozel, rows)).toEqual([]);
    const moved = objects(rozel, rows, { id: 3, index: 0, hit });
    expect(moved).toEqual([{ id: 3, index: 0, kind: 'sart', target: manual, origin: undefined }]);
    rows[2].plan_positions = { item: manual };
    expect(objects(rozel, rows)).toEqual(moved);
  });

  it('garde les deux berceaux du Rozel sans attribuer un numéro ou afficher un troisième radeau', async () => {
    const { meshes, layer } = await scene(rozel);
    const rafts = meshes.filter(m => m.userData.sharedRaft);
    const rows = [1,2].map(id => item(rozel, id, { title: 'Radeau de survie' }));
    layer.update(objects(rozel, rows));
    expect(rafts).toHaveLength(2);
    expect(rafts.every(m => m.visible)).toBe(true);
    expect(layer.root.children).toHaveLength(0);
    const first = rafts[0];
    const { x, y, z } = first.position;
    rows[1].plan_positions = { item: { deck: 'top', part: first.name, ...planPoint(x, z), height: y } };
    layer.update(objects(rozel, rows));
    expect(first.visible).toBe(false);
    expect(rafts[1].visible).toBe(true);
    expect(layer.root.children).toHaveLength(1);
    expect(layer.hit(layer.root.children[0])?.equipment?.id).toBe(2);
    expect(layer.root.children[0].rotation.y).toBe(first.rotation.y);
    layer.update(objects(rozel, rows, { id: 2, index: 0, hit }));
    expect(rafts.some(m => m.visible)).toBe(false);
    expect(layer.root.children).toHaveLength(1);
    layer.dispose();
    expect(rafts.every(m => m.visible)).toBe(true);
  });

  it('ne superpose pas deux fiches collectives du Rozel et conserve leurs positions explicites', () => {
    const first = item(rozel, 17, collective);
    const second = item(rozel, 18, collective);
    expect(objects(rozel, [first, second])).toEqual([]);
    second.plan_positions = { 'ext-6': manual };
    const positioned = objects(rozel, [first, second]);
    expect(positioned).toEqual([{
      id: 18, index: 0, kind: 'co2', target: manual,
      origin: { deck: rozelExtinguishers[6].deck, part: rozelExtinguishers[6].name },
    }]);
  });

  it('ignore les cibles incomplètes et conserve la visibilité initiale des pièces masquées', async () => {
    const { layer, source } = await scene(rozel);
    const [sart] = objects(rozel, [item(rozel, 11, { title: 'SART' })]);
    const parts = source('Transpondeur SART (timonerie)');
    expect(parts.length).toBeGreaterThan(1);
    parts[1].visible = false;
    layer.update([sart]);
    expect(parts.every(mesh => !mesh.visible)).toBe(true);
    layer.update([
      { ...sart, target: { ...manual, deck: 'inconnu' } },
      { ...sart, target: { deck: 'main', zone: 'Pont', x: 5, z: 1 } },
      { ...sart, origin: undefined },
    ]);
    expect(layer.root.children).toHaveLength(0);
    expect(parts[0].visible).toBe(true);
    expect(parts[1].visible).toBe(false);
    layer.dispose();
  });
});
