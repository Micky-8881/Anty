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

async function open(width = 1280) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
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
