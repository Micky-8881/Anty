// The icons of the map: aircraft, vessels, vehicles, headquarters and runways.
// Each one is drawn once per size and colour, and from then on copied.
import { AIR, SEA } from './silhouettes.js';

export const INK = '#0a1119';
// Three tones of each colour: lit, middle and in shade.
export const TINTS = {
  attacker: ['#ffb3a6', '#f0604f', '#a32a20'],
  defender: ['#c4e4ff', '#5fb0f2', '#1f62a6'],
  plain: ['#ffffff', '#c5d2df', '#8fa3b6'],
  dark: ['#3b5168', '#1d2c3b', '#0a1119'],
};
// Wing span of an aircraft and length of the others, in px.
export const SIZE = { heavy: 25, stealth: 22, sixth: 28, seventh: 29, eighth: 30, delta: 21, light: 20, bomber: 40, wing: 42, attack: 23, radar: 37, tanker: 41,
  drone: 26, heli: 21, carrier: 54, destroyer: 33, frigate: 27, amphib: 33, cargo: 33, sub: 42, missileSub: 54,
  tank: 24, truck: 21 };
const FULL = 2 * Math.PI;
const TRAIL = 1.7; // from the middle of an icon to the end of what it leaves behind, in sizes

function outline(c, points, s) {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x * s, y * s) : c.moveTo(x * s, y * s)));
  c.closePath();
}
function segments(c, lines, s) {
  c.beginPath();
  for (const [[x0, y0], [x1, y1]] of lines) {
    c.moveTo(x0 * s, y0 * s);
    c.lineTo(x1 * s, y1 * s);
  }
  c.stroke();
}
function disc(c, x, y, r) {
  c.beginPath();
  c.arc(x, y, r, 0, FULL);
}
function across(c, wide, tint, middle = 0.5) {
  const paint = c.createLinearGradient(0, -wide, 0, wide);
  [0, middle, 1].forEach((stop, i) => paint.addColorStop(stop, tint[i]));
  return paint;
}

function aircraft(c, shape, size, tint) {
  const { span, body, dark = [], pods = [], lines = [], dish, rotor } = AIR[shape];
  const s = size / span;
  c.lineJoin = 'round';
  if (rotor) {
    disc(c, rotor[0] * s, 0, rotor[1] * s);
    c.fillStyle = 'rgba(255, 255, 255, 0.16)';
    c.fill();
  }
  outline(c, body, s);
  c.lineWidth = 2.2;
  c.strokeStyle = INK;
  c.stroke();
  c.fillStyle = across(c, size / 2, tint);
  c.fill();
  for (const [x, y, long, r] of pods) {
    for (const wing of [1, -1]) {
      c.beginPath();
      c.ellipse(x * s, wing * y * s, (long / 2) * s, Math.max(0.5, r * s), 0, 0, FULL);
      c.fill();
    }
  }
  c.strokeStyle = 'rgba(10, 17, 25, 0.55)';
  c.lineWidth = Math.max(0.5, size * 0.018);
  segments(c, lines, s);
  c.fillStyle = 'rgba(10, 17, 25, 0.82)';
  for (const glass of dark) {
    outline(c, glass, s);
    c.fill();
  }
  if (dish) {
    const [x, r] = dish;
    disc(c, x * s, 0, r * s);
    c.fillStyle = tint[0];
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = INK;
    c.stroke();
    segments(c, [[[x - 1, -r], [x - 1, r]]], s);
  }
  if (rotor) {
    const [x, r] = rotor;
    c.strokeStyle = 'rgba(10, 17, 25, 0.85)';
    c.lineWidth = 1;
    segments(c, [0.5, 2.07].map((t) => [[x - Math.cos(t) * r, -Math.sin(t) * r], [x + Math.cos(t) * r, Math.sin(t) * r]]), s);
  }
}

