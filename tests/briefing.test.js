import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWar, playWeek, losses, proposeCeasefire, nuclearAlert } from '../app/js/engine/campaign.js';
import { military } from '../app/js/engine/roster.js';
import { act } from '../app/js/engine/statecraft.js';
import { briefing, epilogue, shield } from '../app/js/ui/briefing.js';
import { big, withNames } from '../app/js/ui/format.js';

const data = Object.fromEntries(['countries', 'bases', 'points', 'treaties', 'industry', 'sea']
  .map((name) => [name, JSON.parse(readFileSync(new URL(`../app/data/${name}.json`, import.meta.url), 'utf8'))]));
const byId = Object.fromEntries(data.countries.map((c) => [c.id, c]));
const SIDES = ['attacker', 'defender'];
const invasion = { land: 1, air: 1, sea: 1, posture: 'ofensiva' };
/** The states of a war, one per week. */
function states(attacker, defender, weeks = 104, orders = undefined, seed = 1) {
  const list = [createWar({ attacker, defender, seed }, data)];
  while (list.length <= weeks && !list.at(-1).over) list.push(playWeek(list.at(-1), orders));
  return list;
}
const written = (text) => Number(text.replace(/\./g, '').replace(',', '.'));
const line = (war, branch) => briefing(war).find((l) => l.branch === branch)?.text;
/** The last week of `war` with other figures, to see what the report makes of them. */
const altered = (war, now) => ({ ...war, history: [...war.history.slice(0, -1), { ...war.history.at(-1), ...now }] });

test('each week records what moved the morale of each side', () => {
  for (const war of [states('RUS', 'UKR', 20).at(-1), states('CHN', 'JPN', 15).at(-1), states('USA', 'IRN', 30).at(-1)]) {
    for (let i = 1; i < war.history.length; i++) {
      for (const [side, key] of [['attacker', 'moraleAttacker'], ['defender', 'moraleDefender']]) {
        const [before, after] = [war.history[i - 1][key], war.history[i][key]];
        const change = Object.values(war.history[i].why[side]).reduce((sum, part) => sum + part, 0);
        assert.ok(Math.abs(Math.min(100, Math.max(0, before + change)) - after) < 1e-9, `${war.attacker}>${war.defender} s${i} ${side}`);
      }
    }
  }
});

test('the figures of the report are those lost in that week', () => {
  let read = 0;
  for (const [a, d] of [['RUS', 'POL'], ['RUS', 'UKR'], ['CHN', 'JPN'], ['IND', 'PAK']]) {
    const war = states(a, d, 12, { attacker: invasion });
    for (let i = 1; i < war.length; i++) {
      for (const [branch, kind] of [['air', 'aircraft'], ['sea', 'ships'], ['land', 'soldiers']]) {
        const text = line(war[i], branch);
        const said = text?.match(/([\d.]+) (?:avión|aviones|buques?|soldados?) del bando de \{(\w+)\} y ([\d.]+|ninguno) del de \{(\w+)\}/);
        if (!said) continue;
        const figures = { [said[2]]: written(said[1]), [said[4]]: said[3] === 'ninguno' ? 0 : written(said[3]) };
        const lost = SIDES.map((side) => Math.round(losses(war[i], side)[kind] - losses(war[i - 1], side)[kind]));
        assert.deepEqual(figures, { [a]: lost[0], [d]: lost[1] }, `${a}>${d} s${i}: ${text}`);
        read += 1;
      }
    }
  }
  assert.ok(read > 60, `${read}`);
});

