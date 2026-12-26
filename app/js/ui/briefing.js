// What happened in a week of the war and why, and how it ended, in a few lines.
// Pure: every figure comes from what the war recorded. Countries go as {ISO3}.
import { losses } from '../engine/campaign.js';
import { BLOCS } from '../engine/blocs.js';
import { CALLED } from '../engine/diplomacy.js';
import { attacks as launches, survives, victims } from '../engine/escalation.js';
import { garrison } from '../engine/occupation.js';
import { R } from '../engine/params.js';
import { fighting } from '../engine/roster.js';
import { dead } from '../engine/tally.js';
import { alert, drafted } from './facts.js';
import { big, num, decimal, list, pct } from './format.js';

const SIDES = ['attacker', 'defender'];
const MOST = 7; // lines of a report
const MOMENTS = 4; // turning points of a war
const EVEN = 0.55; // of the air or the sea: less than this is nobody's
const BRANCHES = [
  { branch: 'air', kind: 'aircraft', share: 'airShare', there: 'airNow', verbs: ['Cae', 'Caen'],
    units: ['avión', 'aviones'], place: 'el aire', of: 'del aire', arm: 'la aviación' },
  { branch: 'sea', kind: 'ships', share: 'seaShare', there: 'seaNow', verbs: ['Se hunde', 'Se hunden'],
    units: ['buque', 'buques'], place: 'el mar', of: 'del mar', arm: 'la flota' },
];
// What lowers the morale of a side, in a week and in the whole war.
const CAUSES = {
  losses: 'las bajas', territory: 'el territorio perdido', weariness: 'el cansancio', bombing: 'los bombardeos',
  blockade: 'el bloqueo', stalled: 'una ofensiva que no avanza', bomb: 'la bomba sin radiación',
};

const name = (war, side) => `{${war[side]}}`;
const camp = (war, side) => `el bando de ${name(war, side)}`;
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const some = (words) => list(words.length > 3 ? [...words.slice(0, 2), `${words.length - 2} países más`] : words);
/** A share that is not zero is never written as zero: "el 4,1 %", "menos del 0,1 %". */
const small = (x, article) => (x > 0 && x < 0.0005 ? 'menos del 0,1 %' : `${article} ${decimal(100 * x)} %`);

// How a country is with each level of the nuclear alert that the report tells.
const TENSE = [null, null, 'en tensión', 'en crisis', 'al borde'];
const STUDY = { text: 'Un estudio de 2022 calcula que una guerra nuclear entre Estados Unidos y Rusia podría matar de hambre a más de 5.000 millones de personas.',
  url: 'https://pubmed.ncbi.nlm.nih.gov/37118594/' };
// The defence of the United States against intercontinental missiles, at the end of 2023.
const SHIELD = { interceptors: 44, hits: 12, tests: 21, url: 'https://en.wikipedia.org/wiki/Ground-Based_Midcourse_Defense' };

/** What the shield of the United States is worth against the nuclear country it is fighting: { text, url }, or null. */
export function shield(war) {
  if (survives(war.over)) return null; // the campaign goes on
  const side = SIDES.find((s) => fighting(war.sides[s]).some((m) => m.id === 'USA'));
  if (!side || !war.nuclear) return null;
  const enemy = war.sides[side === 'attacker' ? 'defender' : 'attacker'].members[0];
  if (!(enemy.nukes > 2 * SHIELD.interceptors)) return null;
  return { text: `{USA} tiene ${SHIELD.interceptors} interceptores contra misiles intercontinentales, que acertaron en ${SHIELD.hits} de ${
    SHIELD.tests} pruebas. {${enemy.id}} tiene ${num(enemy.nukes)} ojivas: el escudo no pararía un ataque así.`, url: SHIELD.url };
}

