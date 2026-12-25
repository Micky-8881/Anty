// Browser checks. Run: node --test tests/ui.spec.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek } from '../app/js/engine/campaign.js';
import { startingOrders } from '../app/js/ui/command.js';
import { start, offline, root } from './browser.js';

let app;
test.before(async () => { app = await start(); });
test.after(() => app.close());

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
  const page = await app.browser.newPage({ viewport: { width, height: 900 }, ...options });
  const errors = [];
  if (game) {
    await page.addInitScript((kept) => {
      window.claude = { hot: { ready: (start) => start(kept), snapshot: () => {} } };
    }, game);
  }
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));
  await offline(page);
  await page.goto(app.base);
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
    for (const tab of ['report', 'diplomacy', 'war']) {
      await page.click(`#tab-${tab}`);
      assert.ok((await sideways(page)) <= 0, `${await sideways(page)} px too wide in ${tab}`);
    }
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
  await page.click('#tab-diplomacy');
  assert.match(await text(page, '#allies'), /OTAN.*no se activa/s);
  await page.close();
});

test('an ally can be kept out of the war', async () => {
  const { page } = await open();
  await page.click('#tab-diplomacy');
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
  await page.click('#tab-diplomacy');
  await page.selectOption('#moves [data-move="combatir"] select', 'POL');
  assert.match(await text(page, '#moves [data-move="combatir"] button'), /\d+ %/);
  await page.click('#moves [data-move="combatir"] button');
  assert.match(await text(page, '#log'), /Polonia (acepta entrar|no entra)/);
  assert.match(await text(page, '#answer'), /Polonia (acepta entrar|no entra)/);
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
  await page.click('#tab-diplomacy');
  assert.equal(await page.isDisabled('#sanctions'), true);
  assert.equal(await page.isChecked('#sanctions'), true);
  await page.close();
});

test('the diplomacy panel warns that changing it restarts the war', async () => {
  const { page } = await open();
  await page.click('#tab-diplomacy');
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

// Keeps what stands still on the map under a name, once the map is at rest;
// changed() is the share of its pixels that are clearly different by then
// (smoothed edges vary a little by themselves).
const settled = (page) => page.waitForTimeout(900); // the map travels from one view to another
const keep = async (page, name) => {
  await settled(page);
  await page.evaluate((as) => {
    const canvas = document.querySelector('#still');
    (window.kept ??= {})[as] = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  }, name);
};
const changed = async (page, name) => {
  await settled(page);
  return page.evaluate((as) => {
    const canvas = document.querySelector('#still');
    const [now, then] = [canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data, window.kept[as]];
    if (now.length !== then.length) return 1;
    let n = 0;
    for (let i = 0; i < now.length; i += 4) n += [0, 1, 2, 3].some((c) => Math.abs(now[i + c] - then[i + c]) > 32);
    return n / (now.length / 4);
  }, name);
};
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
    await settled(page);
    const pixels = await page.evaluate(() => {
      // The tint of the defender's land, see-through and blue.
      const canvas = document.querySelector('#still');
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) n += data[i + 3] > 56 && data[i + 3] < 66 && data[i + 2] > data[i] + 60;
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

// Everything the map says of its icons when the mouse goes over them.
const tips = (page) => page.evaluate(() => {
  const [canvas, tip] = ['#globe', '#map-tip'].map((id) => document.querySelector(id));
  const box = canvas.getBoundingClientRect();
  const said = new Set();
  for (let y = 4; y < box.height; y += 7) {
    for (let x = 4; x < box.width; x += 7) {
      canvas.dispatchEvent(new PointerEvent('pointermove',
        { clientX: box.left + x, clientY: box.top + y, pointerType: 'mouse', bubbles: true }));
      if (!tip.hidden) said.add([...tip.children].map((line) => line.textContent).join(' | '));
    }
  }
  return [...said];
});

test('pointing at an icon says what it is, the models of the country and the exact figures', async () => {
  const { page } = await open();
  const said = await tips(page);
  const has = (pattern) => assert.ok(said.some((line) => pattern.test(line)), `${pattern} in ${said.join('\n')}`);
  has(/^China · caza pesado \| Tiene J-\d+\w* \([\d.]+\).* \| En el teatro, [\d.]+ aviones de combate\. Cada icono = \d+\.$/);
  has(/^(China|Japón|Estados Unidos) · (fragata o corbeta|crucero o destructor) \| Tiene \d+ de este tipo\./);
  has(/^Japón · tropas en el frente \| [\d.]+ soldados\. Cada icono = [\d.]+\.$/);
  assert.ok(!said.some((line) => /undefined|NaN|null/.test(line)), said.join('\n'));
  await page.close();
});

test('pointing at a headquarters gives its name and place; at a base, who uses it', async () => {
  const { page } = await open();
  await page.click('#view-all');
  await settled(page);
  const said = await tips(page);
  assert.ok(said.some((line) => /^Flota del Mar Oriental · China \| Mando naval, en Ningbo\.$/.test(line)), said.join('\n'));
  await page.click('#view-front');
  await settled(page);
  const near = await tips(page);
  assert.ok(near.some((line) => /^\S.* \| Base aérea en uso por (China|Japón|Estados Unidos)\.$/.test(line)), near.join('\n'));
  await page.close();
});

test('the wheel brings the map closer and back, and at its limit goes on to the page', async () => {
  const { page } = await open();
  const box = await page.locator('#globe').boundingBox();
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  await keep(page, 'front');
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -120);
  assert.ok((await changed(page, 'front')) > 0.03);
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'the page stays');
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 120);
  assert.ok((await changed(page, 'front')) < 0.01, `${await changed(page, 'front')}`);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 200);
  await settled(page);
  assert.ok((await page.evaluate(() => window.scrollY)) > 100, 'the whole globe in view, the page scrolls');
  await page.close();
});