// The vapour an aircraft leaves behind.
function vapour(c, size) {
  const trail = c.createLinearGradient(-size * 0.3, 0, -size * TRAIL, 0);
  trail.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
  trail.addColorStop(1, 'rgba(255, 255, 255, 0)');
  c.fillStyle = trail;
  c.fillRect(-size * TRAIL, -0.8, size * (TRAIL - 0.3), 1.6);
}

// The water a ship leaves behind.
function wake(c, size, beam) {
  const foam = c.createLinearGradient(-size * 0.4, 0, -size * TRAIL, 0);
  foam.addColorStop(0, 'rgba(255, 255, 255, 0.62)');
  foam.addColorStop(1, 'rgba(255, 255, 255, 0)');
  c.fillStyle = foam;
  c.beginPath();
  c.moveTo(-size * 0.4, -beam * 0.7);
  c.quadraticCurveTo(-size, -beam * 1.1, -size * TRAIL, -beam * 2.4);
  c.lineTo(-size * TRAIL, beam * 2.4);
  c.quadraticCurveTo(-size, beam * 1.1, -size * 0.4, beam * 0.7);
  c.fill();
  c.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  c.lineWidth = 1;
  for (const board of [1, -1]) {
    c.beginPath();
    c.moveTo(size * 0.5, 0);
    c.quadraticCurveTo(size * 0.2, board * beam * 1.5, -size * 0.5, board * beam * 2.6);
    c.stroke();
  }
}

function vessel(c, shape, size, tint, { deep, moving }) {
  const { long, body, blocks = [], pads = [], marks, jets, boxes, sail, planes = [], hatches } = SEA[shape];
  const s = size / long;
  c.lineJoin = 'round';
  if (moving && !deep) wake(c, size, Math.max(...body.map((p) => p[1])) * s);
  if (deep) c.globalAlpha = 0.95;
  outline(c, body, s);
  if (!deep) {
    c.lineWidth = 2;
    c.strokeStyle = INK;
    c.stroke();
  }
  c.fillStyle = across(c, size * 0.09, tint, 0.55);
  c.fill();
  if (deep) {
    // Under water: a dashed outline.
    c.setLineDash([3, 2]);
    c.lineWidth = 1;
    c.strokeStyle = tint[0];
    c.stroke();
    c.setLineDash([]);
  }
  for (const [x, y, l, w] of blocks) {
    const box = [(x - l / 2) * s, (y - w / 2) * s, l * s, w * s];
    c.fillStyle = 'rgba(10, 17, 25, 0.55)';
    c.fillRect(box[0] + 0.6, box[1] + 0.6, box[2], box[3]);
    c.fillStyle = tint[0];
    c.fillRect(...box);
    c.strokeStyle = 'rgba(10, 17, 25, 0.5)';
    c.lineWidth = 0.5;
    c.strokeRect(...box);
  }
  c.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  c.lineWidth = 0.8;
  for (const [x, r] of pads) {
    disc(c, x * s, 0, r * s);
    c.stroke();
  }
  if (marks) {
    c.lineWidth = Math.max(0.6, size * 0.012);
    segments(c, marks, s);
  }
  if (jets) {
    c.fillStyle = 'rgba(10, 17, 25, 0.75)';
    for (let i = 0; i < 7; i++) {
      c.save();
      c.translate((i * 17 - 150) * s, -13 * s);
      c.rotate(0.9);
      outline(c, [[7, 0], [-5, 5], [-5, -5]], s);
      c.fill();
      c.restore();
    }
  }
  if (boxes) {
    const colors = ['rgba(255, 255, 255, 0.35)', 'rgba(10, 17, 25, 0.3)', 'rgba(255, 255, 255, 0.18)'];
    for (let i = 0; i < 27; i++) {
      const [row, column] = [i % 3, Math.floor(i / 3)];
      c.fillStyle = colors[(column * 2 + row) % 3];
      c.fillRect((column * 15 - 58) * s, (row * 7.6 - 11) * s, 13 * s, 6.6 * s);
    }
  }
  if (sail) {
    c.fillStyle = deep ? tint[0] : tint[2];
    for (const [x, w, l] of planes) {
      outline(c, [[x + l, 0], [x - l, w], [x - l * 1.8, w], [x - l * 1.4, 0], [x - l * 1.8, -w], [x - l, -w]], s);
      c.fill();
    }
    c.fillStyle = 'rgba(10, 17, 25, 0.7)';
    c.beginPath();
    c.ellipse(sail[0] * s, 0, (sail[1] / 2) * s, sail[2] * s, 0, 0, FULL);
    c.fill();
    for (let i = 0; hatches && i < 20; i++) {
      disc(c, (26 - Math.floor(i / 2) * 6.6) * s, (i % 2 ? 3 : -3) * s, 1.7 * s);
      c.fill();
    }
  }
}

