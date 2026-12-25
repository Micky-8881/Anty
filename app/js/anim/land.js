// The ground of the war: each country cut into patches of the same area to
// stand on, how far an advance has to reach to cover a share of its land, and
// the line two countries share. Pure: topojson is handed in.
import { distanceKm } from '../engine/geodesy.js';

const EARTH_KM = 6371.0088;
const PATCHES = 320; // about how many whole patches a country is cut into
const ROWS = 4; // scan lines per patch
const BORDER_POINTS = 200;
const RAD = Math.PI / 180;

// Lambert azimuthal equal-area projection about a point, and its inverse.
function flatten([lng0, lat0]) {
  const [sin0, cos0] = [Math.sin(lat0 * RAD), Math.cos(lat0 * RAD)];
  return {
    to([lng, lat]) {
      const turn = (lng - lng0) * RAD;
      const [sin, cos] = [Math.sin(lat * RAD), Math.cos(lat * RAD)];
      const k = Math.sqrt(2 / Math.max(1e-9, 1 + sin0 * sin + cos0 * cos * Math.cos(turn)));
      return [k * cos * Math.sin(turn), k * (cos0 * sin - sin0 * cos * Math.cos(turn))];
    },
    from([x, y]) {
      const far = Math.hypot(x, y);
      if (far < 1e-12) return [lng0, lat0];
      const c = 2 * Math.asin(Math.min(1, far / 2));
      const [sin, cos] = [Math.sin(c), Math.cos(c)];
      const lat = Math.asin(Math.max(-1, Math.min(1, cos * sin0 + (y * sin * cos0) / far)));
      const lng = lng0 * RAD + Math.atan2(x * sin, far * cos0 * cos - y * sin0 * sin);
      return [((lng / RAD + 540) % 360) - 180, lat / RAD];
    },
  };
}

const vector = ([lng, lat]) => [Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD),
  Math.sin(lat * RAD)];

// The patches of an outline laid flat and, much finer, `grains` of land: where
// each one is (as a vector from the centre of the Earth) and its area.
function cut(flat, rings) {
  const none = Object.assign([], { km2: 0, grains: [] });
  // Holes turn the other way round, so the signed areas add up to the land.
  let twice = 0;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) twice += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
  }
  const area = Math.abs(twice) / 2;
  if (!(area > 0)) return none;
  const side = Math.sqrt(area / PATCHES);

  // Where each scan line crosses the outline: between pairs of crossings, land.
  const step = side / ROWS;
  const crossings = new Map();
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [[x0, y0], [x1, y1]] = ring[i - 1][1] < ring[i][1] ? [ring[i - 1], ring[i]] : [ring[i], ring[i - 1]];
      for (let row = Math.ceil(y0 / step - 0.5); (row + 0.5) * step < y1; row++) {
        const x = x0 + ((x1 - x0) * ((row + 0.5) * step - y0)) / (y1 - y0);
        if (!crossings.has(row)) crossings.set(row, []);
        crossings.get(row).push(x);
      }
    }
  }
  const grains = [];
  const found = new Map(); // "column,row" → share of the patch that is land and its widest stretch
  for (const [line, xs] of crossings) {
    xs.sort((a, b) => a - b);
    const row = Math.floor(line / ROWS);
    for (let i = 1; i < xs.length; i += 2) {
      for (let x = xs[i - 1]; x < xs[i]; x += step) {
        const width = Math.min(step, xs[i] - x);
        grains.push({ v: vector(flat.from([x + width / 2, (line + 0.5) * step])), area: width * step });
      }
      for (let column = Math.floor(xs[i - 1] / side); column * side < xs[i]; column++) {
        const [from, to] = [Math.max(xs[i - 1], column * side), Math.min(xs[i], (column + 1) * side)];
        const key = `${column},${row}`;
        const patch = found.get(key) ?? { weight: 0, widest: 0, dry: null };
        patch.weight += (to - from) / side / ROWS;
        if (to - from > patch.widest) Object.assign(patch, { widest: to - from, dry: [(from + to) / 2, (line + 0.5) * step] });
        found.set(key, patch);
      }
    }
  }
  const patches = [...found].map(([key, { weight, dry }]) => {
    const middle = key.split(',').map((n) => (Number(n) + 0.5) * side);
    return { at: flat.from(weight > 0.98 ? middle : dry), weight };
  });
  return Object.assign(patches, { km2: (side * EARTH_KM) ** 2, grains });
}

