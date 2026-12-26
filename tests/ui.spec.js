// Browser checks. Run: node --test tests/ui.spec.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar } from '../app/js/engine/campaign.js';
import { aiOrders } from '../app/js/engine/ai.js';
import { play } from '../app/js/engine/replay.js';
import { configOf, newSetup } from '../app/js/ui/setup.js';
import { pack } from '../app/js/ui/store.js';
import { createRealm, warConfig } from '../app/js/engine/realm.js';
import { worldOf } from '../app/js/engine/world.js';
import { start, offline, root } from './browser.js';

let app;
test.before(async () => { app = await start(); });
test.after(() => app.close());

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea', 'airbases', 'tech', 'context', 'climate', 'science']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`app/data/${name}.json`, root), 'utf8'))]));
const STATIONS = ['general', 'air', 'sea', 'subs', 'land', 'nuclear', 'intel', 'diplomacy'];
const ALL = { land: 1, air: 1, sea: 1, posture: 'equilibrada' };
// A game of the attacker after so many weeks (or until the last but one, with
// `short`), as the page keeps it; `war` is its state.
function saved(attacker, defender, weeks, { short = 0 } = {}) {
  const setup = { ...newSetup(), me: attacker, rival: defender, who: 'me' };
  const wars = [createWar(configOf(setup), data)];
  const week = { do: 'week', orders: ALL };
  while (wars.length <= weeks && !wars.at(-1).over) wars.push(play(wars.at(-1), 'attacker', week, data).state);
  const war = wars.at(-1 - short);
  const moves = wars.slice(1, wars.length - short).map(() => week);
  return { game: pack({ setup, moves, orders: aiOrders(war, 'attacker'), war }), war };
}

