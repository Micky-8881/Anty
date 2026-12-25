// A war between two coalitions, one week at a time. Forces are kept in strength
// points (forces.js); losses() turns them back into people and equipment.
// A state is plain data: playWeek() returns a new one and leaves the old alone.
import { PARAMS } from './params.js';
import { makeRng, lognormal } from './rng.js';
import { squareLaw } from './lanchester.js';
import { forcePool, medianSpendPerSoldier } from './forces.js';
import { access } from './geography.js';
import { coalitions } from './diplomacy.js';
import { aiOrders } from './ai.js';
import { depth, productionRate, weeklyOutput, blockaded, sanctionWeight } from './industry.js';

/** Shape of the war state; a game saved with another one cannot go on. */
export const STATE_VERSION = 2;

const v = (name) => PARAMS[name].value;
const SIDES = ['attacker', 'defender'];
const P5 = ['USA', 'GBR', 'FRA', 'RUS', 'CHN'];
const POSTURES = ['ofensiva', 'equilibrada', 'defensiva'];
const other = (side) => (side === 'attacker' ? 'defender' : 'attacker');
const sum = (list, f) => list.reduce((total, item) => total + f(item), 0);
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const fighting = (side) => side.members.filter((m) => m.role !== 'socio');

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

function makeMember(entry, country, median, way, row) {
  const pool = forcePool(country, median);
  const c = country;
  return {
    id: entry.id,
    role: entry.role,
    via: entry.via,
    access: way,
    pop: c.pop ?? 0,
    ashoreSince: null,
    // Far from home: it keeps part of its forces elsewhere.
    expeditionary: !way.land && !way.airHome,
    quality: pool.quality,
    milex: c.milex ?? 0,
    gdp: c.gdp ?? 0,
    nukes: c.nukes ?? 0,
    lift: pool.lift,
    joinWeek: 0,
    arrived: false,
    ground: { home: pool.ground, theater: 0, transit: [], reserve: pool.reserve, reserve0: pool.reserve,
      initial: pool.ground + pool.reserve },
    air: { pts: pool.air, initial: pool.air },
    navy: { pts: pool.navy, initial: pool.navy },
    airNow: 0,
    seaNow: 0,
    lost: { ground: 0, air: 0, navy: 0 }, // points
    toll: { soldiers: 0, tanks: 0, aircraft: 0, ships: 0 }, // the same losses as people and equipment
    // Industry: its pace, what it has built (units) and added (points).
    depth: depth(country, row) ?? 0,
    rates: productionRate(country, row, pool.ground + pool.reserve),
    built: { tanks: 0, aircraft: 0, ships: 0 },
    added: { ground: 0, air: 0, navy: 0 },
    recruits: 0,
    counts: {
      soldiers: v('perActive') * (c.active ?? 0) + v('perReserve') * (c.reserve ?? 0)
        + v('perParamilitary') * (c.paramilitary ?? 0),
      tanks: c.tanks ?? 0,
      aircraft: c.aircraft ?? 0,
      ships: ['carriers', 'amphib', 'cruisers', 'destroyers', 'frigates', 'corvettes', 'subsNuclear',
        'subsConv'].reduce((total, key) => total + (c[key] ?? 0), 0),
      carriers: c.carriers ?? 0,
    },
  };
}

function ship(member, pts, arrives, left) {
  if (pts <= 0) return;
  member.ground.home -= pts;
  const convoy = member.ground.transit.find((t) => t.arrives === arrives);
  if (convoy) convoy.pts += pts;
  else member.ground.transit.push({ arrives, left, pts });
}

const groundAlive = (m) => m.ground.home + m.ground.theater + m.ground.reserve
  + sum(m.ground.transit, (t) => t.pts);

