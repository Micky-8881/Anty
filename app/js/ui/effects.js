// What a loss of the week looks like on the map: the shot, the explosion and
// what keeps burning. The scene says where and when (anim/hits.js).
const FULL = 2 * Math.PI;
const FLIGHT = 0.13; // part of the week a missile takes
const FLASH = 0.16; // part of the week an explosion glows
const FADE = 0.7; // part of the week the smoke takes to thin
const EMBERS = 0.62; // of the smoke, what is left until the week ends
const RADIUS = { ground: 11, air: 8, sea: 10 };
const PUFFS = [[-0.5, -0.9, 0.8], [0.3, -1.4, 0.72], [-0.1, -2, 0.58]];

function smoke(c, x, y, r, age, thick) {
  const rise = Math.min(1, age / 0.5);
  c.fillStyle = `rgba(34, 30, 28, ${(0.5 * thick * (1 - 0.75 * rise)).toFixed(3)})`;
  for (const [dx, dy, size] of PUFFS) {
    c.beginPath();
    c.arc(x + (dx + 0.9 * rise) * r, y + dy * r * (0.55 + 0.9 * rise), size * r * (0.7 + 0.7 * rise), 0, FULL);
    c.fill();
  }
}

function flash(c, x, y, r, age) {
  const burst = age / FLASH;
  if (burst >= 1) return;
  const size = r * (0.55 + 0.75 * Math.sqrt(burst));
  const glow = c.createRadialGradient(x, y, 0, x, y, size);
  const light = 1 - burst ** 2;
  glow.addColorStop(0, `rgba(255, 250, 220, ${light})`);
  glow.addColorStop(0.28, `rgba(255, 205, 90, ${0.95 * light})`);
  glow.addColorStop(0.6, `rgba(240, 110, 40, ${0.6 * light})`);
  glow.addColorStop(1, 'rgba(120, 40, 20, 0)');
  c.fillStyle = glow;
  c.beginPath();
  c.arc(x, y, size, 0, FULL);
  c.fill();
}

// The fire that stays where something was hit.
function embers(c, x, y, r, age) {
  const strength = Math.min(1, age / FLASH);
  const glow = c.createRadialGradient(x, y, 0, x, y, 0.8 * r);
  glow.addColorStop(0, `rgba(255, 236, 170, ${strength})`);
  glow.addColorStop(0.35, `rgba(255, 176, 64, ${0.95 * strength})`);
  glow.addColorStop(0.7, `rgba(236, 96, 36, ${0.5 * strength})`);
  glow.addColorStop(1, 'rgba(150, 40, 20, 0)');
  c.fillStyle = glow;
  c.beginPath();
  c.arc(x, y, 0.8 * r, 0, FULL);
  c.fill();
}

// The shot on its way: a point of light with its trail; a torpedo leaves only bubbles.
function shot(c, from, to, part, torpedo) {
  const at = [0, 1].map((i) => from[i] + (to[i] - from[i]) * part);
  const tail = [0, 1].map((i) => from[i] + (to[i] - from[i]) * Math.max(0, part - 0.45));
  const trail = c.createLinearGradient(...tail, ...at);
  trail.addColorStop(0, 'rgba(255, 255, 255, 0)');
  trail.addColorStop(1, torpedo ? 'rgba(210, 235, 255, 0.75)' : 'rgba(255, 244, 214, 0.95)');
  c.save();
  if (torpedo) c.setLineDash([2, 4]);
  c.lineCap = 'round';
  c.lineWidth = torpedo ? 2 : 1.6;
  c.strokeStyle = trail;
  c.beginPath();
  c.moveTo(...tail);
  c.lineTo(...at);
  c.stroke();
  c.restore();
}

/**
 * A loss at moment `t` (0 to 1) of the week: `at` and `from` are points of the
 * screen. When the map stands still, `t` is null and what is left of every loss shows.
 */
export function drawHit(c, { kind, start, sub }, { at, from, t, scale = 1 }) {
  const age = t === null ? 1 : t - start;
  if (age < 0) {
    if (from && age > -FLIGHT) shot(c, from, at, 1 + age / FLIGHT, Boolean(sub));
    return;
  }
  const r = RADIUS[kind] * scale;
  smoke(c, ...at, r, age, Math.max(EMBERS, 1 - age / FADE));
  embers(c, ...at, r, age);
  flash(c, ...at, r, age);
}

/** The rings of a sonar around a submarine of the enemy. */
export function drawContact(c, x, y, scale = 1) {
  c.save();
  c.strokeStyle = '#ff9a8c';
  c.lineWidth = 1.4;
  for (const [r, alpha] of [[16, 0.8], [26, 0.45], [38, 0.2]]) {
    c.globalAlpha = alpha;
    c.beginPath();
    c.arc(x, y, r * scale, 0, FULL);
    c.stroke();
  }
  c.restore();
}