// Which countries a nuclear attack reaches, and how many people live in them.
function reached(war) {
  const attacks = launches(war);
  if (!attacks.length) return null;
  const hit = new Set(attacks.flatMap(({ to }) => to));
  const people = SIDES.flatMap((side) => war.sides[side].members).filter((m) => hit.has(m.id)).reduce((sum, m) => sum + m.pop, 0);
  const { id, stops, hit: struck } = war.over.shield ?? {};
  return [...attacks.map(({ by, to }, i) => `${i ? 'La respuesta' : 'El ataque'} de {${by}} alcanza a ${list(to.map((who) => `{${who}}`))}.`),
    ...(struck ? [`El escudo de {${id}} detiene el ${pct(stops)} de los misiles que le lanzan.${stops >= R.shieldHolds ? ' En la realidad no existe ningún escudo así.' : ''}`] : []),
    `En ${hit.size > 1 ? 'esos países' : 'ese país'} viven ${big(people)} ${people >= 1e6 ? 'de ' : ''}personas.`,
    ...(war.conquest ? [`Según las reglas de la campaña, mueren ${list(victims(war).map(({ id, n }) => `${big(n)} ${n >= 1e6 ? 'de ' : ''}en {${id}}`))}.`] : [])].join(' ');
}

const TROOPS = ['soldiers', 'sailors', 'airmen'];
const total = (entry, war, side, kind) => (kind === 'troops'
  ? TROOPS.reduce((sum, some) => sum + total(entry, war, side, some), 0)
  : war.sides[side].members.reduce((sum, m) => sum + (entry.members[m.id]?.[kind] ?? 0), 0));
// How much each side has lost between two entries of the history.
const lostBetween = (war, before, after, kind) => SIDES
  .map((side) => Math.round(total(after, war, side, kind) - total(before, war, side, kind)));

// "27 aviones del bando de {CHN} y 37 del de {JPN}"; a side without losses goes last.
function count(war, lost, [one, many]) {
  const [first, second] = lost[0] ? [0, 1] : [1, 0];
  return `${num(lost[first])} ${lost[first] === 1 ? one : many} del bando de ${name(war, SIDES[first])} y ${
    lost[second] ? num(lost[second]) : 'ninguno'} del de ${name(war, SIDES[second])}`;
}

function domain(war, before, now, { branch, kind, share, there, verbs, units, place, of, arm }) {
  const lost = lostBetween(war, before, now, kind);
  if (!lost[0] && !lost[1]) return null;
  const side = now[share] >= 0.5 ? 'attacker' : 'defender';
  const part = Math.max(now[share], 1 - now[share]);
  let why = `Nadie domina ${place}.`;
  if (part >= EVEN) {
    // An ally can be most of what a side has there.
    const { members } = war.sides[side];
    const strength = members.reduce((sum, m) => sum + m[there], 0);
    const main = members.slice(1).find((m) => m[there] > strength / 2);
    why = `${capital(camp(war, side))} domina el ${pct(part)} ${of}${main ? `, sobre todo por ${arm} de {${main.id}}` : ''}.`;
  }
  return { branch, text: `${verbs[lost[0] + lost[1] === 1 ? 0 : 1]} ${count(war, lost, units)}. ${why}` };
}

function ground(war, before, now) {
  const lost = lostBetween(war, before, now, 'soldiers');
  const moved = now.control - before.control;
  if (!lost[0] && !lost[1] && !moved) return null;
  const [a, d] = [name(war, 'attacker'), name(war, 'defender')];
  const { edge } = now; // of the attacker; null when one of the two is not at the front
  const times = edge === null ? 0 : (1 + Math.abs(edge)) / (1 - Math.abs(edge));
  const overwhelming = !(times < 50);
  let front = '';
  if (moved > 0) {
    const why = edge === null ? 'nadie le cierra el paso'
      : overwhelming ? `${d} casi no tiene fuerzas en el frente` : `en el frente tiene ${decimal(times)} veces la fuerza de ${d}`;
    front = `${a} avanza y ocupa ${small(now.control, 'el')} del territorio: ${why}.`;
  } else if (moved < 0) {
    const why = edge === null ? 'ya no hay atacantes en el frente'
      : overwhelming ? `${a} casi no tiene fuerzas en el frente` : `en el frente tiene ${decimal(times)} veces la fuerza de ${a}`;
    front = `${d} recupera terreno y queda ocupado ${small(now.control, 'el')}: ${why}.`;
  } else if (edge !== null && edge < -R.stalemateBand) {
    front = `El ataque no logra entrar: en el frente, ${overwhelming ? `${a} casi no tiene fuerzas`
      : `${d} tiene ${decimal(times)} veces la fuerza de ${a}`}.`;
  } else if (edge !== null) front = 'El frente no se mueve: las fuerzas están parejas.';
  const toll = lost[0] || lost[1] ? ` Bajas: ${count(war, lost, ['soldado', 'soldados'])}.` : '';
  const short = SIDES.filter((side) => war.week === now.week && war.sides[side].supply < 0.95)
    .map((side) => ` A ${name(war, side)} le faltan obuses y pelea al ${pct(war.sides[side].supply)}.`).join('');
  const { soldiers } = war.week === now.week ? garrison(war) : { soldiers: 0 };
  const watch = soldiers >= 1 ? ` ${num(soldiers)} ${soldiers < 1.5 ? 'soldado' : 'soldados'} de ${a} ${soldiers < 1.5 ? 'vigila' : 'vigilan'} lo ocupado.` : '';
  return { branch: 'land', text: `${front}${watch}${toll}${short}`.trim(), moved: Math.abs(moved) };
}