function tank(c, size, tint) {
  const s = size / 9.5;
  c.fillStyle = 'rgba(0, 0, 0, 0.4)';
  c.fillRect(-3.6 * s + 2, -1.9 * s + 2, 7 * s, 3.8 * s);
  c.fillStyle = INK;
  c.fillRect(-3.7 * s, -2 * s, 7.2 * s, 4 * s);
  c.fillStyle = tint[2];
  c.fillRect(-3.5 * s, -1.85 * s, 6.8 * s, 0.75 * s);
  c.fillRect(-3.5 * s, 1.1 * s, 6.8 * s, 0.75 * s);
  c.fillStyle = tint[1];
  c.fillRect(-3.4 * s, -1.05 * s, 6.7 * s, 2.1 * s);
  c.fillStyle = INK;
  c.fillRect(0.6 * s, -0.28 * s, 5.4 * s, 0.56 * s);
  disc(c, -0.5 * s, 0, 1.45 * s);
  c.fill();
  c.fillStyle = tint[0];
  disc(c, -0.5 * s, 0, 1.2 * s);
  c.fill();
  c.fillRect(0.6 * s, -0.14 * s, 5.2 * s, 0.28 * s);
}

function truck(c, size, tint) {
  const s = size / 8;
  c.fillStyle = 'rgba(0, 0, 0, 0.4)';
  c.fillRect(-4 * s + 2, -1.5 * s + 2, 8 * s, 3 * s);
  c.fillStyle = INK;
  c.fillRect(-4.2 * s, -1.7 * s, 8.4 * s, 3.4 * s);
  c.fillStyle = tint[1];
  c.fillRect(-3.8 * s, -1.4 * s, 5.2 * s, 2.8 * s);
  c.fillStyle = tint[0];
  c.fillRect(1.8 * s, -1.3 * s, 2 * s, 2.6 * s);
  c.fillStyle = tint[2];
  for (const x of [-2.6, -1.1, 0.4]) c.fillRect(x * s, -1.4 * s, 0.35 * s, 2.8 * s);
}

function paint(c, shape, size, tint, options) {
  if (AIR[shape]) {
    if (options.moving) vapour(c, size);
    aircraft(c, shape, size, tint);
  } else if (SEA[shape]) vessel(c, shape, size, tint, options);
  else if (shape === 'truck') truck(c, size, tint);
  else tank(c, size, tint);
}

// How far an icon reaches from its middle, in px: behind it, ahead and to each
// side. Every frame copies dozens of them, so the empty room around counts.
function reach(shape, size, { moving, deep }) {
  const ahead = Math.ceil(0.8 * size) + 4;
  const wide = AIR[shape] ? 0.5 : moving && !deep ? 0.32 : 0.24;
  return { behind: moving ? Math.ceil(TRAIL * size) + 2 : ahead, ahead, aside: Math.ceil(wide * size) + 6 };
}

