// The satellite picture on the globe. It comes in square sheets, each level twice
// as close as the one before (tools/ground.py); the ones that show are cut in
// cells and every cell is laid on its place of the sphere. Only 2D drawing, so
// it needs no graphics card.
import { vector } from './camera.js';

const RAD = Math.PI / 180;
const FIRST = 3; // the level where one sheet is the whole world
const EDGE = 85.05; // latitude where the sheets end
const FADE = 82; // where the colour of the poles starts
const SHARP = 0.8; // texels wanted for each pixel of the screen
const DENSE = 2; // screens denser than this get no finer picture
const MOST = 12; // sheets of the closest level drawn at once
const CELLS = 32; // per side of a sheet
const LOOSE = 8; // the same, only to see whether a sheet shows
const AT_ONCE = 4; // downloads
const SPARE = 3; // sheets kept in memory once they no longer show: each one takes 16 MB
const AGAIN = 15000; // ms before asking again for a sheet that did not come
const COLORS = { space: '#04080e', sea: '#0c1a30', land: '#3f4a3c', north: '#133055', south: '#dadbdb' };

const latitudeOf = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;
const heightOf = (lat) => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2;
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

/** The sheet of a level that holds a place. */
export function sheetAt([lng, lat], level) {
  const side = 2 ** (level - FIRST);
  return { c: clamp(Math.floor(((lng + 180) / 360) * side), 0, side - 1),
    r: clamp(Math.floor(heightOf(lat) * side), 0, side - 1) };
}

/** The corners of the cells of a sheet, row by row, as vectors from the centre of the Earth. */
export function createMesh({ level, c, r }, cells = CELLS) {
  const side = 2 ** (level - FIRST);
  const points = new Float32Array((cells + 1) ** 2 * 3);
  for (let row = 0, i = 0; row <= cells; row++) {
    const lat = latitudeOf((r + row / cells) / side);
    for (let column = 0; column <= cells; column++, i += 3) {
      points.set(vector([((c + column / cells) / side) * 360 - 180, lat]), i);
    }
  }
  return { points, cells, angle: (360 / side / cells) * RAD, ...turned(cells) };
}

// Room for the corners once turned to the view.
const turned = (cells) => ({ xs: new Float64Array((cells + 1) ** 2), ys: new Float64Array((cells + 1) ** 2),
  zs: new Float64Array((cells + 1) ** 2) });

function turn({ points, xs, ys, zs }, camera) {
  const { right, up, out, scale, x, y } = camera;
  for (let i = 0, k = 0; i < xs.length; i++, k += 3) {
    const [a, b, c] = [points[k], points[k + 1], points[k + 2]];
    xs[i] = x + scale * (right[0] * a + right[1] * b);
    ys[i] = y - scale * (up[0] * a + up[1] * b + up[2] * c);
    zs[i] = out[0] * a + out[1] * b + out[2] * c;
  }
}

// Calls `each` with the corners of the cells that may show, until it returns true.
function cellsInView(mesh, camera, each) {
  turn(mesh, camera);
  const { cells, angle, xs, ys, zs } = mesh;
  const bulge = angle ** 2 / 6; // how far a cell swells over its corners
  const margin = camera.scale * bulge + 1;
  for (let row = 0; row < cells; row++) {
    for (let column = 0; column < cells; column++) {
      const a = row * (cells + 1) + column;
      const [b, c, d] = [a + 1, a + cells + 1, a + cells + 2];
      if (Math.max(zs[a], zs[b], zs[c], zs[d]) < -bulge) continue;
      if (Math.max(xs[a], xs[b], xs[c], xs[d]) + margin < 0 || Math.max(ys[a], ys[b], ys[c], ys[d]) + margin < 0
        || Math.min(xs[a], xs[b], xs[c], xs[d]) - margin > camera.width
        || Math.min(ys[a], ys[b], ys[c], ys[d]) - margin > camera.height) continue;
      if (each(row, column, a, b, c, d)) return true;
    }
  }
  return false;
}

const loose = new Map(); // "level/column-row" → its loose mesh
function shows(sheet, camera) {
  const key = keyOf(sheet);
  if (!loose.has(key)) loose.set(key, createMesh(sheet, LOOSE));
  return cellsInView(loose.get(key), camera, () => true);
}

