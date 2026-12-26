// A war between two coalitions, one week at a time. Forces are kept in strength
// points (forces.js); losses() turns them back into people and equipment.
// A state is plain data: playWeek() returns a new one and leaves the old alone.
import { R } from './params.js';
import { makeRng, lognormal } from './rng.js';
import { medianSpendPerSoldier } from './forces.js';
import { access } from './geography.js';
import { CALLED, coalitions } from './diplomacy.js';
import { aiOrders, survey } from './ai.js';
import { weeklyOutput, blockaded, sanctionWeight } from './industry.js';
import { SIDES, other, sum, clamp, fighting, makeMember, losses, military } from './roster.js';
import { commitment, present, fight, settled } from './combat.js';
import { harm } from './civilians.js';
import { answerer, nuclearRisk, hangUp, closeWeek, silos } from './escalation.js';
import { convene } from './peace.js';
import { drop } from './bomb.js';
import { fire } from './salvo.js';
import { emptied } from './people.js';

export { losses };

/** Shape of the war state; a game saved with another one cannot go on. */
export const STATE_VERSION = 6;

const P5 = ['USA', 'GBR', 'FRA', 'RUS', 'CHN'];
const POSTURES = ['ofensiva', 'equilibrada', 'defensiva'];

const indexes = new WeakMap();
function indexed(data) {
  if (!indexes.has(data.countries)) {
    indexes.set(data.countries, {
      byId: Object.fromEntries(data.countries.map((c) => [c.id, c])),
      median: medianSpendPerSoldier(data.countries),
    });
  }
  return indexes.get(data.countries);
}

// ---------------------------------------------------------------- setting up

// States on an island they share with a neighbour.
const SHARED_ISLAND = ['GBR', 'IRL', 'DOM', 'HTI', 'IDN', 'PNG', 'TLS', 'BRN'];

// It lives off the sea: no land route out except through the enemy.
function isIsland(country, attackers) {
  if (country.landlocked) return false;
  return SHARED_ISLAND.includes(country.id)
    || country.borders.every((id) => attackers.some((e) => e.id === id));
}

function ship(member, pts, arrives, left) {
  if (pts <= 0) return;
  member.ground.home -= pts;
  const convoy = member.ground.transit.find((t) => t.arrives === arrives);
  if (convoy) convoy.pts += pts;
  else member.ground.transit.push({ arrives, left, pts });
}

// Where each member's forces are on the first day.
function stage(state) {
  for (const side of SIDES) {
    for (const member of fighting(state.sides[side])) {
      const way = member.access;
      if (member.id === state.defender) {
        member.ground.theater = member.ground.home;
        member.ground.home = 0;
      } else if (side === 'attacker') {
        // Across a border the army is already massed; across the sea it sails
        // only when it is ordered to.
        if (way.land) {
          const wave = member.ground.home * (state.front ? R.attackCommit : R.stagingShare);
          member.ground.home -= wave;
          member.ground.theater += wave;
        }
      } else {
        const based = Math.min(member.ground.home, way.basedGround * member.quality * member.edge.ground);
        member.ground.home -= based;
        member.ground.theater += based;
      }
      member.arrived = member.ground.theater > 0;
    }
  }
  present(state, { attacker: { air: 1, sea: 1 }, defender: { air: 1, sea: 1 } });
}

// How each country of a side gets to the war. The thousand wars of a simulation
// have the same few line-ups: it is worked out once for each of them.
const known = new WeakMap();
function roads(side, entries, theater, data) {
  if (!known.has(data.countries)) known.set(data.countries, new Map());
  const memory = known.get(data.countries);
  const key = [side, theater.id, ...entries.map((e) => e.id + (e.role === 'socio' ? '-' : '+'))].join(' ');
  if (!memory.has(key)) {
    const { byId } = indexed(data);
    // What a country has conquered (world.js) is as good as its own to cross and to set out from.
    const held = entries.flatMap((e) => data.lands?.[e.id] ?? []).filter((id) => id !== theater.id);
    const friends = [...entries.map((e) => e.id), ...held];
    const hosts = side === 'attacker' ? [...entries.filter((e) => e.role !== 'socio').map((e) => e.id), ...held] : [];
    const world = { byId, bases: data.bases, points: data.points, sea: data.sea, friends, hosts };
    memory.set(key, entries.map((e) => access(byId[e.id], theater, world)));
  }
  return memory.get(key);
}