test('the first strike opens the report of its week, with what it cost', () => {
  for (const [a, d] of [['CHN', 'JPN'], ['RUS', 'POL'], ['USA', 'IRN'], ['IND', 'PAK']]) {
    const war = states(a, d, 12, { attacker: invasion });
    const at = war.findIndex((state) => state.struck !== null);
    assert.ok(at > 0, `${a}>${d}`);
    const [first] = briefing(war[at]);
    assert.equal(first.branch, 'strike', `${a}>${d}: ${JSON.stringify(briefing(war[at]))}`);
    const lost = losses(war[at], 'defender');
    const [, said] = first.text.match(/^\{\w+\} da el primer golpe: el bando de \{\w+\} pierde ([\d.]+) militar(?:es)?\b/);
    assert.equal(written(said), military(lost), first.text);
    if (lost.troops >= 1000) assert.match(said, /^\d{1,3}(\.\d{3})+$/);
    assert.ok(war.slice(at + 1).every((state) => line(state, 'strike') === undefined), 'only once');
    assert.ok(epilogue(states(a, d, 104).at(-1)).turning.some(({ text }) => /primer golpe/.test(text)), `${a}>${d}: a turning point`);
  }
});

test('the report counts the civilians hurt in the week and how many are thought dead', () => {
  let read = 0;
  for (const [a, d] of [['RUS', 'UKR'], ['CHN', 'JPN'], ['IND', 'PAK']]) {
    const war = states(a, d, 12, { attacker: invasion });
    for (let i = 1; i < war.length; i++) {
      const lost = SIDES.map((side) => losses(war[i], side).civilians - losses(war[i - 1], side).civilians);
      const text = line(war[i], 'civil');
      if (!text) continue;
      const [, n, killed] = text.match(/^([\d.]+) civiles? .*unos ([\d.]+) muertos/) ?? text.match(/^([123]) civil/) ?? assert.fail(text);
      assert.equal(written(n), Math.round(lost[0]) + Math.round(lost[1]), text);
      if (!killed) continue;
      assert.ok(Math.abs(written(killed) - 0.25 * written(n)) <= 1, text);
      read += 1;
    }
  }
  assert.ok(read > 15, `${read}`);
});

test('the report says who gains ground and why', () => {
  const war = states('RUS', 'UKR', 30).find(({ history: h }) => h.length > 1 && h.at(-1).control > h.at(-2).control + 0.002);
  const now = war.history.at(-1);
  const text = line(war, 'land');
  assert.match(text, /\{RUS\} avanza y ocupa el [\d,]+ % del territorio/);
  assert.match(text, /en el frente tiene [\d,]+ veces la fuerza de \{UKR\}/);
  const [, ratio] = text.match(/tiene ([\d,]+) veces/);
  assert.ok(Math.abs(written(ratio) - (1 + now.edge) / (1 - now.edge)) < 0.06);
});