const FEW = 1000; // people on the move that are worth a line
// Who was called up in the week and what left for the front.
function muster(war) {
  const moving = SIDES.map((side) => ({ side, ...drafted(war, side) })).filter(({ called, sent }) => called >= FEW || sent >= FEW);
  if (!moving.length) return null;
  const said = moving.map(({ side, called, sent, tanks }, i) => {
    const parts = [...(called >= FEW ? [`llama a filas a ${num(called)}${i ? '' : ' personas'}`] : []),
      ...(sent >= FEW ? [`envía ${i ? '' : 'al frente '}${num(sent)} soldados${tanks >= 1.5 ? ` y ${num(tanks)} tanques` : ''}`] : [])];
    return `${i ? `el de ${name(war, side)}` : camp(war, side)} ${parts.join(' y ')}`;
  });
  return { branch: 'muster', text: `${capital(said.join('; '))}.` };
}

function spirits(war, before, now) {
  const [side, key] = [['attacker', 'moraleAttacker'], ['defender', 'moraleDefender']]
    .sort((x, y) => (now[x[1]] - before[x[1]]) - (now[y[1]] - before[y[1]]))[0];
  const down = before[key] - now[key];
  if (down < 1) return null;
  const [worst] = Object.entries(now.why[side]).sort((x, y) => x[1] - y[1])[0];
  return { branch: 'morale', text: `La moral de ${name(war, side)} baja ${decimal(down)} ${down < 1.05 ? 'punto' : 'puntos'}, a ${
    Math.round(now[key])}, sobre todo por ${CAUSES[worst]}.` };
}

// The people who were not fighting, in the countries where the war reaches them.
function civilians(war, before, now) {
  const lost = lostBetween(war, before, now, 'civilians');
  const n = lost[0] + lost[1];
  if (!n) return null;
  const [first, second] = lost[1] >= lost[0] ? [1, 0] : [0, 1];
  const where = lost[second] ? `: ${num(lost[first])} con ${name(war, SIDES[first])} y ${num(lost[second])} con ${name(war, SIDES[second])}`
    : ` en ${name(war, SIDES[first])}`;
  const killed = dead({ civilians: n }).civilians;
  return { branch: 'civil', text: `${num(n)} ${n === 1 ? 'civil muerto o herido' : 'civiles muertos o heridos'}${where}.${
    killed > 1 ? ` El modelo estima unos ${num(killed)} muertos.` : ''}` };
}

const REFUSED = /rechaza|no entra|nadie más entra|no envía|prefiere no|no sanciona|no aprueba| veta /;
const STRUCK = / da el primer golpe/;
const BOMBED = / lanza (una|la) bomba sin radiación/;
const FIRED = /^\{\w+\} lanza [\d.]+ (misil|enjambre)/;
// A country or an alliance that starts to fight once the war is under way.
const ENTERS = /acepta entrar en la guerra|^\{\w+\} entra en la guerra al lado de|: entran? en la guerra /;
const HAPPENED = /ONU|condena a|acepta|^\{\w+\} impone sanciones/;

