// Browser checks. Run: node --test tests/ui.spec.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createWar, playWeek } from '../app/js/engine/campaign.js';
import { startingOrders } from '../app/js/ui/command.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const CDN = {
  'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js': 'node_modules/d3/dist/d3.min.js',
  'https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js':
    'node_modules/topojson-client/dist/topojson-client.min.js',
};
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' };

let server;
let browser;
let base;

test.before(async () => {
  server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://x').pathname;
      const body = await readFile(new URL(`app${path === '/' ? '/index.html' : path}`, root));
      response.writeHead(200, { 'content-type': TYPES[path.split('.').pop()] ?? 'text/html' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});

test.after(async () => {
  await browser.close();
  server.close();
});

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'airbases']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`app/data/${name}.json`, root), 'utf8'))]));
// A game in progress, as the page keeps it when it is updated.
function saved(attacker, defender, weeks, orders = { attacker: { land: 1, air: 1, sea: 1 } }) {
  let war = createWar({ attacker, defender, seed: 1 }, data);
  const mine = startingOrders(war, 'attacker');
  for (let i = 0; i < weeks && !war.over; i++) war = playWeek(war, orders);
  return { war, orders: mine, setup: { me: attacker, rival: defender, who: 'me', mode: 'command', nuclear: true,
    seed: 1, choices: { ambiguous: {}, excluded: [] }, scope: 'principal' } };
}

async function open(width = 1280, { game, ...options } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, ...options });
  const errors = [];
  if (game) {
    await page.addInitScript((kept) => {
      window.claude = { hot: { ready: (start) => start(kept), snapshot: () => {} } };
    }, game);
  }
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://**/*', async (route) => {
    const local = CDN[route.request().url()];
    if (local) return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL(local, root)) });
    return route.fulfill({ contentType: 'text/css', body: '' }); // fonts
  });
  await page.goto(base);
  await page.waitForSelector('html[data-ready]', { timeout: 15000 });
  return { page, errors };
}

// A finger drag from (x, y) by (dx, dy), sent as raw touch events.
async function swipe(page, x, y, dx, dy) {
  const session = await page.context().newCDPSession(page);
  const send = (type, step) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + (dx * step) / 10, y: y + (dy * step) / 10 }],
  });
  await send('touchStart', 0);
  for (let step = 1; step <= 10; step++) {
    await send('touchMove', step);
    await page.waitForTimeout(16);
  }
  await send('touchEnd');
  await page.waitForTimeout(500);
}

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const text = (page, selector) => page.locator(selector).innerText();

for (const width of [390, 1280]) {
  test(`at ${width} px there are no errors and nothing scrolls sideways`, async () => {
    const { page, errors } = await open(width);
    await page.click('#advance4');
    assert.ok((await sideways(page)) <= 0, `${await sideways(page)} px too wide`);
    await page.check('#mode-auto');
    await page.click('#run');
    await page.waitForSelector('#results [data-outcome]', { timeout: 60000 });
    assert.ok((await sideways(page)) <= 0, `${await sideways(page)} px too wide with results`);
    assert.deepEqual(errors, []);
    await page.close();
  });
}

test('China attacking Japan brings the United States to Japan\'s side', async () => {
  const { page } = await open();
  assert.match(await text(page, '#side-attacker'), /China/);
  assert.match(await text(page, '#side-defender'), /Japón/);
  assert.match(await text(page, '#side-defender'), /Estados Unidos/);
  await page.close();
});

test('advancing a week moves the war on and logs it', async () => {
  const { page } = await open();
  assert.match(await text(page, '#week'), /Semana 0/);
  await page.click('#advance');
  assert.match(await text(page, '#week'), /Semana 1\b/);
  assert.match(await text(page, '#log'), /ONU/);
  assert.match(await text(page, '#ceasefire'), /%/);
  await page.close();
});

test('a thousand simulations show percentages with a margin', async () => {
  const { page } = await open();
  await page.check('#mode-auto');
  await page.click('#run');
  await page.waitForSelector('#results [data-outcome]', { timeout: 60000 });
  assert.match(await text(page, '#results'), /%/);
  assert.match(await text(page, '#results'), /1\.000 guerras/);
  await page.close();
});