test('before the first week the report says who attacks, who joins and who helps', () => {
  const start = (a, d) => briefing(createWar({ attacker: a, defender: d, seed: 1 }, data));
  const japan = start('CHN', 'JPN');
  assert.deepEqual(japan[0], { branch: 'start', text: '{CHN} ataca a {JPN} por mar y aire.' });
  assert.equal(start('ARG', 'GBR')[0].text, '{ARG} ataca a {GBR} por mar.'); // out of reach of its aircraft
  assert.equal(start('SWZ', 'LSO')[0].text, '{SWZ} ataca a {LSO}, pero no tiene aviones ni paso por tierra o por mar.');
  assert.ok(japan.some((l) => l.branch === 'allies' && /^\{USA\} entra en la guerra por «.+»\.$/.test(l.text)), JSON.stringify(japan));
  const ukraine = start('RUS', 'UKR');
  assert.equal(ukraine[0].text, '{RUS} ataca a {UKR} por tierra.');
  assert.ok(ukraine.some((l) => l.branch === 'support' && /^Envían material a \{UKR\}: \{USA\}, \{\w+\} y \d+ países más\.$/.test(l.text)), JSON.stringify(ukraine));
  const poland = start('RUS', 'POL');
  assert.ok(poland.length <= 5 && poland.some((l) => /^Entran en la guerra \{USA\}, .* países más por «/.test(l.text)), JSON.stringify(poland));
  assert.deepEqual(start('BOL', 'JPN'), [{ branch: 'start', text: '{BOL} no puede llegar a {JPN}: no hay guerra.' }]);
  // Those the player joined are told by side.
  const joined = (choice) => briefing(createWar({ attacker: 'USA', defender: 'IRN', seed: 1, choices: { joined: { attacker: choice, defender: ['BRA'] } } }, data))
    .filter((l) => l.branch === 'allies').map((l) => l.text);
  assert.match(joined(['nato'])[0], /^Entran en la guerra \{\w+\}, \{\w+\} y 29 países más por «OTAN», al lado de \{USA\}\.$/);
  assert.equal(joined(['nato'])[1], '{BRA} se suma a {IRN}.');
  const way = (choice) => briefing(createWar({ attacker: 'USA', defender: 'IRN', seed: 1, choices: { joined: { attacker: choice, defender: [] } } }, data))[0].text;
  assert.equal(way(['TUR']), '{USA} ataca a {IRN} por tierra, mar y aire.');
  assert.equal(way(['GBR']), '{USA} ataca a {IRN} por mar y aire.');
  assert.ok(joined(['ISR', 'GBR']).includes('{ISR} y {GBR} se suman a {USA}.'), joined(['ISR', 'GBR']).join('\n'));
  // What is negotiated before the first week is told too.
  let state = createWar({ attacker: 'RUS', defender: 'UKR', seed: 1 }, data);
  state = act(state, 'defender', { kind: 'asamblea', target: 'RUS' }, data).state;
  assert.ok(briefing(state).some((l) => l.branch === 'diplomacy' && /Asamblea General/.test(l.text)), JSON.stringify(briefing(state)));
});

test('a front that does not move says that the forces are even', () => {
  const war = states('RUS', 'UKR', 3).at(-1);
  const { control } = war.history.at(-2);
  assert.match(line(altered(war, { control, edge: 0.05 }), 'land'), /El frente no se mueve: las fuerzas están parejas/);
  assert.match(line(altered(war, { control, edge: -0.2 }), 'land'),
    /El ataque no logra entrar: en el frente, \{UKR\} tiene 1,5 veces la fuerza de \{RUS\}/);
});

test('a gain or a risk too small to round is not written as zero', () => {
  const war = states('RUS', 'UKR', 3).at(-1);
  assert.match(line(altered(war, { control: 0.0002, edge: 0.2 }), 'land'), /ocupa menos del 0,1 % del territorio/);
  const edge = states('RUS', 'POL').findLast((w) => !w.over);
  assert.ok(nuclearAlert(edge, 'attacker') > 0);
  assert.match(line(edge, 'nuclear'), /^\{RUS\} está (en tensión|en crisis|al borde): cada semana así hay (un|menos del) [\d,]+ % de probabilidad/);
});

test('a week without fighting says so', () => {
  const still = { land: 0, air: 0, sea: 0, posture: 'defensiva', sanctions: false };
  const war = states('CHN', 'JPN', 2, { attacker: still, defender: still }).at(-1);
  const report = briefing(war);
  assert.ok(report.some(({ text }) => /Semana sin combates/.test(text)), JSON.stringify(report));
  assert.ok(!report.some(({ branch }) => ['air', 'sea', 'land'].includes(branch)));
});

test('the report is short, starts with the most important and has nothing broken', () => {
  for (const [a, d] of [['CHN', 'JPN'], ['CHN', 'TWN'], ['RUS', 'POL'], ['USA', 'IRN'], ['IND', 'PAK'], ['PRK', 'KOR'],
    ['VEN', 'GUY'], ['CHN', 'IND'], ['TUV', 'VAT']]) {
    for (const war of states(a, d)) {
      const report = briefing(war);
      assert.ok(report.length <= 7, `${a}>${d} s${war.week}: ${report.length}`);
      assert.ok(report.length >= 1 || war.week === 0, `${a}>${d} s${war.week}`);
      for (const { branch, text } of report) {
        assert.ok(branch && text, `${a}>${d} s${war.week}`);
        const shown = withNames(text, byId);
        assert.doesNotMatch(shown, /NaN|undefined|null|Infinity|[{}]|-0/, `${a}>${d} s${war.week}: ${shown}`);
        assert.match(shown, /\.$/);
      }
    }
  }
});