// What the log says that the other lines do not, each with its place in the report.
function events(war, week) {
  const texts = war.log.filter((e) => e.week === week && e.text !== war.over?.reason).map((e) => e.text);
  const of = (pattern) => texts.filter((text) => pattern.test(text));
  const arrived = texts.map((text) => text.match(/^Las tropas de (\{\w+\}) llegan al teatro/)?.[1]).filter(Boolean);
  const sanctions = of(/^El bando de .* impone sanciones/);
  return [
    ...of(STRUCK).map((text) => ({ rank: -1, branch: 'strike', text })),
    ...of(BOMBED).map((text) => ({ rank: -0.5, branch: 'bomb', text })),
    ...of(FIRED).map((text) => ({ rank: -0.4, branch: 'missile', text })),
    ...of(/teléfono rojo/).map((text) => ({ rank: 0.5, branch: 'hotline', text })),
    ...of(/ bloquea a /).map((text) => ({ rank: 2, branch: 'blockade', text })),
    ...texts.filter((text) => ENTERS.test(text) || HAPPENED.test(text)).filter((text) => !REFUSED.test(text)).map((text) => ({ rank: 3, branch: 'diplomacy', text })),
    ...(arrived.length ? [{ rank: 8, branch: 'arrival', text: `Llegan al teatro las tropas de ${some(arrived)}.` }] : []),
    ...of(REFUSED).map((text) => ({ rank: 9, branch: 'diplomacy', text })),
    ...(sanctions.length > 1 ? ['Los dos bandos se imponen sanciones.'] : sanctions).map((text) => ({ rank: 9, branch: 'diplomacy', text })),
  ];
}

// How it starts: who attacks and which way, who joins by treaty and who sends material.
function opening(war) {
  const [a, d] = [name(war, 'attacker'), name(war, 'defender')];
  if (war.over?.result === 'sin_alcance') return [{ rank: 0, branch: 'start', text: `${a} no puede llegar a ${d}: no hay guerra.` }];
  const { access, counts } = war.sides.attacker.members[0];
  const flies = counts.aircraft > 0 && (access.airHome || access.airNear || counts.carriers > 0);
  // An ally with a border opens a way that the attacker does not have.
  const across = fighting(war.sides.attacker).some((m) => m.access.land && m.ground.initial > 0);
  const how = access.land ? ' por tierra' : across ? ` por tierra${access.sea ? flies ? ', mar y aire' : ' y mar' : flies ? ' y aire' : ''}` : access.sea ? ` por mar${flies ? ' y aire' : ''}`
    : flies ? ' solo desde el aire' : ', pero no tiene aviones ni paso por tierra o por mar';
  const start = war.front ? `${a} y ${d} siguen en guerra desde ${war.front.since}: ${a} ya ocupa el ${pct(war.front.occupied)} de ${d}.`
    : `${a} ataca a ${d}${how}.`;
  const lines = [{ rank: 0, branch: 'start', text: start },
    ...joined(war).slice(0, 3).map(({ text }) => ({ rank: 1, branch: 'allies', text }))];
  for (const side of SIDES) {
    const helpers = war.sides[side].members.filter((m) => m.role === 'socio').sort((x, y) => y.milex - x.milex).map((m) => `{${m.id}}`);
    if (!helpers.length) continue;
    lines.push({ rank: 2, branch: 'support', text: helpers.length > 1 ? `Envían material a ${name(war, side)}: ${some(helpers)}.`
      : `${helpers[0]} envía material a ${name(war, side)}.` });
  }
  return lines;
}

/** The report of the last week of `war`, or of how it starts: up to seven { branch, text }, the most important first. */
export function briefing(war) {
  const { week, history } = war;
  const [before, now] = [history[week - 1], history[week]];
  const lines = [...(week ? [] : opening(war)), ...events(war, week)];
  const { risk, steps } = alert(war);
  for (const side of SIDES) {
    const state = TENSE[steps[side]];
    if (state) {
      lines.push({ rank: 0, branch: 'nuclear',
        text: `${name(war, side)} está ${state}: cada semana así hay ${small(risk[side], 'un')} de probabilidad de que use armas nucleares.` });
    }
  }
  if (before && now) {
    const land = ground(war, before, now);
    const skies = BRANCHES.map((branch) => domain(war, before, now, branch));
    if (land) lines.push({ ...land, rank: land.moved >= 0.01 ? 1 : 4 });
    skies.forEach((line, i) => line && lines.push({ ...line, rank: 5 + i }));
    if (!land && !skies.some(Boolean)) {
      const coming = SIDES.flatMap((side) => war.sides[side].members).filter((m) => m.ground.transit.length).map((m) => `{${m.id}}`);
      lines.push({ rank: 1, branch: 'quiet',
        text: `Semana sin combates.${coming.length ? ` Siguen en camino las tropas de ${some(coming)}.` : ''}` });
    }
    const called = muster(war);
    if (called) lines.push({ ...called, rank: 4.2 });
    const people = civilians(war, before, now);
    if (people) lines.push({ ...people, rank: 4.5 });
    const morale = spirits(war, before, now);
    if (morale) lines.push({ ...morale, rank: 7 });
  }
  return lines.sort((x, y) => x.rank - y.rank).slice(0, MOST).map(({ branch, text }) => ({ branch, text }));
}

