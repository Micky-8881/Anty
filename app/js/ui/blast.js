// Explosions, drawn once and used again: each kind has a strip of frames, made
// the first time that it is needed from puffs of fire and smoke that grow, rise
// and cool down. A frame is a small canvas, so showing one costs one drawImage.
const FULL = 2 * Math.PI;
const SIZE = 232; // px of a frame
const UNIT = 40; // px that the radius of an explosion takes in a frame
const FRAMES = 26;
const PUFF = 64; // px of the puffs the frames are made of
export const BURST = 0.42; // part of the week that a strip lasts

// The same numbers every time: no two explosions of a kind differ, only how they are turned.
function dice(seed) {
  let x = seed;
  return () => {
    x = (Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return ((x ^ (x >>> 13)) >>> 0) / 4294967296;
  };
}
const mix = (a, b, part) => a.map((v, i) => v + (b[i] - v) * part);
// From the heart of the fire to cold smoke: red, green, blue.
const FIRE = [[255, 252, 232], [255, 226, 130], [255, 164, 48], [226, 88, 26], [122, 42, 22], [52, 42, 38], [36, 33, 32]];
const PLASMA = [[255, 255, 255], [196, 244, 255], [96, 196, 255], [92, 116, 246], [92, 62, 170], [46, 42, 62], [34, 34, 42]];
const HEATS = { fire: FIRE, plasma: PLASMA };
const WATER = [[255, 255, 255], [214, 232, 240], [150, 184, 200]];
const STEPS = 12;

function surface(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

// A lumpy, soft ball of one colour; two shapes of each.
function puff([r, g, b], shape) {
  const canvas = surface(PUFF);
  const c = canvas.getContext('2d');
  const roll = dice(11 + shape * 97);
  const blob = (x, y, radius, alpha) => {
    const glow = c.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha})`);
    glow.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${0.55 * alpha})`);
    glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    c.fillStyle = glow;
    c.fillRect(0, 0, PUFF, PUFF);
  };
  const half = PUFF / 2;
  blob(half, half, half * 0.8, 0.7);
  for (let i = 0; i < 7; i++) {
    const turn = roll() * FULL;
    const far = half * (0.2 + 0.32 * roll());
    blob(half + Math.cos(turn) * far, half + Math.sin(turn) * far, half * (0.3 + 0.2 * roll()), 0.5);
  }
  return canvas;
}

const ramp = (colours) => Array.from({ length: STEPS }, (_, i) => {
  const at = (i / (STEPS - 1)) * (colours.length - 1);
  const colour = mix(colours[Math.floor(at)], colours[Math.min(colours.length - 1, Math.floor(at) + 1)], at % 1).map(Math.round);
  return [puff(colour, 0), puff(colour, 1)];
});

const ease = (x, speed) => 1 - Math.exp(-speed * x);