async function open(width = 1280, { game, ...options } = {}) {
  const page = await app.browser.newPage({ viewport: { width, height: 900 }, ...options });
  page.setDefaultTimeout(15000);
  const errors = [];
  if (game) {
    await page.addInitScript((kept) => {
      window.claude = { hot: { ready: (start) => start(kept), snapshot: (state) => { window.snapshot = state; } } };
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

// On a phone the choices that change little are folded.
async function choose(page, selector) {
  if (!(await page.isVisible(selector))) await page.click('#options');
  await page.check(selector);
}

for (const width of [390, 1000, 1280]) {
  test(`at ${width} px there are no errors and nothing scrolls sideways`, async () => {
    const { page, errors } = await open(width);
    await page.click('#advance4');
    for (const station of STATIONS) {
      await page.click(`#tab-${station}`);
      assert.ok((await sideways(page)) <= 0, `${await sideways(page)} px too wide in ${station}`);
    }
    await page.click('#legend-toggle');
    assert.ok((await sideways(page)) <= 0, `${await sideways(page)} px too wide with the legend`);
    await page.click('#legend-toggle');
    await choose(page, '#mode-auto');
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
  assert.match(await text(page, '#news'), /Parte de la semana 1[\s\S]*Aire\. /);
  await page.click('#advance4');
  assert.match(await text(page, '#week'), /Semana 5\b/);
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
  assert.match(await text(page, '#news'), /Bolivia no puede llegar a Japón: no hay guerra/);
  assert.match(await text(page, '#ending'), /Bolivia no puede llegar a Japón/);
  assert.equal(await text(page, '#advance'), 'Otra partida');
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

test('a country or an alliance can be chosen to send only material to either side', async () => {
  const { page, errors } = await open(390);
  await page.selectOption('#me', 'RUS');
  await page.selectOption('#rival', 'UKR');
  await page.click('#options');
  await page.check('#who-me');
  await page.click('#friends');
  assert.equal(await page.getAttribute('#tab-diplomacy', 'aria-selected'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'add-attacker');
  await page.selectOption('#add-defender', 'nato');
  await page.click('[data-add="defender"][data-as="helping"]');
  await page.selectOption('#add-attacker', 'IND');
  await page.click('[data-add="attacker"][data-as="helping"]');
  const choices = () => page.evaluate(() => JSON.parse(localStorage.getItem('simulador-de-guerra')).setup.choices);
  assert.deepEqual((await choices()).helping, { attacker: ['IND'], defender: ['nato'] });
  // The war of today starts where it is.
  assert.match(await text(page, '#warnings'), /ocupa cerca del 19\s% de Ucrania/);
  assert.match(await text(page, '#news'), /siguen en guerra desde 2022/);
  assert.match(await text(page, '#state'), /19\s%/);
  assert.doesNotMatch(await text(page, '#state'), /aliado/, 'nobody else fights');
  await page.uncheck('#ally-CHN');
  assert.deepEqual((await choices()).excluded, ['CHN']);
  await page.reload();
  await page.waitForSelector('html[data-ready]');
  assert.deepEqual((await choices()).helping, { attacker: ['IND'], defender: ['nato'] });
  // To the other side, and from helping to fighting.
  await page.click('#tab-diplomacy');
  await page.selectOption('#add-defender', 'IND');
  await page.click('[data-add="defender"][data-as="joined"]');
  assert.deepEqual((await choices()).helping, { attacker: [], defender: ['nato'] });
  assert.deepEqual((await choices()).joined, { attacker: [], defender: ['IND'] });
  assert.match(await text(page, '#state'), /1\u00a0aliado/);
  await page.click('[data-drop="nato"]');
  assert.deepEqual((await choices()).helping, { attacker: [], defender: [] });
  assert.deepEqual(errors, []);
  await page.close();
});

test('an alliance can be joined to who attacks, member by member, and taken out again', async () => {
  const { page, errors } = await open();
  await page.selectOption('#me', 'USA');
  await page.selectOption('#rival', 'IRN');
  await page.check('#who-me');
  await page.click('#alliances');
  assert.equal(await page.getAttribute('#tab-diplomacy', 'aria-selected'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'add-attacker');
  const joined = () => page.evaluate(() => JSON.parse(localStorage.getItem('simulador-de-guerra')).setup.choices.joined);
  await page.click('[data-add="attacker"][data-as="joined"]'); // nobody chosen: nothing happens
  assert.deepEqual(await joined(), { attacker: [], defender: [] });
  await page.selectOption('#add-attacker', 'nato');
  await page.click('[data-add="attacker"][data-as="joined"]');
  assert.match(await text(page, '#state'), /Ataca · tú · 31\u00a0aliados/);
  assert.match(await text(page, '#news'), /por «OTAN», al lado de Estados Unidos/);
  await page.click('.bloc.attacker summary');
  await page.uncheck('#ally-ESP');
  assert.match(await text(page, '#state'), /30\u00a0aliados/);
  assert.equal(await page.isVisible('#ally-ESP'), true, 'it stays unfolded');
  await page.selectOption('#add-defender', 'RUS');
  await page.click('[data-add="defender"][data-as="joined"]');
  assert.match(await text(page, '#state'), /Se defiende · 1\u00a0aliado/);
  assert.deepEqual(await joined(), { attacker: ['nato'], defender: ['RUS'] });
  // On the other side it leaves the first one; and the automatic mode plays it too.
  await page.selectOption('#add-defender', 'nato');
  await page.click('[data-add="defender"][data-as="joined"]');
  assert.deepEqual(await joined(), { attacker: [], defender: ['RUS', 'nato'] });
  await page.check('#mode-auto');
  assert.equal(await page.isVisible('#add-attacker'), true);
  await page.click('[data-drop="nato"]');
  await page.click('[data-drop="RUS"]');
  assert.doesNotMatch(await text(page, '#state'), /aliado/);
  assert.deepEqual(errors, []);
  await page.close();
});

test('an alliance can be called during the war and each member answers', async () => {
  const { page, errors } = await open(390, { isMobile: true, hasTouch: true });
  await page.selectOption('#me', 'USA');
  await page.selectOption('#rival', 'IRN');
  await page.click('#options');
  await page.check('#who-me');
  await page.click('#tab-diplomacy');
  await page.selectOption('#target-alianza', 'nato');
  assert.match(await text(page, '#target-alianza option:checked'), /^OTAN · ≈ 3 de 30$/);
  assert.match(await text(page, '[data-move="alianza"]'), /La lista dice cuántos entrarían/);
  await page.click('[data-move="alianza"] button');
  assert.match(await text(page, '#answer'), /^OTAN: (entran? en la guerra|nadie más entra)/);
  await page.selectOption('#target-alianza', 'nato');
  assert.equal(await page.isDisabled('[data-move="alianza"] button'), true);
  assert.equal(await text(page, '[data-move="alianza"] button'), 'Ya contestó');
  assert.equal(await sideways(page), 0);
  assert.deepEqual(errors, []);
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
  assert.match(await text(page, '#moves [data-move="combatir"] button'), /\d+\s%/);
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
  assert.doesNotMatch(await text(page, '#allies'), /semana 0/, 'nothing is lost before it starts');
  await page.click('#advance');
  assert.match(await text(page, '#allies'), /vuelve la guerra a la semana 0/);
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
  assert.match(await text(page, '#state'), /Aire\s+en calma\s+Mar\s+en calma/);
  assert.doesNotMatch(await text(page, '#state'), /50\s%/);
  await page.click('#advance');
  assert.match(await text(page, '#state'), /Aire \d+\s%\s+Mar \d+\s%/);
  assert.match(await page.getAttribute('#hold-air', 'aria-label'), /^Aire: atacante \d+\s%, defensor \d+\s%$/);
  await page.close();
});

// ---------------------------------------------------------------- the moving map

const weekShown = (page) => page.locator('#week').innerText().then((t) => Number(t.match(/Semana (\d+)/)[1]));
const reaches = (page, week) => page.waitForFunction(
  (n) => Number(document.querySelector('#week').textContent.match(/Semana (\d+)/)?.[1]) >= n,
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
  assert.match(await text(page, '#news'), new RegExp(`semana ${week}\\b`), 'the report is of the same week');
  assert.deepEqual(errors, []);
  await page.close();
});

test('the legend says what each icon stands for, and Escape closes it', async () => {
  const { page } = await open();
  assert.equal(await page.isVisible('#legend'), false);
  await page.click('#legend-toggle');
  assert.match(await text(page, '#legend'), /Cazas pesados[\s\S]*Submarinos de ataque[\s\S]*Bando atacante[\s\S]*Puesto de mando/);
  const legend = await text(page, '#map-units');
  assert.match(legend, /= [\d.]+ aviones/);
  assert.match(legend, /= [\d.]+ buques/);
  assert.match(legend, /= [\d.]+ soldados/);
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#legend'), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'legend-toggle');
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
    const { game, war } = saved('VEN', 'GUY', weeks);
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
    return { pixels, control: war.control };
  };
  const whole = await free(0);
  const half = await free(9);
  assert.ok(half.control > 0.3 && half.control < 0.7, `${half.control}`);
  assert.ok(whole.pixels > 5000, `${whole.pixels}`);
  assert.ok(Math.abs(1 - half.pixels / whole.pixels - half.control) < 0.1,
    `${(1 - half.pixels / whole.pixels).toFixed(2)} painted, ${half.control.toFixed(2)} occupied`);
});

test('the front painted on the map moves while the week goes by', async () => {
  const { page, errors } = await open(1280, saved('VEN', 'GUY', 6));
  await settled(page);
  // Where the red of the occupied land is on what stands still.
  await page.evaluate(() => {
    const pixels = (id) => {
      const canvas = document.querySelector(id);
      return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    };
    window.held = () => {
      const data = pixels('#still');
      return Array.from({ length: data.length / 4 }, (_, i) => data[4 * i + 3] > 110 && data[4 * i + 3] < 210
        && data[4 * i] > 170 && data[4 * i + 1] < 110);
    };
    window.moving = () => { window.icons = pixels('#globe'); };
    window.before = window.held();
  });
  await page.click('#advance');
  await page.waitForTimeout(400);
  await page.evaluate(() => { window.started = window.held(); });
  await page.waitForTimeout(1300);
  await page.evaluate(() => window.moving());
  await page.waitForTimeout(2300);
  const seen = await page.evaluate(() => {
    const after = window.held();
    const count = (list) => list.filter(Boolean).length;
    const gained = after.map((red, i) => red && !window.before[i]);
    return { before: count(window.before), started: count(window.started), after: count(after), gained: count(gained),
      drawn: count(gained.map((is, i) => is && window.icons[4 * i + 3] > 90)) };
  });
  assert.ok(Math.abs(seen.started / seen.before - 1) < 0.03, `${JSON.stringify(seen)}: it starts where it was`);
  assert.ok(seen.after > 1.05 * seen.before, `${JSON.stringify(seen)}: it ends further on`);
  assert.ok(seen.drawn > 0.3 * seen.gained, `${JSON.stringify(seen)}: half way, part of the advance is drawn`);
  assert.deepEqual(errors, []);
  await page.close();
});

test('the legend only has the occupied land, the columns and the submarines when they are on the map', async () => {
  const { page } = await open();
  await page.click('#legend-toggle');
  assert.match(await text(page, '#legend'), /Submarino que solo ve su bando/);
  assert.doesNotMatch(await text(page, '#legend'), /Zona ocupada|Columna/);
  await page.close();
  const { page: other } = await open(1280, saved('VEN', 'GUY', 6));
  await other.click('#legend-toggle');
  assert.match(await text(other, '#legend'), /Zona ocupada[\s\S]*Columna hacia el frente/);
  await other.close();
});

test('the legend only has the bases of the United States when it fights', async () => {
  const { page } = await open();
  await page.click('#legend-toggle');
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

test('pointing at a column says how many tanks it takes; at occupied land, who holds it', async () => {
  for (const [attacker, defender, weeks, pattern] of [
    ['RUS', 'POL', 2, /^Rusia · columna hacia el frente \| [\d.]+ soldados y [\d.]+ tanques por tierra\.$/],
    ['VEN', 'GUY', 6, /^Guyana \| Zona ocupada por Venezuela: [\d,]+\u00a0% del país\.$/]]) {
    const { page } = await open(1280, saved(attacker, defender, weeks));
    const said = await tips(page);
    assert.ok(said.some((line) => pattern.test(line)), `${pattern} in ${said.join('\n')}`);
    await page.close();
  }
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

test('a very dense screen gets two pixels per point, so that the map moves smoothly', async () => {
  const { page } = await open(390, { isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const pixels = await page.evaluate(() => ['ground', 'still', 'globe'].map((id) => {
    const canvas = document.getElementById(id);
    return canvas.width / canvas.clientWidth;
  }));
  assert.deepEqual(pixels, [2, 2, 2]);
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

test('▶ goes on with a war that has just opened, also after another one that ended', async () => {
  const { game } = saved('RUS', 'KAZ', 104, { short: 1 });
  const { page } = await open(1280, { game });
  await page.click('#advance'); // its last week
  await page.click('#peace-leave');
  await page.click('#ending [data-end="again"]');
  await page.click('#play'); // while the map still moves
  await reaches(page, 1);
  assert.match(await text(page, '#play'), /Pausa/);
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
  assert.match(await text(page, '#notice'), /otra versión del juego/);
  assert.deepEqual(errors, []);
  await page.close();
});

// ---------------------------------------------------------------- the command post

const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('simulador-de-guerra')));

test('the command post has eight stations and shows one at a time, also with the arrow keys', async () => {
  const { page } = await open();
  const heading = { general: 'Alianzas', air: 'Aviación', sea: 'Flota', subs: 'Submarinos', land: 'Ejército',
    nuclear: 'Armas nucleares', intel: 'Inteligencia sobre China', diplomacy: 'Quién está con quién' };
  for (const id of STATIONS) {
    await page.click(`#tab-${id}`);
    assert.equal(await page.getAttribute(`#tab-${id}`, 'aria-selected'), 'true');
    assert.equal(await page.locator('#stations [aria-selected="true"]').count(), 1);
    assert.equal(await page.locator('#station h3:visible').first().innerText(), heading[id]);
    assert.equal(await page.getAttribute('#station', 'aria-labelledby'), `tab-${id}`);
  }
  const active = () => page.evaluate(() => document.activeElement.id);
  await page.press('#tab-diplomacy', 'ArrowLeft');
  assert.equal(await active(), 'tab-intel');
  await page.press('#tab-intel', 'ArrowUp');
  assert.equal(await active(), 'tab-sea');
  assert.match(await text(page, '#post-who'), /Japón, defensor · Flota de Autodefensa, Yokosuka/);
  await page.close();
});

test('the orders of a station reach the war', async () => {
  const { page } = await open();
  await page.click('#tab-air');
  await page.focus('#order-air');
  await page.keyboard.press('Home');
  assert.match(await text(page, '#out-air'), /^0\s%$/);
  await page.click('#tab-general');
  await page.check('#posture-ofensiva');
  await page.click('#advance');
  const { moves, orders } = await kept(page);
  assert.deepEqual([moves.length, moves[0].do, moves[0].orders.air, moves[0].orders.posture], [1, 'week', 0, 'ofensiva']);
  assert.equal(orders.air, 0, 'they stay for the next week');
  await page.click('#tab-air');
  assert.match(await text(page, '#sheet'), /En el teatro ahora\s+0 de /);
  await page.close();
});

test('the staff proposes orders and they can be taken', async () => {
  const { page } = await open();
  assert.match(await text(page, '#sheet'), /Tus órdenes son las que propone el Estado Mayor/);
  await page.check('#posture-ofensiva');
  await page.click('#advice');
  assert.equal(await page.isChecked('#posture-defensiva'), true);
  assert.match(await text(page, '#sheet'), /Tus órdenes son las que propone el Estado Mayor/);
  await page.close();
});

test('a slider keeps the hand on it while the weeks go by', async () => {
  const { page } = await open();
  await page.click('#tab-sea');
  await page.click('#play');
  const box = await page.locator('#order-sea').boundingBox();
  await page.mouse.move(box.x + 0.9 * box.width, box.y + box.height / 2);
  await page.mouse.down();
  await reaches(page, (await weekShown(page)) + 1);
  await page.mouse.move(box.x + 0.25 * box.width, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  assert.match(await text(page, '#out-sea'), /^2\d\s%$/);
  await page.close();
});

test('what had the focus keeps it when the week is drawn', async () => {
  const { page } = await open();
  await page.focus('#advance4');
  await page.keyboard.press('Enter');
  assert.equal(await weekShown(page), 4);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'advance4');
  await page.close();
});

test('leaving a war under way needs a second touch', async () => {
  const { page } = await open();
  await page.click('#advance');
  await page.click('#restart');
  assert.equal(await weekShown(page), 1);
  await page.click('#restart');
  assert.equal(await weekShown(page), 0);
  assert.equal((await kept(page)).setup.seed, 2, 'with another luck');
  await page.close();
});

test('when a war ends the map plays its last week and then says how it ended', async () => {
  const { page, errors } = await open(1280, { game: saved('VEN', 'GUY', 104, { short: 1 }).game });
  assert.equal(await page.isVisible('#ending'), false);
  await page.click('#advance');
  assert.equal(await page.isVisible('#peace'), false, 'not before the week is seen');
  await page.waitForSelector('#peace', { state: 'visible' });
  assert.equal(await page.isVisible('#ending'), false, 'first the peace is settled');
  await page.click('#peace-leave');
  await page.waitForSelector('#ending', { state: 'visible' });
  assert.match(await text(page, '#ending'), /Gana Venezuela[\s\S]*Lo que cambió la guerra[\s\S]*Bajas\s+Con \S+ Venezuela\s+Con \S+ Guyana[\s\S]*Militares[\s\S]*de ellos, muertos[\s\S]*Civiles[\s\S]*Desplazados/);
  assert.equal(await page.isDisabled('#play'), true);
  await page.click('#ending [data-end="map"]');
  assert.equal(await page.isVisible('#ending'), false);
  assert.equal(await text(page, '#advance'), 'Otra partida');
  await page.click('#advance');
  assert.equal(await weekShown(page), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

// A war of the attacker that has just been won, with the peace table open.
const won = (attacker, defender) => saved(attacker, defender, 104).game;

test('at the peace table who wins chooses the land, sees its odds and the border moves', async () => {
  const { page, errors } = await open(1280, { game: won('RUS', 'KAZ') });
  await page.waitForSelector('#peace', { state: 'visible' });
  assert.equal(await page.isVisible('#ending'), false);
  assert.equal(await page.isVisible('#news'), false);
  assert.match(await text(page, '#peace'), /Mesa de paz\s+Ronda 1 de 3\s+Gana Rusia\. Ocupas el [\d,]+\u00a0% de Kazajistán\./);
  const painted = () => page.evaluate(() => {
    // The plain red of the land that would change hands.
    const canvas = document.querySelector('#still');
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) n += data[i + 3] > 178 && data[i + 3] < 190 && data[i] > 200 && data[i + 1] < 90;
    return n;
  });
  const set = async (value) => {
    await page.evaluate((to) => {
      const slider = document.querySelector('#peace-land');
      slider.value = to < 0 ? slider.max : to;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    await settled(page);
    return { odds: Number((await text(page, '#peace-terms')).match(/firme\s+(\d+)/)[1]), painted: await painted() };
  };
  const most = await set(-1);
  assert.match(await text(page, '#peace-go'), /^Pedir el [\d,]+\u00a0%$/);
  const some = await set(10);
  assert.ok(some.odds > most.odds, JSON.stringify([some, most]));
  assert.ok(most.painted > 1.5 * some.painted && some.painted > 500, JSON.stringify([some, most]));
  const none = await set(0);
  assert.ok(none.painted < 20, JSON.stringify(none)); // the edge of an icon or two
  assert.match(await text(page, '#peace-go'), /sin pedir tierra/);
  await set(-1);
  // Its main button takes the player back to the table; the talks are not lost with it.
  assert.equal(await text(page, '#advance'), 'Ir a la mesa de paz');
  await page.click('#advance');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'peace-land');
  await page.click('#peace-leave');
  await page.waitForSelector('#ending', { state: 'visible' });
  assert.match(await text(page, '#ending'), /Ocupación sin tratado[\s\S]*La ONU no reconoce/);
  assert.equal(await page.isVisible('#peace'), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test('at the peace table who loses can sign what it is asked, and the new border stays on the map', async () => {
  const setup = { ...newSetup(), me: 'KAZ', rival: 'RUS', who: 'rival' };
  let war = createWar(configOf(setup), data);
  const moves = [];
  while (!war.over) {
    moves.push({ do: 'week', orders: ALL });
    war = play(war, 'defender', moves.at(-1), data).state;
  }
  assert.ok(war.peace.ask > 0, JSON.stringify(war.peace));
  const { page, errors } = await open(390, { game: pack({ setup, moves, orders: ALL, war }), isMobile: true, hasTouch: true });
  await page.waitForSelector('#peace', { state: 'visible' });
  assert.match(await text(page, '#peace'), /Rusia ocupa el [\d,]+\u00a0% de Kazajistán\. Pide quedarse con el [\d,]+\u00a0%\./);
  assert.equal(await sideways(page), 0);
  await page.focus('#peace-land');
  await page.keyboard.press('ArrowLeft');
  assert.match(await text(page, '#peace-go'), /^Ofrecer el/);
  assert.match(await text(page, '#peace-terms'), /Probabilidad de que acepte\s+\d+/);
  await page.keyboard.press('ArrowRight');
  await page.click('#peace-go');
  await page.waitForSelector('#ending', { state: 'visible' });
  assert.match(await text(page, '#ending'), /Cambia la frontera\s+Kazajistán firma la paz y cede a Rusia/);
  assert.match(await text(page, '#state'), /Cedido [\d,]+\u00a0%/);
  await page.click('#ending [data-end="map"]');
  await page.click('#legend-toggle');
  assert.match(await text(page, '#legend'), /Tierra que cambia de país/);
  assert.doesNotMatch(await text(page, '#legend'), /Zona ocupada/);
  // It is still there when the game is opened again.
  const game = await page.evaluate(() => window.snapshot());
  await page.close();
  const again = await open(1280, { game });
  assert.match(await text(again.page, '#state'), /Cedido [\d,]+\u00a0%/);
  assert.equal(await again.page.isVisible('#peace'), false);
  assert.deepEqual([...errors, ...again.errors], []);
  await again.page.close();
});

test('the game is there when the page is opened again', async () => {
  const { page, errors } = await open();
  await page.click('#advance4');
  await page.click('#tab-diplomacy');
  await page.click('#moves [data-move="asamblea"] button');
  await page.click('#advance');
  await page.click('#tab-land');
  await page.focus('#order-land');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(3000); // the counters go up while the week goes by
  const before = { log: await text(page, '#log'), state: await text(page, '#state'), losses: await text(page, '#casualties') };
  await page.reload();
  await page.waitForSelector('html[data-ready]');
  assert.deepEqual({ log: await text(page, '#log'), state: await text(page, '#state'), losses: await text(page, '#casualties') }, before);
  assert.match(before.log, /Asamblea General/);
  await page.click('#tab-land');
  assert.match(await text(page, '#out-land'), /^95\s%$/);
  assert.equal(await page.isVisible('#notice'), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test('a saved game that cannot be read gives way to a new war with the same countries', async () => {
  const { page, errors } = await open();
  await page.selectOption('#rival', 'RUS');
  await page.click('#advance');
  await page.evaluate(() => {
    const game = JSON.parse(localStorage.getItem('simulador-de-guerra'));
    localStorage.setItem('simulador-de-guerra', JSON.stringify({ ...game, check: 'other' }));
  });
  await page.reload();
  await page.waitForSelector('html[data-ready]');
  assert.match(await text(page, '#notice'), /otra versión del juego/);
  assert.equal(await page.inputValue('#rival'), 'RUS');
  assert.equal(await weekShown(page), 0);
  await page.click('#advance');
  assert.equal(await page.isVisible('#notice'), false, 'the notice goes once you play');
  await page.evaluate(() => localStorage.setItem('simulador-de-guerra', '{broken'));
  await page.reload();
  await page.waitForSelector('html[data-ready]');
  assert.equal(await weekShown(page), 0);
  assert.deepEqual(errors, []);
  await page.close();
});

test('when the page is updated the game goes on where it was', async () => {
  const { page } = await open(1280, { game: {} });
  await page.click('#advance4');
  const game = await page.evaluate(() => window.snapshot());
  await page.close();
  const next = await open(1280, { game });
  assert.equal(await weekShown(next.page), 4);
  await next.page.close();
});

test('a browser that does not let anything be saved says so and plays all the same', async () => {
  const page = await app.browser.newPage({ viewport: { width: 1280, height: 900 } });
  await offline(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
  });
  await page.goto(app.base);
  await page.waitForSelector('html[data-ready]');
  assert.match(await text(page, '#sheet'), /no permite guardar la partida/);
  await page.click('#advance');
  assert.equal(await weekShown(page), 1);
  await page.close();
});

test('there is no sound until it is asked for', async () => {
  const { page, errors } = await open();
  await page.evaluate(() => {
    window.contexts = 0;
    window.AudioContext = class extends window.AudioContext { constructor() { super(); window.contexts++; } };
  });
  await page.click('#advance');
  await page.waitForTimeout(2600);
  assert.deepEqual([await page.getAttribute('#sound', 'aria-pressed'), await page.evaluate(() => window.contexts)], ['false', 0]);
  await page.click('#sound');
  assert.deepEqual([await page.getAttribute('#sound', 'aria-pressed'), await page.evaluate(() => window.contexts)], ['true', 1]);
  await page.click('#advance');
  await page.waitForTimeout(2600);
  await page.click('#sound');
  assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'false');
  assert.deepEqual(errors, []);
  await page.close();
});

test('on a phone the report and the command post come right after the map, with the options folded', async () => {
  const { page } = await open(390);
  const top = async (selector) => (await page.locator(selector).boundingBox()).y;
  const order = [];
  for (const id of ['.map', '#news', '#post', '#toll', '#factories', '.sides', '#about']) order.push(await top(id));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(await page.isVisible('#nuclear'), false);
  await page.click('#options');
  assert.equal(await page.isVisible('#nuclear'), true);
  assert.equal(await page.getAttribute('#options', 'aria-expanded'), 'true');
  await page.close();
});

test('on a phone giving the orders brings the map back into view', async () => {
  const { page } = await open(390, { hasTouch: true, isMobile: true });
  await page.locator('#restart').scrollIntoViewIfNeeded();
  const seen = () => page.evaluate(() => {
    const { top, bottom } = document.querySelector('.map').getBoundingClientRect();
    return Math.max(0, Math.min(bottom, window.innerHeight) - Math.max(top, 0)) / (bottom - top);
  });
  assert.ok((await seen()) < 0.6, `${await seen()} of the map in view`);
  await page.click('#advance'); // it stays at the bottom of the screen
  await page.waitForTimeout(1200);
  assert.ok((await seen()) > 0.9, `${await seen()} of the map in view`);
  await page.close();
});

test('on a tablet the scoreboard is in view while the week goes by', async () => {
  const { page } = await open(820);
  await page.locator('#restart').scrollIntoViewIfNeeded();
  await page.click('#advance');
  await page.waitForTimeout(1200);
  const { top, bottom } = await page.evaluate(() => document.querySelector('#state').getBoundingClientRect().toJSON());
  assert.ok(top >= -2 && bottom <= 900, `${top} to ${bottom}`);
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
  const { page, errors } = await open(1280, { game: saved('RUS', 'UKR', 6).game });
  assert.match(await text(page, '#casualties'), /Rusia\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+[\d.]+/);
  assert.match(await text(page, '#casualties'), /Ucrania/);
  const charts = page.locator('#weekly svg');
  assert.equal(await charts.count(), 2);
  assert.match(await text(page, '#weekly'), /Semana 6/);
  await charts.first().scrollIntoViewIfNeeded();
  const box = await charts.first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  assert.match(await text(page, '#weekly'), /Semana [34]/);
  await page.click('#weekly [data-kind="civilians"]');
  assert.match(await text(page, '#weekly'), /Ucrania/, 'the civilians of the country attacked');
  assert.match(await text(page, '#branches'), /Tierra\s+Mar\s+Aire\s+Muertos[\s\S]*Rusia\s+[\d.]+/);
  assert.match(await text(page, '#people'), /Ucrania, [\d,]+ millones[\s\S]*Bajo ocupación[\s\S]*Desplazados[\s\S]*Civiles muertos o heridos/);
  await page.click('#weekly [data-kind="aircraft"]');
  assert.equal(await page.getAttribute('#weekly [data-kind="aircraft"]', 'aria-pressed'), 'true');
  assert.deepEqual(errors, []);
  await page.close();
});

test('the scoreboard counts what each side loses while the week goes by, and the first strike is announced once', async () => {
  const { page, errors } = await open(1280, { game: saved('CHN', 'JPN', 0).game });
  const troops = () => page.locator('.duel-side.defender .troops dd').innerText().then((t) => Number(t.replaceAll('.', '')));
  assert.equal(await troops(), 0);
  assert.equal(await page.isVisible('#strike'), false);
  await page.click('#advance');
  assert.equal(await page.isVisible('#strike'), true);
  assert.match(await text(page, '#strike'), /China ataca primero\s+Primer golpe\s+−[\d.]+ militares/i);
  const early = await troops();
  await page.waitForTimeout(3200);
  const late = await troops();
  assert.ok(early < late, `${early} < ${late}`);
  assert.match(await text(page, '#news'), new RegExp(`Primer golpe\\. China da el primer golpe: el bando de Japón pierde ${late} militares`));
  await page.waitForSelector('#strike', { state: 'hidden' });
  await page.click('#advance');
  assert.equal(await page.isVisible('#strike'), false, 'only the first week');
  assert.deepEqual(errors, []);
  await page.close();
});

test('the technology of any country of a side can be seen, with what it makes', async () => {
  const { page, errors } = await open(390, { game: saved('CHN', 'JPN', 2).game });
  assert.match(await text(page, '#tech-table'), /China[\s\S]*Japón[\s\S]*Nivel tecnológico[\s\S]*Cazas de quinta generación[\s\S]*Lo que fabrica/);
  await page.selectOption('#tech-defender', 'USA');
  assert.match(await text(page, '#tech-table'), /Estados Unidos/);
  await page.click('#advance');
  assert.match(await text(page, '#tech-table'), /Estados Unidos/, 'the choice stays when the week goes by');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test('before the first week nobody has lost anything', async () => {
  const { page } = await open();
  assert.match(await text(page, '#casualties'), /Todavía no hay bajas/);
  assert.equal(await page.locator('#weekly svg').count(), 0);
  await page.close();
});

test('what each country builds can show its source and what it adds to the war', async () => {
  const { page } = await open(1280, { game: saved('RUS', 'UKR', 6).game });
  assert.match(await text(page, '#industry'), /Rusia[\s\S]*250/);
  await page.click('#industry [data-country="RUS"][data-kind="tanks"]');
  assert.match(await text(page, '#industry-source'), /Rusia.*250.*2025.*según prensa/s);
  assert.equal(await page.locator('#industry-source a').count(), 1);
  assert.match(await text(page, '#shells'), /Rusia.*semanas.*Ucrania.*semanas/s);
  assert.match(await text(page, '#rebuild'), /Cuánto tarda en reponer lo perdido.*Rusia.*perdió.*Ucrania.*no los fabrica/s);
  await page.close();
});

test('a figure of the industry says what it leaves out and the year of what it is based on', async () => {
  const { page } = await open();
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
    await choose(page, '#who-me');
    if (await page.isVisible('#advance4')) await page.click('#advance4');
    for (const station of STATIONS) {
      await page.click(`#tab-${station}`);
      assert.doesNotMatch(await text(page, '#board'), /NaN|undefined|null|Infinity|∞/, `${me}>${rival} ${station}`);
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
    assert.match(await text(page, button(kind)), /\d+\s%/, kind);
  }
  assert.match(await text(page, '#moves [data-move="consejo"]'), /vetaría China/);
  await page.click(button('asamblea'));
  assert.equal(await page.isDisabled(button('asamblea')), true);
  assert.match(await text(page, '#answer'), /Asamblea General/);
  assert.match(await text(page, '#log'), /Asamblea General/);
  await page.selectOption('#moves [data-move="ayuda"] select', 'DEU');
  assert.match(await text(page, button('ayuda')), /\d+\s%/);
  await page.click(button('ayuda'));
  assert.match(await text(page, '#answer'), /Alemania/);
  assert.equal(await page.isDisabled(button('ayuda')), true);
  await page.close();
});

test('the nuclear alert goes up and is in the scoreboard and in its station', async () => {
  const { page } = await open(1280, saved('USA', 'RUS', 21));
  await page.click('#tab-nuclear');
  const level = await text(page, '.ladder [aria-current]');
  assert.equal(await page.locator('.ladder li').count(), 5);
  assert.match(level, /^(Tensión|Crisis|Al borde)$/);
  assert.match(await text(page, '#state'), new RegExp(`Nuclear: ${level.toLowerCase()}`));
  await page.close();
});

test('the red telephone between the United States and Russia can be called once a week', async () => {
  const { page, errors } = await open(1280, saved('USA', 'RUS', 2));
  await page.click('#tab-nuclear');
  assert.match(await text(page, '#hotline'), /^Llamar a Rusia \(\d+\s%\)$/);
  await page.click('#hotline');
  assert.match(await text(page, '#station'), /están hablando: quedan 4 semanas|Rusia no contestó/);
  assert.equal(await page.locator('#hotline').count(), 0);
  await page.selectOption('#me', 'IND');
  await page.selectOption('#rival', 'PAK');
  await page.click('#tab-nuclear');
  assert.match(await text(page, '#station'), /solo une a Estados Unidos y Rusia/);
  assert.deepEqual(errors, []);
  await page.close();
});

test('when the red telephone rings the war waits, and it can be answered over the map', async () => {
  const { page, errors } = await open(1280, saved('USA', 'RUS', 25));
  assert.equal(await page.isVisible('#ring'), false);
  await page.click('#play');
  await page.waitForSelector('#ring:not([hidden])');
  assert.match(await text(page, '#ring'), /Rusia está llamando/);
  await page.waitForTimeout(1200);
  assert.match(await text(page, '#play'), /Reproducir/, 'it stops playing');
  await page.click('#ring [data-ring="answer"]');
  assert.equal(await page.isVisible('#ring'), false);
  await page.click('#tab-nuclear');
  assert.match(await text(page, '#station'), /están hablando: quedan 4 semanas/);
  assert.deepEqual(errors, []);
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
  assert.equal(await page.isVisible('#stations'), false);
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
  assert.match(about, /Blue Marble, de la NASA[\s\S]*Los cuarteles de 31 países son reales[\s\S]*De 27 países[\s\S]*posiciones[\s\S]*Crimea/);
  assert.match(about, /renueva su inventario/);
  assert.match(about, /Conquista: dinero[\s\S]*el 4\s% de tu PIB[\s\S]*Producir 1 dólar más al año cuesta invertir 5[\s\S]*un tanque K2[\s\S]*siempre atacas tú/);
  assert.match(about, /un portaaviones Queen Elizabeth[\s\S]*Las fábricas del dibujo y del mapa son orientativas[\s\S]*39\.633 millones de toneladas que emitió el mundo en 2024[\s\S]*Los muertos de cada guerra[\s\S]*Tecnología, misiles y armas nucleares en Conquista[\s\S]*KF-21[\s\S]*la Cúpula Dorada[\s\S]*el reactor de fusión ITER[\s\S]*Son reglas del juego y no una estimación[\s\S]*Los demás países no investigan[\s\S]*nadie puede parar un ataque nuclear grande/);
  assert.match(about, /13 tipos de armamento[\s\S]*20 soldados por cada 1\.000 habitantes[\s\S]*al borde[\s\S]*nunca fue un teléfono/);
  await page.close();
});

// A war of all of NATO against Russia that ends with nuclear weapons, a week before the end.
function lastWeek() {
  const setup = { ...newSetup(), me: 'RUS', rival: 'UKR', who: 'me' };
  setup.choices.joined.defender = ['nato'];
  for (setup.seed = 1; setup.seed < 40; setup.seed++) {
    const wars = [createWar(configOf(setup), data)];
    const moves = [];
    while (!wars.at(-1).over) {
      moves.push({ do: 'week', orders: aiOrders(wars.at(-1), 'attacker') });
      wars.push(play(wars.at(-1), 'attacker', moves.at(-1), data).state);
    }
    if (wars.at(-1).over.result !== 'nuclear') continue;
    const [war, { orders }] = [wars.at(-2), moves.pop()];
    return { game: pack({ setup, moves, orders, war }) };
  }
  throw new Error('no war ends that way');
}

test('a nuclear attack is seen flying over the globe before the card of the ending, and again on request', async () => {
  const { page, errors } = await open(1280, lastWeek());
  assert.equal(await page.isVisible('#exchange'), false);
  await page.click('#advance');
  await page.waitForSelector('#exchange:not([hidden])');
  assert.equal(await page.isVisible('#ending'), false, 'the card waits');
  assert.match(await text(page, '#exchange'), /Primer ataque nuclear[\s\S]*Rusia[\s\S]*Estados Unidos/);
  assert.match(await text(page, '#exchange'), /al azar/, 'the points are no targets');
  await page.waitForFunction(() => /Respuesta/.test(document.querySelector('#exchange').innerText));
  await page.click('#exchange button');
  assert.equal(await page.isVisible('#exchange'), false);
  assert.match(await text(page, '#state'), /Guerra nuclear/);
  assert.match(await text(page, '#ending'), /El ataque de Rusia alcanza a [\s\S]*La respuesta de Estados Unidos alcanza a Rusia/);
  await page.click('#ending [data-end="attack"]');
  assert.equal(await page.isVisible('#ending'), false);
  await page.waitForSelector('#exchange:not([hidden])');
  await page.selectOption('#rival', 'POL');
  assert.equal(await page.isVisible('#exchange'), false, 'another war puts it away');
  assert.equal(await page.isVisible('#ending'), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test('with reduced motion the nuclear attack is not animated and the card comes at once', async () => {
  const { page, errors } = await open(390, { ...lastWeek(), reducedMotion: 'reduce' });
  await page.click('#advance');
  await page.waitForSelector('#ending:not([hidden])');
  assert.equal(await page.isVisible('#exchange'), false);
  assert.match(await text(page, '#ending'), /El ataque de Rusia alcanza a/);
  assert.ok((await sideways(page)) <= 0);
  assert.deepEqual(errors, []);
  await page.close();
});

// --------------------------------------------------------- the campaign

// Moves a slider of the government to a part of its way and presses its button.
async function lever(page, id, part) {
  await page.$eval(`#lever-${id}`, (slider, to) => {
    slider.value = Math.round(to * slider.max);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }, part);
  await page.click(`#lever-${id}-go`);
}
async function campaign(width, you, target) {
  const opened = await open(width, { reducedMotion: 'reduce' });
  await opened.page.selectOption('#me', you);
  await opened.page.selectOption('#rival', target);
  await opened.page.check('#mode-conquest');
  await opened.page.waitForSelector('#government:not([hidden])');
  return opened;
}

test('in a campaign what is invested and bought leaves the chest and comes with time', async () => {
  const { page, errors } = await campaign(1280, 'BRA', 'URY');
  const before = [await text(page, '#chest'), await text(page, '#income')];
  assert.match(before[0], /millones de US\$/);
  assert.equal(await page.isVisible('#who'), false); // one always attacks
  assert.equal(await page.isVisible('#post'), false);
  assert.equal(await page.isDisabled('#lever-civil-go'), true);
  await lever(page, 'civil', 0.4);
  assert.notEqual(await text(page, '#chest'), before[0]);
  assert.equal(await text(page, '#income'), before[1]); // not yet
  assert.match(await text(page, '#realm-body'), /En camino\s+Industria civil: \+/);
  assert.equal(await page.isDisabled('#me'), true); // the campaign has begun
  await page.click('#realm-army');
  await lever(page, 'buy-tanks', 0.2);
  await lever(page, 'recruit', 0.3);
  assert.match(await text(page, '#realm-body'), /soldados en formación[\s\S]*Pedido: Tanques/);
  await page.click('#pass-year');
  assert.match(await text(page, '#realm-date'), /Año 2, mes 1/);
  assert.match(await text(page, '#news'), /industria civil produce [\d.]+ millones/);
  await page.click('#realm-money');
  assert.notEqual(await text(page, '#income'), before[1]);
  assert.deepEqual(errors, []);
  await page.close();
});

test('in a campaign a country can be conquered whole, and the campaign goes on when the page is opened again', async () => {
  const { page, errors } = await campaign(1280, 'BRA', 'URY');
  await page.click('#realm-army');
  await lever(page, 'recruit', 0.3);
  await page.click('#pass-year');
  await page.click('#realm-targets');
  await page.waitForFunction(() => /\d/.test(document.querySelector('#chance strong')?.textContent));
  await page.click('#attack');
  assert.equal(await page.isVisible('#government'), false);
  for (const id of ['#me', '#rival', '#nuclear', '#modes']) assert.equal(await page.locator(id).evaluate((e) => e.disabled), true, id);
  await page.click('#restart'); // second thoughts before the first week
  assert.equal(await page.isVisible('#government'), true);
  await page.click('#realm-targets');
  await page.click('#attack');
  await page.click('#advance');
  await page.click('#restart'); // and out of it halfway, with a second touch
  assert.equal(await page.isVisible('#government'), false);
  assert.match(await text(page, '#restart'), /otra vez/);
  await page.click('#restart');
  assert.match(await text(page, '#news'), /Te retiras de la guerra contra Uruguay/);
  assert.equal(await page.inputValue('#rival'), 'URY');
  await page.click('#realm-targets');
  await page.click('#attack');
  for (let i = 0; i < 80 && !(await page.isVisible('#peace')); i++) await page.click('#advance');
  // What is won is his: nobody has to sign, and a treaty is only another way.
  assert.match(await text(page, '#peace'), /^Uruguay es tuyo\s+Gana Brasil\.[\s\S]*Anexionar todo Uruguay\s+No hace falta que firme nadie/);
  assert.equal(await text(page, '#advance'), 'Ir a la anexión');
  assert.equal(await page.isVisible('#peace-land'), false);
  await page.click('#peace-more');
  assert.match(await text(page, '#peace-terms'), /Probabilidad de que firme/);
  await page.click('#peace-more');
  assert.equal(await page.isVisible('#peace-land'), false);
  await page.click('#peace-annex');
  assert.match(await text(page, '#ending'), /se anexiona todo Uruguay/);
  await page.click('[data-end="again"]');
  const seen = async () => {
    assert.equal(await text(page, '#bar-lands'), '1');
    assert.match(await text(page, '#news'), /Te anexionas Uruguay/);
    assert.equal(await page.locator('#rival option[value="URY"]').evaluate((option) => option.disabled), true);
    assert.notEqual(await page.inputValue('#rival'), 'URY'); // it looks at the next one
    assert.match(await page.locator('#legend').textContent(), /Tierra conquistada/);
  };
  await seen();
  assert.match(await text(page, '#realm-body'), /Uruguay[\s\S]*rinde al 30\s%/);
  await page.reload();
  await page.waitForSelector('html[data-ready]');
  await seen();
  assert.equal(await page.inputValue('#me'), 'BRA');
  assert.deepEqual(errors, []);
  await page.close();
});

test('a campaign waits while another mode is played, and to leave it one touches twice', async () => {
  const { page, errors } = await campaign(1280, 'PER', 'BOL');
  await page.click('#pass-year');
  await page.check('#mode-auto');
  assert.equal(await page.isVisible('#government'), false);
  assert.equal(await page.isDisabled('#me'), false);
  await page.selectOption('#me', 'FRA');
  await page.check('#mode-conquest');
  assert.equal(await page.inputValue('#me'), 'PER');
  assert.match(await text(page, '#realm-date'), /Año 2/);
  await page.click('#realm-empire');
  await page.click('#afresh');
  assert.match(await text(page, '#realm-date'), /Año 2/);
  await page.click('#afresh');
  assert.match(await text(page, '#realm-date'), /Año 1, mes 1/);
  await page.selectOption('#me', 'CHL');
  assert.match(await text(page, '#state'), /CHILE/i);
  assert.deepEqual(errors, []);
  await page.close();
});

test('in a campaign the targets say the chance of each one and which have no way to them', async () => {
  const { page, errors } = await campaign(1280, 'PER', 'PRY');
  await page.click('#realm-targets');
  await page.waitForFunction(() => /no tiene camino/.test(document.querySelector('#chance').textContent));
  await page.waitForFunction(() => [...document.querySelectorAll('[data-odds]')].every((cell) => /%|sin camino/.test(cell.textContent)));
  await page.click('[data-aim="ECU"]');
  assert.equal(await page.inputValue('#rival'), 'ECU');
  await page.waitForFunction(() => /%/.test(document.querySelector('#chance').textContent));
  assert.match(await text(page, '#realm-body'), /Ecuador[\s\S]*Soldados para vigilarlo[\s\S]*Atacar a Ecuador/);
  assert.deepEqual(errors, []);
  await page.close();
});

// A war of a campaign with some research done, as the page keeps it: `weeks` of it, or up to the
// last but one of the first war that ends the way `ends` asks for.
function conquest(you, target, tech, { weeks = 0, ends = null, extra = {} } = {}) {
  const week = { do: 'week', orders: ALL };
  for (let seed = 1; seed <= 400; seed++) {
    const realm = { ...createRealm({ you, seed }, data), week: 1 };
    Object.assign(realm.tech, tech);
    Object.assign(realm.extra, extra);
    const world = worldOf(data, realm);
    const wars = [createWar(warConfig(realm, target, data), world)];
    while (ends ? !wars.at(-1).over && wars.length < 80 : wars.length <= weeks) wars.push(play(wars.at(-1), 'attacker', week, world).state);
    if (ends && !ends(wars.at(-1))) continue;
    const war = wars.at(ends ? -2 : -1);
    const setup = { ...newSetup(), me: you, rival: target, mode: 'conquest' };
    return pack({ setup, moves: Array(war.week).fill(week), orders: ALL, war, realm, fighting: true });
  }
  throw new Error('no war ends that way');
}

test('in a campaign any country can research, and what it learns makes it stronger', async () => {
  const { page, errors } = await campaign(1280, 'PER', 'ECU');
  await page.click('#realm-lab');
  let branches = 0;
  for (const [field, says] of [['Nuclear', /Bomba atómica\s*existe hoy[\s\S]*Escudo antinuclear[\s\S]*Defensa antimisiles\s*existe hoy[\s\S]*Escudo láser\s*futurista\s*Flota espacial de defensa\s*futurista\s*Escudo total\s*futurista/],
    ['Civil', /Fábrica robotizada[\s\S]*Energía de fusión\s*futurista[\s\S]*Inteligencia artificial[\s\S]*Educación[\s\S]*Transporte[\s\S]*Espacio/], ['Armas', /Caza de 6\.ª generación\s*en desarrollo\s*Caza de 7\.ª generación\s*futurista/]]) {
    await page.click(`#field-${field}`);
    assert.equal(await page.getAttribute(`#field-${field}`, 'aria-pressed'), 'true');
    assert.match(await text(page, '#realm-body'), says);
    branches += await page.locator('.levels').count();
  }
  assert.equal(branches, 16);
  assert.equal(await page.isDisabled('#research-land'), false);
  const chest = await text(page, '#bar-chest');
  await page.click('#research-land');
  assert.notEqual(await text(page, '#bar-chest'), chest);
  assert.equal(await page.locator('#research-land').count(), 0); // one at a time
  assert.match(await text(page, '#realm-body'), /Investigando «Tanque propio»: listo en/);
  await page.click('#pass-year');
  await page.click('#pass-year');
  assert.match(await text(page, '#news'), /Terminas de investigar «Tanque propio»/);
  assert.match(await text(page, '#realm-body'), /Ahora: \+25\s% de fuerza en tierra/);
  assert.match(await text(page, '#research-land'), /Tanque de nueva generación/);
  await page.reload();
  await page.waitForSelector('html[data-ready]');
  await page.click('#realm-lab');
  assert.match(await text(page, '#realm-body'), /Ahora: \+25\s% de fuerza en tierra/);
  assert.deepEqual(errors, []);
  await page.close();
  // What costs more than there is cannot be started.
  const { page: poor } = await campaign(1280, 'BOL', 'PER');
  await poor.click('#realm-lab');
  assert.equal(await poor.isDisabled('#research-ships'), true);
  assert.match(await text(poor, '#realm-body'), /Te faltan [\d.]+ millones/);
  await poor.close();
});

test('in a campaign a country can research the bomb only with scientists, and giving it up lifts the sanctions', async () => {
  const { page, errors } = await campaign(1280, 'CHL', 'PER');
  await page.click('#realm-lab');
  await page.click('#field-Nuclear');
  assert.match(await text(page, '.needs'), /Científicos: 28\.000\s*te falta\s*Tienes 14\.042 \(Banco Mundial, 2022\)/);
  assert.equal(await page.isDisabled('#research-nuclear'), true);
  await lever(page, 'train', 1);
  assert.match(await text(page, '#realm-body'), /En camino\s+[\d.]+ científicos en formación/);
  assert.deepEqual(errors, []);
  await page.close();
  // A programme that the world has found.
  const realm = { ...createRealm({ you: 'BRA', seed: 1 }, data), week: 1, found: 0, alarm: 30 };
  realm.works = [{ kind: 'tech', branch: 'nuclear', gain: 1, ready: 200 }];
  const war = createWar(warConfig(realm, 'ARG', data), worldOf(data, realm));
  const setup = { ...newSetup(), me: 'BRA', rival: 'ARG', mode: 'conquest' };
  const { page: found, errors: wrong } = await open(1280, { game: pack({ setup, moves: [], orders: ALL, war, realm, fighting: false }), reducedMotion: 'reduce' });
  await found.click('#realm-money');
  assert.match(await text(found, '#realm-body'), /por tus armas nucleares/);
  await found.click('#realm-lab');
  await found.click('#field-Nuclear');
  assert.match(await text(found, '#realm-body'), /Han descubierto tu programa nuclear/);
  await found.click('#disarm');
  assert.match(await text(found, '#disarm'), /Toca otra vez/);
  await found.click('#disarm');
  assert.equal(await found.locator('#disarm').count(), 0);
  assert.match(await text(found, '#news'), /Renuncias a las armas nucleares/);
  await found.click('#realm-money');
  assert.doesNotMatch(await text(found, '#realm-body'), /por tus armas nucleares/);
  assert.deepEqual(wrong, []);
  await found.close();
});

test('the research gives bombs without radiation, ordered one week at a time', async () => {
  const { page, errors } = await open(1280, { game: conquest('PER', 'ECU', { fighters: 2, bombs: 3 }), reducedMotion: 'reduce' });
  await page.click('#tab-air');
  assert.match(await text(page, '#sheet'), /Bomba de plasma\s+quedan 3 de 3/);
  await page.click('#bomb');
  assert.equal(await page.getAttribute('#bomb', 'aria-pressed'), 'true');
  await page.click('#advance');
  assert.match(await text(page, '#news'), /Perú lanza una bomba sin radiación \(«Bomba de plasma»\): el bando de Ecuador pierde [\d.]+ soldados/);
  assert.match(await text(page, '#sheet'), /quedan 2 de 3/);
  assert.equal(await page.getAttribute('#bomb', 'aria-pressed'), 'false');
  await page.click('#advance');
  assert.match(await text(page, '#sheet'), /quedan 2 de 3/);
  await page.reload();
  await page.waitForSelector('html[data-ready]');
  assert.deepEqual(errors, []);
  await page.close();
});

test('with a researched shield a campaign goes on after a nuclear attack', async () => {
  const game = conquest('IND', 'PAK', { shield: 2 }, { ends: (war) => war.over?.launch?.by === 'PAK' });
  const { page, errors } = await open(1280, { game });
  await page.click('#tab-nuclear');
  assert.match(await text(page, '#sheet'), /Tu escudo detendría el 60\s% de un ataque nuclear: tu campaña seguiría/);
  await page.click('#advance');
  await page.waitForSelector('#exchange:not([hidden])');
  assert.match(await text(page, '#exchange'), /Pakistán alcanza a[\s\S]*El escudo detiene el 60\s% de los misiles/);
  await page.click('#exchange button');
  assert.match(await text(page, '#ending'), /el escudo salva a India[\s\S]*no existe ningún escudo así/);
  assert.equal(await page.evaluate(() => document.querySelector('#map').classList.contains('lost')), false);
  await page.click('[data-end="again"]');
  assert.equal(await page.isVisible('#government'), true);
  assert.match(await text(page, '#news'), /Tu escudo detiene el 60\s% de un ataque nuclear/);
  await page.click('#realm-money');
  assert.match(await text(page, '#realm-body'), /aún falta por rehacer el 40\s%, unos 4 años/);
  assert.equal(await page.isDisabled('#pass-year'), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test('in a campaign each type of ship and fighter is bought on its own, and what is missing says what to research', async () => {
  const { page, errors } = await campaign(1280, 'BRA', 'URY');
  await page.click('#realm-army');
  assert.match(await text(page, '#realm-body'), /Desembarcan por semana\s+con 4 buques anfibios\s+4\.000 soldados/);
  await page.check('#pick-amphib', { force: true });
  assert.match(await text(page, '#realm-body'), /Desembarca 1\.000 soldados por semana en la costa enemiga/);
  await lever(page, 'buy-amphib', 0.5);
  assert.match(await text(page, '#realm-body'), /Pedido: Buques de asalto anfibio\s+listo en/);
  assert.equal(await page.isChecked('#pick-amphib'), true);
  await page.check('#pick-gen7', { force: true });
  assert.equal(await page.locator('#lever-buy-gen7').count(), 0);
  assert.match(await text(page, '#realm-body'), /Antes tienes que investigar «Caza de 7\.ª generación»/);
  await page.click('#learn-warheads');
  assert.equal(await page.getAttribute('#realm-lab', 'aria-selected'), 'true');
  assert.match(await text(page, '#realm-body'), /Investigar «Bomba atómica»/);
  assert.deepEqual(errors, []);
  await page.close();
});

test('in a campaign drones are bought by any country and a fleet in space makes its shield better', async () => {
  const { page, errors } = await campaign(1280, 'BRA', 'URY');
  await page.click('#realm-army');
  await lever(page, 'buy-uav', 0.5);
  assert.match(await text(page, '#realm-body'), /Pedido: Drones de combate\s+listo en/);
  await page.check('#pick-tank2', { force: true });
  assert.match(await text(page, '#realm-body'), /Antes tienes que investigar «Tanque de nueva generación»/);
  await page.check('#pick-interceptors', { force: true });
  await page.click('#learn-interceptors');
  assert.match(await text(page, '#stops'), /Hoy no detiene ningún misil/);
  assert.deepEqual(errors, []);
  await page.close();

  const realm = { ...createRealm({ you: 'BRA', seed: 1 }, data), week: 1, chest: 400000 };
  Object.assign(realm.tech, { shield: 2, drones: 2 });
  Object.assign(realm.extra, { interceptors: 1200, uav: 80 });
  const war = createWar(warConfig(realm, 'URY', data), worldOf(data, realm));
  const setup = { ...newSetup(), me: 'BRA', rival: 'URY', mode: 'conquest' };
  const { page: far, errors: wrong } = await open(1280, { game: pack({ setup, moves: [], orders: ALL, war, realm, fighting: false }), reducedMotion: 'reduce' });
  await far.click('#realm-money');
  assert.match(await text(far, '#realm-body'), /Drones: haces 60 al año[\s\S]*Satélites: haces 400 al año/);
  await lever(far, 'plant-space', 0.2);
  assert.match(await text(far, '#realm-body'), /Industria espacial: \+[\d.]+ satélites al año/);
  await far.click('#realm-army');
  assert.match(await text(far, '#realm-body'), /Drones y robots\s+80[\s\S]*Naves y satélites de defensa\s+en órbita\s+1\.200/);
  await far.check('#pick-interceptors', { force: true });
  await lever(far, 'buy-interceptors', 0.3);
  assert.match(await text(far, '#realm-body'), /Pedido: Satélites interceptores\s+listo en/);
  await far.click('#realm-lab');
  await far.click('#field-Nuclear');
  assert.match(await text(far, '#stops'), /Hoy detiene el 7\d,\d\s% de los misiles, con 1\.200 satélites interceptores en órbita/);
  assert.match(await far.getAttribute('.orbit', 'aria-label'), /nivel 2 de 5/);
  // Five levels are two rows, and none of their names runs over the next one.
  assert.equal(await far.$$eval('.levels small', (all) => all.every((one) => one.parentElement.scrollWidth <= one.parentElement.clientWidth)), true);
  await far.reload();
  await far.waitForSelector('html[data-ready]');
  await far.click('#realm-lab');
  await far.click('#field-Nuclear');
  assert.match(await text(far, '#stops'), /1\.200 satélites/);
  assert.deepEqual(wrong, []);
  await far.close();
});

test('in a campaign the factories, the people and the planet are in sight', async () => {
  const { page, errors } = await campaign(1280, 'PER', 'ECU');
  const before = await text(page, '.counted');
  assert.match(before, /^\d fábricas viejas/);
  assert.equal(await page.locator('.skyline .old').count(), Number(before[0]));
  await lever(page, 'civil', 1);
  assert.match(await text(page, '.counted'), /1 en obras/);
  await page.click('#pass-year');
  assert.match(await text(page, '.counted'), /1 fábrica nueva/);
  assert.equal(await page.locator('.skyline .civil').count(), 1);
  assert.match(await text(page, '#bar-people'), /34(,\d)? mill/);
  assert.match(await page.locator('#legend').textContent(), /Fábricas: las viejas echan humo/);
  await page.click('#realm-empire');
  assert.match(await text(page, '#realm-body'), /Viven en tu país\s+34(,\d)? millones[\s\S]*CO₂ de tu país y lo conquistado\s+\d+(,\d)? Mt al año · −[\d,]+\s%/);
  assert.deepEqual(errors, []);
  await page.close();
});

test('in a campaign missiles are launched from the land, the sea and the air, as many as one says', async () => {
  const game = conquest('BRA', 'ARG', { missiles: 2 }, { weeks: 2, extra: { cruise: 300, hyper: 40 } });
  const { page, errors } = await open(1280, { game, reducedMotion: 'reduce' });
  const launch = async (from, kind, n) => {
    await page.click(`#tab-${from}`);
    await page.check(`#salvo-${from}-${kind}`, { force: true });
    await page.$eval(`#salvo-${from}`, (slider, to) => {
      slider.value = to;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
    }, n);
  };
  await launch('land', 'cruise', 100);
  assert.equal(await text(page, '#out-salvo-land'), '100');
  assert.match(await text(page, '#sheet'), /Destruyen cerca del \d+\s% de las tropas y los tanques/);
  await launch('sea', 'hyper', 5);
  assert.equal(await page.isChecked('#salvo-sea-hyper'), true);
  await page.click('#advance');
  assert.match(await text(page, '#news'), /Brasil lanza 100 misiles de crucero desde tierra: Argentina pierde [\d.]+ soldados/);
  assert.match(await text(page, '#news'), /Brasil lanza 5 misiles hipersónicos desde el mar/);
  await page.click('#tab-land');
  assert.match(await text(page, '#sheet'), /De crucero: 200/);
  assert.equal(await text(page, '#out-salvo-land'), '0'); // ordered for one week
  await page.reload();
  await page.waitForSelector('html[data-ready]');
  assert.deepEqual(errors, []);
  await page.close();
});

for (const width of [1280, 390]) {
  test(`in a campaign one chooses on the map where the missiles fall (${width} px)`, async () => {
    const game = conquest('CHN', 'JPN', { missiles: 2 }, { weeks: 2, extra: { cruise: 2000 } });
    const { page, errors } = await open(width, { game, reducedMotion: 'reduce' });
    await page.click('#tab-air');
    assert.equal(await page.isChecked('#salvo-air-at-air'), true); // the usual one of where they leave from
    await page.click('#aim-air');
    assert.match(await text(page, '#aiming'), /¿Dónde caen\?[\s\S]*desde el aire/);
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#aiming'), false);
    await page.click('#aim-air');
    await page.click('#aim-cancel');
    assert.equal(await page.isVisible('#aiming'), false);
    assert.equal(await page.locator('#loose-air').count(), 0);
    // Touching around the middle of the map until a mark is found.
    await page.click('#aim-air');
    const map = await page.locator('#globe').boundingBox();
    for (let i = 0; i < 120 && await page.isVisible('#aiming'); i++) {
      await page.mouse.click(map.x + map.width * (0.3 + 0.04 * (i % 10)), map.y + map.height * (0.35 + 0.03 * Math.floor(i / 10)));
    }
    assert.equal(await page.isVisible('#aiming'), false);
    const place = /Caen en el lugar que marcaste: .+, de (Japón|Estados Unidos)\./;
    assert.match(await text(page, '#sheet'), place);
    // It is kept with the orders.
    const { page: again, errors: wrong } = await open(width, { game: await page.evaluate(() => JSON.parse(JSON.stringify(window.snapshot()))), reducedMotion: 'reduce' });
    await again.click('#tab-air');
    assert.match(await text(again, '#sheet'), place);
    assert.deepEqual(wrong, []);
    await again.close();
    await page.click('#loose-air');
    assert.doesNotMatch(await text(page, '#sheet'), place);
    // Against its arms factories.
    await page.check('#salvo-air-at-works', { force: true });
    await page.$eval('#salvo-air', (slider) => {
      slider.value = 200;
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      slider.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.match(await text(page, '#sheet'), /Destruyen cerca del [\d,]+\s% de las fábricas de armas de Japón\. Fabricará menos el resto de la guerra/);
    await page.click('#advance');
    assert.match(await text(page, '#news'), /China lanza 200 misiles de crucero desde el aire: Japón pierde el [\d,]+\s% de sus fábricas de armas/);
    assert.equal(await page.isChecked('#salvo-air-at-works'), true); // what they go against stays for the next week
    assert.deepEqual(errors, []);
    await page.close();
  });
}

test('in a campaign a nuclear attack is only launched with a second touch, and the campaign goes on if nobody can answer', async () => {
  const game = conquest('BRA', 'ARG', { nuclear: 1 }, { weeks: 1, extra: { warheads: 12 } });
  const { page, errors } = await open(1280, { game, reducedMotion: 'reduce' });
  await page.click('#tab-general');
  assert.match(await text(page, '#sheet'), /Habitantes de Argentina[\s\S]*45,\d millones/);
  await page.click('#tab-nuclear');
  assert.match(await text(page, '#sheet'), /Nadie puede responder/);
  await page.check('#nuke-air', { force: true });
  await page.click('#nuke');
  assert.equal(await page.getAttribute('#nuke', 'aria-pressed'), 'false');
  assert.match(await text(page, '#nuke'), /Toca otra vez/);
  await page.click('#nuke');
  assert.equal(await page.getAttribute('#nuke', 'aria-pressed'), 'true');
  await page.click('#nuke'); // second thoughts
  assert.equal(await page.getAttribute('#nuke', 'aria-pressed'), 'false');
  await page.click('#nuke');
  await page.click('#nuke');
  await page.click('#advance');
  await page.waitForSelector('#ending:not([hidden])');
  assert.match(await text(page, '#ending'), /Según las reglas de la campaña, mueren 4,\d millones/);
  assert.equal(await page.evaluate(() => document.querySelector('#map').classList.contains('lost')), false);
  await page.click('[data-end="again"]');
  assert.match(await text(page, '#news'), /El ataque nuclear mata a unos 4,\d millones de personas en Argentina/);
  assert.match(await text(page, '#realm-body'), /Rechazo mundial\s+100 de 100[\s\S]*Muertos que le faltan a 🇦🇷 Argentina\s+el 10\s% de su gente/);
  assert.deepEqual(errors, []);
  await page.close();
});

for (const width of [390, 820, 1180]) {
  test(`a campaign fits in ${width} px`, async () => {
    const { page, errors } = await campaign(width, 'USA', 'MEX');
    for (const tab of ['money', 'army', 'lab', 'targets', 'empire']) {
      await page.click(`#realm-${tab}`);
      assert.ok((await sideways(page)) <= 0, tab);
      const wide = await page.evaluate(() => [...document.querySelectorAll('#state dd, #government *')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.closest('.stations')).map((e) => e.outerHTML.slice(0, 90)));
      assert.deepEqual(wide, [], tab);
    }
    assert.deepEqual(errors, []);
    await page.close();
  });
}