// Points along a line, `step` km apart.
function pace(line, step) {
  const out = [line[0]];
  let due = step;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const length = distanceKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
    for (; due <= length; due += step) out.push([a[0] + ((b[0] - a[0]) * due) / length, a[1] + ((b[1] - a[1]) * due) / length]);
    due -= length;
  }
  return out;
}

// The edges of an outline in strips of its height, a few in each, so that a
// point is only compared with those of its own strip.
const strips = new WeakMap();
function stripsOf(rings) {
  if (strips.has(rings)) return strips.get(rings);
  let [low, high, edges] = [Infinity, -Infinity, 0];
  for (const ring of rings) {
    for (const [, y] of ring) [low, high, edges] = [Math.min(low, y), Math.max(high, y), edges + 1];
  }
  const lists = Array.from({ length: Math.ceil(edges / 8) }, () => []);
  const tall = (high - low) / lists.length || 1;
  const strip = (y) => Math.min(lists.length - 1, Math.floor((y - low) / tall));
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [[x0, y0], [x1, y1]] = [ring[i - 1], ring[i]];
      for (let k = strip(Math.min(y0, y1)); k <= strip(Math.max(y0, y1)); k++) lists[k].push(x0, y0, x1, y1);
    }
  }
  const made = { at: (y) => (y >= low && y <= high ? lists[strip(y)] : []) };
  strips.set(rings, made);
  return made;
}

// Whether a point of the plane is inside: an odd number of edges on its right.
function within(rings, [x, y]) {
  const edges = stripsOf(rings).at(y);
  let inside = false;
  for (let i = 0; i < edges.length; i += 4) {
    const [y0, y1] = [edges[i + 1], edges[i + 3]];
    if ((y0 > y) !== (y1 > y) && x < edges[i] + ((edges[i + 2] - edges[i]) * (y - y0)) / (y1 - y0)) inside = !inside;
  }
  return inside;
}

const UNNUMBERED = { Kosovo: 'UNK' }; // on the map without a number