test('what an ally or the United Nations did in the week is in the report', () => {
  const first = briefing(states('CHN', 'TWN', 1).at(-1));
  assert.ok(first.some(({ branch, text }) => branch === 'diplomacy' && /ONU no actúa/.test(text)), JSON.stringify(first));
  assert.ok(first.filter(({ text }) => text.includes('sanciones')).length <= 1);
  assert.ok(briefing(states('VEN', 'GUY', 1).at(-1)).some(({ text }) => text === 'Los dos bandos se imponen sanciones.'));
  let asked = states('RUS', 'UKR', 2).at(-1);
  for (const target of ['CHE', 'NOR', 'AUT', 'TUR']) {
    if (asked.mediator) break;
    asked = act({ ...asked, asked: {} }, 'defender', { kind: 'mediacion', target }, data).state;
  }
  assert.ok(asked.mediator);
  assert.ok(briefing(asked).some(({ text }) => text.includes('acepta mediar')), JSON.stringify(briefing(asked)));
});

test('what a country or the United Nations refuses is told once', () => {
  const war = states('RUS', 'UKR', 2).at(-1);
  for (const text of ['La Asamblea General no aprueba la condena a {RUS}.', '{CHN} veta en el Consejo de Seguridad la resolución contra {RUS}.',
    'El Consejo de Seguridad no aprueba la resolución contra {RUS}.', '{CHE} prefiere no mediar.', '{NOR} no envía material a {UKR}.']) {
    const report = briefing({ ...war, log: [...war.log, { week: 2, text }] });
    assert.equal(report.filter((l) => l.text === text).length, 1, `${text} ${JSON.stringify(report)}`);
  }
});

test('the ending names who won, the cause of the model and what it cost', () => {
  const won = states('VEN', 'GUY').at(-1);
  assert.equal(won.over.result, 'agresor');
  const end = epilogue(won);
  assert.match(end.headline, /Gana \{VEN\}/);
  assert.ok(end.why.length > 20);
  for (const side of SIDES) assert.deepEqual(end.cost[side], losses(won, side));

  const held = states('RUS', 'POL').at(-1);
  assert.equal(held.over.result, 'defensor');
  assert.match(epilogue(held).headline, /Gana \{POL\}/);
  // The morale of who gives up fell mostly for the reason that is given.
  const parts = {};
  for (const { why } of held.history.slice(1)) for (const [name, x] of Object.entries(why.attacker)) parts[name] = (parts[name] ?? 0) + x;
  const [worst] = Object.entries(parts).sort((x, y) => x[1] - y[1])[0];
  const names = { losses: 'las bajas', territory: 'el territorio perdido', weariness: 'el cansancio', bombing: 'los bombardeos',
    blockade: 'el bloqueo', stalled: 'una ofensiva que no avanzaba' };
  assert.ok(epilogue(held).why.includes(names[worst]), epilogue(held).why);
});

test('the turning points are real weeks of that war, in order', () => {
  for (const [a, d] of [['CHN', 'TWN'], ['RUS', 'POL'], ['RUS', 'UKR'], ['USA', 'IRN'], ['CHN', 'JPN'], ['ISR', 'IRN'],
    ['IND', 'PAK'], ['PRK', 'KOR'], ['TUV', 'VAT']]) {
    const war = states(a, d).at(-1);
    const { headline, why, turning } = epilogue(war);
    assert.ok(turning.length <= 4, `${turning.length}`);
    for (const [i, { week, text }] of turning.entries()) {
      assert.ok(week >= 0 && week <= war.week && (!i || week >= turning[i - 1].week), `${a}>${d}`);
      assert.match(text, /\.$/);
    }
    for (const text of [headline, why, ...turning.map((t) => t.text)]) {
      assert.doesNotMatch(withNames(text, byId), /NaN|undefined|null|Infinity|[{}]/, `${a}>${d}: ${text}`);
    }
  }
});

