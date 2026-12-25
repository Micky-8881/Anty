import test from 'node:test';
import assert from 'node:assert/strict';
import { placeNames } from '../app/js/ui/labels.js';

const map = { width: 400, height: 300 };
const over = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const around = (x, y, r = 10) => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });

test('a name goes under its place when nothing is in the way', () => {
  const [name] = placeNames([{ name: 'Osan', x: 200, y: 100, half: 20 }], [], map);
  assert.equal(name.x, 200);
  assert.ok(name.y > 108 && name.y < 122, `${name.y}`);
});

test('names cover neither the icons nor each other', () => {
  const places = [[200, 100], [205, 112], [190, 95], [230, 104], [60, 40]].map(([x, y], i) => (
    { name: `Base ${i}`, x, y, half: 25 }));
  const taken = [around(200, 116), around(240, 90)];
  const names = placeNames(places, taken, map);
  assert.ok(names.length >= 2, `${names.length}`);
  for (const [i, a] of names.entries()) {
    for (const b of [...taken, ...names.slice(0, i).map((n) => n.box)]) assert.ok(!over(a.box, b), a.name);
  }
});

test('a name without room, or that would leave the map, is not written', () => {
  const walls = [around(200, 100, 60)];
  assert.deepEqual(placeNames([{ name: 'Osan', x: 200, y: 100, half: 20 }], walls, map), []);
  for (const [x, y] of [[4, 100], [398, 100], [200, 2], [200, 298]]) {
    for (const { box } of placeNames([{ name: 'Osan', x, y, half: 20 }], [], map)) {
      assert.ok(box.x0 >= 0 && box.x1 <= map.width && box.y0 >= 0 && box.y1 <= map.height, `${x},${y}`);
    }
  }
});
