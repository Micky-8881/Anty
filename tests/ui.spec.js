// Browser checks. Run: node --test tests/ui.spec.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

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

async function open(width = 1280, options = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, ...options });
  const errors = [];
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