test('choosing the same country twice explains the problem', async () => {
  const { page } = await open();
  await page.selectOption('#rival', 'JPN');
  assert.match(await text(page, '#setup-error'), /dos países distintos/);
  await page.close();
});

test('a country with little data is flagged', async () => {
  const { page } = await open();
  await page.selectOption('#rival', 'TUV');
  assert.match(await text(page, '#warnings'), /pocos datos/i);
  assert.match(await text(page, '#compare'), /sin dato/);
  await page.close();
});

test('an attacker that cannot get there is told so', async () => {
  const { page } = await open();
  await page.selectOption('#me', 'BOL');
  await page.selectOption('#rival', 'JPN');
  await page.check('#who-me');
  assert.match(await text(page, '#result-banner'), /no puede llegar/);
  await page.close();
});

test('two members of the same alliance: it says why the alliance stays out', async () => {
  const { page } = await open();
  await page.selectOption('#me', 'GRC');
  await page.selectOption('#rival', 'TUR');
  assert.match(await text(page, '#allies'), /OTAN.*no se activa/s);
  await page.close();
});

test('an ally can be kept out of the war', async () => {
  const { page } = await open();
  await page.uncheck('#ally-USA');
  assert.doesNotMatch(await text(page, '#side-defender'), /Estados Unidos/);
  await page.close();
});

test('every figure can show its source and year', async () => {
  const { page } = await open();
  await page.click('#compare .cell[data-side="defender"][data-key="tanks"]');
  assert.match(await text(page, '#source-line'), /Tanques.*Japón.*Wikipedia.*2020/s);
  await page.close();
});

test('a partner can be asked to join and answers', async () => {
  const { page } = await open();
  await page.selectOption('#me', 'UKR');
  await page.selectOption('#rival', 'RUS');
  await page.click('#partners [data-partner="POL"]');
  assert.match(await text(page, '#log'), /Polonia (acepta entrar|no entra)/);
  await page.close();
});

test('while both sides are the same country the game is put away', async () => {
  const { page, errors } = await open();
  await page.selectOption('#rival', 'JPN');
  assert.equal(await page.isVisible('#board'), false);
  await page.check('#mode-auto');
  assert.equal(await page.isVisible('#run'), false);
  await page.selectOption('#rival', 'CHN');
  assert.equal(await page.isVisible('#run'), true);
  await page.click('#run');
  await page.waitForSelector('#results [data-outcome]', { timeout: 60000 });
  assert.deepEqual(errors, []);
  await page.close();
});

test('sanctions in force cannot be unticked, since they stay', async () => {
  const { page } = await open();
  await page.click('#advance');
  assert.equal(await page.isDisabled('#sanctions'), true);
  assert.equal(await page.isChecked('#sanctions'), true);
  await page.close();
});

test('the diplomacy panel warns that changing it restarts the war', async () => {
  const { page } = await open();
  assert.match(await text(page, '#allies'), /semana 0/);
  await page.close();
});

test('on a phone, swiping up over the map scrolls the page', async () => {
  const { page } = await open(390, { hasTouch: true, isMobile: true });
  const box = await page.locator('#globe').boundingBox();
  await swipe(page, box.x + box.width / 2, box.y + box.height / 2, 0, -250);
  const scrolled = await page.evaluate(() => window.scrollY);
  assert.ok(scrolled > 100, `scrolled ${scrolled} px`);
  await page.close();
});

test('the globe turns when dragged with the mouse, or sideways with a finger', async () => {
  const picture = (page) => page.evaluate(() => document.querySelector('#globe').toDataURL());
  for (const touch of [false, true]) {
    const { page } = await open(touch ? 390 : 1280, touch ? { hasTouch: true, isMobile: true } : {});
    const box = await page.locator('#globe').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const before = await picture(page);
    if (touch) {
      await swipe(page, x, y, 120, 0);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 90, y + 40, { steps: 6 });
      await page.mouse.up();
    }
    await page.waitForTimeout(200);
    assert.notEqual(await picture(page), before, touch ? 'finger' : 'mouse');
    await page.close();
  }
});

