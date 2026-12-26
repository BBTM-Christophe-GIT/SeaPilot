// pnpm exec node scripts/prepare-bms-map.mjs
// Derive a compact, offline overview from SeaPilot's existing Natural Earth
// datasets. Versions and licences are in src/features/seaOperations/mapData/README.md.
import { readFile, writeFile } from 'node:fs/promises';
import { URL } from 'node:url';
import { weatherLayer } from './weather-geometry.mjs';

const read = async name => JSON.parse(await readFile(new URL('../src/features/seaOperations/mapData/' + name + '.json', import.meta.url), 'utf8'));

// Clip away coastlines outside the BMS map views before quantising deltas.
function clip(ring) {
  let points = ring;
  for (const [axis, edge, side] of [[0, -20, 1], [0, 21, -1], [1, 30, 1], [1, 57, -1]]) {
    if (!points.length) break;
    const input = points;
    points = [];
    let last = input.at(-1);
    for (const current of input) {
      const inside = (current[axis] - edge) * side >= 0;
      if (inside !== ((last[axis] - edge) * side >= 0)) {
        const f = (edge - last[axis]) / (current[axis] - last[axis]);
        points.push(last.map((value, i) => value + f * (current[i] - value)));
      }
      if (inside) points.push(current);
      last = current;
    }
  }
  if (points.length && points.at(-1) !== points[0]) points.push(points[0]);
  return points;
}

const rows = [];
for (const name of ['europe', 'world']) {
  for (const ring of await read(name + '-land')) {
    const coordinates = clip(ring);
    if (coordinates.length >= 4) rows.push({ properties: name, geometry: { type: 'Polygon', coordinates: [coordinates] } });
  }
}
const { cities } = await read('places');
const places = cities.filter(([, , x, y]) => x >= -15 && x <= 20 && y >= 32 && y <= 55)
  .sort((a, b) => a[4] - b[4] || b[5] - a[5])
  .map(([, name, x, y]) => ({ name, x: +x.toFixed(3), y: +y.toFixed(3) }));
const map = { ...weatherLayer(rows, 1000, name => name), places };
const output = new URL('../src/features/home/vessels/weather/bmsMapData.json', import.meta.url);
await writeFile(output, JSON.stringify(map) + '\n');
