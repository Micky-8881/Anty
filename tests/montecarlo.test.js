import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wilson, percentile, simulate, simulateSteps } from '../app/js/engine/montecarlo.js';
import * as montecarlo from '../app/js/engine/montecarlo.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'));
const data = { countries: load('countries'), bases: load('bases'), points: load('points'), treaties: load('treaties') };
const total = (outcomes) => Object.values(outcomes).reduce((a, b) => a + b, 0);

test('Wilson interval matches the textbook value', () => {
  const [lo, hi] = wilson(500, 1000);
  assert.ok(Math.abs(lo - 0.4691) < 0.001 && Math.abs(hi - 0.5309) < 0.001, `${lo} ${hi}`);
  assert.deepEqual(wilson(0, 100).map((x) => Math.round(x * 1000)), [0, 37]);
});

test('percentiles of a list', () => {
  assert.equal(percentile([5, 1, 4, 2, 3], 0.5), 3);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9), 9);
  assert.equal(percentile([7], 0.1), 7);
});

test('the outcome probabilities add up to one and carry their margin', () => {
  const r = simulate({ attacker: 'RUS', defender: 'UKR' }, data, { runs: 200, seed: 5 });
  assert.ok(Math.abs(total(r.outcomes) - 1) < 1e-9);
  assert.equal(r.runs, 200);
  for (const [key, p] of Object.entries(r.outcomes)) {
    const [lo, hi] = r.ci[key];
    assert.ok(lo <= p && p <= hi, `${key}: ${p} outside ${lo}..${hi}`);
  }
  assert.ok(r.weeks.p10 <= r.weeks.p50 && r.weeks.p50 <= r.weeks.p90);
  assert.ok(r.losses.attacker.soldiers.p50 > 0 && r.losses.defender.tanks.p90 >= r.losses.defender.tanks.p10);
});

test('the same seed gives the same result', () => {
  const run = () => simulate({ attacker: 'IND', defender: 'PAK' }, data, { runs: 100, seed: 3 });
  assert.deepEqual(run(), run());
});

test('it shows what the war would be without the allies', () => {
  const r = simulate({ attacker: 'CHN', defender: 'JPN' }, data, { runs: 200, seed: 2 });
  assert.ok(r.withoutAllies, 'Japan has an ally to remove');
  assert.ok(Math.abs(total(r.withoutAllies.outcomes) - 1) < 1e-9);
  assert.ok(r.allies.includes('USA'));
  const alone = simulate({ attacker: 'COL', defender: 'VEN' }, data, { runs: 50 });
  assert.equal(alone.withoutAllies, null);
});

test('it says what decided the war', () => {
  const r = simulate({ attacker: 'CHN', defender: 'TWN' }, data, { runs: 200, seed: 4 });
  for (const key of ['airAttacker', 'airDefender', 'seaAttacker', 'seaDefender', 'landed']) {
    assert.ok(r.factors[key] >= 0 && r.factors[key] <= 1, key);
  }
  assert.ok(r.factors.endings.length > 0 && r.factors.endings[0].share > 0);
  assert.ok(r.factors.control.p50 >= 0 && r.factors.control.p50 <= 1);
});

test('a war that cannot happen says so', () => {
  const r = simulate({ attacker: 'BOL', defender: 'JPN' }, data, { runs: 20 });
  assert.equal(r.outcomes.sin_alcance, 1);
});

test('a thousand runs take less than three seconds', () => {
  for (const config of [{ attacker: 'RUS', defender: 'UKR' }, { attacker: 'RUS', defender: 'POL' }]) {
    const started = performance.now();
    simulate(config, data, { runs: 1000 });
    const took = performance.now() - started;
    assert.ok(took < 3000, `${config.attacker}>${config.defender}: ${took.toFixed(0)} ms`);
  }
});

test('it can run in steps that report progress and end in the same result', () => {
  const options = { runs: 120, seed: 3 };
  const config = { attacker: 'CHN', defender: 'JPN' };
  const steps = simulateSteps(config, data, options);
  const progress = [];
  let step = steps.next();
  while (!step.done) {
    progress.push(step.value);
    step = steps.next();
  }
  assert.ok(progress.length >= 3, `${progress}`);
  assert.ok(progress.every((p, i) => p > 0 && p <= 1 && (i === 0 || p >= progress[i - 1])));
  assert.deepEqual(step.value, simulate(config, data, options));
});

test('an ending is described for all its wars, not with the details of one of them', () => {
  for (const [attacker, defender] of [['CHN', 'TWN'], ['USA', 'CUB']]) {
    const { factors } = simulate({ attacker, defender }, data, { runs: 100, seed: 3 });
    for (const ending of factors.endings) {
      assert.equal(ending.reason, montecarlo.ENDINGS?.[ending.cause]);
    }
  }
});

test('a thousand wars tell who keeps land of the other one, with a treaty or without it', () => {
  const run = simulate({ attacker: 'RUS', defender: 'UKR' }, data, { runs: 200, seed: 1 });
  const { attacker, defender } = run.factors.peace;
  assert.ok(attacker.ceded > 0.4 && attacker.held > 0.05, JSON.stringify(attacker));
  assert.ok(attacker.ceded + attacker.held <= run.outcomes.agresor + run.outcomes.alto_el_fuego + run.outcomes.estancada + 1e-9);
  assert.ok(attacker.land > 0 && attacker.land < 0.65);
  assert.equal(defender.held, 0); // who defends itself does not occupy the other country
  const none = simulate({ attacker: 'ISR', defender: 'IRN' }, data, { runs: 60, seed: 1 }).factors.peace;
  assert.deepEqual(none.attacker, { ceded: 0, held: 0, land: 0 });
});
