import * as T from 'three';
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { crewFunctionRank } from '../../../planning/planningCrewPreferences';
import type { HomeCrewMember } from './roster';

const navy = 0x152e50, white = 0xf6f9ff, gold = 0xffc539, orange = 0xff711c, blue = 0x166cc9;
const uniforms = {
  captain: { jacket: navy, sleeves: navy, hat: white },
  second: { jacket: navy, sleeves: navy, hat: navy },
  engineer: { jacket: blue, sleeves: blue, hat: 0xe4392c },
  mechanic: { jacket: blue, sleeves: navy, hat: white },
  boatswain: { jacket: 0xc3de35, sleeves: navy, hat: white },
  sailor: { jacket: orange, sleeves: navy, hat: gold },
};
type Duty = keyof typeof uniforms;

function dutyOf(member: HomeCrewMember): Duty {
  const rank = crewFunctionRank(member.functionLabel);
  if (member.station === 'bridge') return 'captain';
  if (member.station === 'engine') return rank === 4 ? 'mechanic' : 'engineer';
  if (rank === 2) return 'second';
  return rank === 3 ? 'boatswain' : 'sailor';
}

const figureHeight = 1.8;
function uniformGeometry(duty: Duty) {
  const { jacket, sleeves, hat } = uniforms[duty];
  const officer = duty === 'captain' || duty === 'second';
  const engine = duty === 'engineer' || duty === 'mechanic';
  const skin = 0xd49a70, boots = 0x18202d;
  const parts: T.BufferGeometry[] = [];
  function part(geometry: T.BufferGeometry, color: number, x: number, y: number, z: number) {
    const tint = new T.Color(color).convertSRGBToLinear();
    const colors = new T.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    geometry.setAttribute('color', colors);
    parts.push(geometry.translate(x, y, z));
  }
  function box(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    part(new T.BoxGeometry(w, h, d), color, x, y, z);
  }
  function oval(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    part(new T.SphereGeometry(.5, 10, 7).scale(w, h, d), color, x, y, z);
  }
  function band(color: number, y: number, h: number, width: number, depth: number) {
    part(new T.CylinderGeometry(.5, .5, h, 12).scale(width, 1, depth), color, 0, y, 0);
  }
  for (const side of [-1, 1]) {
    const x = side * .117;
    box(boots, x, .065, .045, .18, .13, .3);
    part(new T.CylinderGeometry(.114, .087, .75, 8), engine ? blue : navy, x, .47, 0);
    if (!officer) part(new T.CylinderGeometry(.1, .1, .06, 8), white, x, .25, 0);
    part(new T.CylinderGeometry(.098, .073, .49, 8).rotateZ(side * .12), sleeves, side * .29, 1.06, .01);
    oval(sleeves, side * .26, 1.28, 0, .2, .2, .2);
    oval(skin, side * .315, .79, .035, .14, .19, .145);
    if (officer) {
      box(navy, side * .206, 1.37, 0, .15, .043, .15);
      box(gold, side * .23, 1.394, 0, .05, .014, .145);
      if (duty === 'captain') {
        part(new T.BoxGeometry(.074, .252, .025).rotateZ(-side * .46).rotateX(.072), white, side * .075, 1.248, .177);
        for (let i = 0; i < 4; i++) {
          part(new T.CylinderGeometry(.087, .087, .023, 8).rotateZ(side * .12), gold,
            side * (.315 - i * .005), .858 + i * .04, .01);
        }
      } else box(gold, side * .314, .87, .01, .16, .052, .155);
    } else {
      part(new T.BoxGeometry(.055, .286, .03).rotateY(side * .32).rotateX(.072), white, side * .117, 1.18, .16);
    }
    oval(boots, side * .055, 1.573, .148, .031, .045, .031);
    if (engine) oval(boots, side * .164, 1.56, 0, .108, .185, .156);
  }
  part(new T.CylinderGeometry(.29, .226, .585, 12).scale(1, 1, .64), jacket, 0, 1.07, 0);
  band(officer ? boots : white, officer ? .84 : 1, .075, .52, .345);
  if (officer) part(new T.BoxGeometry(.075, .295, .035).rotateX(.07), duty === 'captain' ? navy : gold, 0, 1.233, .182);
  band(navy, 1.37, .1, .327, .281);
  oval(skin, 0, 1.54, 0, .32, .363, .322);
  oval(skin, 0, 1.534, .151, .064, .071, .07);
  if (officer) {
    band(navy, 1.665, .08, .356, .36);
    band(gold, 1.695, .03, .366, .369);
    band(hat, 1.755, .09, .426, .41);
    oval(navy, 0, 1.654, .168, .355, .043, .244);
    box(gold, 0, 1.75, .209, .072, .065, .019);
  } else {
    oval(hat, 0, 1.655, 0, .4, .29, .4);
    band(hat, 1.645, .048, .45, .459);
    box(hat, 0, 1.77, 0, .092, .06, .242);
  }
  // One pickable mesh per person. All members of a duty share its geometry.
  return BufferGeometryUtils.mergeBufferGeometries(parts);
}

export function crewFigures() {
  const uniformsByDuty = new Map<Duty, T.BufferGeometry>();
  const material = new T.MeshStandardMaterial({ vertexColors: true });
  return (member: HomeCrewMember, origin: T.Vector3, cut: number, size: number, index: number) => {
    const duty = dutyOf(member);
    if (!uniformsByDuty.has(duty)) uniformsByDuty.set(duty, uniformGeometry(duty));
    const figure = new T.Mesh(uniformsByDuty.get(duty), material);
    // Keep the entire silhouette, including headgear, inside the deck cut.
    const height = Math.min(figureHeight * size, cut - origin.y - .04);
    figure.scale.setScalar(height / figureHeight);
    figure.position.copy(origin);
    figure.rotation.y = member.station === 'engine' ? -.75 : index % 2 ? -.42 : .42;
    return { figure, height: origin.y + height + .02 };
  };
}