test('the allies that enter by treaty are the first turning point', () => {
  assert.match(epilogue(states('CHN', 'JPN').at(-1)).turning[0].text, /^\{USA\} entra en la guerra por «Tratado de Seguridad/);
  const [first] = epilogue(states('RUS', 'POL').at(-1)).turning;
  assert.equal(first.week, 0);
  assert.match(first.text, /^Entran en la guerra \{USA\}, \{\w+\} y \d+ países más por «OTAN/);
});

test('a war without invasion says who had the air and the sea when it stopped', () => {
  const war = [1, 2, 3, 4, 5, 6].map((seed) => states('CHN', 'JPN', 104, undefined, seed).at(-1)).find(({ over }) => over.cause === 'sin_invasion');
  const { airShare, seaShare } = war.history.at(-1);
  assert.match(epilogue(war).why, new RegExp(`el bando de \\{JPN\\} dominaba el ${Math.round(100 * (1 - seaShare))}\\s% del mar`));
  assert.match(epilogue(war).why, new RegExp(`${Math.round(100 * Math.max(airShare, 1 - airShare))}\\s% del aire`));
  assert.ok(epilogue(war).turning.some(({ text }) => /La semana más dura: [\d.]+ militares perdidos/.test(text)), JSON.stringify(epilogue(war).turning));
});

test('who gives up without an invasion, and a peace imposed from the air and the sea, say why', () => {
  const war = states('USA', 'CHN', 40).at(-1);
  const ended = (result, cause) => epilogue({ ...war, over: { result, cause, reason: 'x' } });
  const gave = ended('defensor', 'renuncia');
  assert.equal(gave.headline, 'Gana {CHN}');
  assert.match(gave.why, /^\{USA\} renuncia sin llegar a invadir: su moral cayó hasta \d+, sobre todo por .*, y la de \{CHN\} sigue en \d+\. Al terminar/);
  assert.match(ended('agresor', 'paz_impuesta').why, /^\{CHN\}, superado en el aire y en el mar, acepta la paz que le impone \{USA\} sin que haya invasión\. Al terminar/);
});

test('a war that is agreed to stop says so', () => {
  let war = states('IND', 'PAK', 4).at(-1);
  for (let i = 0; i < 60 && !war.over; i++) {
    war = proposeCeasefire(war, 'attacker').state;
    if (!war.over) war = playWeek(war);
  }
  assert.ok(war.over);
  const stopped = { ...war, over: { result: 'alto_el_fuego', cause: 'negociado', reason: '{PAK} acepta el alto el fuego.' } };
  const end = epilogue(stopped);
  assert.match(end.headline, /[Aa]lto el fuego/);
  assert.match(end.why, /\{PAK\} acepta el alto el fuego/);
});

test('the report tells the mobilisation: who is called up and the troops and tanks sent to the front', () => {
  const report = briefing(states('RUS', 'UKR', 1).at(-1));
  const { text } = report.find(({ branch }) => branch === 'muster');
  assert.match(text, /^El bando de \{RUS\} llama a filas a [\d.]+ personas y envía al frente [\d.]+ soldados y [\d.]+ tanques; el de \{UKR\} llama a filas a [\d.]+ y envía [\d.]+ soldados y \d+ tanques\.$/);
  // Two tiny countries move nobody.
  assert.ok(!briefing(states('TUV', 'VAT', 1).at(-1)).some(({ branch }) => branch === 'muster'));
});

test('the soldiers who watch the land occupied are told with it', () => {
  const war = states('RUS', 'UKR').findLast((w) => !w.over && w.control > 0.02);
  assert.match(line(war, 'land'), /[\d.]+ soldados de \{RUS\} vigilan lo ocupado\./);
});

