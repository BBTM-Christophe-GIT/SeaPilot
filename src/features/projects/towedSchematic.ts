// The snapshot is part of the saved towing plan. A new interpretation of
// the dimensions should get a new version, so older plans remain reproducible.
export interface TowedShape {
  v: 1;
  length: number;
  breadth: number;
  draft: number | null;
  bow: boolean | null;
  spud: boolean | null;
}

type View = 'plan' | 'profile';
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const flag = (v: unknown) => v === null || typeof v === 'boolean';

export function isTowedShape(value: unknown): value is TowedShape {
  const d = value as TowedShape | null;
  return !!d && d.v === 1 && positive(d.length) && d.length <= 10000
    && positive(d.breadth) && d.breadth <= d.length && (d.draft === null || positive(d.draft))
    && flag(d.bow) && flag(d.spud);
}

export function towedShape(asset: {
  lengthOverallM: number | null; breadthOverallM: number | null; maxDraftM: number | null;
  hasBow: boolean | null; hasSpud: boolean | null;
}): TowedShape | undefined {
  const shape = { v: 1, length: asset.lengthOverallM, breadth: asset.breadthOverallM,
    draft: positive(asset.maxDraftM) ? asset.maxDraftM : null, bow: asset.hasBow, spud: asset.hasSpud };
  return isTowedShape(shape) ? shape : undefined;
}

const ink = '#143550';
const detail = '#627f93';
const sea = '#006f77';
const stations = [186, 882]; // Symbolic only. No count or station is recorded.
const rounded = (n: number) => Number(n.toFixed(4));
const beamOf = (shape: TowedShape) => Math.max(.5, rounded(1200 * (shape.breadth / shape.length)));
const bowReach = (beam: number) => Math.min(222, beam * .53);

function guide(x: number, y: number, radius: number) {
  return `<g transform="translate(${x} ${y}) scale(${radius / 20})" stroke="${sea}" stroke-width="3">
    <rect x="-26" y="-26" width="52" height="52" rx="5" fill="#e2f1f3"/>
    <circle r="20" fill="white"/><circle r="13"/>
    <path d="M-36 0H36M0 -36V36" stroke-dasharray="14 3 2 3" stroke-width="1.8"/>
  </g>`;
}

function deck(shape: TowedShape, h: number) {
  const inset = Math.min(20, h / 10);
  const reach = bowReach(h);
  const start = 1200 - reach;
  const edge = (d: number) => shape.bow
    ? `H${start} Q${start + reach * .44} ${d} ${1200 - d} ${h * .33} V${h * .67} Q${start + reach * .44} ${h - d} ${start} ${h - d}`
    : `H${1200 - d}V${h - d}`;
  const outline = (d: number) => `M${d} ${d}${edge(d)}H${d}Z`;
  const ticks = Array.from({ length: 19 }, (_, i) => (i + 1) * 60)
    .filter(x => !shape.bow || x < start)
    .map(x => `M${x} 2V${inset}M${x} ${h - 2}V${h - inset}`).join('');
  return `<path d="${outline(2)}" fill="#e6eef3" stroke-width="4"/>
    <path d="${outline(inset)}" fill="#fcfdff"/>
    <path d="${ticks}" stroke="${detail}" stroke-width="1.6"/>
    <path d="M0 ${h / 2}H1200" stroke="${sea}" stroke-dasharray="38 8 6 8"/>
    <path d="M600 ${inset}V${h - inset}" stroke="${detail}" stroke-width="1.4" stroke-dasharray="22 6 4 6"/>
    ${shape.bow === null ? '<path stroke="white" stroke-width="4" stroke-dasharray="8 12" d="M1198 4V' + (h - 4) + '"/>' : ''}
    ${shape.spud ? stations.map((x, i) => guide(x, h * (i ? .75 : .25), Math.min(22, h / 10))).join('') : ''}`;
}

function post(x: number, top: number) {
  return `<g transform="translate(${x} 0)" stroke="${sea}" stroke-width="3">
    <path d="M-11 ${top}V6L-2 12L3 3L11 9V${top}" fill="#e2f1f3"/>
    <path d="M-6 15V${top}" stroke-width="1.5"/>
    <path d="M-22 ${top}v-18h44v18Z" fill="#c1dfe3"/>
    <path d="M0 0V${top + 8}" stroke-dasharray="12 3 2 3" stroke-width="1.6"/>
  </g>`;
}

