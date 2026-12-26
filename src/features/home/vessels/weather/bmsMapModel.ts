import sectors from './bmsGeometry.json';
import coast from './bmsMapData.json';

const width = 360;
const height = 190;

type Point = { x: number; y: number };
type Project = (lon: number, lat: number) => Point;

// The same signed-offset encoding is used by weatherGeometry and the offline coast.
function path(rings: number[][], scale: number, project: Project) {
  return rings.map(ring => {
    let lon = 0, lat = 0;
    const points: Point[] = [];
    for (let i = 0; i < ring.length; i += 2) {
      lon += ring[i];
      lat += ring[i + 1];
      const current = project(lon / scale, lat / scale);
      // Collapse runs on the same side of the frame. Check against the last
      // retained pair to preserve bends around the corners of the viewport.
      const a = points.at(-2), b = points.at(-1);
      if (a && b && ((current.x < 0 && a.x < 0 && b.x < 0) || (current.x > width && a.x > width && b.x > width)
        || (current.y < 0 && a.y < 0 && b.y < 0) || (current.y > height && a.y > height && b.y > height))) points.pop();
      points.push(current);
    }
    return 'M' + points.map(({ x, y }) => x.toFixed(2) + ',' + y.toFixed(2)).join('L') + 'Z';
  }).join('');
}

function cityLabels(project: Project, point: Point) {
  const labels = [];
  const occupied = [
    [0, 0, 30, 40], [width - 100, height - 23, width, height],
  ];
  // Reserve space for the nearest coastal landmark before placing regional
  // cities in the catalogue's normal order.
  const places = coast.places.map(city => ({ ...project(city.x, city.y), name: city.name }));
  const distance = (city: Point) => Math.hypot(city.x - point.x, city.y - point.y);
  const nearest = places.reduce((a, b) => distance(a) < distance(b) ? a : b);
  for (const city of [nearest, ...places]) {
    const { x, y } = city;
    if (x < 5 || x > width - 5 || y < 5 || y > height - 5) continue;
    const length = city.name.length * 6.7;
    for (const direction of [1, -1]) {
      const end = x + direction * (length + 6);
      const left = Math.min(end, x) - 3, right = Math.max(end, x) + 3;
      if (left < 3 || right > width - 3 || y < 10 || y > height - 10) continue;
      if (distance(city) < 11 || (left < point.x + 9 && right > point.x - 9 && Math.abs(y - point.y) < 17)) continue;
      if (occupied.some(([w, n, e, s]) => left < e && right > w && y - 10 < s && y + 10 > n)) continue;
      occupied.push([left, y - 10, right, y + 10]);
      labels.push({ x, y, direction, name: city.name });
      break;
    }
    if (labels.length === 5) break;
  }
  return labels;
}

// North-up local projection. Include the original port coordinate in the
// envelope even when the generalised marine boundary stops at the port entrance.
export function bmsMap(zoneId: string, latitude: number, longitude: number) {
  const sector = sectors.polygons.find(item => item.code === zoneId);
  if (!sector || !Number.isFinite(latitude) || !Number.isFinite(longitude)
      || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
  const [west, south, east, north] = sector.bounds.map(value => value / sectors.scale);
  const x1 = Math.min(west, longitude), x2 = Math.max(east, longitude);
  const y1 = Math.min(south, latitude), y2 = Math.max(north, latitude);
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  const factor = Math.cos(cy * Math.PI / 180);
  const sy = Math.min((width - 76) / ((x2 - x1) * factor), (height - 46) / (y2 - y1));
  const sx = sy * factor;
  const project = (lon: number, lat: number) => ({ x: width / 2 + (lon - cx) * sx, y: height / 2 - (lat - cy) * sy });
  const point = project(longitude, latitude);
  const rx = width / (2 * sx), ry = height / (2 * sy);
  const source = cx - rx >= -15 && cx + rx <= 12 && cy - ry >= 40 && cy + ry <= 58 ? 'europe' : 'world';
  const land = coast.polygons.filter(({ code, bounds: [w, s, e, n] }) => code === source
    && e >= (cx - rx) * coast.scale && w <= (cx + rx) * coast.scale
    && n >= (cy - ry) * coast.scale && s <= (cy + ry) * coast.scale);
  const miles = [100, 50, 20, 10, 5, 2, 1].find(value => value * sy / 60 <= 62) ?? 1;
  return {
    width, height, point, labels: cityLabels(project, point), miles, scalePixels: miles * sy / 60,
    land: path(land.map(polygon => polygon.rings[0]), coast.scale, project),
    sector: path(sector.rings, sectors.scale, project),
  };
}
