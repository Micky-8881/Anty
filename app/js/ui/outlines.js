// The shapes of the countries, ready to be drawn many times a second: each line
// is kept as vectors from the centre of the Earth and only turned. Pure.
import { vector } from './camera.js';

const APART = 0.5; // px between two points of a line worth drawing

/** The circle `degrees` around a place, as a line for ring(). */
export function circle(place, degrees, steps = 48) {
  const [lng, lat] = place.map((x) => (x * Math.PI) / 180);
  const out = vector(place);
  const east = [-Math.sin(lng), Math.cos(lng), 0];
  const north = [-Math.sin(lat) * Math.cos(lng), -Math.sin(lat) * Math.sin(lng), Math.cos(lat)];
  const [sin, cos] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  const points = new Float32Array((steps + 1) * 3);
  for (let i = 0; i <= steps; i++) {
    const turn = (2 * Math.PI * i) / steps;
    points.set(out.map((x, k) => cos * x + sin * (Math.cos(turn) * east[k] + Math.sin(turn) * north[k])), i * 3);
  }
  return { points, middle: out, reach: (degrees * Math.PI) / 180 };
}

/** A line of places and the circle around it: { points: [x, y, z, …], middle, reach }. */
export function pack(line) {
  const points = new Float32Array(line.length * 3);
  const middle = [0, 0, 0];
  line.forEach((place, i) => {
    const at = vector(place);
    points.set(at, i * 3);
    for (let k = 0; k < 3; k++) middle[k] += at[k];
  });
  const size = Math.hypot(...middle) || 1;
  for (let k = 0; k < 3; k++) middle[k] /= size;
  let nearest = 1;
  for (let i = 0; i < points.length; i += 3) {
    nearest = Math.min(nearest, points[i] * middle[0] + points[i + 1] * middle[1] + points[i + 2] * middle[2]);
  }
  return { points, middle, reach: Math.acos(Math.max(-1, nearest)) };
}

// Whether any of a line can show in this view.
function shows({ middle, reach }, camera) {
  const { right, up, out, scale, width, height } = camera;
  const depth = out[0] * middle[0] + out[1] * middle[1] + out[2] * middle[2];
  if (Math.acos(Math.max(-1, Math.min(1, depth))) - reach > Math.PI / 2) return false;
  if (!width || reach > 1) return true;
  const x = camera.x + scale * (right[0] * middle[0] + right[1] * middle[1]);
  const y = camera.y - scale * (up[0] * middle[0] + up[1] * middle[1] + up[2] * middle[2]);
  const around = scale * reach + 4;
  return x + around > 0 && y + around > 0 && x - around < width && y - around < height;
}

/**
 * A closed line; false if none of it shows. What is behind the globe is drawn
 * along its edge, so that the shape can be filled.
 */
export function ring(context, line, camera) {
  if (!shows(line, camera)) return false;
  const { points } = line;
  const { right, up, out, scale, x: cx, y: cy } = camera;
  let seen = false;
  for (let i = 0; i < points.length && !seen; i += 3) {
    seen = out[0] * points[i] + out[1] * points[i + 1] + out[2] * points[i + 2] > 0;
  }
  if (!seen) return false;
  let [lastX, lastY] = [NaN, NaN];
  for (let i = 0; i < points.length; i += 3) {
    const [a, b, c] = [points[i], points[i + 1], points[i + 2]];
    let u = right[0] * a + right[1] * b;
    let w = up[0] * a + up[1] * b + up[2] * c;
    if (out[0] * a + out[1] * b + out[2] * c < 0) {
      const size = Math.hypot(u, w) || 1;
      u /= size;
      w /= size;
    }
    const x = cx + scale * u;
    const y = cy - scale * w;
    if (i === 0) context.moveTo(x, y);
    else if (Math.abs(x - lastX) < APART && Math.abs(y - lastY) < APART) continue;
    else context.lineTo(x, y);
    lastX = x;
    lastY = y;
  }
  context.closePath();
  return true;
}

/** An open line, broken where it goes behind the globe. */
export function stroke(context, line, camera) {
  if (!shows(line, camera)) return;
  const { points } = line;
  const { right, up, out, scale, x: cx, y: cy } = camera;
  let drawing = false;
  let [lastX, lastY] = [0, 0];
  for (let i = 0; i < points.length; i += 3) {
    const [a, b, c] = [points[i], points[i + 1], points[i + 2]];
    if (out[0] * a + out[1] * b + out[2] * c < 0) {
      drawing = false;
      continue;
    }
    const x = cx + scale * (right[0] * a + right[1] * b);
    const y = cy - scale * (up[0] * a + up[1] * b + up[2] * c);
    if (!drawing) context.moveTo(x, y);
    else if (i < points.length - 3 && Math.abs(x - lastX) < APART && Math.abs(y - lastY) < APART) continue;
    else context.lineTo(x, y);
    drawing = true;
    lastX = x;
    lastY = y;
  }
}

/** land is createLand(); the paths are added to `context`, to fill or to stroke. */
export function createOutlines({ land, world, topojson }) {
  const known = new Map();
  const remember = (key, make) => {
    if (!known.has(key)) known.set(key, make());
    return known.get(key);
  };
  const lines = (object, filter) => topojson.mesh(world, object, filter).coordinates.map(pack);
  return {
    /** The shape of a country; false if none of it shows. */
    trace(context, id, camera) {
      const rings = remember(id, () => land.shape(id)?.geometry.coordinates.flat().map(pack) ?? []);
      let drawn = false;
      for (const line of rings) drawn = ring(context, line, camera) || drawn;
      return drawn;
    },
    /** All the land of the world, for when there is no picture of it. */
    ground(context, camera) {
      const shape = remember('/land', () => {
        const whole = topojson.feature(world, world.objects.land);
        return (whole.features ?? [whole]).flatMap(({ geometry: g }) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates))
          .flat().map(pack);
      });
      for (const line of shape) ring(context, line, camera);
    },
    /** Every coast and border. */
    borders(context, camera) {
      for (const line of remember('/lines', () => lines(world.objects.countries))) stroke(context, line, camera);
    },
    /** Only the borders between two countries. */
    frontiers(context, camera) {
      for (const line of remember('/frontiers', () => lines(world.objects.countries, (a, b) => a !== b))) {
        stroke(context, line, camera);
      }
    },
  };
}