/**
 * The icons already drawn: draw() copies one to its place, turned to `angle`
 * (radians). `moving` leaves a wake or vapour, `deep` is under water, `height`
 * (0 to 1) is how far from the ground an aircraft flies.
 */
export function createSprites() {
  const known = new Map();

  // A picture with its middle at the origin; `away` px to the left of it.
  function surface({ behind, ahead, aside }, ratio, away = 0) {
    const image = Object.assign(document.createElement('canvas'),
      { width: Math.ceil((behind + ahead) * ratio), height: Math.ceil(2 * aside * ratio) });
    const c = image.getContext('2d');
    c.setTransform(ratio, 0, 0, ratio, (behind - away) * ratio, aside * ratio);
    return { c, copy: { image, x: -behind, y: -aside, width: image.width / ratio, height: image.height / ratio } };
  }

  function make(shape, side, size, ratio, options) {
    const { c, copy } = surface(reach(shape, size, options), ratio);
    paint(c, shape, size, TINTS[side], options);
    if (!AIR[shape]) return { icon: copy };
    // Its shadow on the ground, drawn off the edge so that only the blur is left.
    const off = 4 * size;
    const { c: d, copy: shadow } = surface(reach(shape, size, {}), ratio, off);
    d.shadowColor = 'rgba(0, 0, 0, 0.5)';
    d.shadowBlur = 3 * ratio;
    d.shadowOffsetX = off * ratio;
    outline(d, AIR[shape].body, size / AIR[shape].span);
    d.fill();
    return { icon: copy, shadow };
  }

  return {
    draw(c, shape, side, x, y, angle, { scale = 1, ratio = 1, deep = false, moving = false, height = 1 } = {}) {
      const size = Math.round(SIZE[shape] * scale);
      const key = `${shape}|${side}|${size}|${ratio}|${deep}|${moving}`;
      if (!known.has(key)) known.set(key, make(shape, side, size, ratio, { deep, moving }));
      const { icon, shadow } = known.get(key);
      const copy = (what, dx, dy) => {
        c.save();
        c.translate(x + dx, y + dy);
        c.rotate(angle);
        if (height < 1) c.scale(0.6 + 0.4 * height, 0.6 + 0.4 * height);
        c.drawImage(what.image, what.x, what.y, what.width, what.height);
        c.restore();
      };
      if (shadow) copy(shadow, 1 + 4 * scale * height, 1 + 6 * scale * height);
      copy(icon, 0, 0);
    },
  };
}

// The badge of each branch on its headquarters, for a shield of 13 px.
const BADGES = {
  chief(c) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const [r, turn] = [i % 2 ? 2.9 : 7, (i * Math.PI) / 5 - Math.PI / 2];
      c.lineTo(r * Math.cos(turn), r * Math.sin(turn));
    }
    c.fill();
  },
  air(c) {
    c.rotate(-Math.PI / 2);
    outline(c, AIR.light.body, 0.82);
    c.fill();
  },
  sea(c) {
    segments(c, [[[0, -5], [0, 6]], [[-3.4, -1.8], [3.4, -1.8]]], 1);
    c.beginPath();
    c.moveTo(-5.4, 1.8);
    c.quadraticCurveTo(-4, 6, 0, 6);
    c.quadraticCurveTo(4, 6, 5.4, 1.8);
    c.stroke();
    disc(c, 0, -6, 1.5);
    c.stroke();
  },
  land(c) {
    c.fillRect(-6, -2.6, 10, 5.2);
    c.fillRect(0, -0.6, 7.4, 1.2);
    c.fillStyle = INK;
    disc(c, -1.4, 0, 1.9);
    c.fill();
  },
};

