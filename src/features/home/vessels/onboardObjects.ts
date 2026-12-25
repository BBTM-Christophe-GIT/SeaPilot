import * as T from 'three';
import { fleetCatalogName } from '../../fleet/fleetDisplay';
import { planPoint, type ShipHit, type ShipModel } from '../../workPermits/vesselPlans';
import type { HomeVessel } from './crew/roster';
import { equipmentSection } from './equipment/equipmentModel';
import { hasCabinet, type Layer } from './vesselActivity';

// Symbolic workstations, in the plans' own reference frames (metres from
// stern and centreline). These are not measurements or live crew positions.
type Station = [string, number, number, number?];
type Layout = { bridge: Station; aft: Station; engine: Station; desk: Station; locker: Station; scale: number };
const layouts: Record<string, Layout> = {
  GOURY: { bridge: ['wh',20,0], aft: ['shelter',2,1.3], engine: ['below',8,1.35], desk: ['wh',18.5,1.5], locker: ['main',6.5,2.4], scale: 1 },
  'ILE DE FRANCE': { bridge: ['main',15,0], aft: ['main',3,.5], engine: ['below',9,0], desk: ['main',12.6,1.1], locker: ['main',8,2], scale: .9 },
  LANDEMER: { bridge: ['main',13.5,0,2.35], aft: ['main',3,.7], engine: ['below',6,.8], desk: ['main',11.9,1,2.35], locker: ['main',8,1.7], scale: .84 },
  'LE ROZEL': { bridge: ['bridge',13.7,0], aft: ['main',2.4,.6], engine: ['below',6.8,0], desk: ['bridge',11.7,.5], locker: ['main',8,2.4], scale: .9 },
  SUROIT: { bridge: ['bridge',8.4,-1.8], aft: ['main',2,1.4], engine: ['below',5,0], desk: ['bridge',6.9,-1.3], locker: ['main',10,2], scale: .94 },
  KROKDUR: { bridge: ['main',6,0], aft: ['main',1.8,0], engine: ['main',3,.5], desk: ['main',7.4,1], locker: ['main',9,-1], scale: .75 },
  'HIRONDELLE DE LA MANCHE': { bridge: ['main',7,0], aft: ['main',1.3,.6], engine: ['main',2.8,-.4], desk: ['main',5.5,.7], locker: ['main',3,1.1], scale: .65 },
  'HOLENN EUSA': { bridge: ['main',3.5,0], aft: ['main',1.6,.5], engine: ['main',.8,0], desk: ['main',4.7,.15], locker: ['main',2.1,-.65], scale: .48 },
  'BBTM TENDER 1': { bridge: ['main',2,.36], aft: ['main',1.1,.35], engine: ['main',.6,0], desk: ['main',2.8,0], locker: ['main',1.45,-.5], scale: .33 },
};

export function buildOnboardObjects(model: ShipModel, vessel: HomeVessel, available: Layer[]) {
  const ship = model.buildShip();
  const anchors = new Map<string, ShipHit>();
  const layout: Layout = layouts[fleetCatalogName(vessel.name)] ?? {
    bridge: ['main',7.9,0], aft: ['main',1.8,.4], engine: ['main',4.6,.6],
    desk: ['main',9.7,.4], locker: ['main',3.3,-1], scale: .75,
  };
  const modelNames = new Map<string, string>();
  ship.traverse(node => {
    const part = node.userData.part;
    if (part && equipmentSection(part.name) && !modelNames.has(part.name)) modelNames.set(part.name, part.deck);
  });
  const scale = layout.scale;
  const geometry = new T.BoxGeometry();
  const sphere = new T.SphereGeometry(.5, 10, 8);
  const materials = new Map<number, T.MeshStandardMaterial>();
  function object(id: string, station: Station, y: number, x = 0, z = 0) {
    const [deckKey, sx, sz, height] = station;
    const deck = model.levels.find(d => d.key === deckKey)!;
    const origin = new T.Vector3(sx + x * scale, height ?? deck.draw?.(sx) ?? deck.y, sz + z * scale);
    const name = 'home/' + id;
    anchors.set(id, { key: '3d-' + deckKey, point: planPoint(origin.x, origin.z), height: origin.y + y * scale, name });
    return (color: number, x: number, y: number, z: number, w: number, h: number, d: number, round = false) => {
      if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color: new T.Color(color).convertSRGBToLinear() }));
      const mesh = new T.Mesh(round ? sphere : geometry, materials.get(color));
      mesh.position.set(x, y, z).multiplyScalar(scale).add(origin);
      mesh.scale.set(w * scale, h * scale, d * scale);
      mesh.userData.part = { deck: deckKey, name };
      ship.add(mesh);
    };
  }
  const books = [
    ['pharmacy', 0x008442], ['emergencyExercises', 0xe09019], ['medicalLogbook', 0xb61c42], ['procedures', 0x0957cd],
  ] as const;
  if (books.some(([key]) => available.includes(key))) {
    const table = object('desk', layout.desk, .8);
    table(0x966437,0,.79,0,1.7,.09,.71);
    for (const x of [-.72,.72]) for (const z of [-.27,.27]) table(0x364257,x,.38,z,.065,.75,.065);
    books.forEach(([key, color], i) => {
      if (!available.includes(key)) return;
      const book = object(key,layout.desk,.97,(i - 1.5) * .4);
      const h = key === 'procedures' ? .14 : .075;
      book(0xfaf7e7,0,.85+h/2,0,.29,h,.42);
      book(color,0,.85+h,0,.33,.03,.45);
      book(color,-.15,.85+h/2,0,.04,h+.02,.45);
      book(0xffffff,.02,.87+h,-.08,.18,.012,.07);
    });
  }
  function cabinet(id: Layer, station: Station, x: number, color: number) {
    if (!available.includes(id)) return;
    const box = object(id, station, .92, x);
    box(0x364959,0,.72,0,.78,1.44,.43);
    box(color,0,.72,.23,.7,1.35,.04);
    box(0x222833,.24,.68,.27,.04,.22,.07);
    for (const dx of [-.12,0,.12]) box(0x354351,dx,1.19,.26,.06,.17,.03);
  }
  if (hasCabinet(vessel.name)) cabinet('certificates',layout.desk,-1.36,0xbbd8e6);
  cabinet('chemicals',layout.locker,0,0xffbb29);
  const counts = { bridge: 0, aft: 0, engine: 0 };
  for (const person of vessel.crew) {
    const index = counts[person.station]++;
    const draw = object('person-' + person.personId,layout[person.station],1.78, (index % 3) * .94, -Math.floor(index / 3) * .74);
    const dark = 0x1b3555;
    for (const side of [-1,1]) {
      draw(dark,side*.11,.4,0,.18,.78,.2);
      draw(dark,side*.29,1,0,.12,.58,.17);
      draw(0x18202d,side*.11,.07,.045,.2,.14,.31);
    }
    draw(0xf06710,0,1.04,0,.46,.66,.29);
    draw(0xf8f2bf,0,1,0,.48,.08,.31);
    draw(0xb68058,0,1.53,0,.35,.4,.35,true);
    draw(person.station === 'bridge' ? 0xf7f7f7 : 0xfbc326,0,1.7,0,.44,.27,.44,true);
    draw(dark,0,1.64,.13,.43,.045,.33);
  }
  return { ship, anchors, modelNames };
}