function profileDimensions(shape: TowedShape) {
  // Freeboard and the height of the spuds are graphical conventions only.
  // Never use the draft as a substitute for the depth of the hull.
  const top = shape.spud ? 108 : 2;
  const water = rounded(top + Math.max(34, Math.min(78, beamOf(shape) * .13)));
  const draft = shape.draft === null ? 0 : rounded(1200 * (shape.draft / shape.length));
  const known = draft > 0 && draft <= 1200 - water;
  const h = known ? rounded(water + draft) : water;
  return { top, water, known, h };
}

// Percentages in the original image, before a manual attachment is placed.
// The top of the image may be the tips of the spuds, well above the deck.
export function schematicAnchor(shape: TowedShape, view: View, offset: number) {
  if (view === 'profile') {
    const { top, h } = profileDimensions(shape);
    return { x: 94 + 5 * offset, y: 100 * top / h };
  }
  const beam = beamOf(shape);
  const y = (1 - Math.abs(offset)) * beam / 2;
  const reach = bowReach(beam);
  // Solve the quadratic at the requested ordinate on either shoulder.
  const t = shape.bow && y < .33 * beam && .33 * beam > 2
    ? Math.sqrt(Math.max(0, y - 2) / (.33 * beam - 2)) : 1;
  const x = 1200 - reach + .88 * reach * t * (1 - t) + (reach - 2) * t * t;
  return { x: x / 12, y: 50 + offset * 50 };
}

function profile(shape: TowedShape) {
  const { top, water, known, h } = profileDimensions(shape);
  const rake = Math.min(204, (h - top) * 1.38);
  const stem = shape.bow ? `L${1200 - rake * .7} ${top + (h - top) * .86} Q${1200 - rake * .82} ${h - 2} ${1200 - rake} ${h - 2}` : `V${h - 2}`;
  const hull = `M2 ${top}H1198${stem}H2Z`;
  const ticks = Array.from({ length: 18 }, (_, i) => `M${60 * (i + 1)} ${top}v9`).join('');
  const content = `<defs><clipPath id="hull"><path d="${hull}"/></clipPath></defs>
    <path d="${hull}" fill="#f3f7fa" stroke="none"/>
    <g clip-path="url(#hull)">
      <path d="M0 ${top + 10}H1200${ticks}" stroke="${detail}" stroke-width="1.8"/>
      ${known ? `<path d="M0 ${water}H1200V${h}H0Z" fill="#c1e0e9" stroke="none"/>` : ''}
    </g>
    <path d="${hull}" stroke-width="4"${shape.bow === null || !known ? ' stroke-dasharray="18 6"' : ''}/>
    ${known ? `<path d="M0 ${water}H1200" stroke="${sea}" stroke-width="3" stroke-dasharray="45 7 6 7"/>` : ''}
    ${shape.spud ? stations.map(x => post(x, top)).join('') : ''}`;
  return { h, content, known };
}

// Both projections occupy the full image width. Exterior labels or padding
// would move the attachment points and break the PDF's shared metre scale.
export function schematicSvg(shape: TowedShape, view: View): string {
  if (!isTowedShape(shape)) throw new Error('Dimensions du remorqué invalides.');
  const beam = beamOf(shape);
  const { h, content, known } = view === 'plan' ? { h: beam, content: deck(shape, beam), known: false } : profile(shape);
  const flagLabel = (v: boolean | null) => v === null ? 'inconnu' : v ? 'oui' : 'non';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="${Math.round(2 * h)}" viewBox="0 0 1200 ${h}" preserveAspectRatio="none" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round">
    <title>Schéma automatique · ${view === 'plan' ? 'Vue en plan' : 'Vue de profil'}</title>
    <desc>Longueur ${shape.length} m, largeur ${shape.breadth} m. ${known ? 'Tirant d’eau ' + shape.draft + ' m.' : ''}
    Étrave (${flagLabel(shape.bow)}), spuds (${flagLabel(shape.spud)}). Coque et franc-bord indicatifs. Spuds symboliques.</desc>
    ${content}
  </svg>`;
}

export function schematicUrl(shape: TowedShape, view: View) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(schematicSvg(shape, view));
}

export async function schematicPng(shape: TowedShape, view: View): Promise<Uint8Array<ArrayBuffer>> {
  const image = new Image();
  image.src = schematicUrl(shape, view);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Le dessin automatique est indisponible.');
  context.drawImage(image, 0, 0);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Le schéma du remorqué est illisible.');
  return new Uint8Array(await blob.arrayBuffer());
}