test('before any fighting, nobody is said to hold half the air and sea', async () => {
  const { page } = await open();
  assert.match(await text(page, '#meters'), /Dominio del aire\s+sin combates todavía/);
  assert.doesNotMatch(await text(page, '#meters'), /50 %/);
  await page.click('#advance');
  assert.match(await text(page, '#meters'), /Dominio del aire\s+atacante \d+ % · defensor \d+ %/);
  await page.close();
});

// ---------------------------------------------------------------- the moving map

const weekShown = (page) => page.locator('#play-week').innerText().then((t) => Number(t.match(/Semana (\d+)/)[1]));
const reaches = (page, week) => page.waitForFunction(
  (n) => Number(document.querySelector('#play-week').textContent.match(/Semana (\d+)/)?.[1]) >= n,
  week, { timeout: 15000 });
const picture = (page) => page.evaluate(() => document.querySelector('#globe').toDataURL());

test('▶ plays the war week by week and ⏸ stops it', async () => {
  const { page, errors } = await open();
  await page.click('#play');
  const first = await picture(page);
  await page.waitForTimeout(500);
  assert.notEqual(await picture(page), first, 'the icons move');
  await reaches(page, 2);
  await page.click('#play');
  const week = await weekShown(page);
  const still = await picture(page);
  await page.waitForTimeout(3000);
  assert.equal(await weekShown(page), week);
  assert.equal(await picture(page), still, 'nothing moves while paused');
  assert.match(await text(page, '#week'), new RegExp(`Semana ${week}\\b`), 'the orders panel is at the same week');
  assert.deepEqual(errors, []);
  await page.close();
});

test('the legend says what each icon stands for', async () => {
  const { page } = await open();
  const legend = await text(page, '#map-units');
  assert.match(legend, /= [\d.]+ aviones/);
  assert.match(legend, /= [\d.]+ buques/);
  assert.match(legend, /= [\d.]+ soldados/);
  await page.close();
});

// Keeps the map as it is now under a name; changed() is the share of its pixels
// that are clearly different by then (smoothed edges vary a little by themselves).
const keep = (page, name) => page.evaluate((as) => {
  const canvas = document.querySelector('#globe');
  (window.kept ??= {})[as] = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
}, name);
const changed = (page, name) => page.evaluate((as) => {
  const canvas = document.querySelector('#globe');
  const [now, then] = [canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data, window.kept[as]];
  if (now.length !== then.length) return 1;
  let n = 0;
  for (let i = 0; i < now.length; i += 4) n += [0, 1, 2].some((c) => Math.abs(now[i + c] - then[i + c]) > 32);
  return n / (now.length / 4);
}, name);
async function widths(page, ...list) {
  for (const width of list) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(200);
  }
}

test('the map opens on the front and can show both countries whole', async () => {
  const { page } = await open();
  await keep(page, 'front');
  await page.click('#view-all');
  assert.ok((await changed(page, 'front')) > 0.05);
  await page.click('#view-front');
  assert.ok((await changed(page, 'front')) < 0.002, `${await changed(page, 'front')}`);
  await page.close();
});

test('the map stays framed when its size changes, unless it was moved by hand', async () => {
  const { page } = await open();
  await keep(page, 'front');
  await widths(page, 1000, 1280);
  assert.ok((await changed(page, 'front')) < 0.002, `${await changed(page, 'front')}`);
  await page.click('#zoom-in');
  assert.ok((await changed(page, 'front')) > 0.05);
  await keep(page, 'closer');
  await widths(page, 1000, 1280);
  assert.ok((await changed(page, 'closer')) < 0.002, `${await changed(page, 'closer')}`);
  await page.close();
});

test('the part of the country painted as occupied is the share the war says', async () => {
  const free = async (weeks) => {
    const game = saved('VEN', 'GUY', weeks);
    const { page, errors } = await open(1280, { game });
    await page.click('#view-all');
    const pixels = await page.evaluate(() => {
      const canvas = document.querySelector('#globe');
      const color = getComputedStyle(document.documentElement).getPropertyValue('--defender').trim();
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) n += data[i] === r && data[i + 1] === g && data[i + 2] === b;
      return n;
    });
    assert.deepEqual(errors, []);
    await page.close();
    return { pixels, control: game.war.control };
  };
  const whole = await free(0);
  const half = await free(9);
  assert.ok(half.control > 0.3 && half.control < 0.7, `${half.control}`);
  assert.ok(whole.pixels > 5000, `${whole.pixels}`);
  assert.ok(Math.abs(1 - half.pixels / whole.pixels - half.control) < 0.1,
    `${(1 - half.pixels / whole.pixels).toFixed(2)} painted, ${half.control.toFixed(2)} occupied`);
});

