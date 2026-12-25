// Run with pnpm exec node scripts/render-home-vessels.mjs. Only the local plan
// modules run in this page. No login, fleet database or user data is needed.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1' } });
await server.listen();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.route('**/__render', route => route.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' }));
  await page.goto(server.resolvedUrls.local[0] + '__render');
  await mkdir('public/vessels/models', { recursive: true });
  const fleet = await page.evaluate(async () => (await import('/src/features/fleet/fleetPhotoCatalog.ts')).BBTM_FLEET_PHOTOS);
  for (const { name, slug } of fleet) {
    if (process.argv[2] && process.argv[2] !== slug) continue;
    if (slug.startsWith('yard')) continue;
    const image = await page.evaluate(async name => {
      const { shipLoader } = await import('/src/features/workPermits/vesselPlans.ts');
      const module = await shipLoader(name)();
      const model = module.buildShip();
      // Use the same THREE instance as the plan, via Vite's normal dependency resolver.
      const THREE = await import('/node_modules/.vite/deps/three.js');
      const scene = new THREE.Scene();
      const canvas = document.querySelector('canvas');
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.setSize(1280, 768);
      const sun = new THREE.DirectionalLight(0xfffaf0, 1.15);
      sun.position.set(6, 12, 8);
      const fill = new THREE.DirectionalLight(0xffffff, .55);
      fill.position.set(-5, 6, -8);
      scene.add(model, sun, fill, new THREE.HemisphereLight(0xf4faff, 0xb9c9de, .95));
      const camera = new THREE.OrthographicCamera(-1, 1, .6, -.6, .05, 300);
      camera.position.set(...(module.overviewDirection || [.41, .31, 1])).multiplyScalar(100);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      model.updateMatrixWorld();
      const box = new THREE.Box3();
      const vertex = new THREE.Vector3();
      model.traverseVisible(mesh => {
        if (!mesh.isMesh) return;
        const vertices = mesh.geometry.attributes.position;
        for (let i = 0; i < vertices.count; i++) {
          vertex.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
          box.expandByPoint(vertex);
        }
      });
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const half = Math.max(size.x, size.y / .6) * .52;
      Object.assign(camera, { left: center.x - half, right: center.x + half, top: center.y + half * .6, bottom: center.y - half * .6 });
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const output = document.createElement('canvas');
      output.width = 480;
      output.height = 288;
      const ctx = output.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, output.width, output.height);
      renderer.dispose();
      return output.toDataURL('image/webp', .92).split(',')[1];
    }, name);
    await writeFile('public/vessels/models/' + slug + '.webp', Buffer.from(image, 'base64'));
  }
} finally {
  await browser.close();
  await server.close();
}