// What took most of the morale of a side in the whole war.
function undoing(war, side) {
  const parts = {};
  for (const { why } of war.history) {
    for (const [cause, x] of Object.entries(why?.[side] ?? {})) parts[cause] = (parts[cause] ?? 0) + x;
  }
  const worst = Object.entries(parts).filter(([, x]) => x < 0).sort((x, y) => x[1] - y[1]);
  const all = worst.reduce((sum, [, x]) => sum + x, 0);
  const said = worst.filter(([, x], i) => i === 0 || x <= 0.2 * all).slice(0, 2).map(([cause]) => CAUSES[cause]);
  return list(said).replace('no avanza', 'no avanzaba');
}

// Who had the air and the sea when the war stopped.
function skiesAtTheEnd(war) {
  const last = war.history.at(-1);
  const held = BRANCHES.map(({ share, of }) => ({ of, side: last[share] >= 0.5 ? 'attacker' : 'defender',
    part: Math.max(last[share], 1 - last[share]) })).filter(({ part }) => part >= EVEN).reverse();
  if (!held.length) return 'Al terminar, nadie dominaba el aire ni el mar.';
  const [first, second] = held;
  const start = `Al terminar, ${camp(war, first.side)} dominaba el ${pct(first.part)} ${first.of}`;
  if (!second) return `${start}.`;
  return first.side === second.side ? `${start} y el ${pct(second.part)} ${second.of}.`
    : `${start}, y el de ${name(war, second.side)}, el ${pct(second.part)} ${second.of}.`;
}

function reason(war) {
  const { cause, reason: said } = war.over;
  const [a, d] = [name(war, 'attacker'), name(war, 'defender')];
  switch (cause) {
    case 'defensor_rendido': return `${d} se derrumbó: su moral llegó a cero, sobre todo por ${undoing(war, 'defender')}.`;
    case 'ofensiva_rota': return `La ofensiva de ${a} se derrumbó: su moral llegó a cero, sobre todo por ${undoing(war, 'attacker')}.`;
    case 'territorio': return `${a} ocupó el ${pct(war.control)} del territorio de ${d}; con el ${pct(R.objective)}, el modelo le da la victoria.`;
    case 'sin_invasion': return `Sin invasión, los dos bandos acuerdan un alto el fuego. ${skiesAtTheEnd(war)}`;
    case 'renuncia': return `${a} renuncia sin llegar a invadir: su moral cayó hasta ${num(war.sides.attacker.morale)}, sobre todo por ${undoing(war, 'attacker')}, y la de ${d} sigue en ${num(war.sides.defender.morale)}. ${skiesAtTheEnd(war)}`;
    case 'paz_impuesta': return `${d}, superado en el aire y en el mar, acepta la paz que le impone ${a} sin que haya invasión. ${skiesAtTheEnd(war)}`;
    default: return said;
  }
}

const HEADLINES = {
  agresor: (war) => `Gana ${name(war, 'attacker')}`,
  defensor: (war) => `Gana ${name(war, 'defender')}`,
  alto_el_fuego: () => 'Alto el fuego',
  estancada: () => 'Nadie gana: la guerra se estanca',
  nuclear: (war) => (!survives(war.over) ? 'Guerra nuclear: pierden todos'
    : war.over.spared ? `Ataque nuclear: {${war.over.launch.by}} sigue en pie y el mundo entero lo rechaza`
    : war.over.shield.hit ? `Guerra nuclear: el escudo salva a {${war.over.shield.id}}` : 'Guerra nuclear: tu país sigue en pie'),
  sin_alcance: (war) => `${name(war, 'attacker')} no puede llegar a ${name(war, 'defender')}`,
};