test('the legend only has the bases of the United States when it fights', async () => {
  const { page } = await open();
  assert.equal(await page.isVisible('#legend-usa'), true);
  await page.selectOption('#me', 'UKR');
  await page.selectOption('#rival', 'RUS');
  assert.equal(await page.isVisible('#legend-usa'), false);
  await page.close();
});

test('pointing at an icon gives the exact figure', async () => {
  const { page } = await open();
  const tip = await page.evaluate(() => {
    const canvas = document.querySelector('#globe');
    const tip = document.querySelector('#map-tip');
    const box = canvas.getBoundingClientRect();
    for (let y = 4; y < box.height; y += 7) {
      for (let x = 4; x < box.width; x += 7) {
        canvas.dispatchEvent(new PointerEvent('pointermove',
          { clientX: box.left + x, clientY: box.top + y, bubbles: true }));
        if (!tip.hidden && /cada icono/.test(tip.textContent)) return tip.textContent;
      }
    }
    return null;
  });
  assert.match(tip ?? '', /(China|Japón|Estados Unidos).*[\d.]+ .*cada icono = [\d.]+/);
  await page.close();
});

test('changing the countries stops the replay', async () => {
  const { page } = await open();
  await page.click('#play');
  await reaches(page, 1);
  await page.selectOption('#rival', 'RUS');
  assert.equal(await weekShown(page), 0);
  assert.match(await page.getAttribute('#play', 'aria-label'), /Reproducir/);
  await page.waitForTimeout(3000);
  assert.equal(await weekShown(page), 0);
  await page.close();
});

test('a war that is over cannot be played', async () => {
  const { page } = await open();
  await page.selectOption('#me', 'BOL');
  await page.selectOption('#rival', 'JPN');
  await page.check('#who-me');
  assert.equal(await page.isDisabled('#play'), true);
  await page.close();
});

test('in automatic mode ▶ plays a war of its own, without your orders', async () => {
  const { page } = await open();
  await page.check('#mode-auto');
  await page.click('#play');
  await reaches(page, 2);
  await page.check('#mode-command');
  assert.equal(await weekShown(page), 0, 'your own war has not moved');
  assert.match(await text(page, '#week'), /Semana 0/);
  await page.close();
});

test('with reduced motion the icons stay still and there is no animation loop', async () => {
  const context = { reducedMotion: 'reduce' };
  const { page } = await open(1280, context);
  await page.evaluate(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.loops = 0;
    window.requestAnimationFrame = (f) => { window.loops++; return frame(f); };
  });
  await page.click('#play');
  const first = await picture(page);
  await page.waitForTimeout(600);
  assert.equal(await picture(page), first);
  await reaches(page, 1);
  assert.ok(await page.evaluate(() => window.loops) < 5);
  await page.close();
});

test('a game saved by an earlier version of the page starts over', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://**/*', async (route) => {
    const local = CDN[route.request().url()];
    if (local) return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL(local, root)) });
    return route.fulfill({ contentType: 'text/css', body: '' });
  });
  await page.addInitScript(() => {
    const saved = {
      setup: { me: 'JPN', rival: 'CHN', who: 'rival', mode: 'command', nuclear: true, seed: 1,
        choices: { ambiguous: {}, excluded: [] }, scope: 'principal' },
      war: { week: 3, attacker: 'CHN', defender: 'JPN', sides: {} },
      orders: {},
    };
    window.claude = { hot: { ready: (start) => start(saved), snapshot: () => {} } };
  });
  await page.goto(base);
  await page.waitForSelector('html[data-ready]', { timeout: 15000 });
  assert.match(await text(page, '#week'), /Semana 0/);
  assert.deepEqual(errors, []);
  await page.close();
});