/** The strips of the kinds of explosion: 'ground', 'air', 'sea' and 'plasma', the one that does not exist. */
export function createBlasts() {
  const heats = {};
  let fire = null; // the heat of the kind that is being painted
  let spray = null;
  let light = null;
  const strips = {};

  const stamp = (c, set, cold, shape, x, y, radius, alpha) => {
    if (alpha <= 0.01 || radius <= 0) return;
    c.globalAlpha = Math.min(1, alpha);
    const image = set[Math.min(STEPS - 1, Math.max(0, Math.round(cold * (STEPS - 1))))][shape];
    c.drawImage(image, x - radius, y - radius, 2 * radius, 2 * radius);
  };

  // The ring of the shock wave, seen from above at an angle over land and sea.
  function ring(c, x, y, age, flat, colour) {
    const part = age / 0.32;
    if (part >= 1) return;
    c.globalAlpha = 0.85 * (1 - part) ** 1.5;
    c.strokeStyle = colour;
    c.lineWidth = 1 + 4 * (1 - part);
    c.beginPath();
    c.ellipse(x, y, UNIT * (0.3 + 2.2 * ease(part, 2.2)), UNIT * flat * (0.3 + 2.2 * ease(part, 2.2)), 0, 0, FULL);
    c.stroke();
  }

  // Pieces thrown out, each with its trail, that fall and go out.
  function debris(c, x, y, age, { seed, pieces, up, fall, reach }) {
    const roll = dice(seed);
    c.lineCap = 'round';
    for (let i = 0; i < pieces; i++) {
      const turn = up ? -Math.PI * (0.08 + 0.84 * roll()) : roll() * FULL;
      const speed = reach * (0.45 + 0.55 * roll());
      const life = 0.35 + 0.45 * roll();
      const thick = 1 + 2 * roll();
      if (age >= life) continue;
      const spot = (t) => [x + Math.cos(turn) * speed * UNIT * ease(t, 3.4),
        y + Math.sin(turn) * speed * UNIT * ease(t, 3.4) + fall * UNIT * t * t];
      const heat = age / life;
      c.globalAlpha = 1 - heat ** 2;
      c.strokeStyle = heat < 0.45 ? '#ffe6a0' : heat < 0.75 ? '#ff9a3c' : '#6b4a3a';
      c.lineWidth = thick * (1 - 0.5 * heat);
      c.beginPath();
      c.moveTo(...spot(Math.max(0, age - 0.07)));
      c.lineTo(...spot(age));
      c.stroke();
    }
  }

  // A ball of fire that swells, rises and turns into smoke.
  function ball(c, x, y, age, { seed, puffs, size, spread, lift, cool, dark }) {
    const roll = dice(seed);
    const list = Array.from({ length: puffs }, () => {
      const turn = roll() * FULL;
      const far = Math.sqrt(roll());
      const late = 0.1 * roll();
      const own = 0.7 + 0.6 * roll();
      const t = Math.max(0, age - late);
      return { x: x + Math.cos(turn) * far * spread * UNIT * ease(t, 6),
        y: y + Math.sin(turn) * far * spread * UNIT * 0.8 * ease(t, 6) - lift * UNIT * own * t * (0.6 + far),
        r: size * UNIT * own * (0.25 + 0.75 * ease(t, 7)) * (1 + 0.5 * t), cold: Math.min(1, t * cool * (0.75 + 0.6 * far)), far, shape: roll() < 0.5 ? 0 : 1, t };
    });
    // The smoke behind and the fire, which adds its light, in front.
    for (const p of list) {
      if (p.cold > 0.55) stamp(c, fire, p.cold, p.shape, p.x, p.y, p.r * 1.15, dark * (1 - 0.45 * p.t));
    }
    c.globalCompositeOperation = 'lighter';
    for (const p of list) {
      if (p.t > 0 && p.cold <= 0.62) stamp(c, fire, p.cold, p.shape, p.x, p.y, p.r, 0.8 * (1 - p.cold));
    }
    c.globalCompositeOperation = 'source-over';
  }

  // The column of smoke that leans with the wind while something burns under it.
  function column(c, x, y, age, { seed, tall, wide, thick, flames }) {
    const grown = ease(age, 3.2);
    const roll = dice(seed);
    const puffs = 18;
    for (let i = puffs - 1; i >= 0; i--) {
      const h = (i + roll()) / puffs;
      if (h > grown) continue;
      const sway = (roll() - 0.5) * wide * (0.3 + h);
      stamp(c, fire, 1 - 0.12 * (1 - h) * flames, i % 2, x + UNIT * (0.75 * h * h * tall * 0.45 + sway), y - UNIT * tall * h,
        UNIT * wide * (0.34 + 0.62 * h), thick * (1 - 0.75 * h));
    }
    if (!flames) return;
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const far = (roll() - 0.5) * 0.8;
      stamp(c, fire, 0.28 + 0.3 * roll(), i % 2, x + UNIT * far, y - UNIT * 0.25 * roll(), UNIT * (0.24 + 0.16 * roll()), 0.75 * flames * grown);
    }
    c.globalCompositeOperation = 'source-over';
  }

  // A tower of water that goes up and comes down, with its foam around.
  function tower(c, x, y, age) {
    const up = Math.sin(Math.PI * Math.min(1, age / 0.72)) ** 0.8;
    const roll = dice(5);
    c.globalAlpha = 0.75 * (1 - age);
    for (let i = 0; i < 16; i++) {
      const turn = roll() * FULL;
      const far = UNIT * (0.4 + 1.1 * ease(age, 4)) * (0.8 + 0.3 * roll());
      stamp(c, spray, 0.2 + 0.5 * age, i % 2, x + Math.cos(turn) * far, y + 0.42 * Math.sin(turn) * far, UNIT * 0.26, 0.5 * (1 - age));
    }
    if (age >= 0.72) return;
    for (let i = 0; i < 26; i++) {
      const h = (i + roll()) / 26;
      stamp(c, spray, 0.15 + 0.6 * h * age, i % 2, x + UNIT * (roll() - 0.5) * (0.5 + 0.7 * h), y - UNIT * 2.5 * h * up,
        UNIT * (0.2 + 0.22 * h), 0.7 * (1 - 0.6 * h) * (1 - age));
    }
  }

  const PAINT = {
    ground(c, x, y, age) {
      ring(c, x, y, age, 0.42, '#fff1d0');
      column(c, x, y, age, { seed: 21, tall: 2.7, wide: 0.95, thick: 0.62, flames: 1 });
      ball(c, x, y - 0.25 * UNIT, age, { seed: 3, puffs: 26, size: 0.55, spread: 0.95, lift: 1.5, cool: 1.5, dark: 0.6 });
      debris(c, x, y, age, { seed: 9, pieces: 18, up: true, fall: 3.2, reach: 2.3 });
    },
    air(c, x, y, age) {
      ring(c, x, y, age, 1, '#ffffff');
      ball(c, x, y, age, { seed: 31, puffs: 20, size: 0.5, spread: 0.85, lift: 0.1, cool: 1.9, dark: 0.55 });
      debris(c, x, y, age, { seed: 14, pieces: 22, up: false, fall: 2.6, reach: 2.1 });
      // The aircraft comes down burning.
      const down = (t) => [x + UNIT * 1.25 * ease(t, 1.6), y + UNIT * 2.1 * t ** 1.5];
      for (let i = 12; i >= 0; i--) {
        const t = age * (1 - i / 13);
        stamp(c, fire, i < 2 && age < 0.9 ? 0.2 + 0.2 * i : 0.86 + 0.01 * i, i % 2, ...down(t), UNIT * (0.13 + 0.02 * i), i < 2 ? 0.95 : 0.55 * (1 - i / 14));
      }
    },
    sea(c, x, y, age) {
      ring(c, x, y, age, 0.42, '#e8f6ff');
      column(c, x, y, Math.max(0, age - 0.12), { seed: 27, tall: 2.4, wide: 0.8, thick: 0.6, flames: 0.9 });
      tower(c, x, y, age);
      ball(c, x, y - 0.3 * UNIT, age, { seed: 6, puffs: 18, size: 0.5, spread: 0.75, lift: 1.1, cool: 1.7, dark: 0.55 });
      debris(c, x, y, age, { seed: 17, pieces: 12, up: true, fall: 3.4, reach: 2 });
    },
    plasma(c, x, y, age) {
      ring(c, x, y, age, 0.42, '#d6f6ff');
      ring(c, x, y, Math.max(0, age - 0.08), 0.42, '#7fb4ff');
      column(c, x, y, age, { seed: 21, tall: 2.7, wide: 1.05, thick: 0.5, flames: 1 });
      ball(c, x, y - 0.3 * UNIT, age, { seed: 3, puffs: 30, size: 0.6, spread: 1.05, lift: 1.5, cool: 1.2, dark: 0.5 });
    },
  };

  function frame(kind, i) {
    strips[kind] ??= [];
    if (!strips[kind][i]) {
      const heat = kind === 'plasma' ? 'plasma' : 'fire';
      heats[heat] ??= ramp(HEATS[heat]);
      fire = heats[heat];
      const canvas = surface(SIZE);
      if (kind === 'sea') spray ??= ramp(WATER);
      // Over land and sea the smoke needs the room above.
      PAINT[kind](canvas.getContext('2d'), SIZE / 2, SIZE * (kind === 'air' ? 0.42 : 0.7), (i + 0.5) / FRAMES);
      strips[kind][i] = canvas;
    }
    return strips[kind][i];
  }

  return {
    /**
     * Draws an explosion of radius `r` with its centre at x, y. `age` is the part
     * of the week since it went off; the last frame, what still burns, stays.
     */
    draw(c, kind, x, y, r, age, mirror = false) {
      const i = Math.min(FRAMES - 1, Math.floor((age / BURST) * FRAMES));
      const image = frame(kind, i);
      const scale = r / UNIT;
      const late = Math.max(0, (age - BURST) / (1 - BURST));
      c.save();
      c.globalAlpha = 1 - 0.25 * late;
      c.translate(x, y);
      c.scale(mirror ? -scale : scale, scale);
      c.drawImage(image, -SIZE / 2, -SIZE * (kind === 'air' ? 0.42 : 0.7));
      c.restore();
    },
    /** The light it throws on everything around in its first moments. */
    glow(c, x, y, r, age) {
      const part = age / 0.1;
      if (part >= 1) return;
      if (!light) {
        light = surface(128);
        const g = light.getContext('2d');
        const shine = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        shine.addColorStop(0, 'rgba(255, 244, 214, 0.95)');
        shine.addColorStop(0.2, 'rgba(255, 206, 120, 0.5)');
        shine.addColorStop(1, 'rgba(255, 140, 40, 0)');
        g.fillStyle = shine;
        g.fillRect(0, 0, 128, 128);
      }
      const size = r * (3 + 2.4 * part);
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = (1 - part) ** 1.4;
      c.drawImage(light, x - size, y - size, 2 * size, 2 * size);
      c.restore();
    },
  };
}