const stock = (member) => R.shellStockWeeks * R.shellsPerPoint * member.ground.initial;

/** `conquest`: a war of a campaign (realm.js), where a country that falls can be taken whole. */
export function createWar({ attacker, defender, choices = {}, seed = 1, conquest = false }, data) {
  if (attacker === defender) throw new Error('Elige dos países distintos');
  const { byId, median } = indexed(data);
  if (!byId[attacker] || !byId[defender]) throw new Error('País desconocido');
  const rng = makeRng(seed ^ 0x5eed);

  // Allies with an ambiguous commitment: the player's choice, or chance.
  const decided = { ...choices.ambiguous };
  const byChance = [];
  for (const { id } of coalitions({ attacker, defender, choices }, data.treaties).ambiguous) {
    if (decided[id] !== 'si' && decided[id] !== 'no') {
      decided[id] = rng() < R.ambiguousOdds ? 'si' : 'no';
      byChance.push(id);
    }
  }
  const lineup = coalitions({ attacker, defender, choices: { ambiguous: decided, joined: choices.joined, helping: choices.helping } }, data.treaties);
  const theater = byId[defender];
  // "What if they stay out?": allies the player removes from the war.
  const excluded = new Set((choices.excluded ?? []).filter((id) => id !== attacker && id !== defender));
  const stayOut = [...lineup.attackers, ...lineup.defenders].filter((e) => excluded.has(e.id));
  lineup.attackers = lineup.attackers.filter((e) => !excluded.has(e.id));
  lineup.defenders = lineup.defenders.filter((e) => !excluded.has(e.id));

  const buildSide = (side, entries) => {
    const ways = roads(side, entries, theater, data);
    const members = entries.map((e, i) => makeMember(e, byId[e.id], median, ways[i],
      data.industry ? data.industry[e.id] ?? {} : null, data.tech?.[e.id], data.arsenal?.[e.id]));
    // A common reserve of shells: so many weeks of the whole army at war.
    const shells = data.industry ? sum(members.filter((m) => m.role !== 'socio'), stock) : 0;
    return {
      morale: 100,
      sanctions: false,
      effect: lognormal(rng, R.sigmaRun),
      shells,
      shellsStart: shells,
      supply: 1,
      boycott: [], // third countries that sanction this side
      members,
    };
  };

  // A war already going on starts where it is, with nobody taken by surprise.
  const front = data.context?.ongoing.map((war) => war.front)
    .find((f) => f?.attacker === attacker && f.defender === defender) ?? null;
  const state = {
    version: STATE_VERSION,
    attacker,
    defender,
    seed,
    week: 0,
    nuclear: choices.nuclear !== false,
    conquest,
    frontCap: Math.max(R.frontMin, R.frontPerSqrtKm * Math.sqrt(theater.areaKm2 ?? 0)),
    areaFactor: Math.min(1, Math.sqrt(R.advanceRefArea / Math.max(1, theater.areaKm2 ?? 1))),
    island: isIsland(theater, lineup.attackers),
    ammo: Boolean(data.industry),
    front, // of a war that was already going on: { since, occupied (part of the country), from (points of the land held), apart (the part of it that the map does not draw), fleet (the part of its fleet that the attacker has there) }
    control: front?.occupied ?? 0,
    deepest: front?.occupied ?? 0, // the most territory the attacker has held
    struck: front ? 0 : null, // the week of the first strike
    airShare: 0.5, // attacker's share of what is left in the air after each week
    seaShare: 0.5,
    un: null,
    mediator: null,
    resolution: null, // who the Security Council has condemned
    condemned: [], // who the General Assembly has condemned
    sides: { attacker: buildSide('attacker', lineup.attackers), defender: buildSide('defender', lineup.defenders) },
    log: [],
    history: [],
    asked: {},
    alarm: 0, // the highest level the nuclear alert has reached
    brink: { attacker: 0, defender: 0 }, // weeks in a row at the edge of using nuclear weapons
    hotline: { left: 0, ringing: null }, // weeks of calm to go and the side that is calling
    over: null,
    peace: null, // the talks once it is over (peace.js)
  };

  const log = (text) => state.log.push({ week: 0, text });
  if (front) log(`La guerra sigue desde ${front.since}: {${attacker}} ya ocupa el ${Math.round(100 * front.occupied)} % de {${defender}}.`);
  for (const side of SIDES) {
    for (const member of state.sides[side].members.slice(1)) {
      log(member.via === CALLED ? `{${member.id}} se suma a la coalición.`
        : member.role === 'aliado' ? `{${member.id}} entra en la guerra por «${member.via}».`
        : `{${member.id}} apoya con material («${member.via}»).`);
    }
  }
  for (const id of byChance) log(`{${id}} decidió ${decided[id] === 'si' ? 'intervenir' : 'no intervenir'} (al azar).`);
  for (const { id } of stayOut) log(`{${id}} no entra en esta guerra (lo elegiste tú).`);
  lineup.notes.forEach(log);

  const way = state.sides.attacker.members[0].access;
  if (!way.land && !way.sea && !way.airNear) {
    finish(state, 'sin_alcance', 'sin_alcance', 'El atacante no puede llegar al territorio del defensor.');
  }
  stage(state);
  record(state);
  return state;
}

