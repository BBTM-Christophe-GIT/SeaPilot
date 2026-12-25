import * as THREE from 'three';
import { vesselTankName, type VesselTank } from './vesselTanks';

const colours = {
  fuel: [0x8b5a2b, '#653c1d'], water: [0x2f7fb8, '#075786'], waste: [0x697684, '#434c59'],
  oil: [0xb47c24, '#754710'], ballast: [0x36867e, '#105c59'], other: [0x78838c, '#434c59'],
} as const;

function tankPlate(text: string, background: string) {
  const width = Math.min(1.16, Math.max(.55, text.length * .17 + .14));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * 320);
  canvas.height = 116;
  const ctx = typeof CanvasRenderingContext2D === 'undefined' ? null : canvas.getContext('2d');
  if (!ctx) return new THREE.Mesh(new THREE.PlaneGeometry(width, .36), new THREE.MeshBasicMaterial({ color: background }));
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 76px Arial, sans-serif';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 22);
  const map = new THREE.CanvasTexture(canvas);
  map.encoding = THREE.sRGBEncoding;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(width, .36), new THREE.MeshBasicMaterial({ map }));
  return plate;
}

export function addVesselTanks(ship: THREE.Group, tanks: readonly VesselTank[]) {
  for (const tank of tanks) {
    if (!tank.at) continue;
    const [x, y, z] = tank.at;
    const [color, background] = colours[tank.fluid];
    const part = { name: vesselTankName(tank), cat: 'Capacités', deck: tank.deck, labelAnchor: { x, y, z } };
    if (tank.box) {
      const [cx, base, cz, length, height, width] = tank.box;
      const body = new THREE.Mesh(new THREE.BoxGeometry(length, height, width),
        new THREE.MeshLambertMaterial({ color, transparent: true, opacity: .84 }));
      body.position.set(cx, base + height / 2, cz);
      body.userData.part = part;
      body.name = part.name;
      ship.add(body);
    }
    const label = tankPlate(tank.plate ?? tank.code, background);
    label.rotation.x = -Math.PI / 2;
    label.position.set(x, y, z);
    label.name = part.name;
    // Un repère de projection ne doit pas intercepter le placement LSA ou les permis.
    label.userData.part = part;
    label.userData.tankOverlay = tank.deck;
    label.visible = false;
    ship.add(label);
  }
}
