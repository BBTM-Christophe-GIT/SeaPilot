import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { planPoint, shipPosition, type Deck, type ShipHit, type ShipModel, type ShipPin } from './vesselPlans';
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

export function createShipScene(canvas: HTMLCanvasElement, model: ShipModel, onPick: (hit: ShipHit) => void, onMiss: () => void) {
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
  const parts = new Map<string, { box: THREE.Box3; name: string; deck: string }>();
  const meshes: THREE.Mesh[] = [];
  let cover: THREE.Object3D | undefined;
  ship.traverse((object) => {
    if (object.userData.coveredPart) cover = object;
    if (!(object instanceof THREE.Mesh)) return;
    meshes.push(object);
    const part = object.userData.part;
    if (!part?.name) return;
    const id = part.deck + '|' + part.name;
    const item = parts.get(id) ?? { name: part.name, deck: part.deck, box: new THREE.Box3() };
    item.box.union(new THREE.Box3().setFromObject(object));
    parts.set(id, item);
  });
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
  }
  function render() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function view(top = !!active) {
    const target = center.clone();
    if (active) target.y = active.y;
    const direction = top ? new THREE.Vector3(0, 1, .001) : new THREE.Vector3(.58, .62, 1);
    const halfHeight = Math.max(size.x / camera.aspect, top ? size.z : size.y * .92 + size.x * .16) / 2;
    const distance = halfHeight / Math.tan(camera.fov * Math.PI / 360) * 1.1 + (top ? 2 : size.x * .17);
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
    const level = active ?? deckOf(levels, deck, position.y);
    return { point: planPoint(position.x, position.z), height: position.y, name, key: '3d-' + level.key };
  }
  let start: MouseEvent | undefined;
  const ray = new THREE.Raycaster();
  function pointerDown(event: PointerEvent) {
    start = event.isPrimary && event.button === 0 ? event : undefined;
  }
  function pointerUp(event: PointerEvent) {
    if (!start || Math.hypot(start.clientX - event.clientX, start.clientY - event.clientY) > 5) return;
    start = undefined;
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - box.left) * 2 / box.width - 1,
      1 - (event.clientY - box.top) * 2 / box.height), camera);
    const hit = ray.intersectObjects(meshes, false).find(({ object, point }) => {
      for (let node: THREE.Object3D | null = object; node; node = node.parent) if (!node.visible) return false;
      return point.y <= section.constant;
    });
    if (!hit) return onMiss();
    const part = hit.object.userData.part;
    onPick(hitAt(hit.point, part?.name ?? active?.label ?? 'Coque', part?.deck));
  }
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointerup', pointerUp);
  const items = [...parts.values()].filter((item) => !item.box.isEmpty())
    .map(({ box, name, deck }) => hitAt(box.getCenter(new THREE.Vector3()), name, deck))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return {
    items, view,
    coveredPart: cover?.userData.coveredPart as string | undefined,
    setCoverVisible(visible: boolean) {
      if (cover) cover.visible = visible;
      render();
    },
    setLevel(key: string) {
      active = levels.find((item) => item.key === key);
      section.constant = active?.cut ?? 40;
      ship.children.forEach((group) => {
        if (group.userData.overlay) group.visible = group.userData.overlay === key;
      });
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
      controls.dispose();
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