// ---------------------------------------------------------------- each week

// The week's production joins the forces at home; partners send shells.
function produce(state, side) {
  if (!state.ammo) return; // industry is not modelled
  const s = state.sides[side];
  for (const member of s.members) {
    const out = weeklyOutput(state, side, member);
    if (member.role === 'socio') {
      s.shells += R.aidShellShare * out.shells;
      continue;
    }
    const { quality, edge } = member;
    const ground = R.perTank * out.tanks * quality * edge.ground;
    const air = R.perAircraft * out.aircraft * quality * edge.air;
    const navy = out.navy * quality * edge.navy;
    member.ground.home += ground;
    member.air.pts += air;
    member.navy.pts += navy;
    member.added.ground += ground;
    member.added.air += air;
    member.added.navy += navy;
    member.built.tanks += out.tanks;
    member.built.aircraft += out.aircraft;
    member.built.ships += out.ships;
    s.shells += out.shells;
  }
}

// Soldiers a coalition already has in the theater or on the way.
// Plain loops: this runs every week of every simulated war.
function inTheaterOrComing(team) {
  let total = 0;
  for (const m of team) {
    let moving = 0;
    for (const t of m.ground.transit) moving += t.pts;
    total += m.ground.theater + moving;
  }
  return total;
}

function deploy(state, side, order, teams) {
  const control = side === 'attacker' ? state.seaShare : 1 - state.seaShare;
  const capacity = R.theaterCapacity * state.frontCap;
  let there = inTheaterOrComing(teams[side]); // kept up to date as each member moves
  for (const member of teams[side]) {
    const g = member.ground;
    const mobilised = Math.min(g.reserve, g.reserve0 * R.reservePerWeek);
    g.reserve -= mobilised;
    g.home += mobilised;
    g.called = mobilised;
    g.sent = 0;
    g.before = g.theater;
    if (member.id === state.defender && g.initial > 0 && inTheaterOrComing(teams.attacker) > 0) {
      const recruits = Math.min(R.mobilisationRate * member.pop * R.conscriptValue,
        R.mobilisationCap * g.initial);
      g.home += recruits;
      g.called += recruits;
      member.added.ground += recruits;
      member.recruits += recruits / R.conscriptValue;
    }

    // In a war of years who attacks also replaces the fallen.
    if (state.front && member.id === state.attacker) {
      const recruits = R.longWarRecruits * member.pop;
      const points = recruits * member.quality * member.edge.ground;
      g.home += points;
      g.called += points;
      member.added.ground += points;
      member.recruits += recruits;
    }

    if (g.transit.some((t) => t.arrives <= state.week)) {
      for (const convoy of g.transit.filter((t) => t.arrives <= state.week)) g.theater += convoy.pts;
      g.transit = g.transit.filter((t) => t.arrives > state.week);
    }

    const moving = sum(g.transit, (t) => t.pts);
    const way = member.access;
    const most = member.expeditionary ? R.expeditionGround : commitment(side, member);
    const deployable = (g.home + g.theater + moving) * most;
    const wanted = order.land * deployable - g.theater - moving;
    if (wanted < 0) {
      // Moving within your own country needs no ships.
      const free = way.land || member.id === state.defender;
      const back = Math.min(-wanted, g.theater, free ? Infinity : member.lift);
      g.theater -= back;
      g.home += back;
      there -= back;
    } else if (member.id === state.defender) {
      const extra = Math.min(wanted, g.home);
      g.home -= extra;
      g.theater += extra;
      g.sent = extra;
      there += extra;
    } else if (way.land || way.sea) {
      const open = R.seaLiftFloor + (1 - R.seaLiftFloor) * control;
      const transport = way.land ? g.initial * R.landShipPerWeek : member.lift * open;
      const load = Math.min(wanted, g.home, transport, Math.max(0, capacity - there));
      ship(member, load, state.week + Math.max(1, way.weeks), state.week);
      g.sent = Math.max(0, load);
      there += load;
    }

    if (!member.arrived && g.theater > 0) {
      member.arrived = true;
      state.log.push({ week: state.week, text: `Las tropas de {${member.id}} llegan al teatro.` });
    }
  }
}