const KINDS = [ // of the log, by how much they changed the war
  [STRUCK, 5], [ENTERS, 5], [/ lanza una bomba sin radiación /, 4], [/ bloquea a /, 4], [/ocupa el \d+ % del territorio\.$/, 4],
  [/contesta el teléfono rojo:|alerta nuclear sube a «(crisis|al borde)»/, 4], [/domina el aire/, 3], [/acepta mediar|condena a/, 2],
];
const TOLLS = [['troops', 'militares'], ['aircraft', 'aviones'], ['ships', 'buques']];

// The countries that joined before the first shot, by treaty or because the player
// called them: all in one line per treaty, alliance or side.
function joined(war) {
  const ways = new Map();
  for (const { id, via, role, joinWeek } of SIDES.flatMap((side) => war.sides[side].members.slice(1))) {
    if (role !== 'aliado' || joinWeek > 0) continue;
    const mine = SIDES.find((side) => war.sides[side].members.some((m) => m.id === id));
    // A treaty says whom it defends; an alliance that the player brought, only its name.
    const key = via === CALLED || BLOCS.some((bloc) => bloc.name === via) ? `${via}|${mine}` : via;
    if (!ways.has(key)) ways.set(key, { via, friend: key === via ? null : name(war, mine), who: [] });
    ways.get(key).who.push(`{${id}}`);
  }
  const might = Object.fromEntries(SIDES.flatMap((side) => war.sides[side].members)
    .map((m) => [`{${m.id}}`, m.ground.initial + 100 * (m.air.initial + m.navy.initial)]));
  const tell = ({ via, friend, who }) => {
    if (via === CALLED) return `${some(who)} ${who.length > 1 ? 'se suman' : 'se suma'} a ${friend}.`;
    const how = `por «${via}»${friend ? `, al lado de ${friend}` : ''}`;
    return who.length > 1 ? `Entran en la guerra ${some(who)} ${how}.` : `${who[0]} entra en la guerra ${how}.`;
  };
  return [...ways.values()].map((way) => ({ ...way, who: way.who.sort((x, y) => might[y] - might[x]) }))
    .sort((x, y) => might[y.who[0]] - might[x.who[0]])
    .map((way, i) => ({ week: 0, weight: i ? 1 : 5, text: tell(way) }));
}

// The weeks that changed the war, in order.
function moments(war) {
  const say = (text) => text.replace(/^El (atacante|defensor)/, (_, who) => (
    capital(camp(war, who === 'atacante' ? 'attacker' : 'defender'))));
  const found = joined(war);
  for (const { week, text } of war.log) {
    const weight = week > 0 && text !== war.over?.reason && KINDS.find(([pattern]) => pattern.test(text))?.[1];
    if (weight) found.push({ week, text: say(text), weight });
  }
  const landing = war.sides.attacker.members[0].access.land ? null
    : war.log.find((e) => e.text === `Las tropas de ${name(war, 'attacker')} llegan al teatro.`);
  if (landing) found.push({ week: landing.week, text: `${name(war, 'attacker')} desembarca.`, weight: 4 });
  for (const [kind, units] of TOLLS) {
    const weeks = war.history.slice(1).map((now, i) => ({ week: now.week,
      n: lostBetween(war, war.history[i], now, kind).reduce((sum, n) => sum + n, 0) }));
    const worst = weeks.reduce((most, w) => (w.n > most.n ? w : most), { n: 0 });
    if (!worst.n) continue; // nobody lost: the hardest week is that of the aircraft or the ships
    found.push({ week: worst.week, text: `La semana más dura: ${num(worst.n)} ${units} perdidos entre los dos bandos.`, weight: 3 });
    break;
  }
  return found.sort((x, y) => y.weight - x.weight || x.week - y.week).slice(0, MOMENTS)
    .sort((x, y) => x.week - y.week).map(({ week, text }) => ({ week, text }));
}

/**
 * How a war that is over ended: { headline, why, turning: [{ week, text }],
 * cost: { attacker, defender } } and, if it was with nuclear weapons, a `study`
 * { text, url } on what that would mean, what the `shield` was worth and which countries were `reached`.
 */
export function epilogue(war) {
  return {
    headline: HEADLINES[war.over.result](war),
    why: reason(war),
    turning: moments(war),
    cost: Object.fromEntries(SIDES.map((side) => [side, losses(war, side)])),
    ...(war.over.result === 'nuclear' ? { study: STUDY, shield: shield(war), reached: reached(war) } : {}),
  };
}
