// pnpm exec node scripts/prepare-dpr-ports.mjs
// Local SANDRE/SHOM and NGA references, see src/features/seaOperations/mapData/README.md.
import { writeFile } from 'node:fs/promises';
import { URL } from 'node:url';
import { createServer } from 'vite';

// Use the original TS resolver, including its ?raw data import, without starting an HTTP server.
const server = await createServer({
  configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
});
try {
  const { seaOperationPortPositionIndex } = await server.ssrLoadModule('/src/features/seaOperations/seaOperationMapPlaces.ts');
  const target = new URL('../src/features/home/vessels/weather/dprPortLocations.json', import.meta.url);
  await writeFile(target, JSON.stringify(seaOperationPortPositionIndex()) + '\n');
} finally {
  await server.close();
}