/** A headquarters: a shield with the badge of its branch. */
export function drawPost(c, branch, x, y, side, r = 13) {
  c.save();
  c.translate(x, y);
  c.scale(r / 13, r / 13);
  c.shadowColor = 'rgba(0, 0, 0, 0.6)';
  c.shadowBlur = 6;
  c.shadowOffsetY = 2;
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    const turn = (i * Math.PI) / 3 - Math.PI / 2;
    c.lineTo(13 * Math.cos(turn), 13 * Math.sin(turn));
  }
  c.closePath();
  c.fillStyle = INK;
  c.fill();
  c.shadowColor = 'transparent';
  c.lineJoin = 'round';
  c.lineWidth = 2;
  [c.strokeStyle] = TINTS[side];
  c.stroke();
  c.fillStyle = '#fff';
  c.strokeStyle = '#fff';
  c.lineCap = 'round';
  c.lineWidth = 1.5;
  BADGES[branch](c);
  c.restore();
}

/** An air base in use: a runway with its centre line. */
export function drawRunway(c, x, y, side, scale = 1) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.5);
  c.scale(scale, scale);
  c.fillStyle = INK;
  c.fillRect(-9, -3.4, 18, 6.8);
  [c.fillStyle] = TINTS[side];
  c.fillRect(-7.8, -2.2, 15.6, 4.4);
  c.fillStyle = INK;
  for (let dash = -6; dash < 6; dash += 4) c.fillRect(dash, -0.5, 2.4, 1);
  c.restore();
}

const SMOKE = ['rgba(96, 88, 80, 0.85)', 'rgba(150, 146, 140, 0.6)', 'rgba(214, 220, 224, 0.4)', null]; // by the level of clean energy
const WALLS = { civil: ['#ffffff', '#dbe6ee', '#9db3c4'], old: ['#c0916f', '#966a50', '#5e4132'], arms: ['#a9bccb', '#6f879b', '#435668'] };

/**
 * A factory of the empire on the map, 26 px wide: `kind` is 'civil', 'old' or 'arms', `clean` the level of
 * its energy (0 to 3), which takes away its smoke, and `rising` one that is being built.
 */
export function drawFactory(c, x, y, { kind = 'civil', clean = 0, rising = false, scale = 1 } = {}) {
  const [light, middle, shade] = WALLS[kind];
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.lineJoin = 'round';
  const smoke = kind === 'old' ? SMOKE[Math.min(1, clean)] : SMOKE[Math.min(3, clean + 1)];
  if (smoke && !rising) {
    c.fillStyle = smoke;
    for (const [px, py, r] of [[8.4, -15, 2.4], [10.6, -18.6, 3.2], [14, -22, 4], ...(kind === 'old' ? [[4, -14, 2.2], [6, -18, 3], [9, -23, 4]] : [])]) {
      disc(c, px, py, r);
      c.fill();
    }
  }
  c.globalAlpha = rising ? 0.62 : 1;
  const shape = [[-13, 7], [-13, -2], [-7.6, -6.4], [-7.6, -2], [-2.2, -6.4], [-2.2, -2], [3.2, -6.4], [3.2, -12], [6, -12], [6, -4], [7.4, -4], [7.4, -12], [10.2, -12], [10.2, -4], [13, -4], [13, 7]];
  outline(c, shape, 1);
  c.strokeStyle = INK;
  c.lineWidth = 2.4;
  c.stroke();
  const wall = c.createLinearGradient(0, -12, 0, 7);
  [light, middle, shade].forEach((tone, i) => wall.addColorStop(i / 2, tone));
  c.fillStyle = wall;
  c.fill();
  c.fillStyle = rising ? INK : '#fff2b8';
  for (const wx of [-10.6, -5.4, -0.2, 5, 10]) c.fillRect(wx - 1.1, 1, 2.2, 2.6);
  c.globalAlpha = 1;
  if (rising) {
    // A crane over it.
    c.strokeStyle = '#ffc34d';
    c.lineWidth = 1.6;
    segments(c, [[[-9, 7], [-9, -16]], [[-13, -14], [7, -14]], [[3, -14], [3, -8]]], 1);
  } else if (clean && kind !== 'arms') {
    // Solar panels, a wind turbine and, with fusion, its ring of light.
    c.fillStyle = '#2f7fd0';
    for (const px of [-11.6, -6.2, -0.8]) outline(c, [[px, -3.2], [px + 3.6, -6], [px + 3.6, -4.4], [px, -1.6]], 1), c.fill();
    if (clean > 1) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 1.3;
      segments(c, [[[-16, 7], [-16, -8]], ...[0, 2.1, 4.2].map((t) => [[-16, -8], [-16 + 6 * Math.sin(t), -8 - 6 * Math.cos(t)]])], 1);
    }
    if (clean > 2) {
      c.strokeStyle = '#8df0ff';
      c.lineWidth = 1.8;
      disc(c, 0, 2.2, 3.4);
      c.stroke();
    }
  }
  c.restore();
}