// Moves the front. `edge` is the advantage of the attacker there, from -1 to 1;
// null when one of the two is not there.
function advance(state, orders, { groundRate, mass }) {
  const before = state.control;
  let edge = null;
  const step = R.advanceRate * state.areaFactor;
  const pace = (side) => ({ ofensiva: R.offenseAdvance, equilibrada: 1,
    defensiva: R.defenseAdvance }[orders[side].posture]);
  if (mass.attacker > 0) {
    // Nobody in the way: much faster than against a front, but not at once.
    if (mass.defender <= 0) state.control = Math.min(1, state.control + step * R.unopposedPace * pace('attacker'));
    else {
      // Square-law fighting strength; without a clear edge the front holds.
      const a = Math.sqrt(groundRate.attacker) * mass.attacker;
      const d = Math.sqrt(groundRate.defender) * mass.defender;
      edge = (a - d) / (a + d || 1);
      const band = R.stalemateBand;
      const balance = Math.sign(edge) * Math.max(0, Math.abs(edge) - band) / (1 - band);
      // Trenches hold unless the advantage is overwhelming.
      const through = state.front ? R.dugInAdvance + (1 - R.dugInAdvance) * balance ** 2 : 1;
      state.control = clamp(state.control + step * pace(balance > 0 ? 'attacker' : 'defender') * balance * through, 0, 1);
    }
  } else if (mass.defender > 0) {
    state.control = Math.max(0, state.control - step);
  }
  for (const mark of [0.25, 0.5]) {
    if (before < mark && state.control >= mark) {
      state.log.push({ week: state.week, text: `El atacante ocupa el ${mark * 100} % del territorio.` });
    }
  }
  return { gained: state.control - before, edge };
}

const outputOf = (m) => m.output;
const gdpOf = (m) => m.gdp;
function economy(state, side) {
  // What each side can bear goes by what it buys at home; sanctions, by its trade in dollars.
  const [own, enemy] = [sum(state.sides[side].members, outputOf), sum(state.sides[other(side)].members, outputOf)];
  if (!own || !enemy) return 1;
  // The rival coalition, if it sanctions, and any third country that does.
  const against = sanctionWeight(state, side);
  const sanctions = against ? 1 + R.sanctionsWeight * (against / (against + sum(state.sides[side].members, gdpOf))) : 1;
  return clamp((enemy / own) ** 0.2, 0.6, 1.8) * sanctions;
}

// One number for soldiers, aircraft and ships, so a lost domain weighs what it is.
const value = (ground, air, navy) => ground + R.airValue * air + R.navyValue * navy;
const initialValue = (m) => value(m.ground.initial, m.air.initial, m.navy.initial);
const lostValue = (m) => value(m.lost.ground, m.lost.air, m.lost.navy);
const lostSoFar = (team) => team.map(lostValue);