test('two fingers zoom the map and neither zoom nor scroll the page', async () => {
  const { page } = await open(390, { hasTouch: true, isMobile: true });
  const box = await page.locator('#globe').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await keep(page, 'front');
  const session = await page.context().newCDPSession(page);
  const send = (type, apart) => session.send('Input.dispatchTouchEvent', { type,
    touchPoints: type === 'touchEnd' ? [] : [{ x: x - apart, y, id: 0 }, { x: x + apart, y: y + 20, id: 1 }] });
  await send('touchStart', 30);
  for (let apart = 36; apart <= 120; apart += 12) {
    await send('touchMove', apart);
    await page.waitForTimeout(16);
  }
  await send('touchEnd');
  assert.ok((await changed(page, 'front')) > 0.05);
  assert.deepEqual(await page.evaluate(() => [window.scrollY, window.visualViewport.scale]), [0, 1]);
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
  const page = await app.browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await offline(page);
  await page.addInitScript(() => {
    const saved = {
      setup: { me: 'JPN', rival: 'CHN', who: 'rival', mode: 'command', nuclear: true, seed: 1,
        choices: { ambiguous: {}, excluded: [] }, scope: 'principal' },
      war: { week: 3, attacker: 'CHN', defender: 'JPN', sides: {} },
      orders: {},
    };
    window.claude = { hot: { ready: (start) => start(saved), snapshot: () => {} } };
  });
  await page.goto(app.base);
  await page.waitForSelector('html[data-ready]', { timeout: 15000 });
  assert.match(await text(page, '#week'), /Semana 0/);
  assert.deepEqual(errors, []);
  await page.close();
});

