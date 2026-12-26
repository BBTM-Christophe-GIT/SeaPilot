// pnpm exec node scripts/prepare-vigilance-geometry.mjs
// Public contours only. No vessel information is needed to build the local data.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { Buffer } from 'node:buffer';
import { URL } from 'node:url';

const sources = {
  land: {
    credit: 'Contours administratifs, data.gouv.fr, IGN ADMIN EXPRESS, départements métropolitains 2025, 1 000 m',
    dataset: 'https://www.data.gouv.fr/datasets/contours-administratifs',
    license: 'https://opendatacommons.org/licenses/odbl/1-0/',
    url: 'https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/2025/geojson/departements-1000m.geojson',
    sha256: 'c4be02f0454addb63d8a327d008fe983561d3e063340825f953b3a4e59a2198f',
  },
  coastal: {
    credit: 'Météo-France, Vigilance météorologique, VVS départementales du 25 juin 2025',
    dataset: 'https://www.data.gouv.fr/datasets/vigilance-meteorologique',
    license: 'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
    url: 'https://www.data.gouv.fr/api/1/datasets/r/306ed3be-382a-467b-8d7d-e405c01ab902',
    sha256: 'c120ef8a89a4be5f8249a5c45481eb2f1552448210ec83e5a9b04995dd5f0c5a',
  },
};

async function features({ url, sha256 }) {
  const response = await globalThis.fetch(url, { signal: globalThis.AbortSignal.timeout(30_000) });
  assert.ok(response.ok, `HTTP ${response.status} for ${url}`);
  const data = Buffer.from(await response.arrayBuffer());
  assert.equal(createHash('sha256').update(data).digest('hex'), sha256, `Review changed source ${url}`);
  return JSON.parse(data).features;
}

// Keep all vertices, islands and holes. The administrative source uses whole
// millidegrees. Seven decimals preserve coastal points to about a centimetre.
function layer(rows, scale) {
  const polygons = [];
  for (const { properties, geometry } of rows) {
    const code = properties.code.slice(0, 2);
    assert.ok(Object.hasOwn(names, code));
    assert.ok(['Polygon', 'MultiPolygon'].includes(geometry.type));
    for (const polygon of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
      const bounds = [Infinity, Infinity, -Infinity, -Infinity];
      const rings = polygon.map(ring => {
        assert.deepEqual(ring[0], ring.at(-1));
        const deltas = [];
        let x = 0, y = 0;
        for (const [longitude, latitude] of ring) {
          const nextX = Math.round(longitude * scale), nextY = Math.round(latitude * scale);
          deltas.push(nextX - x, nextY - y);
          x = nextX;
          y = nextY;
          bounds[0] = Math.min(bounds[0], x);
          bounds[1] = Math.min(bounds[1], y);
          bounds[2] = Math.max(bounds[2], x);
          bounds[3] = Math.max(bounds[3], y);
        }
        return deltas;
      });
      polygons.push({ code, bounds, rings });
    }
  }
  return { scale, polygons };
}

const [departments, coasts] = await Promise.all([features(sources.land), features(sources.coastal)]);
const mainland = departments.filter(row => row.properties.code.length === 2);
const names = Object.fromEntries(mainland.map(({ properties }) => [properties.code, properties.nom]));
assert.equal(Object.keys(names).length, 96);
assert.equal(new Set(coasts.map(row => row.properties.code)).size, 25);
assert.ok(coasts.every(row => row.properties.code.endsWith('10')));
const geometry = { sources, names, land: layer(mainland, 1_000), coastal: layer(coasts, 10_000_000) };
const path = new URL('../src/features/home/vessels/weather/vigilanceGeometry.json', import.meta.url);
await writeFile(path, JSON.stringify(geometry) + '\n');
