import * as THREE from 'three';

export interface ShipTankLevel {
  part: string;
  deck: string;
  code: string;
  fluid: 'diesel' | 'water' | 'other';
  liters: number | null;
  fraction: number | null;
}

const colors = { diesel: '#132e50', water: '#62d9f7', other: '#627083' };
const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 });
const quantity = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 });

function plateTexture(level: ShipTankLevel) {
  if (typeof CanvasRenderingContext2D === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { liters, fraction, fluid, code } = level;
  const value = fraction !== null ? percent.format(fraction) : liters === null ? '—' : quantity.format(liters) + ' L';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 144);
  ctx.fillStyle = colors[fluid];
  ctx.fillRect(0, 0, 256, 62);
  ctx.fillStyle = fluid === 'water' ? colors.diesel : '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 55px Arial';
  ctx.fillText(code, 128, 33, 248);
  ctx.fillStyle = colors.diesel;
  ctx.font = 'bold 68px Arial';
  ctx.fillText(value, fraction === null ? 128 : 151, 106, fraction === null ? 249 : 200);
  if (fraction !== null) {
    ctx.fillStyle = '#dce4ef';
    ctx.fillRect(6, 68, 38, 70);
    ctx.fillStyle = colors[fluid];
    ctx.fillRect(6, 138, 38, -70 * Math.min(1, fraction));
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.encoding = THREE.sRGBEncoding;
  return texture;
}

// The indicative fill height follows the actual walls, including the rising
// keel of GOURY. A scaled copy would protrude through the hull at low levels.
function fillGeometry(source: THREE.BufferGeometry, fraction: number) {
  const result = source.clone();
  result.computeBoundingBox();
  const { min, max } = result.boundingBox!;
  if (!source.userData.tankSections) {
    const offset = min.y * (1 - fraction);
    result.scale(1, fraction, 1);
    result.translate(0, offset, 0);
    return result;
  }
  const level = THREE.MathUtils.lerp(min.y, max.y, fraction);
  const wall = source.getAttribute('position');
  const fill = result.getAttribute('position');
  for (let i = 0; i < wall.count; i += 6) {
    for (let j = 0; j < 2; j++) {
      const base = i + j;
      const y = Math.max(level, wall.getY(base));
      const a = y <= wall.getY(base + 2) ? base : base + 2;
      const rise = wall.getY(a + 2) - wall.getY(a);
      const t = rise > 0 ? THREE.MathUtils.clamp((y - wall.getY(a)) / rise, 0, 1) : 0;
      const z = THREE.MathUtils.lerp(wall.getZ(a), wall.getZ(a + 2), t);
      for (let k = a + 2; k <= base + 4; k += 2) fill.setXYZ(k, wall.getX(k), y, z);
    }
  }
  result.computeVertexNormals();
  result.computeBoundingBox();
  return result;
}

interface Plate { mesh: THREE.Mesh; x: number; z: number }

function paintLevel(mesh: THREE.Mesh, level: ShipTankLevel, plates: Plate[]) {
  const original = mesh.material;
  const order = mesh.renderOrder;
  const x = mesh.position.x;
  const scale = mesh.scale.clone();
  const color = new THREE.Color(colors[level.fluid]).convertSRGBToLinear();
  const plate = mesh.geometry instanceof THREE.PlaneGeometry ? mesh.geometry.parameters : undefined;
  const texture = plate ? plateTexture(level) : undefined;
  const material = plate
    ? new THREE.MeshBasicMaterial({ map: texture ?? null, color: texture ? 0xffffff : color,
      transparent: true, depthTest: false, depthWrite: false })
    : new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .16, depthWrite: false });
  mesh.material = material;
  let fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | undefined;
  if (plate) {
    mesh.renderOrder = 20;
    const { width, height } = plate;
    // Leave room between neighbouring plates, especially the two paired
    // service tanks and aft diesel tanks on L’ÎLE DE FRANCE.
    let span = 1.55;
    for (const other of plates) {
      if (other.mesh === mesh || other.mesh.userData.part.deck !== level.deck || Math.abs(other.z - mesh.position.z) > .84) continue;
      const gap = Math.abs(other.x - x);
      if (gap > 0 && gap < 1.24) {
        // Spread paired legends equally, keeping each original pick point inside its plate.
        mesh.position.x = x + Math.sign(x - other.x) * (1.24 - gap) / 2;
      }
      span = Math.min(span, Math.max(gap, 1.24) * .94);
    }
    mesh.scale.set(Math.max(width, span) / width, .82 / height, 1);
  } else if (level.fraction !== null && level.fraction > 0) {
    // Double-bottom tanks on the tugs sit beneath a solid machinery floor.
    // Project the fill through that floor only while inspecting the cutaway.
    const underFloor = mesh.geometry instanceof THREE.BoxGeometry && level.deck === 'below';
    fill = new THREE.Mesh(fillGeometry(mesh.geometry, Math.min(1, level.fraction)),
      new THREE.MeshLambertMaterial({ color, side: underFloor ? THREE.FrontSide : THREE.DoubleSide,
        transparent: underFloor, opacity: underFloor ? .82 : 1, depthWrite: !underFloor, depthTest: !underFloor }));
    if (underFloor) fill.renderOrder = 10;
    mesh.add(fill);
  }
  return () => {
    mesh.position.x = x;
    mesh.renderOrder = order;
    mesh.scale.copy(scale);
    mesh.material = original;
    material.dispose();
    texture?.dispose();
    if (fill) {
      mesh.remove(fill);
      fill.geometry.dispose();
      fill.material.dispose();
    }
  };
}

/** Reuse the model's pickable parts. Only the changed plates and volumes are redrawn. */
export function createTankLevelLayer(meshes: THREE.Mesh[]) {
  const tanks = meshes.filter(mesh => mesh.userData.part?.cat === 'Capacités');
  const covers = meshes.filter(mesh => mesh.userData.part?.coversTanks && mesh.visible);
  const plates = tanks.filter(mesh => mesh.geometry instanceof THREE.PlaneGeometry)
    .map(mesh => ({ mesh, x: mesh.position.x, z: mesh.position.z }));
  const painted = new Map<THREE.Mesh, { level: ShipTankLevel; restore: () => void }>();
  return (levels: readonly ShipTankLevel[] | undefined, deck?: string, inspect = true) => {
    const current = new Map(levels?.filter(level => level.deck === deck).map(level => [level.part, level]));
    for (const mesh of covers) mesh.visible = !inspect || !current.size || mesh.userData.part.deck !== deck;
    for (const mesh of tanks) {
      const level = current.get(mesh.userData.part.name);
      const before = painted.get(mesh);
      if (level && before && level.liters === before.level.liters && level.fraction === before.level.fraction
        && level.fluid === before.level.fluid && level.code === before.level.code) continue;
      before?.restore();
      painted.delete(mesh);
      if (level) painted.set(mesh, { level, restore: paintLevel(mesh, level, plates) });
    }
  };
}