// ---------------------------------------------------------------- the three tabs
test('the game panel has three tabs and shows one at a time', async () => {
  const { page } = await open();
  const shown = () => page.evaluate(() => ['war', 'report', 'diplomacy']
    .filter((id) => !document.querySelector(`#panel-${id}`).hidden));
  assert.deepEqual(await shown(), ['war']);
  await page.click('#tab-report');
  assert.deepEqual(await shown(), ['report']);
  await page.press('#tab-report', 'ArrowRight');
  assert.deepEqual(await shown(), ['diplomacy']);
  assert.equal(await page.getAttribute('#tab-diplomacy', 'aria-selected'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-diplomacy');
  await page.close();
});

test('on a phone the tabs come right after the map', async () => {
  const { page } = await open(390);
  const top = async (selector) => (await page.locator(selector).boundingBox()).y;
  assert.ok((await top('.theater')) < (await top('.play')));
  assert.ok((await top('.play')) < (await top('.sides')));
  await page.close();
});

test('a long figure that takes two lines on a phone stays on its side of the comparison', async () => {
  const { page } = await open(390);
  const lines = (side) => page.evaluate((side) => [...document.querySelectorAll(`.butterfly td.${side} .cell`)]
    .map((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell.firstChild);
      return [...range.getClientRects()].map((r) => Math.round(side === 'attacker' ? r.right : r.left));
    }).filter((edges) => edges.length > 1), side);
  const both = [...await lines('attacker'), ...await lines('defender')];
  assert.ok(both.length > 0, 'some figure takes two lines');
  for (const edges of both) assert.ok(Math.max(...edges) - Math.min(...edges) <= 2, `${edges}`);
  await page.close();
});

test('the losses of each country are in a table and week by week', async () => {
  const { page, errors } = await open(1280, { game: saved('RUS', 'UKR', 6) });
  await page.click('#tab-report');
  assert.match(await text(page, '#casualties'), /Rusia\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+[\d.]+/);
  assert.match(await text(page, '#casualties'), /Ucrania/);
  const charts = page.locator('#weekly svg');
  assert.equal(await charts.count(), 2);
  assert.match(await text(page, '#weekly'), /Semana 6/);
  const box = await charts.first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  assert.match(await text(page, '#weekly'), /Semana [34]/);
  await page.click('#weekly [data-kind="aircraft"]');
  assert.equal(await page.getAttribute('#weekly [data-kind="aircraft"]', 'aria-pressed'), 'true');
  assert.deepEqual(errors, []);
  await page.close();
});

test('before the first week nobody has lost anything', async () => {
  const { page } = await open();
  await page.click('#tab-report');
  assert.match(await text(page, '#casualties'), /Todavía no hay bajas/);
  assert.equal(await page.locator('#weekly svg').count(), 0);
  await page.close();
});

test('what each country builds can show its source and what it adds to the war', async () => {
  const { page } = await open(1280, { game: saved('RUS', 'UKR', 6) });
  await page.click('#tab-report');
  assert.match(await text(page, '#industry'), /Rusia[\s\S]*250/);
  await page.click('#industry [data-country="RUS"][data-kind="tanks"]');
  assert.match(await text(page, '#industry-source'), /Rusia.*250.*2025.*según prensa/s);
  assert.equal(await page.locator('#industry-source a').count(), 1);
  assert.match(await text(page, '#shells'), /Rusia.*semanas.*Ucrania.*semanas/s);
  await page.close();
});

test('a figure of the industry says what it leaves out and the year of what it is based on', async () => {
  const { page } = await open();
  await page.click('#tab-report');
  assert.match(await text(page, '#industry [data-country="CHN"][data-kind="ships"]'), /^8,2$/);
  await page.click('#industry [data-country="CHN"][data-kind="ships"]');
  assert.match(await text(page, '#industry-source'), /1,8 corbetas.*Es un mínimo: .*otros 20 sin fecha.*submarinos convencionales\./s);
  await page.click('#industry [data-country="JPN"][data-kind="shells"]');
  assert.match(await text(page, '#industry-source'), /manufactura \(788\.452 millones de US\$ en 2024\)/);
  await page.close();
});

test('countries without industry, bases or a coast show no broken figures', async () => {
  for (const [me, rival] of [['CHN', 'TUV'], ['BOL', 'CHL'], ['VAT', 'ITA']]) {
    const { page, errors } = await open(390);
    await page.selectOption('#me', me);
    await page.selectOption('#rival', rival);
    await page.check('#who-me');
    if (!(await page.isDisabled('#advance4'))) await page.click('#advance4');
    for (const tab of ['war', 'report', 'diplomacy']) {
      await page.click(`#tab-${tab}`);
      assert.doesNotMatch(await text(page, '.play'), /NaN|undefined|null|Infinity|∞/, `${me}>${rival} ${tab}`);
    }
    assert.deepEqual(errors, [], `${me}>${rival}`);
    await page.close();
  }
});

test('a diplomatic move shows its odds, is answered and cannot be repeated that week', async () => {
  const { page } = await open();
  await page.click('#tab-diplomacy');
  const button = (kind) => `#moves [data-move="${kind}"] button`;
  for (const kind of ['alto', 'ayuda', 'mediacion', 'sanciones', 'asamblea']) {
    assert.match(await text(page, button(kind)), /\d+ %/, kind);
  }
  assert.match(await text(page, '#moves [data-move="consejo"]'), /vetaría China/);
  await page.click(button('asamblea'));
  assert.equal(await page.isDisabled(button('asamblea')), true);
  assert.match(await text(page, '#answer'), /Asamblea General/);
  assert.match(await text(page, '#log'), /Asamblea General/);
  await page.selectOption('#moves [data-move="ayuda"] select', 'DEU');
  assert.match(await text(page, button('ayuda')), /\d+ %/);
  await page.click(button('ayuda'));
  assert.match(await text(page, '#answer'), /Alemania/);
  assert.equal(await page.isDisabled(button('ayuda')), true);
  await page.close();
});

test('who is with whom links to the treaty behind it', async () => {
  const { page } = await open();
  await page.click('#tab-diplomacy');
  const link = page.locator('#allies .bloc.defender a').first();
  assert.match(await link.getAttribute('href'), /^https:\/\//);
  assert.match(await text(page, '#allies .bloc.defender'), /Estados Unidos/);
  await page.close();
});

test('in automatic mode the computer plays both sides, so there are no moves to make', async () => {
  const { page } = await open();
  await page.check('#mode-auto');
  await page.click('#tab-diplomacy');
  assert.equal(await page.isVisible('#moves'), false);
  assert.match(await text(page, '#allies'), /Estados Unidos/);
  await page.close();
});

test('the industry of both sides is compared, with the year of each figure', async () => {
  const { page } = await open();
  const row = (label) => page.locator('#compare tr', { hasText: label });
  assert.match(await row('Manufactura').innerText(), /billones/);
  assert.match(await row('Acero').innerText(), /80,7/);
  await row('Manufactura').locator('.defender .cell').click(); // Japan's figure is a year older than China's
  assert.match(await text(page, '#source-line'), /Banco Mundial.*\(2024\)/);
  await row('Manufactura').locator('.attacker .cell').click();
  assert.match(await text(page, '#source-line'), /Banco Mundial.*\(2025\)/);
  await page.close();
});

test('an ally left to chance says what chance decided', async () => {
  const { page } = await open();
  await page.selectOption('#me', 'TWN');
  await page.click('#tab-diplomacy');
  assert.match(await text(page, '#allies .toggles'), /Estados Unidos[\s\S]*En esta guerra (entra|no entra)/);
  await page.close();
});

test('the last panel says what is assumed, what the map shows and which figures come from the press', async () => {
  const { page } = await open();
  await page.evaluate(() => document.querySelectorAll('#about details').forEach((d) => { d.open = true; }));
  const about = await text(page, '#about');
  assert.match(about, /Kyiv Post[^\n]*según prensa/);
  assert.doesNotMatch(about, /Banco Mundial[^\n]*según prensa/);
  assert.match(about, /posiciones[\s\S]*Crimea/);
  assert.match(about, /renueva su inventario/);
  await page.close();
});
