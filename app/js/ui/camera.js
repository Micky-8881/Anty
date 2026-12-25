// How the globe is looked at: an orthographic view, north up. Pure.
// Places are [lng, lat] in degrees; the screen is in CSS pixels.
const RAD = Math.PI / 180;
const TILT = 80; // furthest the middle of the view goes from the equator, in degrees
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const wrap = (lng) => ((lng + 540) % 360 + 360) % 360 - 180;

/** The place as a vector from the centre of the Earth. */
export const vector = ([lng, lat]) => [Math.cos(lat * RAD) * Math.cos(lng * RAD),
  Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD)];

class Camera {
  constructor({ lng = 0, lat = 0, scale = 1, x = 0, y = 0, width = 0, height = 0 }) {
    // The place in the middle, the radius of the globe, where the middle is on
    // the screen and the size of the screen.
    Object.assign(this, { lng, lat, scale, x, y, width, height });
    this.look(lng, lat);
  }

  /** Put a place in the middle. */
  look(lng, lat) {
    this.lng = wrap(lng);
    this.lat = clamp(lat, -TILT, TILT);
    const [sinLng, cosLng, sinLat, cosLat] = [Math.sin(this.lng * RAD), Math.cos(this.lng * RAD),
      Math.sin(this.lat * RAD), Math.cos(this.lat * RAD)];
    // To the right, up and out of the screen, as vectors from the centre of the Earth.
    this.right = [-sinLng, cosLng, 0];
    this.up = [-sinLat * cosLng, -sinLat * sinLng, cosLat];
    this.out = [cosLat * cosLng, cosLat * sinLng, sinLat];
  }

  project(place) {
    const [a, b, c] = vector(place);
    const { right, up, scale } = this;
    return [this.x + scale * (right[0] * a + right[1] * b), this.y - scale * (up[0] * a + up[1] * b + up[2] * c)];
  }

  /** How far the place is towards the eye: 1 in the middle, 0 at the edge, less behind. */
  depth(place) {
    const [a, b, c] = vector(place);
    return this.out[0] * a + this.out[1] * b + this.out[2] * c;
  }

  visible(place) {
    return this.depth(place) > 0.02;
  }

  /** Where a place `high` over the ground is on the screen (1 is the radius of the globe); null behind the globe. */
  above(place, high) {
    const [x, y] = this.project(place);
    const spot = [this.x + (x - this.x) * (1 + high), this.y + (y - this.y) * (1 + high)];
    return this.visible(place) || Math.hypot(spot[0] - this.x, spot[1] - this.y) > this.scale ? spot : null;
  }

  /** The place under a point of the screen; null outside the globe. */
  invert([x, y]) {
    const [u, w] = [(x - this.x) / this.scale, (this.y - y) / this.scale];
    const rest = 1 - u * u - w * w;
    if (rest < 0) return null;
    const z = Math.sqrt(rest);
    const [a, b, c] = [0, 1, 2].map((i) => u * this.right[i] + w * this.up[i] + z * this.out[i]);
    return [Math.atan2(b, a) / RAD, Math.asin(clamp(c, -1, 1)) / RAD];
  }

  /** Turn the globe until `place` is at `at`, as far as north stays up. */
  bring(place, at) {
    const [u, w] = [(at[0] - this.x) / this.scale, (this.y - at[1]) / this.scale];
    const z = Math.sqrt(Math.max(0, 1 - u * u - w * w));
    const [sin, cos] = [Math.sin(place[1] * RAD), Math.cos(place[1] * RAD)];
    const turn = Math.asin(clamp(u / Math.max(1e-6, cos), -1, 1));
    const across = cos * Math.cos(turn);
    this.look(place[0] - turn / RAD, Math.atan2(z * sin - w * across, z * across + w * sin) / RAD);
  }

  /** Zoom keeping the place under `at` where it is. */
  zoomAt(factor, at = [this.x, this.y], [least, most] = [1, Infinity]) {
    const place = this.invert(at);
    this.scale = clamp(this.scale * factor, least, most);
    if (place) this.bring(place, at);
  }

  /** Drag the globe by so many pixels. */
  turn(dx, dy) {
    const degrees = 1 / (this.scale * RAD);
    this.look(this.lng - (dx * degrees) / Math.max(0.2, Math.cos(this.lat * RAD)), this.lat + dy * degrees);
  }

  /** Frame some places in the free part of the screen { x0, y0, x1, y1 }. */
  fit(places, free, { least = 1, most = Infinity } = {}) {
    [this.x, this.y] = [(free.x0 + free.x1) / 2, (free.y0 + free.y1) / 2];
    this.scale = 1;
    const middle = [0, 0, 0];
    for (const place of places) vector(place).forEach((n, i) => { middle[i] += n; });
    this.look(Math.atan2(middle[1], middle[0]) / RAD, Math.atan2(middle[2], Math.hypot(middle[0], middle[1])) / RAD);
    let [wide, tall] = [0, 0];
    for (let i = 0; i < 5; i++) {
      const spots = places.map((place) => {
        const [x, y] = this.project(place);
        const far = this.visible(place) ? 1 : 1 / Math.max(1e-6, Math.hypot(x - this.x, y - this.y));
        return [this.x + (x - this.x) * far, this.y + (y - this.y) * far];
      });
      const [xs, ys] = [spots.map((s) => s[0]), spots.map((s) => s[1])];
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      [wide, tall] = [x1 - x0, y1 - y0];
      const centre = this.invert([(x0 + x1) / 2, (y0 + y1) / 2]);
      if (!centre) break;
      this.look(...centre);
    }
    this.scale = clamp(Math.min((free.x1 - free.x0) / Math.max(1e-6, wide), (free.y1 - free.y0) / Math.max(1e-6, tall)),
      least, most);
  }

  copy() {
    return new Camera(this);
  }
}

export const createCamera = (view = {}) => new Camera(view);

/** The view a part `t` (0 to 1) of the way from one to another. */
export function mix(from, to, t) {
  const part = (key) => from[key] + (to[key] - from[key]) * t;
  const [a, b] = [vector([from.lng, from.lat]), vector([to.lng, to.lat])];
  const angle = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
  let [lng, lat] = t < 1 ? [from.lng, from.lat] : [to.lng, to.lat];
  if (angle > 1e-6 && t > 0 && t < 1) {
    const [p, q] = [Math.sin((1 - t) * angle), Math.sin(t * angle)];
    const [x, y, z] = [0, 1, 2].map((i) => p * a[i] + q * b[i]);
    [lng, lat] = [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
  }
  return new Camera({ lng, lat, scale: from.scale * (to.scale / from.scale) ** t,
    x: part('x'), y: part('y'), width: to.width, height: to.height });
}
