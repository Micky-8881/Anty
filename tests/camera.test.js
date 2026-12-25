import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { geoOrthographic, geoDistance } from 'd3';
import * as topojson from 'topojson-client';
import { createCamera, mix } from '../app/js/ui/camera.js';
import { createOutlines } from '../app/js/ui/outlines.js';
import { createLand } from '../app/js/anim/land.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const world = load('world');
const land = createLand({ countries: load('countries'), world }, topojson);
const PLACES = [[139.7, 35.7], [121.5, 25], [2.35, 48.86], [-58.4, -34.6], [178, -17.8], [-179.5, 66], [37.6, 55.75], [0, 0]];
const VIEWS = [{ lng: 130, lat: 30, scale: 900, x: 400, y: 300 }, { lng: -60, lat: -40, scale: 350, x: 195, y: 226 },
  { lng: 179, lat: 5, scale: 5200, x: 640, y: 400 }, { lng: 10, lat: 60, scale: 300, x: 300, y: 300 }];
const close = (a, b, within, what) => assert.ok(Math.abs(a - b) <= within, `${what}: ${a} and ${b}`);

test('a place goes to the screen and back', () => {
  for (const view of VIEWS) {
    const camera = createCamera(view);
    let seen = 0;
    for (const place of PLACES) {
      if (!camera.visible(place)) continue;
      seen++;
      const back = camera.invert(camera.project(place));
      assert.ok(geoDistance(back, place) < 1e-6, `${place} → ${back}`);
    }
    assert.ok(seen > 0);
  }
});

test('it draws the same globe as d3', () => {
  for (const view of VIEWS) {
    const camera = createCamera(view);
    const d3 = geoOrthographic().rotate([-view.lng, -view.lat]).scale(view.scale).translate([view.x, view.y]);
    for (const place of PLACES) {
      const [x, y] = camera.project(place);
      const [dx, dy] = d3(place);
      close(x, dx, 1e-6, `x of ${place}`);
      close(y, dy, 1e-6, `y of ${place}`);
      const far = geoDistance(place, [view.lng, view.lat]);
      if (Math.abs(far - Math.PI / 2) > 0.02) assert.equal(camera.visible(place), far < Math.PI / 2, `${place}`);
    }
  }
});

test('outside the globe there is no place', () => {
  const camera = createCamera({ lng: 0, lat: 0, scale: 100, x: 200, y: 200 });
  assert.equal(camera.invert([20, 20]), null);
  assert.ok(camera.invert([200, 200]));
});

test('zooming at a point keeps the place under it', () => {
  for (const factor of [1.4, 0.7, 3]) {
    const camera = createCamera({ lng: 128, lat: 30, scale: 1500, x: 400, y: 300 });
    const at = [520, 210];
    const place = camera.invert(at);
    camera.zoomAt(factor, at);
    close(camera.scale, 1500 * factor, 1e-6, 'scale');
    const [x, y] = camera.project(place);
    close(x, at[0], 1e-4, `x with ${factor}`);
    close(y, at[1], 1e-4, `y with ${factor}`);
  }
});

test('zooming never goes past its limits nor turns the poles over', () => {
  const camera = createCamera({ lng: 0, lat: 70, scale: 300, x: 200, y: 200 });
  for (let i = 0; i < 40; i++) camera.zoomAt(1.5, [210, 10], [200, 4000]);
  assert.equal(camera.scale, 4000);
  for (let i = 0; i < 40; i++) camera.zoomAt(0.5, [390, 200], [200, 4000]);
  assert.equal(camera.scale, 200);
  assert.ok(Math.abs(camera.lat) <= 80 && Number.isFinite(camera.lng), `${camera.lng} ${camera.lat}`);
});

test('dragging carries the ground with the finger', () => {
  const camera = createCamera({ lng: 10, lat: 45, scale: 2000, x: 300, y: 300 });
  const place = camera.invert([300, 300]);
  camera.turn(30, -12);
  const [x, y] = camera.project(place);
  close(x, 330, 0.6, 'x');
  close(y, 288, 0.6, 'y');
  camera.turn(0, 1e6);
  assert.ok(camera.lat <= 80);
  camera.turn(1e5, 0);
  assert.ok(camera.lng >= -180 && camera.lng <= 180, `${camera.lng}`);
});

test('framing some places puts them all in the free part of the map', () => {
  const free = { x0: 40, y0: 60, x1: 760, y1: 520 };
  for (const places of [[[139.7, 35.7], [121.5, 25], [116.4, 39.9]], [[178, -17.8], [-175, -21]], [[-58.4, -34.6], [-57.8, -51.7]],
    [[12.45, 41.9]], [[-77, 38.9], [51.4, 35.7]]]) {
    const camera = createCamera();
    camera.fit(places, free, { least: 200, most: 9000 });
    const spots = places.map((p) => camera.project(p));
    for (const [i, [x, y]] of spots.entries()) {
      assert.ok(camera.visible(places[i]), `${places[i]} hidden`);
      assert.ok(x >= free.x0 - 1 && x <= free.x1 + 1 && y >= free.y0 - 1 && y <= free.y1 + 1, `${places[i]} at ${x},${y}`);
    }
    assert.ok(camera.scale >= 200 && camera.scale <= 9000);
  }
  const camera = createCamera();
  camera.fit([[139.7, 35.7], [121.5, 25]], free, { least: 200, most: 9000 });
  const [a, b] = [camera.project([139.7, 35.7]), camera.project([121.5, 25])];
  assert.ok(Math.abs(a[0] - b[0]) > 0.9 * 720 || Math.abs(a[1] - b[1]) > 0.9 * 460, 'it fills the free part');
});

