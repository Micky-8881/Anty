// Points and paths over the globe, in [lng, lat] and km. Pure.
import { distanceKm } from '../engine/geodesy.js';

const RAD = Math.PI / 180;
const KM_PER_DEGREE = 111.2;

export const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
/** From 0 to 1, slow at both ends. */
export const ease = (x) => x * x * (3 - 2 * x);
export const fract = (x) => x - Math.floor(x);
export const dist = (a, b) => distanceKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
const wrap = (lng) => (lng > 180 ? lng - 360 : lng < -180 ? lng + 360 : lng);

/** The point a fraction `f` of the way from a to b. */
export function between(a, b, f) {
  return [wrap(a[0] + wrap(b[0] - a[0]) * f), clamp(a[1] + (b[1] - a[1]) * f, -89, 89)];
}

/** The point `east` and `north` km away from another. */
export function shifted([lng, lat], east, north) {
  const width = KM_PER_DEGREE * Math.max(0.2, Math.cos(lat * RAD));
  return [wrap(lng + east / width), clamp(lat + north / KM_PER_DEGREE, -89, 89)];
}

/** The way from a to b, [east, north] of length 1; from a place to itself, east. */
export function heading(a, b) {
  const east = wrap(b[0] - a[0]) * Math.max(0.2, Math.cos(a[1] * RAD));
  const north = b[1] - a[1];
  const size = Math.hypot(east, north);
  return size > 1e-9 ? [east / size, north / size] : [1, 0];
}

/** Width and height, in km, of the box that holds some points. */
export function extent(points) {
  const turns = points.map((p) => wrap(p[0] - points[0][0]));
  const lats = points.map((p) => p[1]);
  const [south, north] = [Math.min(...lats), Math.max(...lats)];
  const wide = (Math.max(...turns) - Math.min(...turns)) * KM_PER_DEGREE * Math.cos(((south + north) / 2) * RAD);
  return { wide, tall: (north - south) * KM_PER_DEGREE };
}

/** A path with the distance at each of its points. */
export function track(points) {
  const km = [0];
  for (let i = 1; i < points.length; i++) km.push(km[i - 1] + dist(points[i - 1], points[i]));
  return { points, km, total: km.at(-1) };
}

/** The point `at` km along a track. */
export function along({ points, km, total }, at) {
  if (points.length < 2 || !(total > 0)) return points[0];
  const d = clamp(at, 0, total);
  let low = 0;
  let high = km.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (km[mid] <= d) low = mid;
    else high = mid;
  }
  return between(points[low], points[high], (d - km[low]) / (km[high] - km[low] || 1));
}

/**
 * The point `at` km along a track, moved `aside` km to the right of its course.
 * The whole formation, `wide` km across, closes up near a port.
 */
export function beside(way, at, aside, wide) {
  const here = along(way, at);
  if (!aside || way.total < 1) return here;
  const back = along(way, at - 25);
  const ahead = along(way, at + 25);
  const dx = wrap(ahead[0] - back[0]) * Math.max(0.2, Math.cos(here[1] * RAD));
  const dy = ahead[1] - back[1];
  const length = Math.hypot(dx, dy) || 1;
  const off = aside * clamp(Math.min(at, way.total - at) / (0.5 * wide), 0.1);
  return shifted(here, (dy / length) * off, (-dx / length) * off);
}