// Moves the morale of both sides and returns what each cause has added or taken.
function morale(state, orders, before, gained, teams, bomb) {
  const causes = {};
  // Who has been at war for years is used to it, until somebody else comes in.
  const worn = settled(state) ? R.longWarMorale : 1;
  for (const side of SIDES) {
    const s = state.sides[side];
    // The part of the forces of `members` (the first ones of the team) lost this week.
    const part = (members) => sum(members, (m, i) => lostValue(m) - before[side][i])
      / (sum(members, initialValue) || 1);
    const mine = side === 'attacker' ? gained : -gained; // territory won this week
    const enemyAir = side === 'attacker' ? 1 - state.airShare : state.airShare;
    const bombing = R.bombingEffect * state.sides[other(side)].members[0].edge.bombing * Math.max(0, enemyAir - R.bombingThreshold);
    const stalled = side === 'attacker' && orders.attacker.land > 0 && state.week > R.stalledAfter
      && state.control < 0.02;
    const why = {
      // Half for the coalition, half for the country the war is about.
      losses: -R.moraleLosses * worn * (part(teams[side]) + part(teams[side].slice(0, 1))) / 2
        * (side === 'defender' ? R.homeResolve : 1),
      territory: R.moraleTerritory * (mine < 0 ? mine : 0.3 * mine),
      weariness: -worn * (side === 'attacker' ? R.wearinessAttacker : R.wearinessDefender) * economy(state, side),
      bombing: -Math.min(bombing, Math.max(0, s.morale - R.bombingFloor)),
      blockade: side === 'defender' && blockaded(state) ? -R.blockadeEffect : 0,
      stalled: stalled ? -R.stalledPenalty : 0,
      ...(bomb && bomb.by !== side && { bomb: -R.bombMorale * bomb.power }),
    };
    const change = why.losses + why.territory + why.weariness + why.bombing + why.blockade + why.stalled + (why.bomb ?? 0);
    s.morale = clamp(s.morale + change, 0, 100);
    causes[side] = why;
  }
  return causes;
}

/** The chance, each week, that `side` uses nuclear weapons as the war stands now. */
export const nuclearAlert = nuclearRisk;

function finish(state, result, cause, reason, more = {}) {
  state.over = { result, cause, reason, ...more };
  state.log.push({ week: state.week, text: reason });
}

// Total strength left, wherever it is.
const remaining = (team) => sum(team, (m) => m.ground.home + m.ground.theater + m.ground.reserve
  + sum(m.ground.transit, (t) => t.pts) + m.air.pts + m.navy.pts);

// Who rules the sky and the sea, or null.
function ahead({ airShare, seaShare, attacker, defender }) {
  if (Math.min(airShare, seaShare) >= R.imposedShare) return attacker;
  return Math.max(airShare, seaShare) <= 1 - R.imposedShare ? defender : null;
}

// Without setting foot in the country, who attacks may dictate the peace if it rules both.
const imposes = (state, rng) => ahead(state) === state.attacker && rng() < R.imposedOdds;
const impose = (state) => finish(state, 'agresor', 'paz_impuesta',
  `{${state.defender}}, superado en el aire y en el mar, acepta la paz que le impone {${state.attacker}}.`);

// What becomes of the missiles that go to the country that has a shield (arsenal.js); null if nobody has one.
function shielded(state, by, answer) {
  const side = SIDES.find((s) => state.sides[s].members[0].shield > 0);
  if (!side) return null;
  const { id, shield } = state.sides[side].members[0];
  return { id, stops: shield, hit: state[side] !== by || answer !== null, holds: shield >= R.shieldHolds };
}

// `from`: 'land', 'sea' or 'air', if the player ordered it.
function attackNuclear(state, side, from) {
  const by = state[side];
  const answer = answerer(state, side);
  const shield = shielded(state, by, answer);
  // In a campaign, who launches against somebody that cannot answer goes on.
  const spared = Boolean(from) && !answer;
  const stops = shield && `el escudo de {${shield.id}} ${shield.holds ? '' : 'solo '}detiene el ${Math.round(100 * shield.stops)} % de los misiles`;
  const end = spared ? 'nadie puede responder y el mundo entero lo rechaza' : !shield?.hit ? shield?.holds ? 'el mundo entero lo rechaza' : 'pierden todos' : shield.holds ? stops : `${stops} y pierden todos`;
  finish(state, 'nuclear', 'nuclear', `{${by}} lanza el primer ataque nuclear${answer ? ` y {${answer}} responde` : ''}: ${end}.`,
    { launch: { by, answer, ...(from && { from }) }, ...(shield && { shield }), ...(spared && { spared }) });
}