test('one view turns into another by the short way', () => {
  const [from, to] = [createCamera({ lng: 170, lat: 10, scale: 400, x: 100, y: 100 }),
    createCamera({ lng: -170, lat: 30, scale: 1600, x: 300, y: 200 })];
  for (const [t, camera] of [[0, from], [1, to]]) {
    const now = mix(from, to, t);
    for (const key of ['lng', 'lat', 'scale', 'x', 'y']) close(now[key], camera[key], 1e-6, `${key} at ${t}`);
  }
  const half = mix(from, to, 0.5);
  assert.ok(Math.abs(half.lng) > 175, `half way at ${half.lng}`);
  assert.ok(half.scale > 400 && half.scale < 1600);
  const twin = from.copy();
  twin.turn(50, 0);
  assert.equal(from.lng, 170);
});

// A drawing surface that writes down what it is asked to draw.
function pen() {
  const lines = [];
  return { lines, moveTo: (x, y) => lines.push([[x, y]]), lineTo: (x, y) => lines.at(-1).push([x, y]), closePath() {} };
}

test('the outline of a country is drawn where its places are', () => {
  const outlines = createOutlines({ land, world, topojson });
  const camera = createCamera({ lng: 137, lat: 37, scale: 2000, x: 400, y: 300 });
  const context = pen();
  assert.equal(outlines.trace(context, 'JPN', camera), true);
  const points = context.lines.flat();
  assert.ok(points.length > 200, `${points.length} points`);
  const real = land.shape('JPN').geometry.coordinates.flat(2).map((p) => camera.project(p));
  const near = ([x, y]) => real.some(([a, b]) => Math.hypot(a - x, b - y) < 0.01);
  assert.ok(points.filter((_, i) => i % 9 === 0).every(near), 'every point is one of Japan');
});

test('a country beyond the edge of the globe stays inside it, and one behind is not drawn', () => {
  const outlines = createOutlines({ land, world, topojson });
  const camera = createCamera({ lng: 0, lat: 20, scale: 300, x: 300, y: 300 });
  const russia = pen();
  assert.equal(outlines.trace(russia, 'RUS', camera), true);
  for (const [x, y] of russia.lines.flat()) assert.ok(Math.hypot(x - 300, y - 300) <= 300.01, `${x},${y}`);
  const australia = pen();
  assert.equal(outlines.trace(australia, 'AUS', camera), false);
  assert.equal(australia.lines.length, 0);
});

test('a country without a shape is not drawn', () => {
  const outlines = createOutlines({ land, world, topojson });
  const context = pen();
  assert.equal(outlines.trace(context, 'TUV', createCamera({ lng: 179, lat: -8, scale: 500 })), false);
  assert.equal(context.lines.length, 0);
});

test('all the land that shows can be drawn at once', () => {
  const outlines = createOutlines({ land, world, topojson });
  const camera = createCamera({ lng: 135, lat: -25, scale: 400, x: 400, y: 400, width: 800, height: 800 });
  const context = pen();
  outlines.ground(context, camera);
  const [x, y] = camera.project([133, -25]);
  const inside = context.lines.filter((line) => line.reduce((odd, [x1, y1], i) => {
    const [x0, y0] = line.at(i - 1);
    return (y0 > y) !== (y1 > y) && x < x0 + ((x1 - x0) * (y - y0)) / (y1 - y0) ? !odd : odd;
  }, false));
  assert.equal(inside.length, 1, 'the middle of Australia is on one shape');
});

test('borders are drawn only on the side that shows', () => {
  const outlines = createOutlines({ land, world, topojson });
  const camera = createCamera({ lng: 20, lat: 45, scale: 400, x: 400, y: 400, width: 800, height: 800 });
  const context = pen();
  outlines.borders(context, camera);
  const points = context.lines.flat();
  assert.ok(points.length > 3000, `${points.length}`);
  for (const [x, y] of points) assert.ok(Math.hypot(x - 400, y - 400) <= 400.01);
});

test('drawing every border of the world takes a few milliseconds', () => {
  const outlines = createOutlines({ land, world, topojson });
  const camera = createCamera({ lng: 20, lat: 30, scale: 400, x: 400, y: 400, width: 800, height: 800 });
  const nothing = { moveTo() {}, lineTo() {}, closePath() {} };
  outlines.borders(nothing, camera);
  const started = performance.now();
  for (let i = 0; i < 20; i++) outlines.borders(nothing, camera);
  assert.ok((performance.now() - started) / 20 < 12, `${(performance.now() - started) / 20} ms`);
});