/** data = { countries, world } → what the map knows of each country's ground, remembered. */
export function createLand({ countries, world }, topojson) {
  const byId = new Map(countries.map((c) => [c.id, c]));
  const byNumber = new Map(countries.map((c) => [c.ccn3, c.id]));
  const idOf = ({ id, properties }) => (id === undefined
    ? UNNUMBERED[properties?.name] : byNumber.get(String(id))) ?? null;
  // Australia shares its number with an islet, so a country may have several shapes.
  const objects = new Map();
  for (const object of world.objects.countries.geometries) {
    const id = idOf(object);
    if (id) objects.set(id, [...(objects.get(id) ?? []), object]);
  }
  const known = new Map();
  const remember = (key, make) => {
    if (!known.has(key)) known.set(key, make());
    return known.get(key);
  };
  const shape = (id) => remember(`shape|${id}`, () => {
    if (!objects.has(id)) return null;
    const parts = objects.get(id).map((object) => topojson.feature(world, object).geometry);
    return { type: 'Feature', id, geometry: { type: 'MultiPolygon',
      coordinates: parts.flatMap((g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)) } };
  });
  // The outline laid flat about the middle of the country, areas kept.
  const plane = (id) => remember(`plane|${id}`, () => {
    const flat = flatten(byId.has(id) ? [byId.get(id).lng, byId.get(id).lat] : [0, 0]);
    const rings = shape(id)?.geometry.coordinates.flat().map((ring) => ring.map(flat.to)) ?? [];
    return { flat, rings };
  });
  // Every piece of land with the box around it, to discard most of them at once.
  const pieces = () => remember('pieces', () => topojson.feature(world, world.objects.countries).features
    .flatMap((feature) => {
      const { type, coordinates } = feature.geometry;
      return (type === 'Polygon' ? [coordinates] : coordinates).map((rings) => ({ rings, id: idOf(feature) }));
    })
    .map(({ rings, id }) => {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      const middle = [0, 0, 0];
      for (const [x, y] of rings.flat()) {
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], y);
        middle[0] += Math.cos(y * RAD) * Math.cos(x * RAD);
        middle[1] += Math.cos(y * RAD) * Math.sin(x * RAD);
        middle[2] += Math.sin(y * RAD);
      }
      const jumps = rings.some((ring) => ring.some(([x], i) => i && Math.abs(x - ring[i - 1][0]) > 180));
      if (!jumps) return { id, rings, box, flat: null };
      // Across the 180° meridian (or round the pole) longitudes jump: lay it flat first.
      const flat = flatten([Math.atan2(middle[1], middle[0]) / RAD, Math.atan2(middle[2], Math.hypot(middle[0], middle[1])) / RAD]);
      return { id, rings: rings.map((ring) => ring.map(flat.to)), flat, box: [-180, box[1] > -60 ? box[1] : -90, 180, box[3]] };
    }));
  const pieceAt = ([x, y]) => pieces().find(({ rings, box, flat }) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]
    && within(rings, flat ? flat.to([x, y]) : [x, y]));
  return {
    /** The country a shape of the map belongs to, or null. */
    idOf,
    /** The outline of a country as a GeoJSON feature, or null if it is not drawn. */
    shape,
    /** [{ at, weight }], each of `km2` km²: a point of it on land, and the share that is land. */
    patches: (id) => remember(`patches|${id}`, () => cut(plane(id).flat, plane(id).rings)),
    /** Whether a point [lng, lat] is on the land of a country. */
    holds: (id, at) => within(plane(id).rings, plane(id).flat.to(at)),
    /** Whether a point is on land, of whatever country. */
    dry: (at) => Boolean(pieceAt(at)),
    /** The country whose land a point is on, or null. */
    owner: (at) => pieceAt(at)?.id ?? null,
    /** share → how many km from the nearest of the `entry` points that share of a country's land lies. */
    reach(id, entry) {
      const from = entry.map(vector);
      const { grains } = cut(plane(id).flat, plane(id).rings);
      const found = grains.map(({ v, area }) => {
        let nearest = -1;
        for (const e of from) nearest = Math.max(nearest, v[0] * e[0] + v[1] * e[1] + v[2] * e[2]);
        return { km: Math.acos(Math.min(1, nearest)) * EARTH_KM, area };
      }).sort((a, b) => a.km - b.km);
      let sum = 0;
      for (const grain of found) grain.sum = sum += grain.area;
      return (share) => {
        if (!(share > 0) || !found.length) return 0;
        let [low, high] = [0, found.length - 1];
        while (low < high) {
          const middle = (low + high) >> 1;
          if (found[middle].sum < share * sum) low = middle + 1;
          else high = middle;
        }
        return found[low].km;
      };
    },
    /** Evenly spaced points of the line a country shares with the given neighbours. */
    border: (id, neighbours) => remember(`${id}|${neighbours}`, () => {
      const own = new Set(objects.get(id));
      const others = new Set(neighbours.flatMap((n) => objects.get(n) ?? []));
      if (!own.size || !others.size) return [];
      const line = topojson.mesh(world, { type: 'GeometryCollection', geometries: [...own, ...others] },
        (a, b) => (own.has(a) && others.has(b)) || (own.has(b) && others.has(a)));
      const length = (points) => points.slice(1).reduce((sum, p, i) => sum
        + distanceKm({ lng: p[0], lat: p[1] }, { lng: points[i][0], lat: points[i][1] }), 0);
      const step = Math.max(4, line.coordinates.reduce((sum, l) => sum + length(l), 0) / BORDER_POINTS);
      return line.coordinates.flatMap((l) => pace(l, step));
    }),
  };
}
