import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { lsaModels, type LsaModel } from './lsaModels';

type XYZ = [number, number, number];
const dark = 0x202c38, orange = 0xff6509, red = 0xcb1b21, yellow = 0xffcc14, white = 0xf3f6f7;
const silver = 0xa2b4be, blue = 0x11608a, green = 0x048363, navy = 0x123251, brass = 0xd19235;
const sides = [-1, 1];
const half = Math.PI / 2;

// One draw call per item, including all fittings. Geometry uses metres, Y up,
// and the centre of the base as the origin. No external textures or product logos.
export function buildLsaModel(kind: LsaModel) {
  const xyz: number[] = [], normals: number[] = [], colors: number[] = [];
  function add(shape: T.BufferGeometry, color: number, x: number, y: number, z: number) {
    const rgb = new T.Color(color).convertSRGBToLinear();
    const p = shape.getAttribute('position'), n = shape.getAttribute('normal');
    for (let i = 0; i < (shape.index?.count ?? p.count); i++) {
      const j = shape.index?.getX(i) ?? i;
      xyz.push(x + p.getX(j), y + p.getY(j), z + p.getZ(j));
      normals.push(n.getX(j), n.getY(j), n.getZ(j));
      colors.push(rgb.r, rgb.g, rgb.b);
    }
    shape.dispose();
  }
  function box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0, tilt = 0) {
    const g = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d);
    add(g.rotateZ(tilt), color, x, y, z);
  }
  function can(color: number, x: number, y: number, z: number, radius: number, h: number, top = radius, tilt = 0) {
    add(new T.CylinderGeometry(top, radius, h, 22).rotateZ(tilt), color, x, y, z);
  }
  function ball(color: number, x: number, y: number, z: number, a: number, b: number, c: number) {
    add(new T.SphereGeometry(1, 18, 12).scale(a, b, c), color, x, y, z);
  }
  function ring(color: number, x: number, y: number, z: number, r: number, tube: number, start = 0, angle = 2 * Math.PI) {
    add(new T.TorusGeometry(r, tube, 10, 40, angle).rotateZ(start), color, x, y, z);
  }
  function hose(color: number, r: number, ...points: XYZ[]) {
    const line = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    add(new T.TubeGeometry(line, points.length * 5, r, 7, false), color, 0, 0, 0);
  }
  function strap(x: number, y: number, z: number, w: number, h: number) {
    box(dark, x, y, z, w, h, .012, .004);
    box(silver, x, y, z + .009, h * 1.6, h * 1.21, .012, .004);
    box(dark, x, y, z + .016, h, h * .7, .009);
  }
  function cylinderLabel(x: number, y: number, r: number, band: number) {
    can(white, x, y, 0, r * 1.012, r * 1.88);
    can(band, x, y + r * .74, 0, r * 1.022, r * .43);
    for (const i of [0, 1, 2, 3]) box(navy, x, y + r * (.19 - i * .23), r * 1.013, r * (i === 3 ? .44 : .78), r * .08, .002);
  }
  function extinguisher() {
    const gas = kind === 'co2' || kind === 'co2Small', big = kind === 'largePowder' || kind === 'largeFoam';
    const r = kind === 'co2Small' ? .054 : gas ? .072 : big ? .095 : .08;
    const h = kind === 'co2Small' ? .38 : gas ? .595 : big ? .52 : .405;
    can(red, 0, h/2, 0, r, h);
    ball(red, 0, h, 0, r, .052, r);
    can(dark, 0, .016, 0, r + .004, .032);
    can(silver, 0, h+.058, 0, .024, .04);
    box(dark, .042, h+.083, 0, .155, .018, .035, .006, -.09);
    box(red, .04, h+.11, 0, .135, .014, .03, .005, .14);
    ring(brass, .006, h+.084, .027, .016, .003);
    cylinderLabel(0, h*.61, r, gas ? dark : /foam/i.test(kind) ? brass : kind === 'portable' ? red : blue);
    hose(dark, .009, [-.018,h+.074,0],[-r-.021,h+.052,0],[-r-.04,h-.046,0],[-r-.036,h-.138,0]);
    can(dark, -r-.036, h-.21, 0, gas ? .042 : .013, .164, .012);
    if (!gas) {
      ball(dark, -.026, h+.059, .028, .023,.023,.013);
      ball(white,-.026, h+.059, .038,.019,.019,.005);
      box(green, -.021,h+.065,.043,.004,.015,.003,0,-.55);
    }
  }
  function jacket() {
    const inflatable = kind.startsWith('vest');
    const cloth = kind === 'vest275' ? navy : inflatable ? red : orange;
    const w = kind === 'vest' ? .079 : inflatable ? .106 : .159;
    const h = inflatable ? .46 : .39;
    box(dark, 0,.13,-.073,.395,.045,.02,.005);
    for (const s of sides) {
      box(dark, s*.12,.24,-.064,.04,.45,.024,.009,s*.18);
      box(cloth,s*(inflatable ? .128:.089),h*.55,.014,w,h,.12,.046,s*(inflatable ? .165:.065));
      box(silver,s*(inflatable ? .115:.085),h*.823,.077,w*.65,.07,.009,.004,s*.1);
      box(dark,s*(inflatable ? .14:.093),h*.22,.078,w*.66,.026,.008);
      if (inflatable) box(white,s*.135,.28,.078,.045,.012,.008);
    }
    ring(cloth,0,h*.95,0,.108,inflatable ? .05:.07,0,Math.PI);
    strap(0,.15,.087,.38,.04);
    if (kind === 'litJacket') {
      box(yellow,.103,.25,.085,.047,.061,.022,.006);
      ball(white,.103,.285,.085,.017,.016,.014);
    }
    if (inflatable) {
      hose(dark,.003,[.16,.06,.02],[.176,.025,.02],[.173,0,.018]);
      ball(yellow,.173,.006,.02,.013,.022,.014);
      const n = kind === 'vest' ? 1 : kind === 'vest250' ? 2 : kind === 'vest275' ? 3 : 4;
      for(let j=0;j<n;j++) box(yellow,-.141+j*.014,.215,.08,.008,.024,.008);
    }
  }
  function suit(fire: boolean) {
    const c=fire?navy:orange;
    box(c,0,1.08,0,.46,.60,.25,.096);
    ball(c,0,1.485,0,.16,.202,.15);
    ball(dark,0,1.49,.072,.126,.142,.113);
    if(fire) {
      ball(yellow,0,1.624,0,.192,.126,.184);
      can(yellow,0,1.59,0,.218,.019);
      box(silver,0,1.473,.169,.247,.118,.043,.019);
    }
    for(const s of sides) {
      box(c,s*.14,.51,0,.195,.84,.231,.076,s*.072);
      box(dark,s*.17,.099,.042,.212,.176,.33,.041);
      box(c,s*.326,1.031,0,.165,.68,.197,.067,s*.31);
      ball(dark,s*.445,.669,0,.084,.144,.101);
      box(yellow,s*.4,.81,0,.167,.046,.2,.018,s*.31);
      box(silver,s*.152,.33,0,.202,.063,.237,.024,s*.07);
      box(silver,s*.132,1.264,.122,.115,.076,.014,.006);
    }
    box(dark,0,1.09,.126,.021,.52,.011);
    strap(0,.939,.126,.462,.056);
    if(fire)box(yellow,0,1.032,.128,.455,.035,.01);
  }
  function disc(color: number, x: number, y: number, z: number, radius: number, thickness: number) {
    add(new T.CylinderGeometry(radius, radius, thickness, 36).rotateX(half), color, x, y, z);
  }
  function beaconRelease() {
    // Ocean Signal HR1E (701S-00608), front towards +Z. The curved wing
    // retains the beacon, separate from the spring and the locking pin.
    const polymer = 0x202126, rim = 0x101217, metal = 0xb8afa0;
    const wing = new T.Shape();
    wing.moveTo(.002, -.031);
    wing.lineTo(-.044, -.031);
    wing.bezierCurveTo(-.059,-.031,-.084,-.037,-.092,-.036);
    wing.bezierCurveTo(-.094,-.033,-.086,-.013,-.081,-.010);
    wing.bezierCurveTo(-.067,-.007,-.065,.003,-.065,.017);
    wing.quadraticCurveTo(-.066,.026,-.058,.026);
    wing.lineTo(.001,.026);
    wing.closePath();
    const shell = new T.ExtrudeGeometry(wing, {depth:.0026, bevelSize:.0007,bevelThickness:.0008,bevelSegments:2});
    const verts = shell.getAttribute('position');
    for (let i=0;i<verts.count;i++) {
      const arc = Math.max(0,1-Math.pow((verts.getX(i)+.065)/.036,2));
      verts.setZ(i, verts.getZ(i) - .018 * arc);
    }
    shell.computeVertexNormals();
    add(shell, polymer, 0, 0, 0);
    disc(polymer,0,0,-.004,.036,.027);
    disc(rim,0,0,-.007,.038,.004);
    disc(polymer,.002,0,.012,.032,.01);
    ring(rim,.002,0,.017,.031,.0016);
    disc(0x304461,.002,0,.017,.026,.001);
    box(0x304461,-.011,-.011,.017,.026,.023,.0012,.003);
    // Graphic label areas, without a fabricated expiry date.
    box(white,.002,.010,.018,.034,.005,.00055,.0002);
    box(white,.004,.002,.018,.021,.008,.00055,.0003);
    for(const y of [-.006,-.009,-.012]) box(0xb7c5d5,.003,y,.018,.019,.00065,.0004);
    for(let i=0;i<6;i++) {
      const a=i*Math.PI/3, x=.036*Math.sin(a), y=.036*Math.cos(a);
      disc(rim,x,y,.0005,.004,.008);
      disc(metal,x,y,.005,.002,.001);
      box(dark,x,y,.0056,.0026,.00055,.0003);
    }
    for (const s of sides) {
      box(polymer,.002,s*.028,.019,.012,.012,.004,.001);
      disc(metal,.002,s*.028,.021,.0029,.0015);
      for (const a of [0,half]) box(dark,.002,s*.028,.022,.0038,.00065,.0004,0,a);
      box(rim,-.034,s*.019,.004,.02,.0015,.008);
    }
    for (const y of [-.027,-.03,-.033,-.036]) can(rim,.022,y,-.008,.005,.0026);
    // Wire spring seated behind the asymmetric plastic cradle.
    const coils = Array.from({length:67}, (_,i):XYZ => {
      const a=i*2*Math.PI/12;
      return [-.042+.012*Math.sin(a),-.029+i*.00042,-.017+.012*Math.cos(a)];
    });
    hose(metal,.0014,...coils);
    hose(metal,.0013,coils[0],[-.045,-.038,-.012],[-.068,-.038,-.013],[-.077,-.036,-.018],[-.078,-.026,-.027]);
    hose(metal,.0013,coils[66],[-.05,.011,-.021],[-.06,.02,-.029],[-.075,.019,-.027],[-.075,.012,-.025]);
    can(metal,.004,0,-.026,.0018,.083);
    ring(metal,.004,.043,-.026,.005,.0015);
  }
  function fireCabinet() {
    // Open front, in metres. The rolled hose, branch pipe and hook spanner
    // remain one selectable assembly, including when moved from the plan.
    const enamel = 0xb6181b, inner = 0x7d1a19, canvas = 0xedd9b3;
    box(inner, 0, .29, -.09, .48, .58, .02, .006);
    for (const s of sides) {
      box(enamel, s*.231, .29, 0, .018, .58, .2, .005);
      box(red, 0, .29+s*.281, 0, .46, .018, .2, .004);
      box(red, s*.226, .29, .094, .027, .563, .012, .003);
      can(silver,-.226,.29+s*.174,.092,.008,.051);
    }
    box(enamel, 0, .178, -.004, .448, .014, .184, .003);
    disc(canvas, -.023, .368, -.014, .179, .112);
    for (let i=0; i<10; i++) ring(0xb49b77,-.023,.368,.042,.037+.015*i,.0018);
    disc(dark, -.023, .368, .043, .033, .007);
    ring(silver, -.023, .368, .048, .032, .005);
    for (const s of sides) {
      box(brass,.035+s*.027,.354,.056,.008,.054,.013,.002);
      box(silver,.047+s*.09,.109,-.025,.028,.096,.082,.005);
    }
    box(canvas,.086,.36,.052,.154,.047,.016,.004);
    // Coupling, lugs and nozzle on the lower shelf.
    for (const x of [.159,.173,.18]) can(brass,x,.36,.052,.035,.01,.035,half);
    box(brass,.166,.36,.052,.014,.082,.014,.002);
    can(dark,-.023,.095,.028,.03,.212,.03,half);
    for(const x of [-.106,-.088,-.07,-.052,-.034,-.016,.002,.02]) can(0x38414a,x,.095,.028,.032,.006,.032,half);
    can(brass,-.153,.095,.028,.043,.052,.043,half);
    can(silver,-.166,.095,.028,.047,.009,.047,half);
    can(brass,.094,.095,.028,.034,.059,.034,half);
    can(silver,.146,.095,.028,.017,.065,.033,half);
    can(dark,.18,.095,.028,.019,.016,.019,half);
    // The spanner has an open hook with a return lug, not a closed ring.
    box(silver,.19,.345,.015,.019,.236,.014,.006,-.03);
    ring(silver,.169,.47,.015,.031,.009,-.52,3.35);
    box(silver,.146,.476,.015,.019,.012,.014,.002);
    ring(silver,.186,.227,.015,.011,.005);
    for(const y of [.284,.415]) box(dark,.189,y,-.027,.031,.012,.116,.002);
  }
  switch (kind) {
    case 'fireCabinet': fireCabinet(); break;
    case 'co2': case 'co2Small': case 'powder': case 'largePowder': case 'foam': case 'largeFoam': case 'portable':
      extinguisher(); break;
    case 'fixed':
      for(const s of sides){
        const x=s*.147;
        can(red,x,.56,0,.127,1.12); ball(red,x,1.12,0,.127,.106,.127);
        cylinderLabel(x,.862,.127,dark); can(brass,x,1.254,0,.032,.106);
        hose(silver,.014,[x,1.263,0],[x,1.355,0],[0,1.355,0]);
        for(const y of [.15,.52])can(dark,x,y,0,.133,.046);
      }
      box(silver,0,.044,0,.604,.088,.32);
      break;
    case 'breathing':
      box(dark,0,.306,-.084,.294,.558,.068,.035);
      can(yellow,0,.37,0,.097,.482);ball(yellow,0,.61,0,.097,.061,.097);
      can(brass,0,.094,0,.044,.08);strap(0,.416,.105,.29,.066);
      for(const s of sides) hose(dark,.021,[.1*s,.53,-.093],[.159*s,.546,-.236],[.182*s,.215,-.225],[.124*s,.109,-.073]);
      hose(dark,.01,[0,.09,0],[.197,.141,.04],[.188,.532,.084],[.211,.305,.141]);
      ball(dark,.224,.252,.165,.105,.133,.071);ball(silver,.224,.282,.192,.092,.078,.06);ball(dark,.224,.208,.227,.043,.043,.043);
      break;
    case 'fireSuit': case 'suit': suit(kind==='fireSuit'); break;
    case 'vest': case 'vest250': case 'vest275': case 'vest300': case 'jacket': case 'litJacket': jacket(); break;
    case 'epirb': case 'sart': {
      const b=kind==='epirb',r=b ? .051:.036,h=b ? .186:.273;
      can(b?yellow:orange,0,h/2,0,r,h);
      cylinderLabel(0,h*.56,r,navy);
      can(navy,0,.02,0,r+.002,.04);
      can(dark,0,h+.016,0,r+.003,.034);
      can(b?orange:yellow,0,h+.059,0,r,.059,r*.89);
      ball(white,0,h+.088,0,.017,.017,.017);
      if(b) {
        can(dark,-.029,h+.19,0,.005,.264,.0025);
        box(red,.02,h+.06,.043,.031,.028,.023,.006);
        hose(dark,.004,[r,0,0],[r+.04,.047,0],[r+.025,.151,0],[r,.17,0]);
      } else {
        can(navy,0,-.039,0,.028,.08);can(dark,0,-.084,0,.035,.015);
      }
      break;
    }
    case 'battery':
      box(dark,0,.048,0,.058,.096,.028,.006);
      box(yellow,0,.044,.014,.045,.062,.002);
      for(let j=0;j<4;j++)box(brass,-.017+j*.011,.095,0,.006,.004,.013);
      for(let j=0;j<4;j++)box(navy,0,.057-.009*j,.015,.032,.003,.001);
      box(dark,0,.052,-.021,.022,.07,.014,.006);
      break;
    case 'epirbRelease': beaconRelease(); break;
    case 'release':
      can(yellow,0,.018,0,.047,.036);
      can(dark,0,.039,0,.045,.009);
      can(white,0,.045,0,.037,.006);
      hose(white,.008,[0,.016,.049],[.01,.04,.119],[-.016,.098,.079],[0,.016,-.05]);
      ring(red,0,.016,-.066,.022,.008);
      break;
    case 'raft':
      box(white,0,.312,0,1.03,.582,.594,.204);
      box(silver,0,.305,0,1.044,.034,.616,.017);
      for(const s of sides){
        box(navy,.31*s,.312,0,.05,.594,.607,.022);
        box(dark,.31*s,.022,0,.106,.044,.65);
      }
      box(orange,0,.422,.298,.283,.094,.012);
      box(green,0,.19,.298,.136,.092,.012);
      break;
    case 'buoy':
      ring(orange,0,.365,0,.292,.077);
      for(let j=0;j<4;j++){
        const a=j*half;ring(white,0,.365,0,.292,.079,a-.13,.26);
        hose(silver,.008,...[0,.25,.5,.75,1].map(t=>{
          const angle=a+half*t,r=.365+.041*Math.sin(Math.PI*t);
          return [r*Math.cos(angle),.365+r*Math.sin(angle),0] as XYZ;
        }));
      }
      break;
    case 'light':
      can(orange,0,.112,0,.037,.224,.051); can(dark,0,.229,0,.053,.024);
      ball(white,0,.249,0,.047,.068,.047);ring(orange,0,-.008,0,.018,.006);
      for(const s of sides) hose(orange,.004,[s*.05,.223,0],[s*.036,.306,0],[0,.318,0]);
      break;
    case 'flash': case 'strobe': {
      const slim=kind==='flash';
      box(slim?orange:yellow,0,.024,0,slim ? .036:.058,.048,.024,.009);
      box(dark,0,.024,-.016,.022,.059,.009,.003);
      ball(white,0,.049,0,.014,slim ? .021:.012,.012);
      box(red,0,.023,.013,.016,.013,.005,.002);
      break;
    }
    case 'escape': case 'thermal': case 'blanket': {
      const bag=kind==='escape',foil=kind==='blanket',w=bag ? .317:foil ? .142:.244,h=bag ? .205:foil ? .111:.19,d=bag ? .147:foil ? .022:.08;
      box(bag?orange:foil?brass:silver,0,h/2,0,w,h,d,d*.18);
      box(white,0,h*.54,d*.503,w*.53,h*.49,.003);
      for(let j=0;j<4;j++)box(j?navy:green,0,h*(.689-.1*j),d*.51+.002,w*(j ? .31:.46),h*(j ? .04:.108),.002);
      if (bag){
        for(const s of sides)box(dark,s*.112,h/2,0,.03,h+.004,d+.004,.01);
        hose(dark,.013,[-.11,h,0],[-.054,h+.07,0],[.054,h+.07,0],[.11,h,0]);
      } else for(const s of sides)box(dark,s*w*.42,h*.51,d*.51,.005,h*.82,.002);
      break;
    }
    case 'rocket': case 'flare': case 'smoke': case 'lineRocket': {
      const smoke=kind==='smoke',r=smoke ? .047:kind==='flare' ? .014:.022;
      const h=smoke ? .152:kind==='rocket' ? .292:kind==='lineRocket' ? .226:.189;
      can(white,0,h/2,0,r,h);
      const band=smoke?orange:kind==='lineRocket'?blue:red;
      can(band,0,h*.932,0,r*1.04,h*.16);
      can(dark,0,.01,0,r*1.04,.022);
      if(!smoke)can(kind==='flare'?red:orange,0,h*.22,0,r*1.02,h*.31);
      cylinderLabel(0,h*.593,r*.987,band);
      if(smoke) ring(dark,0,h+.01,0,.017,.003);
      if(kind==='lineRocket')can(silver,0,h+.019,0,r,.037,.009);
      break;
    }
    case 'thrower':
      can(orange,0,.145,0,.121,.29);
      can(white,0,.251,0,.123,.051);
      can(dark,0,.292,0,.122,.027);
      can(red,0,.313,0,.046,.034);
      box(white,0,.139,.118,.105,.112,.012);
      hose(dark,.018,[-.116,.031,0],[-.18,.079,0],[-.18,.218,0],[-.117,.266,0]);
      break;
    case 'book':
      box(white,0,.143,0,.198,.28,.024);
      for(const s of sides)box(blue,0,.143,s*.014,.21,.286,.004);
      box(navy,-.098,.143,0,.019,.287,.033,.003);
      box(yellow,0,.219,.017,.166,.041,.002);
      ring(white,0,.119,.017,.045,.002);
      for(const s of sides)box(white,0,.119,.019,.008,.12,.002,0,.785*s);
      break;
    case 'unknown':
      box(silver,0,.09,0,.18,.18,.18,.016);
      box(yellow,0,.09,.092,.11,.11,.01,0,.785); break;
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  shape.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  shape.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  shape.computeBoundingBox();
  const bounds = shape.boundingBox!;
  shape.translate(-(bounds.max.x+bounds.min.x)/2,-bounds.min.y,-(bounds.max.z+bounds.min.z)/2);
  const model = new T.Mesh(shape,new T.MeshStandardMaterial({vertexColors:true,metalness:.09,roughness:.65}));
  model.name=lsaModels[kind];
  return model;
}
