import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createLsaLayer } from '../lsa/lsaLayer';
import type { LsaObject } from '../lsa/lsaEquipment';
import { createTankLevelLayer, type ShipTankLevel } from './models/shipTankLevels';
import { planPoint, shipPosition, type Deck, type ShipFocus, type ShipHit, type ShipModel, type ShipPin } from './vesselPlans';

export function locateShipFocus(meshes: THREE.Mesh[], levels: Deck[], focus: ShipFocus): ShipHit | undefined {
  const level = levels.find(item => item.key === focus.deck);
  if (!level) return;
  const key = '3d-' + level.key;
  if ('height' in focus) return {
    name: focus.part, key, point: { x: focus.x, y: focus.y }, height: focus.height,
  };
  if ('zone' in focus) return {
    name: focus.zone, key, point: planPoint(focus.x, focus.z), height: level.draw?.(focus.x) ?? level.y,
  };
  // The main volume precedes the decals and smaller fittings of the same part.
  const lamp = focus.part === 'Bouée avec lampe à éclat (tribord)';
  const mesh = meshes.find(node => node.userData.part?.deck === level.key && node.userData.part.name === focus.part
    && (!lamp || node.geometry.type === 'CylinderGeometry'));
  if (!mesh) return;
  // Le centre d’une caisse peut se trouver sous un plancher. Sa plaque
  // reste visible et sélectionnable sur la coupe du pont correspondant.
  const plate = mesh.userData.part.cat === 'Capacités' && !mesh.userData.part.labelAnchor
    ? meshes.find(node => node.userData.tankOverlay === level.key && node.userData.part.name === focus.part)
    : undefined;
  const { x, y, z } = plate?.position ?? mesh.userData.part.labelAnchor ?? new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
  return { name: focus.part, key, point: planPoint(x, z), height: y };
}
import type { ExclusionZone, PlanPoint } from './workPermitQueries';

function disposeTree(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat()) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
    material.dispose();
  }
  root.clear();
}

function deckOf(levels: Deck[], key: string, y: number) {
  return levels.find((level) => level.key === key)
    ?? levels.find((level) => y >= level.y - .15)
    ?? levels[levels.length - 1];
}