const keyOf = ({ level, c, r }) => `${level}/${c}-${r}`;
const parentOf = ({ level, c, r }) => ({ level: level - 1, c: c >> 1, r: r >> 1 });

/**
 * The sheets that draw a view, the widest first: of the level the screen can
 * show or, where that one has no sheet (open sea), of the closest there is.
 */
export function sheetsFor(camera, index, ratio = 1) {
  const levels = Object.keys(index.levels).map(Number).sort((a, b) => a - b);
  const known = index.known ??= new Set(levels.flatMap((level) => index.levels[level].map((name) => `${level}/${name}`)));
  const need = SHARP * Math.min(ratio, DENSE) * camera.scale * Math.max(0.5, Math.cos(camera.lat * RAD));
  let level = levels.find((l) => (index.side / (2 * Math.PI)) * 2 ** (l - FIRST) >= need) ?? levels.at(-1);
  const inView = () => {
    const side = 2 ** (level - FIRST);
    return Array.from({ length: side * side }, (_, i) => ({ level, c: i % side, r: Math.floor(i / side) }))
      .filter((sheet) => shows(sheet, camera));
  };
  let wanted = inView();
  while (wanted.length > MOST && level > FIRST) {
    level--;
    wanted = inView();
  }
  const found = new Map([['3/0-0', { level: FIRST, c: 0, r: 0 }]]);
  for (let sheet of wanted) {
    while (sheet.level > FIRST && !known.has(keyOf(sheet))) sheet = parentOf(sheet);
    found.set(keyOf(sheet), sheet);
  }
  return [...found.values()].sort((a, b) => a.level - b.level);
}

/**
 * The picture on a canvas. `flat` traces the land, for as long as there is no
 * picture of it; `changed` is called when a sheet arrives.
 */