test('a calm war says nothing of nuclear weapons; a call of the red telephone is always told', () => {
  const calm = states('USA', 'RUS', 1).at(-1);
  assert.ok(!briefing(calm).some(({ branch }) => branch === 'nuclear'));
  const near = altered(calm, {});
  near.control = 0.3;
  const { text } = briefing(near).find(({ branch }) => branch === 'nuclear');
  assert.match(text, /^\{RUS\} está en crisis: /);
  for (const said of ['{RUS} no contesta el teléfono rojo.', '{RUS} llama por el teléfono rojo.',
    '{RUS} contesta el teléfono rojo: {USA} y {RUS} hablan durante 4 semanas y baja el riesgo nuclear.']) {
    const told = briefing({ ...calm, log: [...calm.log, { week: calm.week, text: said }] });
    assert.ok(told.some((l) => l.branch === 'hotline' && l.text === said), said);
  }
});

test('the end of a nuclear war has no winner and says what a study expects', () => {
  const war = states('USA', 'RUS', 2).at(-1);
  const over = { ...war, over: { result: 'nuclear', cause: 'nuclear', reason: '{RUS} usa armas nucleares: pierden todos.' } };
  const end = epilogue(over);
  assert.equal(end.headline, 'Guerra nuclear: pierden todos');
  assert.match(end.study.text, /más de 5.000 millones de personas/);
  assert.match(end.study.url, /^https:\/\/pubmed/);
  assert.equal(epilogue(states('RUS', 'UKR').at(-1)).study, undefined);
});

test('the shield of the United States is told with its real figures, only where it matters', () => {
  const against = (a, d) => shield(createWar({ attacker: a, defender: d, seed: 1 }, data))?.text;
  assert.match(against('RUS', 'USA'), /^\{USA\} tiene 44 interceptores contra misiles intercontinentales, que acertaron en 12 de 21 pruebas\. \{RUS\} tiene 4\.400 ojivas: el escudo no pararía un ataque así\.$/);
  assert.match(against('USA', 'RUS'), /\{RUS\} tiene 4\.400 ojivas/);
  assert.match(against('RUS', 'POL'), /\{RUS\}/, 'also as an ally');
  assert.equal(against('RUS', 'UKR'), undefined); // the United States does not fight
  assert.equal(against('USA', 'IRN'), undefined);
  assert.equal(against('PRK', 'KOR'), undefined); // so few that nothing can be said
  const war = createWar({ attacker: 'RUS', defender: 'POL', seed: 1 }, data);
  const over = { ...war, over: { result: 'nuclear', cause: 'nuclear', reason: 'x', launch: { by: 'RUS', answer: 'USA' } } };
  assert.equal(epilogue(over).shield.text, against('RUS', 'POL'));
  assert.equal(epilogue({ ...over, over: { result: 'estancada', cause: 'dos_anos', reason: 'x' } }).shield, undefined);
});

test('the end of a nuclear war says which countries are reached and how many people live there', () => {
  const war = createWar({ attacker: 'USA', defender: 'RUS', seed: 1 }, data);
  const end = (launch) => epilogue({ ...war, over: { result: 'nuclear', cause: 'nuclear', reason: 'x', launch } }).reached;
  const people = new RegExp(`viven ${big(byId.USA.pop + byId.RUS.pop + byId.PRK.pop)} de personas`.replaceAll('.', '\\.'));
  assert.match(end({ by: 'RUS', answer: 'USA' }), /^El ataque de \{RUS\} alcanza a \{USA\}\. La respuesta de \{USA\} alcanza a \{RUS\} y \{PRK\}\. /);
  assert.match(end({ by: 'RUS', answer: 'USA' }), people);
  assert.doesNotMatch(end({ by: 'RUS', answer: null }), /respuesta/);
  assert.equal(epilogue({ ...war, over: { result: 'estancada', cause: 'dos_anos', reason: 'x' } }).reached, undefined);
});