function judge(state, rng, teams, orders) {
  const a = state.sides.attacker;
  const d = state.sides.defender;
  for (const side of SIDES) {
    if (orders[side].nuke && silos(state, side)[orders[side].nuke] === true) return attackNuclear(state, side, orders[side].nuke);
  }
  for (const side of SIDES) {
    if (rng() < nuclearRisk(state, side)) return attackNuclear(state, side);
  }
  if (emptied(d.members[0])) return finish(state, 'agresor', 'defensor_sin_gente', `{${state.defender}} pierde a tanta gente que no puede seguir: gana el atacante.`);
  if (emptied(a.members[0])) return finish(state, 'defensor', 'atacante_sin_gente', `{${state.attacker}} pierde a tanta gente que no puede seguir: gana el defensor.`);
  if (a.morale <= 0 && d.morale <= 0) return finish(state, 'estancada', 'ambos_derrumbe', 'Los dos bandos se derrumban a la vez.');
  if (d.morale <= 0) return finish(state, 'agresor', 'defensor_rendido', 'El defensor se derrumba: gana el atacante.');
  if (a.morale <= 0) return finish(state, 'defensor', 'ofensiva_rota', 'La ofensiva se derrumba: gana el defensor.');
  if (state.control >= R.objective) {
    return finish(state, 'agresor', 'territorio', `El atacante ocupa el ${Math.round(state.control * 100)} % del territorio.`);
  }
  if (remaining(teams.attacker) < 1) return finish(state, 'defensor', 'atacante_sin_fuerzas', 'El atacante se queda sin fuerzas.');
  if (remaining(teams.defender) < 1 && state.control > 0) return finish(state, 'agresor', 'defensor_sin_fuerzas', 'El defensor se queda sin fuerzas.');
  const invading = teams.attacker.some((m) => m.ground.theater > 0 || m.ground.transit.length > 0);
  if (!invading && state.week >= R.airCeasefireAfter && rng() < R.airCeasefireOdds) {
    if (a.morale < R.losingMorale && a.morale + R.losingGap <= d.morale) {
      return finish(state, 'defensor', 'renuncia', `{${state.attacker}} no puede invadir y renuncia: gana el defensor.`);
    }
    if (imposes(state, rng)) return impose(state);
    const best = ahead(state);
    return finish(state, 'alto_el_fuego', 'sin_invasion', 'Sin invasión, los dos bandos acuerdan un alto el fuego'
      + (best ? `; el de {${best}} llevaba la ventaja en el aire y el mar.` : '.'));
  }
  if (a.morale < 35 && d.morale < 35 && rng() < 0.1) {
    if (!invading && imposes(state, rng)) return impose(state);
    return finish(state, 'alto_el_fuego', 'agotamiento', 'Los dos bandos, agotados, acuerdan un alto el fuego.');
  }
  if (state.week >= R.maxWeeks) return finish(state, 'estancada', 'dos_anos', `Dos años${state.front ? ' más' : ''} de guerra sin desenlace.`);
  return null;
}

// `week` holds what the report explains: { why, edge }. The thousand-war runs do not need it.
function record(state, week = {}) {
  if (state.lite) return;
  const lost = (side) => losses(state, side).soldiers;
  const entry = {
    ...week,
    week: state.week,
    control: state.control,
    airShare: state.airShare,
    seaShare: state.seaShare,
    moraleAttacker: state.sides.attacker.morale,
    moraleDefender: state.sides.defender.morale,
    lostAttacker: lost('attacker'),
    lostDefender: lost('defender'),
    members: {}, // what each country has lost so far
  };
  for (const side of SIDES) {
    for (const m of fighting(state.sides[side])) entry.members[m.id] = { ...m.toll };
  }
  state.history.push(entry);
}

function cleanOrder(state, side, wanted, seen) {
  const order = { ...aiOrders(state, side, seen), ...wanted };
  for (const key of ['land', 'air', 'sea']) order[key] = clamp(Number(order[key]) || 0, 0, 1);
  if (!POSTURES.includes(order.posture)) order.posture = 'equilibrada';
  if (!wanted) order.salvo = 'auto';
  return order;
}

function imposeSanctions(state, side) {
  state.sides[side].sanctions = true;
  state.log.push({ week: state.week,
    text: `El bando de {${state[side]}} impone sanciones a {${state[other(side)]}}.` });
}

// Soldiers fallen on land on both sides so far.
const fallen = (state) => sum(SIDES, (side) => sum(state.sides[side].members, (m) => m.toll.soldiers));

// What the first strike cost to who received it: nobody had lost anything before.
const WHOLE = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });

function firstStrike(state, bomb) {
  const lost = losses(state, 'defender');
  const parts = [[military(lost), 'militar', 'militares'], [lost.aircraft, 'avión', 'aviones'], [lost.ships, 'buque', 'buques']]
    .map(([n, one, many]) => [Math.round(n), one, many]).filter(([n]) => n > 0)
    .map(([n, one, many]) => `${WHOLE.format(n)} ${n === 1 ? one : many}`);
  const cost = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0];
  return `{${state.attacker}} da el primer golpe${bomb ? ', bomba sin radiación incluida' : ''}${cost ? `: el bando de {${state.defender}} pierde ${cost}` : ''}.`;
}

/** Play one week on `state` itself (the Monte Carlo runs use this to avoid copies). */
export function stepWeek(state, wanted = {}) {
  if (state.over) return state;
  const seen = survey(state);
  const orders = { attacker: cleanOrder(state, 'attacker', wanted.attacker, seen),
    defender: cleanOrder(state, 'defender', wanted.defender, seen) };
  hangUp(state);
  state.week += 1;
  const rng = makeRng(state.seed ^ Math.imul(state.week, 0x9e3779b1));

  if (state.week === 1) {
    const veto = SIDES.flatMap((s) => fighting(state.sides[s])).find((m) => P5.includes(m.id));
    state.un = veto ? 'veto' : 'llamado';
    state.log.push({ week: 1, text: veto
      ? `La ONU no actúa: {${veto.id}} tiene veto en el Consejo de Seguridad.`
      : 'El Consejo de Seguridad de la ONU exige un alto el fuego.' });
  }
  for (const side of SIDES) {
    if (orders[side].sanctions && !state.sides[side].sanctions) imposeSanctions(state, side);
  }
  for (const side of SIDES) produce(state, side);
  const teams = { attacker: fighting(state.sides.attacker), defender: fighting(state.sides.defender) };
  for (const side of SIDES) deploy(state, side, orders[side], teams);
  present(state, orders);
  // Before the battles of the week, which are fought with what is left.
  const bomb = SIDES.reduce((dropped, side) => (orders[side].bomb === true ? drop(state, side) : null) ?? dropped, null);
  const lostBefore = { attacker: lostSoFar(teams.attacker), defender: lostSoFar(teams.defender) };
  const fallenBefore = fallen(state);
  const airBefore = state.airShare;
  const salvos = SIDES.flatMap((side) => fire(state, side, orders[side].salvo));
  const combat = fight(state, orders, rng, teams);
  harm(state, fallen(state) - fallenBefore);
  if (state.struck === state.week) state.log.push({ week: state.week, text: firstStrike(state, bomb) });
  for (const [limit, name, sideName] of [[0.75, 'El atacante', 'up'], [0.25, 'El defensor', 'down']]) {
    const crossed = sideName === 'up' ? airBefore < limit && state.airShare >= limit
      : airBefore > limit && state.airShare <= limit;
    if (crossed) state.log.push({ week: state.week, text: `${name} domina el aire.` });
  }
  const { gained, edge } = advance(state, orders, combat);
  state.deepest = Math.max(state.deepest, state.control);
  if (blockaded(state) && !state.log.some((e) => e.text.includes('bloquea'))) {
    state.log.push({ week: state.week, text: `{${state.attacker}} bloquea a {${state.defender}} por mar.` });
  }
  const why = morale(state, orders, lostBefore, gained, teams, bomb);
  judge(state, rng, teams, orders);
  const machine = { attacker: !wanted.attacker, defender: !wanted.defender };
  closeWeek(state, machine);
  if (state.over) convene(state, machine);
  record(state, { why, edge, ...(bomb && { bomb }), ...(salvos.length && { salvos }) });
  return state;
}

export function cloneState(state) {
  const side = (s) => ({ ...s, members: s.members.map((m) => ({
    ...m,
    ground: { ...m.ground, transit: m.ground.transit.map((t) => ({ ...t })) },
    air: { ...m.air },
    navy: { ...m.navy },
    lost: { ...m.lost },
    built: { ...m.built },
    added: { ...m.added },
    toll: { ...m.toll },
    missiles: { ...m.missiles },
  })) });
  return {
    ...state,
    sides: { attacker: side(state.sides.attacker), defender: side(state.sides.defender) },
    log: state.log.slice(),
    history: state.history.slice(),
    asked: { ...state.asked },
  };
}

