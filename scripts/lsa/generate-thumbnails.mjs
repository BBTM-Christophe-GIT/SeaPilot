// Run from the repository root with pnpm exec node scripts/lsa/generate-thumbnails.mjs
// Requires Playwright Chromium (pnpm exec playwright install chromium).
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, URL } from 'node:url';
import { chromium } from '@playwright/test';
import { build } from 'vite';

const root = new URL('../../', import.meta.url);
const target = new URL('src/features/lsa/lsa-thumbnails.webp', root);

// Bundle only the model constructors and Three.js. No dev server, app or data access.
const entry = 'lsa-thumbnail-catalog.virtual.js';
const [bundle] = await build({
  root: fileURLToPath(root),
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  plugins: [{
    name: 'lsa-thumbnail-catalog',
    resolveId: id => id.endsWith(entry) ? '\0' + entry : null,
    load: id => id === '\0' + entry ? `
      export * as T from 'three';
      export { buildLsaModel } from '/src/features/lsa/buildLsaModel.ts';
      export { modelKeys } from '/src/features/lsa/lsaModels.ts';
    ` : null,
  }],
  build: { write: false, lib: { entry, name: 'LsaCatalog', formats: ['iife'] } },
});

function renderSheet() {
  const { T, buildLsaModel, modelKeys } = globalThis.LsaCatalog;
  const keys = [...modelKeys, 'unknown'];
  const columns = 8, rows = 5, size = 144, padding = 5;
  if (keys.length > columns * rows) throw new Error('Increase sprite rows and update the gallery CSS.');

  const sheet = globalThis.document.createElement('canvas');
  sheet.width = columns * size;
  sheet.height = rows * size;
  const ctx = sheet.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(size * 4, size * 4);
  renderer.outputEncoding = T.sRGBEncoding;
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 4;
  const scene = new T.Scene();
  const key = new T.DirectionalLight(0xfff2df, 0.77);
  key.position.set(-3, 5, 4);
  const rim = new T.DirectionalLight(0xaccfff, 0.45);
  rim.position.set(4, 3, -3);
  scene.add(key, rim, new T.HemisphereLight(0xfffaff, 0xb9cbe8, 0.4));

  // Azimuth, elevation and clockwise tilt in degrees, relative to each +Z front.
  // Show the release from the side to separate its rope from the red ring.
  const angles = {
    breathing: [-21, 14, 0], release: [72, 28, 0], epirbRelease: [-23, 16, 0],
    raft: [29, 19, 0], fireCabinet: [12, 9, 0], buoy: [24, 13, 0],
    battery: [26, 22, 0], book: [24, 16, 0], unknown: [29, 21, 0],
    rocket: [16, 19, 29], flare: [16, 19, 29], lineRocket: [16, 19, 29],
  };

  for (const [index, kind] of keys.entries()) {
    const mesh = buildLsaModel(kind);
    // Keep white housings distinct against the light gallery background.
    key.intensity = ['raft', 'flash', 'strobe', 'light', 'release'].includes(kind) ? 0.55 : 0.77;
    const [azimuth, elevation, tilt] = (angles[kind] ?? [19, 13, 0]).map(T.MathUtils.degToRad);
    // Rotate before fitting so the projected bounds include every fitting and antenna.
    const geometry = mesh.geometry;
    geometry.rotateY(-azimuth).rotateX(elevation).rotateZ(-tilt).center();
    const extent = geometry.boundingBox.getSize(new T.Vector3());
    mesh.scale.setScalar(2 * (1 - 2 * padding / size) / Math.max(extent.x, extent.y));
    scene.add(mesh);
    renderer.render(scene, camera);
    const x = index % columns * size, y = Math.floor(index / columns) * size;
    ctx.drawImage(renderer.domElement, x, y, size, size);
    scene.remove(mesh);
    geometry.dispose();
    mesh.material.dispose();

    const pixels = ctx.getImageData(x, y, size, size).data;
    let visible = false;
    for (let i = 0; i < size * size; i++) {
      if (!pixels[i * 4 + 3]) continue;
      const col = i % size, row = Math.floor(i / size);
      if (Math.min(col, row, size - 1 - col, size - 1 - row) < 2) throw new Error('Clipped model: ' + kind);
      visible = true;
    }
    if (!visible) throw new Error('Empty model: ' + kind);
  }
  renderer.dispose();
  return { count: keys.length, image: sheet.toDataURL('image/webp', 0.84) };
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.output.find(chunk => chunk.isEntry).code });
  const { count, image } = await page.evaluate(renderSheet);
  const prefix = 'data:image/webp;base64,';
  if (!image.startsWith(prefix)) throw new Error('Chromium did not encode WebP.');
  const bytes = Buffer.from(image.slice(prefix.length), 'base64');
  await writeFile(target, bytes);
  console.log(`Rendered ${count} LSA models in ${fileURLToPath(target)} (${bytes.length} bytes).`);
} finally {
  await browser.close();
}
