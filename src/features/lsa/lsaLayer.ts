import * as T from 'three';
import { buildLsaModel } from './buildLsaModel';
import type { LsaObject } from './lsaEquipment';
import type { LsaModel } from './lsaModels';
import { planPoint, shipPosition, type Deck, type ShipHit } from '../workPermits/vesselPlans';

// Original parts remain available for picking their documented anchor and for
// restoring the plan on reset. A mesh hidden here is excluded from raycasting.
export function createLsaLayer(meshes: T.Mesh[], decks: Deck[]) {
  const root = new T.Group();
  const parts = new Map<string, T.Mesh[]>();
  const cache = new Map<LsaModel, ReturnType<typeof buildLsaModel>>();
  const hidden = new Set<T.Mesh>();
  const mounted = new Map<T.Object3D, ShipHit>();
  const sharedRafts = meshes.filter(m => m.userData.sharedRaft);
  for (const mesh of meshes) {
    const part = mesh.userData.part;
    if (!part) continue;
    const key = part.deck + '|' + part.name;
    const members = parts.get(key) ?? [];
    members.push(mesh);
    parts.set(key, members);
  }

  function clear() {
    for (const mesh of hidden) mesh.visible = true;
    hidden.clear();
    mounted.clear();
    root.clear();
  }

  function update(items: LsaObject[]) {
    clear();
    const placedRafts = items.filter(item => item.kind === 'raft' && 'height' in item.target
      && decks.some(d => d.key === item.target.deck));
    // Both cradles remain selectable. A move elsewhere cannot establish
    // which anonymous container remains, so show only confirmed ones then.
    const movedElsewhere = placedRafts.some(({ target }) => !sharedRafts.some(m =>
      'part' in target && m.userData.part.deck === target.deck && m.name === target.part));
    for (const raft of sharedRafts) {
      if (raft.visible && (movedElsewhere || placedRafts.some(({ target }) => 'part' in target && target.part === raft.name))) {
        raft.visible = false;
        hidden.add(raft);
      }
    }
    for (const { id, index, kind, target, origin } of items) {
      if ('zone' in target) continue;
      const deck = decks.find(d => d.key === target.deck);
      if (!deck) continue;
      const group = origin && 'part' in origin ? parts.get(origin.deck + '|' + origin.part) : undefined;
      // The light registered on LANDEMER is a separate fitting. Keep the ring and bands.
      const source = kind === 'light' ? group?.filter(m => m.geometry.type === 'CylinderGeometry') : group;
      const manual = 'height' in target;
      if (!manual && !source?.length) continue;
      const anchor = manual ? undefined : new T.Box3().setFromObject(source![0]);
      const position = manual ? shipPosition(target, deck, target.height) : anchor!.getCenter(new T.Vector3());
      let original = cache.get(kind);
      if (!original) {
        original = buildLsaModel(kind);
        original.material.color.setScalar(.53);
        cache.set(kind, original);
      }
      const model = original.clone();
      const bounds = model.geometry.boundingBox!;
      const height = bounds.max.y - bounds.min.y;
      // An immersion suit in its rack is represented within the stowed volume.
      const scale = anchor && (kind === 'suit' || kind === 'litJacket' || kind === 'jacket')
        ? Math.min(1, (anchor.max.y-anchor.min.y)/height) : 1;
      model.scale.setScalar(scale);
      // Keep bottles and beacons on their base, even when taller than the old symbol.
      const base = !anchor ? position.y : kind === 'light' || scale < 1
        ? position.y - scale * height / 2 : anchor.min.y;
      model.position.set(position.x, base, position.z);
      model.rotation.y = position.z < 0 ? Math.PI : 0;
      if (kind === 'fireCabinet') {
        if (anchor && source) model.rotation.copy(source[0].rotation);
        else if (deck.key === 'below') model.rotation.y += Math.PI;
      }
      const cradle = kind === 'raft' && sharedRafts.find(m => m.name === target.part && m.userData.part.deck === deck.key);
      if (cradle) {
        model.scale.copy(cradle.scale);
        model.rotation.copy(cradle.rotation);
      }
      const hit = { key: '3d-' + deck.key, name: target.part, height: position.y,
        point: manual ? {x:target.x, y:target.y} : planPoint(position.x, position.z), equipment: { id, index } };
      const replace = kind === 'fireCabinet' && !manual ? source?.slice(0, 1) : source;
      for (const old of replace ?? []) if (old.visible) { old.visible = false; hidden.add(old); }
      model.userData.part = { deck: deck.key, name: target.part };
      model.userData.kind = kind;
      root.add(model);
      mounted.set(model, hit);
    }
    root.updateMatrixWorld(true);
  }

  return { root, update, hit: (object: T.Object3D) => mounted.get(object),
    isCabinet: (object: T.Object3D) => object.userData.kind === 'fireCabinet', dispose() {
    clear();
    for (const model of cache.values()) { model.geometry.dispose(); model.material.dispose(); }
    cache.clear();
  } };
}
