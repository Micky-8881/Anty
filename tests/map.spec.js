// Browser checks of the map alone. Run: node --test tests/map.spec.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, offline } from './browser.js';

let app;
test.before(async () => { app = await start(); });
test.after(() => app.close());

// A page with only the ground of the map; `sheets` answers the request for a sheet.
async function groundPage(sheets) {
  const page = await app.browser.newPage({ viewport: { width: 700, height: 500 } });
  await offline(page);
  if (sheets) await page.route('**/ground/**/*.webp', sheets);
  await page.goto(`${app.base}blank.html`);
  await page.evaluate(async () => {
    // How many pictures are in memory.
    window.inMemory = 0;
    const [create, close] = [window.createImageBitmap.bind(window), ImageBitmap.prototype.close];
    window.createImageBitmap = async (...from) => {
      const image = await create(...from);
      window.inMemory++;
      return image;
    };
    ImageBitmap.prototype.close = function done() {
      window.inMemory--;
      close.call(this);
    };
    const { createCamera } = await import('/js/ui/camera.js');
    const { createGround } = await import('/js/ui/ground.js');
    const index = await (await fetch('/ground/index.json')).json();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [700, 500];
    document.body.append(canvas);
    const square = (context, camera) => {
      const spots = [[0, 0], [20, 0], [20, 20], [0, 20]].map((place) => camera.project(place));
      spots.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
    };
    let settle = () => {};
    const ground = createGround(canvas, { index, flat: square, changed: () => settle() });
    // Draw a view, wait for its sheets and give back a reader of colours by place.
    window.see = async (view, places = []) => {
      const camera = createCamera({ x: 350, y: 250, width: 700, height: 500, ...view });
      await new Promise((done) => {
        settle = () => { ground.draw(camera, 1); if (ground.ready) done(); };
        const wait = setInterval(() => { if (ground.ready) { clearInterval(wait); done(); } }, 50);
        settle();
      });
      ground.draw(camera, 1);
      const context = canvas.getContext('2d');
      const colors = places.map((place) => [...context.getImageData(...camera.project(place).map(Math.round), 1, 1).data.slice(0, 3)]);
      // The darkest pixel well inside the globe, but for the poles, that have no picture.
      const { data } = context.getImageData(0, 0, 700, 500);
      let darkest = { light: 255 };
      for (let y = 0; y < 500; y++) {
        for (let x = 0; x < 700; x++) {
          if (Math.hypot(x - 350, y - 250) > view.scale * 0.8 || Math.abs(camera.invert([x, y])[1]) > 81.5) continue;
          const light = Math.min(data[(y * 700 + x) * 4], data[(y * 700 + x) * 4 + 1], data[(y * 700 + x) * 4 + 2]);
          if (light < darkest.light) darkest = { light, x, y };
        }
      }
      return { colors, darkest };
    };
  });
  return page;
}

// A sheet of nothing but white, to answer with it.
async function whiteSheet() {
  const page = await app.browser.newPage();
  const white = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2048;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 2048, 2048);
    return canvas.toDataURL('image/webp', 1).split(',')[1];
  });
  await page.close();
  return (route) => route.fulfill({ contentType: 'image/webp', body: Buffer.from(white, 'base64') });
}

test('no seam shows between the pieces of the picture', async () => {
  const page = await groundPage(await whiteSheet());
  for (const view of [{ lng: 20, lat: 20, scale: 240 }, { lng: 179, lat: 10, scale: 300 }, { lng: 178, lat: -60, scale: 420 },
    { lng: -170, lat: 55, scale: 900 }, { lng: 135, lat: 35, scale: 2400 }, { lng: 12, lat: 68, scale: 5000 }]) {
    const { darkest } = await page.evaluate((v) => window.see(v), view);
    assert.ok(darkest.light > 240, `${JSON.stringify(darkest)} in ${JSON.stringify(view)}`);
  }
  await page.close();
});