// A tank seen from the side, for the shop.
function sideTank(c, { low = false, gun = true } = {}) {
  outline(c, [[-13, 2], [-10.6, -1.6], [10, -1.6], [13.4, 2]], 1);
  c.fill();
  outline(c, low ? [[-7, -1.6], [-5, -4.6], [4, -4.6], [6.4, -1.6]] : [[-7.6, -1.6], [-6, -7], [3, -7], [7, -1.6]], 1);
  c.fill();
  if (gun) c.fillRect(3, low ? -4.2 : -5.4, 11.6, 1.8);
  outline(c, [[-12.6, 3.2], [12.8, 3.2], [9.4, 9], [-9.4, 9]], 1);
  c.fill();
  c.save();
  c.fillStyle = INK;
  for (const x of [-8, -4, 0, 4, 8]) {
    disc(c, x, 6, 1.5);
    c.fill();
  }
  c.restore();
}

// The signs of the stations that have no silhouette.
const SIGNS = {
  chief(c) {
    c.scale(1.36, 1.36);
    BADGES.chief(c);
  },
  nuclear(c) {
    for (let blade = 0; blade < 3; blade++) {
      const middle = blade * (FULL / 3) - Math.PI / 2;
      c.beginPath();
      c.arc(0, 0, 9.5, middle - Math.PI / 6, middle + Math.PI / 6);
      c.arc(0, 0, 3.6, middle + Math.PI / 6, middle - Math.PI / 6, true);
      c.fill();
    }
    disc(c, 0, 0, 1.9);
    c.fill();
  },
  intel(c) {
    for (const r of [3, 6.2, 9.4]) {
      disc(c, 0, 0, r);
      c.stroke();
    }
    segments(c, [[[0, 0], [6.6, -6.6]]], 1);
  },
  atom(c) {
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.ellipse(0, 0, 10.4, 4, (i * Math.PI) / 3 + Math.PI / 2, 0, FULL);
      c.stroke();
    }
    disc(c, 0, 0, 2);
    c.fill();
  },
  missile(c) {
    c.rotate(Math.PI / 4);
    outline(c, [[0, -13], [2.6, -8], [2.6, 5], [6.5, 9.5], [6.5, 11.5], [-6.5, 11.5], [-6.5, 9.5], [-2.6, 5], [-2.6, -8]], 1);
    c.fill();
  },
  shield(c) {
    c.beginPath();
    c.moveTo(0, -11);
    c.quadraticCurveTo(4, -8, 9, -7.6);
    c.quadraticCurveTo(9.4, 5.4, 0, 11);
    c.quadraticCurveTo(-9.4, 5.4, -9, -7.6);
    c.quadraticCurveTo(-4, -8, 0, -11);
    c.fill();
  },
  factory(c) {
    outline(c, [[-11, 9], [-11, -1], [-5.6, -5.4], [-5.6, -1], [-0.2, -5.4], [-0.2, -1], [5, -5.4], [5, -10.5], [9, -10.5], [9, 9]], 1);
    c.fill();
  },
  leaf(c) {
    c.beginPath();
    c.moveTo(9, -9.5);
    c.quadraticCurveTo(-10, -9, -8.6, 3);
    c.quadraticCurveTo(-7.6, 9.4, -1, 8.4);
    c.quadraticCurveTo(9.6, 6.6, 9, -9.5);
    c.fill();
    segments(c, [[[-7, 6.4], [-11, 10.6]]], 1);
  },
  medicine(c) {
    c.fillRect(-3.2, -10, 6.4, 20);
    c.fillRect(-10, -3.2, 20, 6.4);
  },
  burst(c) {
    outline(c, Array.from({ length: 20 }, (_, i) => [(i % 2 ? 5.2 : 11.4) * Math.cos((i * Math.PI) / 10), (i % 2 ? 5.2 : 11.4) * Math.sin((i * Math.PI) / 10)]), 1);
    c.fill();
  },
  tank1: (c) => sideTank(c),
  tank2(c) {
    sideTank(c);
    segments(c, [[[-2.4, -7], [-2.4, -10]], [[-4, -10], [4.6, -10]]], 1);
  },
  tank3(c) {
    // Nobody inside: an antenna on a low turret.
    sideTank(c, { low: true });
    segments(c, [[[-6, -3], [-8, -10]]], 1);
    disc(c, -8.2, -10.4, 1.7);
    c.fill();
  },
  tank4(c) {
    sideTank(c, { low: true, gun: false });
    c.fillRect(1.5, -4.4, 5, 3);
    c.strokeStyle = '#6ff0ff';
    c.lineWidth = 2.2;
    segments(c, [[[7, -3], [14.6, -7]]], 1);
  },
  hive(c) {
    for (const [x, y] of [[-8.4, -5], [0, -8], [8.4, -5], [-8.4, 5], [0, 2], [8.4, 5]]) {
      outline(c, [[x + 4.4, y + 1.8], [x, y - 3.4], [x - 4.4, y + 1.8], [x, y + 0.2]], 1);
      c.fill();
    }
  },
  robot(c) {
    c.fillRect(-5, -10.5, 10, 7);
    c.fillRect(-6.6, -2.4, 13.2, 7.4);
    c.fillRect(-9.6, -2.4, 2, 7);
    c.fillRect(7.6, -2.4, 2, 7);
    c.fillRect(-5.2, 6, 3.6, 5);
    c.fillRect(1.6, 6, 3.6, 5);
    c.fillStyle = INK;
    c.fillRect(-3.2, -8.2, 2.2, 2.2);
    c.fillRect(1, -8.2, 2.2, 2.2);
  },
  satellite(c) {
    c.rotate(-0.5);
    c.fillRect(-3, -4, 6, 8);
    for (const x of [-13, 4.6]) {
      c.fillRect(x, -3.4, 8.4, 6.8);
      c.save();
      c.strokeStyle = INK;
      c.lineWidth = 0.9;
      segments(c, [[[x + 2.8, -3.4], [x + 2.8, 3.4]], [[x + 5.6, -3.4], [x + 5.6, 3.4]]], 1);
      c.restore();
    }
    segments(c, [[[0, -4], [0, -8]]], 1);
    disc(c, 0, -8.6, 1.7);
    c.fill();
  },
  starship(c) {
    c.rotate(-0.35);
    outline(c, [[14, 0], [5, -3.6], [-3, -4], [-9, -9], [-12, -9], [-9.6, -2.6], [-12, 0], [-9.6, 2.6], [-12, 9], [-9, 9], [-3, 4], [5, 3.6]], 1);
    c.fill();
    c.fillStyle = INK;
    outline(c, [[8, 0], [4, -1.7], [1, -1.4], [1, 1.4], [4, 1.7]], 1);
    c.fill();
  },
  chip(c) {
    c.fillRect(-6.6, -6.6, 13.2, 13.2);
    segments(c, [-4, 0, 4].flatMap((k) => [[[k, -6.6], [k, -10.6]], [[k, 6.6], [k, 10.6]], [[-6.6, k], [-10.6, k]], [[6.6, k], [10.6, k]]]), 1);
    c.fillStyle = INK;
    c.fillRect(-2.8, -2.8, 5.6, 5.6);
  },
  book(c) {
    for (const side of [1, -1]) {
      c.beginPath();
      c.moveTo(side * 0.8, -6);
      c.quadraticCurveTo(side * 6, -9.4, side * 11, -7);
      c.lineTo(side * 11, 6.6);
      c.quadraticCurveTo(side * 6, 4.4, side * 0.8, 8);
      c.fill();
    }
  },
  train(c) {
    outline(c, [[-13, 5], [-13, -6], [3, -6], [9, -3], [13.4, 2.4], [13.4, 5]], 1);
    c.fill();
    segments(c, [[[-13, 8.4], [13.4, 8.4]]], 1);
    c.fillStyle = INK;
    for (const x of [-10.6, -6, -1.4]) c.fillRect(x, -3.4, 3.2, 3);
    outline(c, [[3.4, -3.4], [6.6, -2], [8.6, -0.4], [3.4, -0.4]], 1);
    c.fill();
  },
  rocket(c) {
    c.rotate(Math.PI / 5);
    c.beginPath();
    c.moveTo(0, -12);
    c.quadraticCurveTo(5, -6, 4, 5);
    c.lineTo(-4, 5);
    c.quadraticCurveTo(-5, -6, 0, -12);
    c.fill();
    outline(c, [[4, 0], [8.4, 5], [8.4, 9], [4, 6]], 1);
    c.fill();
    outline(c, [[-4, 0], [-8.4, 5], [-8.4, 9], [-4, 6]], 1);
    c.fill();
    c.fillRect(-1.8, 6.6, 3.6, 4.6);
    c.fillStyle = INK;
    disc(c, 0, -3.4, 1.9);
    c.fill();
  },
  diplomacy(c) {
    for (const [x, y] of [[-3.6, -1], [3.6, 1]]) {
      disc(c, x, y, 6);
      c.stroke();
    }
  },
};
const drawn = new Map();

