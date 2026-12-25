import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCamera } from '../app/js/ui/camera.js';
import { createMesh, sheetAt, sheetsFor } from '../app/js/ui/ground.js';

const index = JSON.parse(readFileSync(new URL('../app/ground/index.json', import.meta.url), 'utf8'));
const has = (level, c, r) => (index.levels[level] ?? []).includes(`${c}-${r}`);
const EQUATOR = 2048 / (2 * Math.PI); // texels per radian of level 3 at the equator
const SCREENS = [{ width: 390, height: 452, ratio: 3 }, { width: 1280, height: 800, ratio: 2 }, { width: 1920, height: 1080, ratio: 1 }];
const PLACES = [[134, 34], [31, 49], [-75, 40], [-60, -34], [103, 60], [179, -18], [0, 0], [20, 78], [30, -70]];
const views = SCREENS.flatMap(({ width, height, ratio }) => PLACES.flatMap(([lng, lat]) => [0.5, 1, 3, 9, 30].map((zoom) => (
  { ratio, camera: createCamera({ lng, lat, scale: (zoom * Math.min(width, height)) / 2, x: width / 2, y: height / 2, width, height }) }))));
const name = ({ camera, ratio }) => `${camera.lng},${camera.lat} ×${Math.round(camera.scale)} on ${camera.width} at ${ratio}`;
const samples = (camera, n) => Array.from({ length: n * n }, (_, i) => (
  [((i % n) + 0.5) * (camera.width / n), (Math.floor(i / n) + 0.5) * (camera.height / n)]))
  .map((at) => camera.invert(at)).filter((place) => place && Math.abs(place[1]) < 85);

test('a place falls on the right sheet', () => {
  assert.deepEqual(sheetAt([-179.9, 85], 5), { c: 0, r: 0 });
  assert.deepEqual(sheetAt([0.1, -0.1], 4), { c: 1, r: 1 });
  assert.deepEqual(sheetAt([139.7, 35.7], 7), { c: 14, r: 6 });
  assert.deepEqual(sheetAt([180, 0.1], 3), { c: 0, r: 0 });
});

test('every point that shows is on the closest sheet there is', () => {
  for (const view of views) {
    const sheets = sheetsFor(view.camera, index, view.ratio);
    const asked = new Set(sheets.map(({ level, c, r }) => `${level}/${c}-${r}`));
    const deepest = Math.max(...sheets.map((s) => s.level));
    for (const place of samples(view.camera, 24)) {
      let level = deepest;
      let at = sheetAt(place, level);
      while (!has(level, at.c, at.r)) at = sheetAt(place, --level);
      assert.ok(asked.has(`${level}/${at.c}-${at.r}`), `${place} needs ${level}/${at.c}-${at.r}: ${name(view)}`);
    }
  }
});

test('it asks for sheets that exist, the wide ones first, and few of them', () => {
  for (const view of views) {
    const sheets = sheetsFor(view.camera, index, view.ratio);
    assert.deepEqual(sheets[0], { level: 3, c: 0, r: 0 });
    sheets.forEach(({ level, c, r }, i) => {
      assert.ok(has(level, c, r), `${level}/${c}-${r}`);
      if (i) assert.ok(level >= sheets[i - 1].level);
    });
    assert.equal(new Set(sheets.map((s) => JSON.stringify(s))).size, sheets.length);
    const most = view.ratio === 3 ? 13 : 18;
    assert.ok(sheets.length <= most, `${sheets.length} sheets: ${name(view)}`);
  }
});

test('the picture is as sharp as the screen can show, up to the closest level', () => {
  for (const view of views.filter(({ camera }) => Math.abs(camera.lat) < 60)) {
    const { camera, ratio } = view;
    const deepest = Math.max(...sheetsFor(camera, index, ratio).map((s) => s.level));
    const place = [camera.lng, camera.lat];
    if (deepest === 7 || !has(deepest + 1, ...Object.values(sheetAt(place, deepest + 1)))) continue;
    const texels = (EQUATOR * 2 ** (deepest - 3)) / Math.cos((camera.lat * Math.PI) / 180);
    assert.ok(texels >= 0.75 * Math.min(ratio, 2) * camera.scale, `${name(view)}: ${texels / camera.scale} texels per px`);
  }
});

test('the mesh of a sheet lies where the sheet is', () => {
  const mesh = createMesh({ level: 5, c: 3, r: 1 }, 8);
  const camera = createCamera({ lng: 120, lat: 40, scale: 500, x: 0, y: 0 });
  const corner = (column, row) => [0, 1, 2].map((k) => mesh.points[(row * 9 + column) * 3 + k]);
  const place = ([x, y, z]) => [(Math.atan2(y, x) * 180) / Math.PI, (Math.asin(z) * 180) / Math.PI];
  const close = (a, b) => a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) < 1e-4, `${a} and ${b}`));
  close(place(corner(0, 0)), [90, 66.51326]);
  close(place(corner(8, 8)).map(Math.abs), [180, 0]);
  close(place(corner(4, 8)), [135, 0]);
  assert.ok(camera.visible(place(corner(4, 4))));
});