// Books the loss of `pts` out of the `alive` points of a domain: the same
// share of the people and equipment still there is gone. Call before the
// points are taken away.
function bury(member, kind, pts, alive) {
  if (!(pts > 0) || !(alive > 0)) return;
  const share = Math.min(1, pts / alive);
  const { toll, counts, built } = member;
  if (kind === 'ground') {
    toll.soldiers += share * Math.max(0, counts.soldiers + member.recruits - toll.soldiers);
    toll.tanks += share * Math.max(0, counts.tanks + built.tanks - toll.tanks);
  } else if (kind === 'air') {
    toll.aircraft += share * Math.max(0, counts.aircraft + built.aircraft - toll.aircraft);
  } else {
    toll.ships += share * Math.max(0, counts.ships + built.ships - toll.ships);
  }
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
          const wave = member.ground.home * v('stagingShare');
          member.ground.home -= wave;
          member.ground.theater += wave;
        }
      } else {
        const based = Math.min(member.ground.home, way.basedGround * member.quality);
        member.ground.home -= based;
        member.ground.theater += based;
      }
      member.arrived = member.ground.theater > 0;
    }
  }
  present(state, { attacker: { air: 1, sea: 1 }, defender: { air: 1, sea: 1 } });
}

export function createWar({ attacker, defender, choices = {}, seed = 1 }, data) {
  if (attacker === defender) throw new Error('Elige dos países distintos');
  const { byId, median } = indexed(data);
  if (!byId[attacker] || !byId[defender]) throw new Error('País desconocido');
  const rng = makeRng(seed ^ 0x5eed);

  // Allies with an ambiguous commitment: the player's choice, or chance.
  const decided = { ...choices.ambiguous };
  const byChance = [];
  for (const { id } of coalitions({ attacker, defender, choices }, data.treaties).ambiguous) {
    if (decided[id] !== 'si' && decided[id] !== 'no') {
      decided[id] = rng() < v('ambiguousOdds') ? 'si' : 'no';
      byChance.push(id);
    }
  }
  const lineup = coalitions({ attacker, defender, choices: { ambiguous: decided } }, data.treaties);
  const theater = byId[defender];
  // "What if they stay out?": allies the player removes from the war.
  const excluded = new Set((choices.excluded ?? []).filter((id) => id !== attacker && id !== defender));
  const stayOut = [...lineup.attackers, ...lineup.defenders].filter((e) => excluded.has(e.id));
  lineup.attackers = lineup.attackers.filter((e) => !excluded.has(e.id));
  lineup.defenders = lineup.defenders.filter((e) => !excluded.has(e.id));

  const buildSide = (entries) => {
    const friends = entries.map((e) => e.id);
    const world = { byId, bases: data.bases, points: data.points, sea: data.sea, friends };
    const members = entries.map((e) => makeMember(e, byId[e.id], median, access(byId[e.id], theater, world),
      data.industry ? data.industry[e.id] ?? {} : null));
    // A common reserve of shells: so many weeks of the whole army at war.
    const shells = data.industry ? v('shellStockWeeks') * v('shellsPerPoint')
      * sum(members.filter((m) => m.role !== 'socio'), (m) => m.ground.initial) : 0;
    return {
      morale: 100,
      sanctions: false,
      effect: lognormal(rng, v('sigmaRun')),
      shells,
      shellsStart: shells,
      supply: 1,
      boycott: [], // third countries that sanction this side
      members,
    };
  };

  const state = {
    version: STATE_VERSION,
    attacker,
    defender,
    seed,
    week: 0,
    nuclear: choices.nuclear !== false,
    frontCap: Math.max(v('frontMin'), v('frontPerSqrtKm') * Math.sqrt(theater.areaKm2 ?? 0)),
    areaFactor: Math.min(1, Math.sqrt(v('advanceRefArea') / Math.max(1, theater.areaKm2 ?? 1))),
    island: isIsland(theater, lineup.attackers),
    ammo: Boolean(data.industry),
    control: 0,
    airShare: 0.5, // attacker's share of what is left in the air after each week
    seaShare: 0.5,
    un: null,
    mediator: null,
    resolution: null, // who the Security Council has condemned
    condemned: [], // who the General Assembly has condemned
    sides: { attacker: buildSide(lineup.attackers), defender: buildSide(lineup.defenders) },
    log: [],
    history: [],
    asked: {},
    over: null,
  };

  const log = (text) => state.log.push({ week: 0, text });
  for (const side of SIDES) {
    for (const member of state.sides[side].members.slice(1)) {
      log(member.role === 'aliado' ? `{${member.id}} entra en la guerra por «${member.via}».`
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
      s.shells += v('aidShellShare') * out.shells;
      continue;
    }
    const added = {
      ground: v('perTank') * out.tanks * member.quality,
      air: v('perAircraft') * out.aircraft * member.quality,
      navy: out.navy * member.quality,
    };
    member.ground.home += added.ground;
    member.air.pts += added.air;
    member.navy.pts += added.navy;
    for (const kind of ['ground', 'air', 'navy']) member.added[kind] += added[kind];
    for (const kind of ['tanks', 'aircraft', 'ships']) member.built[kind] += out[kind];
    s.shells += out.shells;
  }
}

function airShareOf(state, side, member) {
  const way = member.access;
  if (member.id === state.defender || way.airHome) return 1;
  // Bases abroad within range fill up week by week.
  const forward = way.airNear
    ? Math.min(v('hostBaseShare'), v('airForwardShare') + v('airRamp') * (state.week - member.joinWeek))
    : 0;
  if (state.week < member.joinWeek + way.weeks) return forward;
  if (way.land || (side === 'defender' && way.sea)) return v('hostBaseShare');
  const carriers = way.sea && member.air.initial
    ? Math.min(v('carrierAirCap'),
      (member.counts.carriers * v('carrierWing') * member.quality) / member.air.initial)
    : 0;
  return Math.max(forward, carriers);
}

function seaShareOf(state, member) {
  const way = member.access;
  if (member.id === state.defender) return 1;
  if (!way.sea) return 0;
  const most = member.expeditionary ? v('expeditionNavy') : 1;
  if (state.week >= member.joinWeek + way.weeks) return most;
  return way.basedTroops > 0 ? v('basedNavyShare') : 0;
}

// An attacker cannot empty its other borders, and a distant country keeps more.
const commitment = (side, member) => (side === 'attacker' ? v('attackCommit') : 1);

// Aircraft and ships each side has in the theater this week.
function present(state, orders) {
  for (const side of SIDES) {
    for (const member of state.sides[side].members) {
      const active = member.role !== 'socio';
      const most = commitment(side, member);
      member.airNow = active
        ? member.air.pts * Math.min(most, airShareOf(state, side, member)) * orders[side].air : 0;
      member.seaNow = active
        ? member.navy.pts * Math.min(most, seaShareOf(state, member)) * orders[side].sea : 0;
    }
  }
}

// Soldiers a coalition already has in the theater or on the way.
// Plain loops: this runs for every member every week of every simulated war.
function inTheaterOrComing(side) {
  let total = 0;
  for (const m of side.members) {
    if (m.role === 'socio') continue;
    let moving = 0;
    for (const t of m.ground.transit) moving += t.pts;
    total += m.ground.theater + moving;
  }
  return total;
}

function deploy(state, side, order) {
  const control = side === 'attacker' ? state.seaShare : 1 - state.seaShare;
  for (const member of fighting(state.sides[side])) {
    const g = member.ground;
    const mobilised = Math.min(g.reserve, g.reserve0 * v('reservePerWeek'));
    g.reserve -= mobilised;
    g.home += mobilised;
    if (member.id === state.defender && g.initial > 0 && inTheaterOrComing(state.sides.attacker) > 0) {
      const recruits = Math.min(v('mobilisationRate') * member.pop * v('conscriptValue'),
        v('mobilisationCap') * g.initial);
      g.home += recruits;
      member.added.ground += recruits;
      member.recruits += recruits / v('conscriptValue');
    }

    if (g.transit.some((t) => t.arrives <= state.week)) {
      for (const convoy of g.transit.filter((t) => t.arrives <= state.week)) g.theater += convoy.pts;
      g.transit = g.transit.filter((t) => t.arrives > state.week);
    }

    const moving = sum(g.transit, (t) => t.pts);
    const way = member.access;
    const most = member.expeditionary ? v('expeditionGround') : commitment(side, member);
    const deployable = (g.home + g.theater + moving) * most;
    const wanted = order.land * deployable - g.theater - moving;
    if (wanted < 0) {
      // Moving within your own country needs no ships.
      const free = way.land || member.id === state.defender;
      const back = Math.min(-wanted, g.theater, free ? Infinity : member.lift);
      g.theater -= back;
      g.home += back;
    } else if (member.id === state.defender) {
      const extra = Math.min(wanted, g.home);
      g.home -= extra;
      g.theater += extra;
    } else if (way.land || way.sea) {
      const open = v('seaLiftFloor') + (1 - v('seaLiftFloor')) * control;
      const transport = way.land ? g.initial * v('landShipPerWeek') : member.lift * open;
      let load = Math.min(wanted, g.home, transport);
      // The room left in the theater is only worth counting if something is about to leave.
      if (load > 0) {
        const room = v('theaterCapacity') * state.frontCap - inTheaterOrComing(state.sides[side]);
        load = Math.min(load, Math.max(0, room));
      }
      ship(member, load, state.week + Math.max(1, way.weeks), state.week);
    }

    if (!member.arrived && g.theater > 0) {
      member.arrived = true;
      state.log.push({ week: state.week, text: `Las tropas de {${member.id}} llegan al teatro.` });
    }
  }
}

function posture(order, enemyOrder) {
  const own = { ofensiva: v('offenseOwn'), equilibrada: 1, defensiva: v('defenseOwn') }[order.posture];
  const exposed = { ofensiva: v('offenseExposed'), equilibrada: 1, defensiva: v('defenseExposed') };
  return own * exposed[enemyOrder.posture];
}

// Material from partners, measured by what they spend compared with the principal.
function aid(side) {
  const given = sum(side.members.filter((m) => m.role === 'socio'), (m) => m.milex);
  if (!given) return 1;
  const own = side.members[0].milex;
  return 1 + (own ? Math.min(v('aidMax'), (v('aidScale') * given) / own) : v('aidMax'));
}

// Spread the losses of a coalition over its members, in proportion to `key`.
function suffer(members, total, loss, take) {
  if (total <= 0 || loss <= 0) return;
  for (const member of members) take(member, loss / total);
}

function fire(state, rates, amounts) {
  const [a, b] = amounts;
  const after = squareLaw(a, b, rates.attacker, rates.defender, 1);
  return { left: { attacker: after.a, defender: after.b }, lost: { attacker: a - after.a, defender: b - after.b } };
}

function fight(state, orders, rng) {
  const rate = {};
  for (const side of SIDES) {
    rate[side] = state.sides[side].effect * lognormal(rng, v('sigmaWeek')) * aid(state.sides[side])
      * posture(orders[side], orders[other(side)]);
  }
  const share = (left) => {
    const total = left.attacker + left.defender;
    return total > 0 ? left.attacker / total : 0.5;
  };

  // Air, then sea, then land.
  const domain = (kind, now, rates) => {
    const totals = SIDES.map((side) => sum(state.sides[side].members, (m) => m[now]));
    const result = fire(state, rates, totals);
    SIDES.forEach((side, i) => {
      suffer(state.sides[side].members, totals[i], result.lost[side], (m, part) => {
        const lost = Math.min(m[kind].pts, m[now] * part);
        bury(m, kind, lost, m[kind].pts);
        m[kind].pts -= lost;
        m.lost[kind] += lost;
        m[now] -= lost;
      });
    });
    return result.left;
  };
  state.airShare = share(domain('air', 'airNow', {
    attacker: v('airRate') * rate.attacker,
    defender: v('airRate') * rate.defender * v('airDefenseBonus'),
  }));
  const overSea = (s) => 0.75 + 0.5 * s;
  state.seaShare = share(domain('navy', 'seaNow', {
    attacker: v('seaRate') * rate.attacker * overSea(state.airShare),
    defender: v('seaRate') * rate.defender * overSea(1 - state.airShare),
  }));

  const inTheater = {};
  const engaged = {};
  for (const side of SIDES) inTheater[side] = sum(fighting(state.sides[side]), (m) => m.ground.theater);
  for (const side of SIDES) {
    const reach = inTheater[other(side)] > 0 ? v('engageRatio') * inTheater[other(side)] : Infinity;
    engaged[side] = Math.min(inTheater[side], state.frontCap, reach);
  }
  // Air defences survive, so control of the air is never total on the ground.
  const cap = v('airSupportCap');
  const support = (s) => 1 + v('airGroundEffect') * (2 * clamp(s, 1 - cap, cap) - 1);
  const landing = landingPenalty(state, inTheater.attacker);
  if (state.ammo) spendShells(state, orders, engaged);
  const groundRate = {
    attacker: v('groundRate') * rate.attacker * support(state.airShare) * landing * state.sides.attacker.supply,
    defender: v('groundRate') * rate.defender * support(1 - state.airShare) * v('defenderBonus')
      * state.sides.defender.supply,
  };
  let left = engaged;
  if (engaged.attacker > 0 && engaged.defender > 0) {
    const result = fire(state, groundRate, [engaged.attacker, engaged.defender]);
    left = result.left;
    for (const side of SIDES) {
      suffer(fighting(state.sides[side]), inTheater[side], result.lost[side], (m, part) => {
        const lost = m.ground.theater * part;
        if (lost > 0) bury(m, 'ground', lost, groundAlive(m));
        m.ground.theater -= lost;
        m.lost.ground += lost;
      });
    }
  }
  // The whole army on the spot pushes the front, not only the part in contact.
  const mass = {};
  for (const side of SIDES) {
    mass[side] = Math.min(state.frontCap, sum(fighting(state.sides[side]), (m) => m.ground.theater));
  }
  return { left, groundRate, mass };
}

// Troops in contact fire their shells; without enough of them they fight worse.
function spendShells(state, orders, engaged) {
  const contact = engaged.attacker > 0 && engaged.defender > 0;
  const pace = { ofensiva: v('shellOffense'), equilibrada: 1, defensiva: v('shellDefense') };
  for (const side of SIDES) {
    const s = state.sides[side];
    const need = contact ? v('shellsPerPoint') * engaged[side] * pace[orders[side].posture] : 0;
    const used = Math.min(s.shells, need);
    s.supply = need > 0 ? v('shellShortFloor') + (1 - v('shellShortFloor')) * (used / need) : 1;
    s.shells -= used;
  }
}

// Landing from the sea is hardest at first and eases as the beachhead grows.
function landingPenalty(state, ashore) {
  const principal = state.sides.attacker.members[0];
  if (principal.access.land) return 1;
  if (ashore <= 0) {
    principal.ashoreSince = null;
    return v('amphibiousPenalty');
  }
  principal.ashoreSince ??= state.week;
  const settled = Math.min(1, (state.week - principal.ashoreSince) / v('beachheadWeeks'));
  return v('amphibiousPenalty') + settled * (v('amphibiousLate') - v('amphibiousPenalty'));
}

function advance(state, orders, { groundRate, mass }) {
  const before = state.control;
  const step = v('advanceRate') * state.areaFactor;
  const pace = (side) => ({ ofensiva: v('offenseAdvance'), equilibrada: 1,
    defensiva: v('defenseAdvance') }[orders[side].posture]);
  if (mass.attacker > 0) {
    // Nobody in the way: much faster than against a front, but not at once.
    if (mass.defender <= 0) state.control = Math.min(1, state.control + step * v('unopposedPace') * pace('attacker'));
    else {
      // Square-law fighting strength; without a clear edge the front holds.
      const a = Math.sqrt(groundRate.attacker) * mass.attacker;
      const d = Math.sqrt(groundRate.defender) * mass.defender;
      const edge = (a - d) / (a + d || 1);
      const band = v('stalemateBand');
      const balance = Math.sign(edge) * Math.max(0, Math.abs(edge) - band) / (1 - band);
      state.control = clamp(state.control + step * pace(balance > 0 ? 'attacker' : 'defender') * balance, 0, 1);
    }
  } else if (mass.defender > 0) {
    state.control = Math.max(0, state.control - step);
  }
  for (const mark of [0.25, 0.5]) {
    if (before < mark && state.control >= mark) {
      state.log.push({ week: state.week, text: `El atacante ocupa el ${mark * 100} % del territorio.` });
    }
  }
  return state.control - before;
}

function economy(state, side) {
  const gdp = (s) => sum(state.sides[s].members, (m) => m.gdp);
  const own = gdp(side);
  const enemy = gdp(other(side));
  if (!own || !enemy) return 1;
  // The rival coalition, if it sanctions, and any third country that does.
  const against = sanctionWeight(state, side);
  const sanctions = against ? 1 + v('sanctionsWeight') * (against / (against + own)) : 1;
  return clamp((enemy / own) ** 0.2, 0.6, 1.8) * sanctions;
}

// One number for soldiers, aircraft and ships, so a lost domain weighs what it is.
const value = (ground, air, navy) => ground + v('airValue') * air + v('navyValue') * navy;
const initialValue = (m) => value(m.ground.initial, m.air.initial, m.navy.initial);
const lostValue = (m) => value(m.lost.ground, m.lost.air, m.lost.navy);
const lostSoFar = (state) => new Map(SIDES.flatMap((side) => state.sides[side].members)
  .map((m) => [m.id, lostValue(m)]));

function morale(state, orders, before, gained) {
  for (const side of SIDES) {
    const s = state.sides[side];
    const part = (members) => sum(members, (m) => lostValue(m) - before.get(m.id))
      / (sum(members, initialValue) || 1);
    // Half for the coalition, half for the country the war is about.
    let change = -v('moraleLosses') * (part(fighting(s)) + part(s.members.slice(0, 1))) / 2
      * (side === 'defender' ? v('homeResolve') : 1);
    const mine = side === 'attacker' ? gained : -gained; // territory won this week
    change += v('moraleTerritory') * (mine < 0 ? mine : 0.3 * mine);
    change -= v(side === 'attacker' ? 'wearinessAttacker' : 'wearinessDefender') * economy(state, side);
    const enemyAir = side === 'attacker' ? 1 - state.airShare : state.airShare;
    const bombing = v('bombingEffect') * Math.max(0, enemyAir - v('bombingThreshold'));
    change -= Math.min(bombing, Math.max(0, s.morale - v('bombingFloor')));
    if (side === 'defender' && blockaded(state)) change -= v('blockadeEffect');
    if (side === 'attacker' && orders.attacker.land > 0 && state.week > v('stalledAfter')
      && state.control < 0.02) change -= v('stalledPenalty');
    s.morale = clamp(s.morale + change, 0, 100);
  }
}

function nuclearRisk(state, side) {
  const own = state.sides[side].members[0];
  if (!state.nuclear || !own.nukes) return 0;
  let risk = 0;
  const morale = state.sides[side].morale;
  if (side === 'defender' && (state.control >= v('existentialControl') || morale < v('existentialMorale'))) {
    risk = v('nuclearExistential');
  }
  if (side === 'attacker' && morale < v('existentialMorale')) risk = v('nuclearAttacker');
  const deterred = fighting(state.sides[other(side)]).some((m) => m.nukes > 0);
  return deterred ? risk * v('deterrence') : risk;
}

function finish(state, result, cause, reason) {
  state.over = { result, cause, reason };
  state.log.push({ week: state.week, text: reason });
}

// Total strength left, wherever it is.
const remaining = (side) => sum(fighting(side), (m) => m.ground.home + m.ground.theater + m.ground.reserve
  + sum(m.ground.transit, (t) => t.pts) + m.air.pts + m.navy.pts);

function judge(state, rng) {
  const a = state.sides.attacker;
  const d = state.sides.defender;
  for (const side of SIDES) {
    if (rng() < nuclearRisk(state, side)) {
      return finish(state, 'nuclear', 'nuclear', `{${state[side]}} usa armas nucleares: pierden todos.`);
    }
  }
  if (a.morale <= 0 && d.morale <= 0) return finish(state, 'estancada', 'ambos_derrumbe', 'Los dos bandos se derrumban a la vez.');
  if (d.morale <= 0) return finish(state, 'agresor', 'defensor_rendido', 'El defensor se derrumba: gana el atacante.');
  if (a.morale <= 0) return finish(state, 'defensor', 'ofensiva_rota', 'La ofensiva se derrumba: gana el defensor.');
  if (state.control >= v('objective')) {
    return finish(state, 'agresor', 'territorio', `El atacante ocupa el ${Math.round(state.control * 100)} % del territorio.`);
  }
  if (remaining(a) < 1) return finish(state, 'defensor', 'atacante_sin_fuerzas', 'El atacante se queda sin fuerzas.');
  if (remaining(d) < 1 && state.control > 0) return finish(state, 'agresor', 'defensor_sin_fuerzas', 'El defensor se queda sin fuerzas.');
  const invading = fighting(a).some((m) => m.ground.theater > 0 || m.ground.transit.length > 0);
  if (!invading && state.week >= v('airCeasefireAfter') && rng() < v('airCeasefireOdds')) {
    const ahead = state.seaShare > 0.6 && state.airShare > 0.6 ? state.attacker
      : state.seaShare < 0.4 && state.airShare < 0.4 ? state.defender : null;
    return finish(state, 'alto_el_fuego', 'sin_invasion', 'Sin invasión, los dos bandos acuerdan un alto el fuego'
      + (ahead ? `; el de {${ahead}} llevaba la ventaja en el aire y el mar.` : '.'));
  }
  if (a.morale < 35 && d.morale < 35 && rng() < 0.1) {
    return finish(state, 'alto_el_fuego', 'agotamiento', 'Los dos bandos, agotados, acuerdan un alto el fuego.');
  }
  if (state.week >= v('maxWeeks')) return finish(state, 'estancada', 'dos_anos', 'Dos años de guerra sin desenlace.');
  return null;
}

function record(state) {
  const lost = (side) => losses(state, side).soldiers;
  const entry = {
    week: state.week,
    control: state.control,
    airShare: state.airShare,
    seaShare: state.seaShare,
    moraleAttacker: state.sides.attacker.morale,
    moraleDefender: state.sides.defender.morale,
    lostAttacker: lost('attacker'),
    lostDefender: lost('defender'),
  };
  // What each country has lost so far; the thousand-war runs do not need it.
  if (!state.lite) {
    entry.members = {};
    for (const side of SIDES) {
      for (const m of fighting(state.sides[side])) entry.members[m.id] = { ...m.toll };
    }
  }
  state.history.push(entry);
}

function cleanOrder(state, side, wanted) {
  const order = { ...aiOrders(state, side), ...wanted };
  for (const key of ['land', 'air', 'sea']) order[key] = clamp(Number(order[key]) || 0, 0, 1);
  if (!POSTURES.includes(order.posture)) order.posture = 'equilibrada';
  return order;
}

function imposeSanctions(state, side) {
  state.sides[side].sanctions = true;
  state.log.push({ week: state.week,
    text: `El bando de {${state[side]}} impone sanciones a {${state[other(side)]}}.` });
}

/** Play one week on `state` itself (the Monte Carlo runs use this to avoid copies). */
export function stepWeek(state, wanted = {}) {
  if (state.over) return state;
  const orders = { attacker: cleanOrder(state, 'attacker', wanted.attacker),
    defender: cleanOrder(state, 'defender', wanted.defender) };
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
  for (const side of SIDES) deploy(state, side, orders[side]);
  present(state, orders);
  const lostBefore = lostSoFar(state);
  const airBefore = state.airShare;
  const combat = fight(state, orders, rng);
  for (const [limit, name, sideName] of [[0.75, 'El atacante', 'up'], [0.25, 'El defensor', 'down']]) {
    const crossed = sideName === 'up' ? airBefore < limit && state.airShare >= limit
      : airBefore > limit && state.airShare <= limit;
    if (crossed) state.log.push({ week: state.week, text: `${name} domina el aire.` });
  }
  const gained = advance(state, orders, combat);
  if (blockaded(state) && !state.log.some((e) => e.text.includes('bloquea'))) {
    state.log.push({ week: state.week, text: `{${state.attacker}} bloquea a {${state.defender}} por mar.` });
  }
  morale(state, orders, lostBefore, gained);
  judge(state, rng);
  record(state);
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
  let probability = v('ceasefireBase') + 0.5 * (1 - state.sides[enemy].morale / 100)
    + 0.15 * (Math.min(state.week, 52) / 52) + (state.un === 'llamado' ? 0.1 : 0)
    + (state.mediator ? v('mediationBonus') : 0) + (state.resolution ? v('resolutionCeasefire') : 0);
  if (losing(state, enemy)) probability += 0.25;
  else if (losing(state, side)) probability -= 0.2;
  probability = clamp(probability, 0.02, 0.9);
  const key = `alto-${side}`;
  if (state.over || state.asked[key] === state.week) return { state, probability, accepted: false };

  const next = cloneState(state);
  next.asked[key] = next.week;
  const rng = makeRng(next.seed ^ Math.imul(next.week + 1, side === 'attacker' ? 0x1b873593 : 0x2545f491));
  const accepted = rng() < probability;
  if (accepted) finish(next, 'alto_el_fuego', 'negociado', `{${next[enemy]}} acepta el alto el fuego.`);
  else next.log.push({ week: next.week, text: `{${next[enemy]}} rechaza el alto el fuego.` });
  return { state: next, probability, accepted };
}

/** Ask a partner (material support only) to send forces. Once per partner. */
export function askPartner(state, side, id) {
  const partner = state.sides[side].members.find((m) => m.id === id && m.role === 'socio');
  if (!partner || state.over) return { state, probability: 0, accepted: false };
  const enemy = other(side);
  let probability = v('partnerBase')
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
    member.role = 'aliado';
    member.joinWeek = next.week;
    next.log.push({ week: next.week, text: `{${id}} acepta entrar en la guerra.` });
  } else {
    next.log.push({ week: next.week, text: `{${id}} no entra en la guerra.` });
  }
  return { state: next, probability, accepted };
}

/** A country outside the war joins `side` sending material (see statecraft.js). */
export function join(state, side, id, data) {
  const { byId, median } = indexed(data);
  const friends = state.sides[side].members.map((m) => m.id);
  const way = access(byId[id], byId[state.defender],
    { byId, bases: data.bases, points: data.points, sea: data.sea, friends });
  const member = makeMember({ id, role: 'socio', via: 'ayuda pedida' }, byId[id], median, way,
    data.industry ? data.industry[id] ?? {} : null);
  member.joinWeek = state.week;
  state.sides[side].members.push(member);
}

/** Losses of a coalition so far (or of one of its members), in people and equipment. */
export function losses(state, side, id) {
  const total = { soldiers: 0, tanks: 0, aircraft: 0, ships: 0 };
  for (const m of state.sides[side].members) {
    if (id && m.id !== id) continue;
    total.soldiers += m.toll.soldiers;
    total.tanks += m.toll.tanks;
    total.aircraft += m.toll.aircraft;
    total.ships += m.toll.ships;
  }
  return total;
}