/** An icon as the address of a picture of 30 × 24 px, for buttons and legends. */
export function iconUrl(name, side = 'plain') {
  const key = `${name}|${side}`;
  if (drawn.has(key)) return drawn.get(key);
  const [width, height, ratio] = [30, 24, 3];
  const image = Object.assign(document.createElement('canvas'), { width: width * ratio, height: height * ratio });
  const c = image.getContext('2d');
  c.setTransform(ratio, 0, 0, ratio, (width / 2) * ratio, (height / 2) * ratio);
  if (SIGNS[name]) {
    [, c.fillStyle] = TINTS[side];
    c.strokeStyle = c.fillStyle;
    c.lineWidth = 1.6;
    SIGNS[name](c);
  } else if (name === 'runway') {
    drawRunway(c, 0, 0, side, 1.3);
  } else if (BADGES[name.replace('post-', '')] && name.startsWith('post-')) {
    drawPost(c, name.replace('post-', ''), 0, 0, side, 11);
  } else {
    // An aircraft stands on its tail, its nose and its tail inside the picture.
    const xs = AIR[name]?.body.map(([x]) => x);
    const long = xs && Math.max(...xs) - Math.min(...xs);
    c.rotate(xs ? -Math.PI / 2 : -0.4);
    if (xs) c.translate(-((Math.max(...xs) + Math.min(...xs)) / 2) * Math.min(20 / AIR[name].span, 21 / long), 0);
    const size = xs ? Math.min(20, (21 * AIR[name].span) / long) : name === 'tank' || name === 'truck' ? 21 : 27;
    paint(c, name, size, TINTS[side], { deep: false, moving: false });
  }
  drawn.set(key, image.toDataURL());
  return drawn.get(key);
}
