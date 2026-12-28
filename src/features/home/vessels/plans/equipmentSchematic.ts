import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshLambertMaterial, TorusGeometry } from 'three';
import type { SchematicType } from './SchematicPreview';

const shell = 0x167e94;
const base = 0x2d4863;
const metal = 0xb5cddd;
const accent = 0xf6a533;
const red = 0xde5241;
const turn = Math.PI / 2;

// Relative proportions only. The group has no ship coordinates or scale.
export function createEquipmentSchematic(type: SchematicType) {
  const group = new Group();
  const materials = new Map<number, MeshLambertMaterial>();
  function add(shape: BoxGeometry | CylinderGeometry | TorusGeometry,
    color: number, x: number, y: number, z: number) {
    const material = materials.get(color) ?? new MeshLambertMaterial({ color });
    materials.set(color, material);
    const mesh = new Mesh(shape, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c = shell) =>
    add(new BoxGeometry(w, h, d), c, x, y, z);
  const post = (x: number, y: number, z: number, r: number, h: number, c = shell, top = r) =>
    add(new CylinderGeometry(top, r, h, 24), c, x, y, z);
  function axle(x: number, y: number, z: number, r: number, w: number, c = metal) {
    post(x, y, z, r, w, c).rotation.z = turn;
  }
  function foot() {
    box(0, -0.65, 0, 3, 0.18, 1.45, base);
    for (const x of [-1.32, 1.32]) for (const z of [-0.55, 0.55]) post(x, -0.53, z, 0.07, 0.08, metal);
  }
  const sides = [-1, 1];
  switch (type) {
    case 'engine':
    case 'generator':
      foot();
      box(0.33, 0, 0, 1.82, 1.1, 0.95);
      for (let n = 0; n < 4; n++) {
        const x = n * 0.44 - 0.33;
        box(x, 0.59, 0, 0.37, 0.28, 1, metal);
        post(x, 0.31, 0.56, 0.08, 0.66, base);
      }
      axle(0.3, 0, 0.6, 0.11, 1.8, accent);
      axle(-0.94, 0, 0, 0.53, 0.72, type === 'generator' ? accent : base);
      axle(-1.36, 0, 0, 0.25, 0.22);
      break;
    case 'winch':
    case 'shaft':
    case 'cylinder':
    case 'piping':
      axle(0, 0, 0, 0.18, 3.2);
      if (type !== 'shaft') axle(-0.4, 0, 0, 0.29, 1.86, shell);
      if (type === 'winch') foot();
      for (const s of sides) {
        const x = s * (type === 'winch' ? 0.95 : 1.45);
        axle(x, 0, 0, type === 'winch' ? 0.84 : 0.38, 0.17, base);
        if (type === 'winch') box(x * 1.25, -0.18, 0, 0.24, 0.88, 0.68, shell);
        if (type === 'shaft') axle(s * 0.72, 0, 0, 0.25, 0.38, shell);
      }
      if (type === 'winch') for (let n = -5; n <= 5; n++) axle(n * 0.15, 0, 0, 0.51, 0.135, accent);
      if (type === 'piping') {
        post(0, 0.54, 0, 0.22, 1.1);
        post(0, 1.05, 0, 0.39, 0.15, base);
      }
      if (type === 'cylinder') axle(0.53, 0, 0, 0.35, 0.16, accent);
      break;
    case 'pump':
      foot();
      axle(-0.54, 0, 0, 0.51, 1.21, shell);
      for (let i = 0; i < 6; i++) axle(i * 0.15 - 0.92, 0, 0, 0.56, 0.06, metal);
      axle(0.27, 0, 0, 0.2, 0.5, accent);
      axle(0.74, 0, 0, 0.62, 0.58, shell);
      axle(1.19, 0, 0, 0.21, 0.58);
      axle(1.47, 0, 0, 0.32, 0.1, base);
      post(0.73, 0.63, 0.26, 0.2, 0.72);
      post(0.73, 0.97, 0.26, 0.33, 0.12, base);
      break;
    case 'valve':
      axle(0, 0, 0, 0.29, 2.45, shell);
      post(0, 0, 0, 0.5, 0.96);
      for (const s of sides) axle(s * 1.15, 0, 0, 0.53, 0.18, base);
      post(0, 0.8, 0, 0.12, 0.75, metal);
      add(new TorusGeometry(0.62, 0.07, 8, 28), red, 0, 1.15, 0).rotation.x = turn;
      for (const a of [0, turn]) box(0, 1.15, 0, 1.25, 0.08, 0.08, red).rotation.y = a;
      break;
    case 'nozzle':
      for (let i = 0; i < 10; i++) {
        const radius = 1.13 + Math.cos(i * 0.35) * 0.1;
        add(new TorusGeometry(radius, 0.1, 8, 32), i === 0 || i === 9 ? base : shell, 0, 0, 0.5 - i * 0.12);
      }
      break;
    case 'rudder':
      post(0.44, 0.38, 0, 0.13, 2.1, metal);
      post(0.44, 0.83, 0, 0.28, 0.17, base);
      box(0, -0.32, 0, 1.66, 1.85, 0.25);
      box(0.6, -0.32, 0, 0.16, 1.92, 0.29, base);
      break;
    case 'propeller':
    case 'ventilation': {
      const fan = type === 'ventilation';
      if (fan) add(new TorusGeometry(1.36, 0.12, 12, 36), base, 0, 0, 0);
      const blades = fan ? 6 : 4;
      for (let i = 0; i < blades; i++) {
        const a = i * 2 * Math.PI / blades;
        const blade = post(0.71 * Math.cos(a), 0.71 * Math.sin(a), 0, 0.12, 1.05, fan ? shell : accent, 0.3);
        blade.rotation.order = 'ZXY';
        blade.rotation.z = a - turn;
        blade.scale.z = 0.25;
        blade.rotation.y = 0.56;
      }
      post(0, 0, 0, 0.34, 0.82, base).rotation.x = turn;
      post(0, 0, 0.43, 0.22, 0.1, metal).rotation.x = turn;
      break;
    }
    case 'anchor':
    case 'hook':
      add(new TorusGeometry(0.23, 0.07, 8, 24), accent, 0, 1.19, 0);
      post(0, 0.1, 0, 0.12, 1.77, base);
      if (type === 'anchor') axle(0, 0.68, 0, 0.09, 1.85);
      for (const s of type === 'anchor' ? sides : [1]) {
        box(s * 0.46, -0.57, 0, 1.12, 0.23, 0.26, base).rotation.z = s * 0.43;
        post(s * 0.91, -0.16, 0, 0.29, 0.6, shell, 0.01).rotation.z = s * 0.31;
      }
      break;
    case 'crane':
      post(-0.94, 0, 0, 0.33, 1.22, base);
      post(-0.94, -0.63, 0, 0.56, 0.17, metal);
      box(0, 1, 0, 2.43, 0.36, 0.42, accent).rotation.z = 0.49;
      box(1.44, 1.57, 0, 1.14, 0.26, 0.31, shell);
      post(1.94, 0.93, 0, 0.035, 1.31, base);
      add(new TorusGeometry(0.13, 0.05, 8, 20, Math.PI * 1.68), base, 1.94, 0.16, 0);
      break;
    case 'radio':
    case 'display': {
      const radio = type === 'radio';
      const height = radio ? 1.07 : 1.97;
      box(0, 0, 0, 2.92, height, 0.79, base);
      box(-0.3, 0, 0.41, 2.08, height - 0.26, 0.12, metal);
      box(-0.3, 0, 0.49, 1.91, height - 0.42, 0.07, shell);
      for (const x of [0.94, 1.21]) {
        post(x, 0.21, 0.47, 0.105, 0.23, x > 1 ? accent : metal).rotation.x = turn;
        for (const y of [-0.06, -0.29]) box(x, y, 0.43, 0.17, 0.13, 0.12, metal);
      }
      if (radio) {
        box(-1.68, 0, 0.33, 0.36, 1.37, 0.38, base);
        box(-1.68, 0.41, 0.45, 0.48, 0.64, 0.33, shell);
        for (const y of [0.28, 0.42, 0.56]) box(-1.68, y, 0.63, 0.33, 0.045, 0.04, base);
      } else {
        post(0, -1.08, 0, 0.17, 0.26, metal);
        box(0, -1.25, 0, 1.61, 0.13, 0.83, base);
      }
      break;
    }
    case 'anemometer':
      post(0, 0, 0, 0.09, 2, base);
      post(0, -0.94, 0, 0.45, 0.12, metal);
      post(0, 0.91, 0, 0.24, 0.41, accent);
      for (let i = 0; i < 3; i++) {
        const a = i * 2 * Math.PI / 3;
        box(0.61 * Math.cos(a), 0.95, 0.61 * Math.sin(a), 1.24, 0.08, 0.08, metal).rotation.y = -a;
        const cup = post(1.23 * Math.cos(a), 0.95, 1.23 * Math.sin(a), 0.07, 0.36, shell, 0.28);
        cup.rotation.order = 'YXZ';
        cup.rotation.y = -a;
        cup.rotation.x = turn;
      }
      break;
    case 'compass':
      post(0, -0.38, 0, 0.43, 0.12, base);
      post(0, 0, 0, 0.15, 0.78, metal);
      box(0, 0.41, 0, 2.36, 0.28, 0.52, shell);
      for (const x of sides) {
        post(x, 0.58, 0, 0.35, 0.27, metal);
        post(x, 0.75, 0, 0.35, 0.14, metal, 0.19);
      }
      break;
    case 'switchboard':
    case 'other':
      box(0, 0, 0, 2.15, 2.2, 0.79, base);
      box(0, 0, 0.42, 2, 2.02, 0.12, metal);
      if (type === 'switchboard') {
        for (const x of [-0.62, 0, 0.62]) {
          box(x, 0.54, 0.5, 0.49, 0.41, 0.08, base);
          for (const y of [-0.1, -0.57]) box(x, y, 0.57, 0.32, 0.21, 0.22, x ? shell : accent);
        }
      } else box(0, 0.15, 0.51, 1.24, 0.27, 0.09, shell);
      break;
    case 'cooler':
      foot();
      for (let i = -7; i <= 7; i++) box(i * 0.15, 0.15, 0, 0.09, 1.44, 1, i % 2 ? shell : metal);
      for (const s of sides) {
        box(s * 1.21, 0.15, 0, 0.19, 1.52, 1.18, base);
        for (const y of [-0.24, 0.55]) axle(s * 1.47, y, 0, 0.14, 0.35, accent);
      }
      break;
    case 'antenna':
      post(0, 0.42, 0, 0.15, 1.7, base);
      post(0, 0, 0, 0.38, 0.37);
      box(0, 1.3, 0, 3.2, 0.25, 0.35, metal);
      box(0, 1.28, 0.18, 2.9, 0.06, 0.02);
      break;
    case 'alarm':
    case 'light':
      post(0, 0, 0, 0.79, 0.42, base);
      post(0, 0.7, 0, 0.61, 1.1, type === 'alarm' ? red : accent, 0.52);
      post(0, 1.29, 0, 0.57, 0.14, metal);
      for (const x of sides) for (const z of sides) post(0.44 * x, 0.72, 0.44 * z, 0.03, 1.2, base);
      break;
    case 'liferaft':
    case 'tank':
    case 'filter':
      if (type === 'liferaft') {
        axle(0, 0, 0, 0.65, 2.6);
        for (const x of sides) axle(x * 0.74, 0, 0, 0.68, 0.15, accent);
        box(0, -0.56, 0, 2.8, 0.2, 1.2, base);
      } else {
        const r = type === 'filter' ? 0.51 : 0.88;
        post(0, 0, 0, r, 1.68);
        for (const s of sides) post(0, s * 0.76, 0, r + 0.08, 0.16, base);
        post(0, 0.9, 0, 0.23, 0.22, accent);
        if (type === 'filter') axle(0, 0.49, 0, 0.13, 1.72);
        else box(0, 0, r, 0.1, 1.2, 0.05, metal);
      }
      break;
    case 'battery':
    case 'bollard':
      foot();
      if (type === 'battery') box(0, 0, 0, 2.58, 1.26, 1.17);
      for (const s of sides) {
        if (type === 'battery') post(s * 0.89, 0.72, 0, 0.15, 0.24, s < 0 ? base : red);
        else {
          post(s * 0.74, 0.05, 0, 0.41, 1.22);
          post(s * 0.74, 0.69, 0, 0.56, 0.18, base);
        }
      }
      break;
    case 'gearbox':
      foot();
      box(0, 0.1, 0, 1.55, 1.33, 1.33);
      for (const s of sides) {
        axle(s * 0.84, 0.32 * s, 0, 0.49, 0.32, base);
        axle(s * 1.18, 0.32 * s, 0, 0.25, 0.43);
        axle(s * 1.38, 0.32 * s, 0, 0.37, 0.13, accent);
      }
      for (const x of [-0.48, 0, 0.48]) box(x, 0.1, 0.68, 0.07, 1.23, 0.09, metal);
      break;
    case 'horn':
      axle(-0.74, 0, 0, 0.27, 1.2, base);
      post(0.55, 0, 0, 0.19, 1.62, accent, 0.85).rotation.z = -turn;
      post(-0.8, -0.5, 0, 0.12, 0.7);
      box(-0.8, -0.86, 0, 0.84, 0.1, 0.75, base);
      break;
    case 'sensor':
      post(0, -0.76, 0, 0.18, 0.72, accent);
      box(0, 0.28, 0, 1.2, 1.44, 0.83);
      box(0, 0.28, 0.43, 0.97, 1.13, 0.09, metal);
      box(0, 0.49, 0.48, 0.52, 0.49, 0.09, base);
      break;
    case 'anode':
      box(0, 0, 0, 3, 0.08, 0.51, base);
      box(0, 0.13, 0, 2.26, 0.49, 0.75, metal);
      for (const s of sides) post(1.33 * s, 0.06, 0, 0.09, 0.09, metal);
      break;
    case 'steering':
      foot();
      post(0, 0, 0, 0.22, 1.4, base);
      box(0, 0.23, 0.36, 0.23, 0.23, 1.2, accent);
      axle(0, 0.2, 0.84, 0.12, 2.6);
      for (const s of sides) axle(s * 1.09, 0.2, 0.84, 0.25, 0.94, shell);
      break;
  }
  return group;
}