test('the pictures of the places left behind do not pile up in memory', async () => {
  const page = await groundPage(await whiteSheet());
  for (const lng of [-110, -80, -50, 0, 30, 60, 90, 120]) {
    await page.evaluate((view) => window.see(view), { lng, lat: 35, scale: 2400 });
  }
  // Each one takes 16 MB: those of the view, five at most, and a few more in case it goes back.
  const inMemory = await page.evaluate(() => window.inMemory);
  assert.ok(inMemory <= 8, `${inMemory} pictures in memory`);
  await page.close();
});

test('the picture is in its place: sand in the Sahara, blue in the ocean, ice in Greenland', async () => {
  const page = await groundPage();
  const { colors: [sahara, atlantic, greenland] } = await page.evaluate(() => (
    window.see({ lng: -5, lat: 40, scale: 240 }, [[5, 24], [-35, 30], [-40, 72]])));
  assert.ok(sahara[0] > 150 && sahara[0] > sahara[2] + 30, `Sahara ${sahara}`);
  assert.ok(atlantic[2] > atlantic[0] + 20 && atlantic[0] < 60, `Atlantic ${atlantic}`);
  assert.ok(Math.min(...greenland) > 180, `Greenland ${greenland}`);
  // The coast of the picture is where the map says: both sides of the strait of Dover and of the Nile delta.
  const { colors: [sea, land] } = await page.evaluate(() => (
    window.see({ lng: 31, lat: 31, scale: 5000 }, [[31, 32.2], [31, 30.9]])));
  assert.ok(sea[2] > sea[0] + 40, `north of the Nile delta ${sea}`);
  assert.ok(land[1] > land[2] + 15, `the Nile delta ${land}`);
  await page.close();
});

test('the picture of each icon is whole and has little empty room, since every frame copies dozens', async () => {
  const page = await app.browser.newPage();
  await offline(page);
  await page.goto(`${app.base}blank.html`);
  const icons = await page.evaluate(async () => {
    const { createSprites, SIZE } = await import('/js/ui/sprites.js');
    const sprites = createSprites();
    const screen = document.createElement('canvas').getContext('2d');
    const out = [];
    for (const [shape, size] of Object.entries(SIZE)) {
      for (const look of [{ moving: true }, {}, { deep: true }]) {
        const icon = { shape, look, area: 0, square: 0, cut: 0 };
        screen.drawImage = (picture, x, y, wide, tall) => {
          const { width, height } = picture;
          const { data } = picture.getContext('2d').getImageData(0, 0, width, height);
          const alpha = (i, j) => data[(j * width + i) * 4 + 3];
          for (let i = 0; i < width; i++) icon.cut = Math.max(icon.cut, alpha(i, 0), alpha(i, height - 1));
          for (let j = 0; j < height; j++) icon.cut = Math.max(icon.cut, alpha(0, j), alpha(width - 1, j));
          icon.area += wide * tall;
          icon.square += (2 * (look.moving ? 1.7 : 0.8) * size) ** 2;
        };
        sprites.draw(screen, shape, 'attacker', 0, 0, 0, { ratio: 2, ...look });
        out.push(icon);
      }
    }
    return out;
  });
  for (const { shape, look, cut } of icons) assert.ok(cut <= 4, `${shape} ${JSON.stringify(look)} is cut: ${cut}`);
  const part = (moving) => icons.filter((i) => Boolean(i.look.moving) === moving)
    .reduce(([area, square], i) => [area + i.area, square + i.square], [0, 0]);
  const [area, square] = part(true);
  assert.ok(area < 0.4 * square, `the ones that move take ${Math.round((100 * area) / square)} % of the square around them`);
  await page.close();
});

test('while there is no picture, or if it never comes, the land is drawn flat', async () => {
  const page = await groundPage((route) => route.abort());
  const { colors: [land, sea] } = await page.evaluate(() => (
    window.see({ lng: 5, lat: 5, scale: 240 }, [[10, 10], [-10, -10]])));
  assert.ok(land[1] > 60 && land[1] > land[2], `land ${land}`);
  assert.ok(sea[2] > sea[1] && sea[1] < 40, `sea ${sea}`);
  await page.close();
});