export function createShipScene(canvas: HTMLCanvasElement, model: ShipModel, onPick: (hit: ShipHit) => void, onMiss: () => void,
  positionLabels?: (elements: HTMLElement[], width: number, height: number) => void) {
  const ship = model.buildShip();
  const levels = [...model.levels].sort((a, b) => b.y - a.y);
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  const camera = new THREE.PerspectiveCamera(33, 1, .05, 300);
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = 1;
  controls.maxDistance = 130;
  controls.screenSpacePanning = true;
  const light = new THREE.DirectionalLight(0xfffaf0, 1.15);
  light.position.set(6, 12, 8);
  const fill = new THREE.DirectionalLight(0xffffff, .55);
  fill.position.set(-5, 6, -8);
  const geometry = new THREE.Group();
  scene.add(ship, light, fill, new THREE.HemisphereLight(0xf4faff, 0xb9c9de, .95), geometry);
  const bounds = new THREE.Box3().setFromObject(ship);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const section = new THREE.Plane(new THREE.Vector3(0, -1, 0), 40);
  renderer.clippingPlanes = [section];
  const meshes: THREE.Mesh[] = [];
  let cover: THREE.Object3D | undefined;
  ship.traverse((object) => {
    if (object.userData.coveredPart) cover = object;
    if (object instanceof THREE.Mesh) meshes.push(object);
  });
  const layer = createLsaLayer(meshes, levels);
  scene.add(layer.root);
  let tankLayer: ReturnType<typeof createTankLevelLayer> | undefined;
  let tankLevels: readonly ShipTankLevel[] | undefined;
  let inspectTanks = false;
  let placing = false;
  let active: Deck | undefined;
  let markers: { element: HTMLElement; position: THREE.Vector3 }[] = [];
  let frame = 0;
  function paint() {
    frame = 0;
    renderer.render(scene, camera);
    for (const { element, position } of markers) {
      const pos = position.clone().project(camera);
      element.hidden = Math.abs(pos.z) > 1 || Math.abs(pos.x) > 1 || Math.abs(pos.y) > 1;
      element.style.left = (pos.x + 1) * 50 + '%';
      element.style.top = (1 - pos.y) * 50 + '%';
    }
    if (positionLabels) positionLabels(markers.map(marker => marker.element), canvas.clientWidth, canvas.clientHeight);
  }
  function render() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function view(top = false) {
    const target = center.clone();
    const quay = model.quay;
    const direction = top ? new THREE.Vector3(0, 1, .001)
      : quay ? new THREE.Vector3(-.65, .68, 1)
      : active ? new THREE.Vector3(.26, 1.65, 1)
      : model.overviewDirection ? new THREE.Vector3(...model.overviewDirection) : new THREE.Vector3(.58, .62, 1);
    // Cadre la coupe autour du pont visible, sans réserver d’espace pour la mâture masquée.
    if (active && !quay) target.y = active.y;
    const height = quay ? size.z + size.y + 1.5 : active ? size.z + size.x * .22 + 2 : size.y * .92 + size.x * .16;
    const halfHeight = Math.max(size.x / camera.aspect, top ? size.z : height) / 2;
    const distance = halfHeight / Math.tan(camera.fov * Math.PI / 360) * 1.1 + (top || (active && !quay) ? 2 : size.x * .17);
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(direction.normalize(), distance);
    controls.update();
    render();
  }
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    view();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener('change', render);
  resize();

  function hitAt(position: THREE.Vector3, name: string, deck: string): ShipHit {
    // Un pont découvert reste visible sous une coupe supérieure, notamment
    // sur le Suroît. Le repère appartient à la surface réellement touchée.
    const floor = active?.draw?.(position.x) ?? active?.y;
    const level = active && floor !== undefined && position.y >= floor - .15
      ? active : deckOf(levels, deck, position.y);
    return { point: planPoint(position.x, position.z), height: position.y, name, key: '3d-' + level.key };
  }
  let start: PointerEvent | undefined;
  const ray = new THREE.Raycaster();
  function pointerDown(event: PointerEvent) {
    start = event.isPrimary && event.button === 0 && !event.ctrlKey ? event : undefined;
  }
  // A long touch can fire a native contextmenu before pointerup. Never run
  // the primary equipment action as well when the finger is released.
  function cancelPick() {
    start = undefined;
  }
  function pointerUp(event: PointerEvent) {
    if (!start || start.pointerId !== event.pointerId || Math.hypot(start.clientX - event.clientX, start.clientY - event.clientY) > 5) return;
    start = undefined;
    const box = canvas.getBoundingClientRect();
    pickAt((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  }
  function visibleHit({ object, point }: THREE.Intersection) {
    for (let node: THREE.Object3D | null = object; node; node = node.parent) if (!node.visible) return false;
    return point.y <= section.constant;
  }
  // Return the same clipped surface for primary selection and QHSE context
  // actions. Looking up the latter must not trigger the primary navigation.
  function hitTest(x: number, y: number): ShipHit | undefined {
    ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), camera);
    const targets = placing || !layer.root.children.length ? meshes : [...meshes, ...layer.root.children];
    const hits = ray.intersectObjects(targets, false);
    const tanks = tankLevels && active ? hits.filter(hit => hit.object.userData.part?.cat === 'Capacités'
      && hit.object.userData.part.deck === active?.key && visibleHit(hit)) : [];
    const plate = tanks.find(hit => hit.object instanceof THREE.Mesh && hit.object.geometry instanceof THREE.PlaneGeometry);
    const hit = plate ?? (inspectTanks ? tanks[0] : undefined) ?? hits.find(visibleHit);
    if (!hit) return;
    if (placing && hit.object.userData.sharedRaft) {
      const { name, deck } = hit.object.userData.part;
      return hitAt(hit.object.position, name, deck);
    }
    const equipment = layer.hit(hit.object);
    if (equipment) return equipment;
    const part = hit.object.userData.part;
    return hitAt(hit.point, part?.name ?? active?.label ?? 'Coque', part?.deck);
  }
  function pickAt(x: number, y: number) {
    const hit = hitTest(x, y);
    if (hit) onPick(hit);
    else onMiss();
  }
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('contextmenu', cancelPick);
  canvas.addEventListener('pointercancel', cancelPick);
  return {
    pickAt, hitTest, view,
    framePoint(hit: ShipHit, distance: number) {
      const deck = levels.find(d => '3d-' + d.key === hit.key);
      if (!deck) return;
      const { x, y, z } = shipPosition(hit.point, deck, hit.height);
      controls.target.set(x, y, z);
      const direction = /^(Hélice$|Safran|Mèche de safran|Tuyère|Arbre d’hélice)/i.test(hit.name)
        ? new THREE.Vector3(-.62, .08, 1) : new THREE.Vector3(.2, 1.4, 1);
      camera.position.copy(controls.target).addScaledVector(direction.normalize(), distance);
      controls.update();
      render();
    },
    setEquipment(objects: LsaObject[], isPlacing: boolean) {
      placing = isPlacing;
      layer.update(objects);
      render();
    },
    frameEquipment(hit: ShipHit) {
      const deck = levels.find(d => '3d-' + d.key === hit.key);
      if (!deck) return;
      const { x, y, z } = shipPosition(hit.point, deck, hit.height);
      const selected = layer.root.children.find(child => {
        const mounted = layer.hit(child);
        return mounted?.key === hit.key && mounted.point.x === hit.point.x && mounted.point.y === hit.point.y
          && Math.abs(mounted.height - hit.height) < .001;
      });
      controls.target.set(x, y + .11, z);
      if (selected) new THREE.Box3().setFromObject(selected).getCenter(controls.target);
      // Check the line of sight only when centring. A wall on the outboard
      // side often hides the whole appliance in a fixed three-quarter view.
      // Start on the open side of a hose cabinet, including on the main deck.
      const cabinet = selected && layer.isCabinet(selected);
      const side = cabinet ? (Math.cos(selected.rotation.y) > 0 ? -1 : 1) : z < 0 ? -1 : 1;
      const obstacles = [...meshes, ...layer.root.children].filter(m => m !== selected && m.visible);
      const sight = new THREE.Raycaster();
      const directions = [[.38,.85,-side], [-.46,1,-side], [.55,1.2,side], [-.55,1,side],
        [1,1.4,.08], [-1,1.4,-.08], [.03,1,.04]];
      if (cabinet) directions.unshift([0,.44,-side], [-.42,.55,-side], [.46,.55,-side]);
      for (const [dx, dy, dz] of directions) {
        const direction = new THREE.Vector3(dx, dy, dz).normalize();
        const distance = 1.95;
        camera.position.copy(controls.target).addScaledVector(direction, distance);
        const lateral = new THREE.Vector3(-dz, 0, dx).normalize();
        const margin = cabinet ? .215 : .085;
        const clear = [0, -margin, margin].every(offset => {
          const toTarget = controls.target.clone().addScaledVector(lateral, offset).sub(camera.position);
          sight.far = toTarget.length() - .08;
          sight.set(camera.position, toTarget.normalize());
          return !sight.intersectObjects(obstacles, false).some(visibleHit);
        });
        if (clear) break;
      }
      controls.update();
      render();
    },
    locate: (focus: ShipFocus) => locateShipFocus(meshes, levels, focus),
    coveredPart: cover?.userData.coveredPart as string | undefined,
    setCoverVisible(visible: boolean) {
      if (cover) cover.visible = visible;
      render();
    },
    setTankLevels(values?: readonly ShipTankLevel[], inspect = false) {
      tankLevels = values;
      inspectTanks = inspect && !!values;
      if (values) tankLayer ??= createTankLevelLayer(meshes);
      tankLayer?.(values, active?.key, inspectTanks);
      render();
    },
    setLevel(key: string, identify = false) {
      active = levels.find((item) => item.key === key);
      section.constant = active?.cut ?? 40;
      ship.children.forEach((group) => {
        if (group.userData.overlay) group.visible = group.userData.overlay === key;
        if (group.userData.tankOverlay) group.visible = identify && group.userData.tankOverlay === key;
      });
      tankLayer?.(tankLevels, active?.key, inspectTanks);
      view();
    },
    zoom(factor: number) {
      camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
      controls.update();
    },
    update(pins: ShipPin[], nodes: Map<string, HTMLElement>, zones: ExclusionZone[], draft: PlanPoint[]) {
      markers = [];
      for (const pin of pins) {
        const element = nodes.get(pin.id);
        const deck = levels.find(({ key }) => '3d-' + key === pin.key);
        if (!deck || !element) continue;
        const { x, y, z } = shipPosition(pin.point, deck, pin.height);
        markers.push({ element, position: new THREE.Vector3(x, y, z) });
      }
      disposeTree(geometry);
      const draw = (points: PlanPoint[], deck: Deck, closed: boolean) => {
        const vertices = points.map((point) => {
          const { x, y, z } = shipPosition(point, deck);
          return new THREE.Vector3(x, y + .08, z);
        });
        if (closed) {
          const outline = vertices.map(({ x, z }) => new THREE.Vector2(x, z));
          const face = new THREE.BufferGeometry().setFromPoints(vertices);
          face.setIndex(THREE.ShapeUtils.triangulateShape(outline, []).flat());
          const polygon = new THREE.Mesh(face, new THREE.MeshBasicMaterial({
            color: 0xdd2020, transparent: true, opacity: .33, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
          }));
          polygon.renderOrder = 8;
          geometry.add(polygon);
          vertices.push(vertices[0]);
        }
        const stroke = new THREE.Line(new THREE.BufferGeometry().setFromPoints(vertices),
          new THREE.LineBasicMaterial({ color: 0xb31111, transparent: true, depthTest: false, depthWrite: false }));
        stroke.renderOrder = 9;
        geometry.add(stroke);
        if (!closed) for (const vertex of vertices) {
          const dot = new THREE.Mesh(new THREE.SphereGeometry(.12), new THREE.MeshBasicMaterial({
            color: 0xb31111, transparent: true, depthTest: false, depthWrite: false,
          }));
          dot.position.copy(vertex);
          dot.renderOrder = 10;
          geometry.add(dot);
        }
      };
      for (const zone of zones) {
        const deck = levels.find(({ key }) => '3d-' + key === zone.planKey);
        if (deck && (!active || active === deck)) draw(zone.points, deck, true);
      }
      if (active && draft.length) draw(draft, active, false);
      render();
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('contextmenu', cancelPick);
      canvas.removeEventListener('pointercancel', cancelPick);
      controls.dispose();
      layer.dispose();
      tankLayer?.(undefined);
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