/** A new state one week later; `state` is not changed. */
export function playWeek(state, orders = {}) {
  return stepWeek(cloneState(state), orders);
}

// ---------------------------------------------------------------- diplomacy

const losing = (state, side) => {
  const behind = state.sides[side].morale + 20 < state.sides[other(side)].morale;
  if (side === 'attacker') return behind || (state.week > 4 && state.control < 0.05);
  return behind || state.control > 0.3;
};

/** Ask the other side to stop. Once a week per side. */
export function proposeCeasefire(state, side) {
  const enemy = other(side);
  let probability = R.ceasefireBase + 0.5 * (1 - state.sides[enemy].morale / 100)
    + 0.15 * (Math.min(state.week, 52) / 52) + (state.un === 'llamado' ? 0.1 : 0)
    + (state.mediator ? R.mediationBonus : 0) + (state.resolution ? R.resolutionCeasefire : 0)
    + (state.hotline.left ? R.hotlineCeasefire : 0);
  if (losing(state, enemy)) probability += 0.25;
  else if (losing(state, side)) probability -= 0.2;
  probability = clamp(probability, 0.02, 0.9);
  const key = `alto-${side}`;
  if (state.over || state.asked[key] === state.week) return { state, probability, accepted: false };

  const next = cloneState(state);
  next.asked[key] = next.week;
  const rng = makeRng(next.seed ^ Math.imul(next.week + 1, side === 'attacker' ? 0x1b873593 : 0x2545f491));
  const accepted = rng() < probability;
  if (accepted) {
    finish(next, 'alto_el_fuego', 'negociado', `{${next[enemy]}} acepta el alto el fuego.`);
    convene(next, { [side]: false, [enemy]: true });
  } else next.log.push({ week: next.week, text: `{${next[enemy]}} rechaza el alto el fuego.` });
  return { state: next, probability, accepted };
}

/** Ask a partner (material support only) to send forces. Once per partner. */
export function askPartner(state, side, id) {
  const partner = state.sides[side].members.find((m) => m.id === id && m.role === 'socio');
  if (!partner || state.over) return { state, probability: 0, accepted: false };
  const enemy = other(side);
  let probability = R.partnerBase
    + (partner.access.land && partner.access.weeks === 0 ? 0.15 : 0)
    + (losing(state, enemy) ? 0.15 : 0)
    - (losing(state, side) ? 0.05 : 0)
    - (state.sides[enemy].members[0].nukes > 0 ? 0.1 : 0)
    + (state.sides[side].morale < 40 ? 0.05 : 0);
  probability = clamp(probability, 0.02, 0.8);
  if (state.asked[id] !== undefined) return { state, probability, accepted: false };

  const next = cloneState(state);
  next.asked[id] = next.week;
  let mix = 0;
  for (const letter of id) mix = Math.imul(mix ^ letter.charCodeAt(0), 0x01000193);
  const accepted = makeRng(next.seed ^ mix ^ next.week)() < probability;
  if (accepted) {
    const member = next.sides[side].members.find((m) => m.id === id);
    enlist(next, side, member);
    next.log.push({ week: next.week, text: `{${id}} acepta entrar en la guerra.` });
  } else {
    next.log.push({ week: next.week, text: `{${id}} no entra en la guerra.` });
  }
  return { state: next, probability, accepted };
}

// From now on it fights, with the shells it had in store.
function enlist(state, side, member) {
  member.role = 'aliado';
  member.joinWeek = state.week;
  if (!state.ammo) return;
  state.sides[side].shells += stock(member);
  state.sides[side].shellsStart += stock(member);
}

/** A country outside the war joins `side` sending material or, if it `fights`, its forces (see statecraft.js). */
export function join(state, side, id, data, { via = 'ayuda pedida', fights = false } = {}) {
  const { byId, median } = indexed(data);
  const friends = state.sides[side].members.map((m) => m.id);
  const hosts = side === 'attacker' ? fighting(state.sides[side]).map((m) => m.id) : [];
  const way = access(byId[id], byId[state.defender],
    { byId, bases: data.bases, points: data.points, sea: data.sea, friends, hosts });
  const member = makeMember({ id, role: 'socio', via }, byId[id], median, way,
    data.industry ? data.industry[id] ?? {} : null, data.tech?.[id]);
  member.joinWeek = state.week;
  state.sides[side].members.push(member);
  if (fights) enlist(state, side, member);
}