export function createGround(canvas, { index, folder = 'ground', flat, changed }) {
  const context = canvas.getContext('2d', { alpha: false });
  const images = new Map(); // key → its picture, the last used at the end
  const meshes = new Map();
  const waiting = new Map(); // key → true while it comes, or when it failed
  let wanted = [];

  async function load(sheet) {
    const key = keyOf(sheet);
    waiting.set(key, true);
    try {
      const answer = await fetch(`${folder}/${key}.webp`);
      if (!answer.ok) throw new Error(`${answer.status}`);
      images.set(key, await createImageBitmap(await answer.blob()));
      waiting.delete(key);
      changed?.();
    } catch {
      waiting.set(key, performance.now());
    }
    ask();
  }

  // Get what the view lacks: a few at a time, the widest first and then the closest to the middle.
  function ask() {
    let room = AT_ONCE - [...waiting.values()].filter((since) => since === true).length;
    for (const sheet of wanted) {
      if (room <= 0) return;
      const key = keyOf(sheet);
      const since = waiting.get(key);
      if (images.has(key) || since === true || performance.now() - since < AGAIN) continue;
      room--;
      load(sheet);
    }
  }

  // Lets go of the sheets that neither show nor are about to, but for the last few.
  function tidy(onScreen) {
    const left = [...images.keys()].filter((key) => !onScreen.has(key) && !wanted.some((sheet) => keyOf(sheet) === key));
    for (const key of left.slice(0, -SPARE)) {
      images.get(key).close();
      images.delete(key);
    }
  }

  function paint(sheet, camera, ratio) {
    const key = keyOf(sheet);
    const image = images.get(key);
    images.delete(key);
    images.set(key, image);
    if (!meshes.has(key)) meshes.set(key, createMesh(sheet));
    const mesh = meshes.get(key);
    const { xs, ys } = mesh;
    const cell = image.width / mesh.cells;
    cellsInView(mesh, camera, (row, column, a, b, c, d) => {
      // The cell as a parallelogram: its mean sides, about its middle.
      const ux = (xs[b] - xs[a] + xs[d] - xs[c]) / (2 * cell);
      const uy = (ys[b] - ys[a] + ys[d] - ys[c]) / (2 * cell);
      const vx = (xs[c] - xs[a] + xs[d] - xs[b]) / (2 * cell);
      const vy = (ys[c] - ys[a] + ys[d] - ys[b]) / (2 * cell);
      const [left, top] = [column * cell, row * cell];
      const x = (xs[a] + xs[b] + xs[c] + xs[d]) / 4 - ux * (left + cell / 2) - vx * (top + cell / 2);
      const y = (ys[a] + ys[b] + ys[c] + ys[d]) / 4 - uy * (left + cell / 2) - vy * (top + cell / 2);
      // Some texels more all round, so that no seam shows: one, and what the
      // corners of the cell stray from the parallelogram. At the edge of the
      // sheet there are none to take, so the last ones are stretched.
      const stray = Math.hypot(xs[a] - xs[b] - xs[c] + xs[d], ys[a] - ys[b] - ys[c] + ys[d]) / 4;
      const more = Math.min(cell / 2, 1 + stray / Math.max(0.05, Math.min(Math.hypot(ux, uy), Math.hypot(vx, vy))));
      const [x0, y0] = [Math.max(0, left - more), Math.max(0, top - more)];
      const wide = Math.min(image.width, left + cell + more) - x0;
      const tall = Math.min(image.height, top + cell + more) - y0;
      context.setTransform(ratio * ux, ratio * uy, ratio * vx, ratio * vy, ratio * x, ratio * y);
      context.drawImage(image, x0, y0, wide, tall, left - more, top - more, cell + 2 * more, cell + 2 * more);
    });
  }

  // The poles, beyond the last sheet, in one colour that fades into the picture.
  function cap(north, { lat, x, y, scale }, color) {
    const tilt = north * Math.sin(lat * RAD);
    if (tilt < 0.03) return;
    const [full, far] = [EDGE - 0.4, FADE].map((l) => scale * Math.cos(l * RAD));
    context.save();
    context.translate(x, y - north * scale * Math.sin(EDGE * RAD) * Math.cos(lat * RAD));
    context.scale(1, tilt);
    const paint = context.createRadialGradient(0, 0, full, 0, 0, far);
    paint.addColorStop(0, color);
    paint.addColorStop(1, `${color}00`);
    context.fillStyle = paint;
    context.beginPath();
    context.arc(0, 0, far, 0, 2 * Math.PI);
    context.fill();
    context.restore();
  }

  // The air over the edge of the globe.
  function limb({ x, y, scale, width, height }) {
    const far = Math.max(...[[0, 0], [width, 0], [0, height], [width, height]].map(([a, b]) => Math.hypot(a - x, b - y)));
    if (far < scale * 0.9) return;
    const glow = context.createRadialGradient(x, y, scale * 0.86, x, y, scale * 1.05);
    glow.addColorStop(0, 'rgba(120, 180, 255, 0)');
    glow.addColorStop(0.72, 'rgba(110, 170, 250, 0.3)');
    glow.addColorStop(0.75, 'rgba(120, 180, 255, 0.34)');
    glow.addColorStop(1, 'rgba(120, 180, 255, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(x, y, scale * 1.05, 0, 2 * Math.PI);
    context.fill();
  }

  return {
    draw(camera, ratio = 1) {
      wanted = sheetsFor(camera, index, ratio);
      const onScreen = new Map();
      for (let sheet of wanted) {
        while (sheet.level > FIRST && !images.has(keyOf(sheet))) sheet = parentOf(sheet);
        if (images.has(keyOf(sheet))) onScreen.set(keyOf(sheet), sheet);
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.fillStyle = COLORS.space;
      context.fillRect(0, 0, camera.width, camera.height);
      context.beginPath();
      context.arc(camera.x, camera.y, camera.scale, 0, 2 * Math.PI);
      context.fillStyle = COLORS.sea;
      context.fill();
      if (!images.has('3/0-0')) {
        context.beginPath();
        flat?.(context, camera);
        context.fillStyle = COLORS.land;
        context.fill();
      }
      context.imageSmoothingQuality = 'medium';
      for (const sheet of [...onScreen.values()].sort((a, b) => a.level - b.level)) paint(sheet, camera, ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      cap(1, camera, COLORS.north);
      cap(-1, camera, COLORS.south);
      limb(camera);
      tidy(onScreen);
      ask();
    },
    /** Whether everything that shows has arrived (or will not come). */
    get ready() {
      return wanted.length > 0 && wanted.every((sheet) => images.has(keyOf(sheet)) || typeof waiting.get(keyOf(sheet)) === 'number');
    },
  };
}
