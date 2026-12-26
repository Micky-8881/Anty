// A campaign: the country of the player between one war and the next. It earns
// money, invests it in civil industry and arms, calls up soldiers and keeps what
// it conquers, if it can watch it. Its state is plain data and every function
// returns a new one. Game rules built on real figures, not estimates.
import { R } from './params.js';
import { makeRng } from './rng.js';
import { SIDES } from './roster.js';
import { outcome } from './peace.js';
import { survives, victims } from './escalation.js';
import { outcry } from './bomb.js';
import { blame } from './salvo.js';
import { BRANCHES, DRONES, FIGHTERS, FLEET, MISSILES, NAMES, NONE, VEHICLES, costOf, topOf, weeksOf } from './arsenal.js';
import { grow, killed, miss, peopled } from './people.js';
import { disarm, inspect, needed, programme, scientists } from './atom.js';
import { arsenalOf, caught, cheaper, civilWorth, indexed, isWhole, landsOf, leftOf, capacity, overLands, soldiers, soldierCost, stepsOf, watch, worldOf } from './world.js';

export { capacity, watch };

/** Shape of the state; a campaign saved with another one cannot go on. */
export const REALM_VERSION = 1;

const YEAR = 52;
const STEP = 13; // weeks: the time goes by in quarters
const POWERS = ['USA', 'CHN', 'RUS', 'GBR', 'FRA'];
const table = (rows, f) => Object.fromEntries(Object.entries(rows).map(([kind, row]) => [kind, f(row)]));
/** What can be bought: its price, the factories that make it and, if it has to be researched before, `needs`: the branch and its level. */
export const ARMS = {
  tanks: { price: R.priceTank, plant: 'tanks' },
  ...table(VEHICLES, ({ price, branch, level }) => ({ price, plant: branch === 'land' ? 'tanks' : 'drones', ...(level && { needs: [branch, level] }) })),
  aircraft: { price: R.priceAircraft, plant: 'aircraft' },
  ...table(FIGHTERS, ({ price, level }) => ({ price, plant: 'aircraft', needs: ['fighters', level] })),
  carriers: { price: R.priceCarrier, plant: 'ships' },
  amphib: { price: R.priceAmphib, plant: 'ships' },
  destroyers: { price: R.priceDestroyer, plant: 'ships' },
  frigates: { price: R.priceFrigate, plant: 'ships' },
  subsNuclear: { price: R.priceSubNuclear, plant: 'ships', needs: ['ships', 1] },
  subsConv: { price: R.priceSubConv, plant: 'ships' },
  ...table(MISSILES, ({ price, level }) => ({ price, plant: 'missiles', needs: ['missiles', level] })),
  warheads: { price: R.priceWarhead, plant: 'warheads', needs: ['nuclear', 1] },
  ...table(FLEET, ({ price, level }) => ({ price, plant: 'space', needs: ['shield', level] })),
};
const KINDS = Object.keys(ARMS);
const NOTHING = Object.fromEntries(KINDS.map((kind) => [kind, 0]));
// What each kind of factory makes, to know what it costs, and how small it can be to start with.
const PLANTS = {
  tanks: { price: R.priceTank, least: R.importTanks },
  aircraft: { price: R.priceAircraft, least: R.importAircraft },
  ships: { price: R.priceFrigate, least: R.importShips },
  missiles: { price: R.priceCruise, least: R.missileYear / 2 },
  drones: { price: R.priceUav, least: R.droneYear / 2 },
  space: { price: R.priceInterceptor, least: R.spaceYear / 2 },
};
const NO_PLANTS = Object.fromEntries(Object.keys(PLANTS).map((kind) => [kind, 0]));
// What each unit takes of the time of its factory, in units of what the factory makes.
const effort = (kind) => ARMS[kind].price / (PLANTS[ARMS[kind].plant]?.price ?? ARMS[kind].price);

// What the annals say when a work is done.
const DONE = {
  civil: (n) => `Tu nueva industria civil produce ${n} millones de US$ más al año.`,
  soldiers: (n) => `Terminan su formación ${n} soldados.`,
  tanks: (n) => `Tus fábricas hacen ${n} tanques más al año.`,
  aircraft: (n) => `Tus fábricas hacen ${n} cazas más al año.`,
  ships: (n) => `Tus astilleros hacen ${n} buques más al año.`,
  missiles: (n) => `Tus fábricas hacen ${n} misiles más al año.`,
  drones: (n) => `Tus fábricas hacen ${n} drones más al año.`,
  space: (n) => `Tu industria espacial pone en órbita ${n} satélites más al año.`,
  minds: (n) => `Terminan su formación ${n} científicos.`,
};

const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const levelOf = (realm, data) => indexed(data).byId[realm.you].prices ?? R.pricesUnknown;
const say = (realm, text) => realm.log.push({ week: realm.week, text });
const copy = (realm) => structuredClone(realm);
// A number from 0 to 1 that is always the same for the same words.
function draw(...words) {
  let seed = 0x811c9dc5;
  for (const letter of words.join('|')) seed = Math.imul(seed ^ letter.charCodeAt(0), 0x01000193);
  return makeRng(seed)();
}

/** A campaign that starts: { you, week, chest (M$), lands, lost (part of the home country), ruin (of its economy, by nuclear attacks), gone, spent, left, tech, extra, plants, civil (M$ of output a year), minds (scientists trained), found (the week in which its nuclear programme was found out), works, orders, alarm, wars, log, over }. */
export function createRealm({ you, seed = 1, nuclear = true }, data) {
  const realm = {
    version: REALM_VERSION,
    you,
    seed,
    nuclear,
    week: 0,
    chest: 0,
    lands: {}, // id → { share of the country, loose (the part without a treaty), grown (how far it is integrated, 0 to 1) }
    lost: 0,
    ruin: 0, // it is built again with the years
    gone: {}, // id → the people it is missing, killed in the wars of the campaign (people.js)
    spent: 0, // warheads that it had at the start and has used
    tech: { ...NONE }, // the level researched in each branch (arsenal.js)
    left: {}, // id → the part of its people in arms, tanks, aircraft and ships that it still has, if it is not all of it
    extra: { soldiers: 0, ...NOTHING },
    plants: { ...NO_PLANTS }, // units a year more than the data tells
    civil: 0,
    minds: 0,
    found: null,
    works: [], // { kind: 'civil' | 'soldiers' | 'minds' | a plant | 'tech', branch (of 'tech'), gain (its level, for 'tech'), ready (week) }
    orders: { ...NOTHING }, // paid and not arrived
    alarm: 0, // how much the world rejects it, 0 to 100
    wars: [],
    log: [],
    over: null,
  };
  return { ...realm, chest: budget(realm, data).own };
}

/** Whether the campaign has begun: some time has gone by or something has been decided. */
export const begun = ({ week, works, orders }) => week > 0 || works.length > 0 || Object.values(orders).some((n) => n > 0);

const number = (x, low = 0, high = Infinity) => typeof x === 'number' && x >= low && x <= high;
const numbers = (table, keys, high) => keys.every((key) => number(table?.[key], 0, high));

const LASER = 3;
// Before the drones had a branch, those of a country were a level of its tanks; and the best shield was the third.
function renewed(kept) {
  if (!kept?.tech || 'drones' in kept.tech) return kept;
  const { land = 0, shield = 0 } = kept.tech;
  const best = (level) => (level === LASER ? topOf('shield') : level);
  return { ...kept, tech: { ...kept.tech, drones: land >= LASER ? 2 : Math.min(1, land), shield: best(shield) },
    works: kept.works?.map((work) => (work.branch === 'shield' ? { ...work, gain: best(work.gain) } : work)) };
}

/** A realm that was kept, if it is whole and of these rules; null if not. */
export function checkedRealm(saved, data) {
  const { byId } = indexed(data);
  const kept = renewed(saved);
  // Those kept before there was something have none of it.
  const { ruin = 0, dead = 0, spent = 0, minds = 0, found = null } = kept ?? {};
  const filled = { tech: { ...NONE, ...kept?.tech }, extra: { ...NOTHING, ...kept?.extra }, orders: { ...NOTHING, ...kept?.orders },
    plants: { ...NO_PLANTS, ...kept?.plants }, ruin, spent, minds, found,
    // They kept only the part of its own people that was dead.
    gone: kept?.gone ?? (dead > 0 && byId[kept.you] ? { [kept.you]: Math.min(1, dead) * byId[kept.you].pop } : {}) };
  const known = (table, valid) => Object.entries(table).every(([id, entry]) => byId[id] && id !== kept.you && valid(entry));
  try {
    const fine = kept.version === REALM_VERSION && byId[kept.you] && numbers(kept, ['week', 'chest', 'civil'])
      && numbers(kept, ['lost'], 1) && numbers({ ruin, dead }, ['ruin', 'dead'], 1) && number(spent) && number(minds) && (found === null || number(found)) && NAMES.every((branch) => number(filled.tech[branch], 0, topOf(branch)))
      && Object.entries(filled.gone).every(([id, n]) => byId[id] && number(n, 0, byId[id].pop)) && numbers(kept, ['alarm'], 100) && number(kept.seed)
      && known(kept.lands, (land) => numbers(land, ['share', 'loose', 'grown'], 1))
      && Object.keys(kept.left).every((id) => byId[id] && numbers(kept.left[id], ['people', 'tanks', 'aircraft', 'ships'], 1))
      && kept.extra && kept.orders && kept.plants && numbers(filled.extra, ['soldiers', ...KINDS]) && numbers(filled.orders, KINDS) && numbers(filled.plants, Object.keys(PLANTS))
      && kept.works.every((work) => numbers(work, ['gain', 'ready']) && (work.kind === 'tech' ? NAMES.includes(work.branch) && number(work.gain, 1, topOf(work.branch))
        : ['civil', 'soldiers', 'minds', ...Object.keys(PLANTS)].includes(work.kind)))
      && kept.wars.every((war) => byId[war.against]) && Array.isArray(kept.log);
    const { dead: _, ...rest } = kept;
    return fine ? { ...rest, ...filled } : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ money

/** The money of a year in millions of dollars: { own, lands, civil, upkeep, sanctions, nuclear (those for its nuclear programme), total }. */
export function budget(realm, data) {
  const { byId } = indexed(data);
  const own = (R.chestShare * (peopled(realm, byId[realm.you]).gdp ?? 0) * (1 - realm.lost) * (1 - (realm.ruin ?? 0))) / 1e6;
  const lands = (R.tributeShare * overLands(realm, data, (c, share, worth) => share * worth * (c.gdp ?? 0))) / 1e6;
  const civil = R.civilTake * realm.civil * civilWorth(realm, data);
  const upkeep = realm.extra.soldiers * soldierCost(byId[realm.you], data);
  const sanctions = (R.alarmIncome * realm.alarm * (own + lands + civil)) / 100;
  const nuclear = caught(realm) ? R.atomIncome * (own + lands + civil) : 0;
  return { own, lands, civil, upkeep, sanctions, nuclear, total: own + lands + civil - upkeep - sanctions - nuclear };
}

/** What one more of a kind costs now, in millions of dollars: some come from its own factories and the rest are imported. */
export function price(realm, kind, data) {
  const { plant } = ARMS[kind];
  const { own, abroad } = capacity(realm, data)[plant];
  const home = own + abroad > 0 ? own / (own + abroad) : 0;
  return ARMS[kind].price * (home * levelOf(realm, data) * cheaper(realm, plant, data) + (1 - home) * R.importFactor);
}

/** What it costs to be able to make one more a year. */
export const plantPrice = (realm, kind, data) => R.icor * PLANTS[kind].price * levelOf(realm, data);

/** What keeps a kind of arms from being bought: `needs` (the branch and level to research), 'mar' (without a coast) or null. */
export function missing(realm, kind, data) {
  const { needs, plant } = ARMS[kind];
  if (needs && arsenalOf(realm, data)[needs[0]] < needs[1]) return needs;
  const { byId } = indexed(data);
  return plant === 'ships' && [realm.you, ...landsOf(realm)].every((id) => byId[id].landlocked) ? 'mar' : null;
}

/** What it costs to train a scientist, in millions of dollars. */
export const mindPrice = (realm, data) => R.mindYears * R.mindCost * levelOf(realm, data) * (1 - R.teachCheap * stepsOf(realm, 'education', data));

const waiting = (realm, kind) => realm.works.reduce((sum, work) => sum + (work.kind === kind ? work.gain : 0), 0);

/** The most that each move can ask for now: { civil (M$), plant: { kind: units a year }, buy: { kind: units }, recruit, dismiss (soldiers), train (scientists) }. */
export function limits(realm, data) {
  const { byId } = indexed(data);
  const made = capacity(realm, data);
  const afford = (each) => (each > 0 ? Math.floor(realm.chest / each + 1e-9) : 0);
  const training = waiting(realm, 'soldiers');
  const pop = peopled(realm, byId[realm.you]).pop * (1 - realm.lost) + overLands(realm, data, (c, share, worth) => share * worth * (c.pop ?? 0));
  const each = (soldierCost(byId[realm.you], data) * R.recruitWeeks) / YEAR;
  return {
    civil: Math.max(0, realm.chest),
    plant: Object.fromEntries(Object.entries(PLANTS).map(([kind, { least }]) => [kind, Math.max(0, Math.min(afford(plantPrice(realm, kind, data)),
      Math.floor(Math.max(least, R.plantGrowth * made[kind].own) - waiting(realm, kind) + 1e-9)))])),
    buy: Object.fromEntries(KINDS.map((kind) => [kind, missing(realm, kind, data) ? 0 : afford(price(realm, kind, data))])),
    recruit: Math.max(0, Math.floor(Math.min(realm.chest / each, R.recruitYear * pop - training, R.recruitMost * pop - training - soldiers(realm, data)))),
    dismiss: Math.floor(realm.extra.soldiers),
    train: Math.max(0, Math.floor(Math.min(afford(mindPrice(realm, data)),
      R.mindGrow * (1 + R.teachMore * stepsOf(realm, 'education', data)) * scientists(realm, data).total - waiting(realm, 'minds')))),
  };
}

/**
 * The next programme of a branch of research: { level (now), next (null after the
 * last one), price (M$), weeks, minds (the scientists it needs), ready (the week in which the one under way ends, or null) }.
 */
export function project(realm, branch, data) {
  const level = arsenalOf(realm, data)[branch];
  const ready = realm.works.find((work) => work.kind === 'tech' && work.branch === branch)?.ready ?? null;
  if (level >= topOf(branch)) return { level, next: null, price: 0, weeks: 0, minds: 0, ready };
  const next = level + 1;
  return { level, next, price: costOf(branch, next) * levelOf(realm, data), weeks: Math.round(weeksOf(realm.you, next, data, branch) * (1 - R.thinkFast * stepsOf(realm, 'thinking', data))),
    minds: branch === 'nuclear' ? needed(next) : 0, ready };
}

/**
 * A decision in peace time: { do: 'civil', money }, { do: 'plant', kind, n (units a
 * year) }, { do: 'buy', kind, n }, { do: 'recruit', n }, { do: 'dismiss', n }, { do: 'train', n } (scientists),
 * { do: 'research', branch } or { do: 'disarm' } (it gives up its nuclear weapons).
 * One that cannot be made returns the realm as it is.
 */
export function act(realm, move, data) {
  if (realm.over) return realm;
  const most = limits(realm, data);
  const next = copy(realm);
  const whole = Number.isInteger(move.n) && move.n > 0;
  const { byId } = indexed(data);
  switch (move.do) {
    case 'civil':
      if (!(move.money > 0) || move.money > most.civil) return realm;
      next.chest -= move.money;
      next.works.push({ kind: 'civil', gain: move.money / R.icor, ready: realm.week + R.buildWeeks });
      return next;
    case 'plant':
      if (!whole || !(move.n <= most.plant[move.kind])) return realm;
      next.chest -= move.n * plantPrice(realm, move.kind, data);
      next.works.push({ kind: move.kind, gain: move.n, ready: realm.week + R.buildWeeks });
      return next;
    case 'buy':
      if (!whole || !(move.n <= most.buy[move.kind])) return realm;
      next.chest -= move.n * price(realm, move.kind, data);
      next.orders[move.kind] += move.n;
      return next;
    case 'recruit':
      if (!whole || move.n > most.recruit) return realm;
      next.chest -= (move.n * soldierCost(byId[realm.you], data) * R.recruitWeeks) / YEAR;
      next.works.push({ kind: 'soldiers', gain: move.n, ready: realm.week + R.recruitWeeks });
      return next;
    case 'dismiss':
      if (!whole || move.n > most.dismiss) return realm;
      next.extra.soldiers -= move.n;
      return next;
    case 'train':
      if (!whole || move.n > most.train) return realm;
      next.chest -= move.n * mindPrice(realm, data);
      next.works.push({ kind: 'minds', gain: move.n, ready: realm.week + YEAR * R.mindYears });
      return next;
    case 'disarm':
      if (!programme(realm, data).going) return realm;
      disarm(next);
      say(next, 'Renuncias a las armas nucleares: los inspectores lo comprueban y te levantan las sanciones.');
      return next;
    case 'research': {
      if (!NAMES.includes(move.branch)) return realm;
      const { next: level, price: cost, weeks, minds, ready } = project(realm, move.branch, data);
      if (!level || ready !== null || cost > realm.chest || (minds && scientists(realm, data).total < minds)) return realm;
      next.chest -= cost;
      next.works.push({ kind: 'tech', branch: move.branch, gain: level, ready: realm.week + weeks });
      return next;
    }
    default:
      return realm;
  }
}

// ------------------------------------------------------------------- time

/** The years that it takes for what is ordered to a kind of factory to arrive, with `n` of `kind` more; null if it never does. */
export function delay(realm, kind, n, data) {
  const { plant } = ARMS[kind];
  const { own, abroad } = capacity(realm, data)[plant];
  const pending = KINDS.reduce((sum, other) => sum + (ARMS[other].plant === plant ? realm.orders[other] * effort(other) : 0), n * effort(kind));
  return own + abroad > 0 ? pending / (own + abroad) : null;
}

// What was ordered and arrives in `years`: from its own factories and from abroad.
function deliver(realm, years, data) {
  const made = capacity(realm, data);
  for (const plant of Object.keys(made)) {
    const kinds = KINDS.filter((kind) => ARMS[kind].plant === plant && realm.orders[kind] > 0);
    const pending = kinds.reduce((sum, kind) => sum + realm.orders[kind] * effort(kind), 0);
    const come = Math.min(1, ((made[plant].own + made[plant].abroad) * years) / pending);
    for (const kind of kinds) {
      realm.extra[kind] += come * realm.orders[kind];
      realm.orders[kind] -= come * realm.orders[kind];
      if (realm.orders[kind] < 1e-6) realm.orders[kind] = 0;
    }
  }
}

// Every army makes up its losses, at the pace of its factories or, without them, as it renews its arms.
function recover(realm, years, data) {
  const { byId } = indexed(data);
  for (const id of Object.keys(realm.left)) {
    const now = leftOf(realm, id);
    const made = data.industry?.[id];
    const pace = (count, perYear) => Math.max(1 / R.renewalYears, count > 0 ? (perYear ?? 0) / count : 0);
    const ships = Object.values(made?.ships ?? {}).reduce((sum, n) => sum + n, 0);
    const fleet = ['carriers', 'amphib', 'cruisers', 'destroyers', 'frigates', 'corvettes', 'subsNuclear', 'subsConv']
      .reduce((sum, type) => sum + (byId[id][type] ?? 0), 0);
    const next = {
      people: Math.min(1, now.people + years / R.recoverYears),
      tanks: Math.min(1, now.tanks + years * pace(byId[id].tanks, made?.tanks?.perYear)),
      aircraft: Math.min(1, now.aircraft + years * pace(byId[id].aircraft, made?.aircraft?.perYear)),
      ships: Math.min(1, now.ships + years * pace(fleet, ships)),
    };
    if (Object.values(next).every((part) => part === 1)) delete realm.left[id];
    else realm.left[id] = next;
  }
}

// Land that is watched becomes one more part of the country; land that is not may rise up.
function hold(realm, years, data) {
  const { cover } = watch(realm, data);
  const fast = 1 + R.roadsFast * stepsOf(realm, 'transport', data);
  for (const [id, land] of Object.entries(realm.lands)) {
    const odds = R.revoltOdds * (1 - cover) * (1 - land.grown) * years;
    if (draw(realm.seed, realm.week, id, 'sublevación') < odds) {
      const lost = land.share * R.revoltShare;
      land.share -= lost;
      land.loose = Math.max(0, land.loose - lost);
      if (land.share < 0.05) {
        delete realm.lands[id];
        say(realm, `{${id}} se subleva y recupera todo su territorio: nadie lo vigilaba.`);
      } else say(realm, `{${id}} se subleva y recupera el ${Math.round(100 * lost)} % de su territorio: faltan soldados que lo vigilen.`);
    } else land.grown = Math.min(1, land.grown + (fast * cover * years) / R.integrationYears);
  }
}

// `weeks` go by in `realm` itself; in a war all the money goes to the front.
function run(realm, weeks, data, { war = false } = {}) {
  for (let left = weeks; left > 0; left -= STEP) {
    const step = Math.min(STEP, left);
    const years = step / YEAR;
    if (!war) realm.chest += budget(realm, data).total * years;
    if (realm.chest < 0) {
      const gone = Math.ceil(realm.extra.soldiers / 4);
      realm.chest = 0;
      if (gone) {
        realm.extra.soldiers -= gone;
        say(realm, `No hay dinero para pagar al ejército: se van ${gone.toLocaleString('es-ES', { useGrouping: 'always' })} soldados.`);
      }
    }
    realm.week += step;
    deliver(realm, years, data);
    recover(realm, years, data);
    hold(realm, years, data);
    realm.alarm = Math.max(0, realm.alarm - R.alarmFade * years);
    grow(realm, years, indexed(data).byId);
    if (realm.ruin) realm.ruin = realm.ruin < years / R.rebuildYears + 1e-9 ? 0 : realm.ruin - years / R.rebuildYears;
    const done = new Map();
    for (const { kind, branch, gain } of realm.works.filter(({ ready }) => ready <= realm.week)) {
      if (kind === 'tech') {
        realm.tech = { ...NONE, ...realm.tech, [branch]: Math.max(gain, realm.tech?.[branch] ?? 0) };
        say(realm, `Terminas de investigar «${BRANCHES[branch].levels[gain - 1]}».`);
        continue;
      }
      if (kind === 'civil') realm.civil += gain;
      else if (kind === 'soldiers') realm.extra.soldiers += gain;
      else if (kind === 'minds') realm.minds += gain;
      else realm.plants[kind] += gain;
      done.set(kind, (done.get(kind) ?? 0) + gain);
    }
    for (const [kind, gain] of done) say(realm, DONE[kind](Math.round(gain).toLocaleString('es-ES', { useGrouping: 'always' })));
    realm.works = realm.works.filter(({ ready }) => ready > realm.week);
    inspect(realm, years, data, { draw: (what) => draw(realm.seed, realm.week, what), say: (text) => say(realm, text) });
  }
  return realm;
}

/** Time in peace: the money comes in, the works end and what was ordered arrives. */
export const wait = (realm, weeks, data) => (realm.over ? realm : run(copy(realm), weeks, data));

// ------------------------------------------------------------------- wars

/** What taking the rest of `target` would add: { now, later (M$ a year, just taken and once integrated), people, km2, soldiers (to watch it without a treaty) }. */
export function prize(realm, target, data) {
  const { gdp, pop, areaKm2 } = peopled(realm, indexed(data).byId[target]);
  const rest = 1 - (realm.lands[target]?.share ?? 0);
  const later = (R.tributeShare * rest * (gdp ?? 0)) / 1e6;
  return { now: R.landYield * later, later, people: rest * (pop ?? 0), km2: rest * (areaKm2 ?? 0), soldiers: (rest * (pop ?? 0) * R.garrisonPer1000) / 1000 };
}

/** Who would join the defence of `target` for fear of the player, whatever the treaties say. */
export function fears(realm, target, data) {
  if (!(realm.alarm > 0)) return [];
  const { byId } = indexed(data);
  const mine = new Set([realm.you, ...Object.keys(realm.lands).filter((id) => isWhole(realm.lands[id]))]);
  const friends = new Set(data.treaties.filter((t) => t.level === 'defense' && [...t.protects, ...t.guarantors].includes(realm.you))
    .flatMap((t) => [...t.protects, ...t.guarantors]));
  const near = new Set([...mine, target].flatMap((id) => byId[id].borders));
  const odds = (id) => Math.max(near.has(id) ? (R.fearOdds * realm.alarm) / 100 : 0,
    POWERS.includes(id) ? (realm.alarm - R.fearPowers) / 100 : 0);
  return [...new Set([...near, ...POWERS])]
    .filter((id) => id !== target && !mine.has(id) && !friends.has(id) && byId[id]?.active > 0)
    .filter((id) => draw(realm.seed, realm.wars.length, target, id, 'miedo') < odds(id));
}

/** What createWar() needs to attack `target` in the world of worldOf(). */
export const warConfig = (realm, target, data) => ({
  attacker: realm.you,
  defender: target,
  seed: Math.floor(draw(realm.seed, realm.wars.length, target, 'guerra') * 2 ** 31),
  conquest: true,
  choices: { ambiguous: {}, excluded: [], nuclear: realm.nuclear, helping: { attacker: [], defender: [] },
    joined: { attacker: [], defender: fears(realm, target, data) } },
});

// Takes what a country lost in the war out of what it had; `row` is how it went to it.
function bleed(realm, member, row, data) {
  const { id, toll, built, counts, recruits } = member;
  const left = leftOf(realm, id);
  const you = id === realm.you;
  const kept = (lost, had) => (had > 0 ? clamp(1 - lost / had, 0, 1) : 1);
  // Those who watched the conquered land were not at the front.
  const there = you ? row.active / Math.max(1, soldiers(realm, data)) : 1;
  const people = 1 - there * (1 - kept(toll.soldiers - recruits, counts.soldiers));
  left.people *= people;
  if (you) realm.extra.soldiers *= people;
  for (const kind of ['tanks', 'aircraft', 'ships']) {
    const lost = toll[kind] - built[kind];
    const rest = kept(lost, counts[kind]);
    left[kind] *= rest;
    if (!you) continue;
    for (const type of KINDS.filter((one) => ARMS[one].plant === kind)) realm.extra[type] *= rest;
    // It built more than it lost.
    if (lost < 0) realm.extra[kind === 'ships' ? 'frigates' : kind] -= lost;
  }
  if (you) for (const type of DRONES) realm.extra[type] *= kept(toll.drones, counts.drones);
  if (you) for (const type of Object.keys(MISSILES)) realm.extra[type] -= (member.first[type] ?? 0) - (member.missiles[type] ?? 0);
  if (Object.values(left).some((x) => x < 1)) realm.left[id] = left;
  else delete realm.left[id];
  miss(realm, indexed(data).byId[id], killed(member));
}

/** A war under way that the player leaves: it ends there, with no land for anybody. */
export const withdraw = (war) => ({ ...war, peace: null, over: { result: 'alto_el_fuego', cause: 'retirada', reason: 'El atacante se retira.' } });

/** The realm after `war`, which is over and settled: its time, its losses and the land that changes hands. */
export function settle(realm, war, data) {
  const world = indexed(worldOf(data, realm)).byId;
  const next = copy(realm);
  const target = war.defender;
  next.wars.push({ against: target, week: realm.week, weeks: war.week, result: war.over.result, cause: war.over.cause, land: 0, signed: false });
  run(next, war.week, data, { war: true });
  for (const side of SIDES) {
    for (const member of war.sides[side].members) if (member.role !== 'socio') bleed(next, member, world[member.id], data);
  }
  next.alarm = Math.min(100, next.alarm + R.alarmWar + outcry(war) + blame(war));
  if (war.over.launch?.from) spend(next, data);
  if (war.over.launch) next.wars.at(-1).launch = war.over.launch.by;
  if (survives(war.over)) return endure(next, war, data);
  if (war.over.result === 'nuclear') {
    next.over = 'nuclear';
    say(next, 'La guerra acaba con un ataque nuclear: la campaña termina.');
    return next;
  }
  const end = outcome(war);
  if (end?.land > 0) take(next, war, end, data);
  else say(next, war.over.cause === 'retirada' ? `Te retiras de la guerra contra {${target}}.` : `La guerra contra {${target}} termina sin cambiar la frontera.`);
  next.alarm = Math.min(100, next.alarm);
  return next;
}

// The warheads of an attack of the player: first those that it has made.
function spend(realm, data) {
  const made = Math.min(R.nuclearSpent, Math.floor(realm.extra.warheads));
  realm.extra.warheads -= made;
  realm.spent = Math.min(indexed(data).byId[realm.you].nukes ?? 0, realm.spent + R.nuclearSpent - made);
}

// A nuclear attack that the player outlives, behind its shield or because nobody answers: what got through
// takes its part of everything, the countries that were hit lose people and most of their forces, and no land changes hands.
function endure(realm, war, data) {
  const { byId } = indexed(data);
  const { launch, shield } = war.over;
  const through = shield?.hit ? 1 - shield.stops : 0;
  const hit = victims(war);
  for (const { id, n } of hit) miss(realm, byId[id], n);
  const less = (table) => { for (const key of Object.keys(table)) table[key] *= 1 - through; };
  realm.ruin = 1 - (1 - (realm.ruin ?? 0)) * (1 - through);
  realm.civil *= 1 - through;
  less(realm.plants);
  const { interceptors, defenders } = realm.extra;
  less(realm.extra);
  Object.assign(realm.extra, { interceptors, defenders }); // nothing reaches what is in orbit
  const hurt = (id, part) => {
    const left = leftOf(realm, id);
    for (const key of Object.keys(left)) left[key] *= part;
    realm.left[id] = left;
  };
  // What stopped the rest is spent.
  if (shield?.hit) realm.extra.interceptors *= 1 - R.fleetSpent;
  if (through) hurt(realm.you, 1 - through);
  for (const { id } of hit) if (id !== realm.you) hurt(id, R.nuclearLeft);
  if (launch.by === realm.you) realm.alarm = 100;
  if (through) say(realm, `Tu escudo detiene el ${Math.round(100 * shield.stops)} % de un ataque nuclear. El resto destruye esa parte de tu economía, tus fábricas y tus fuerzas.`);
  if (launch.by === realm.you) say(realm, 'Tu país usa armas nucleares y el mundo entero te rechaza.');
  for (const { id, n } of hit) say(realm, `El ataque nuclear mata ${around(n)} personas en {${id}}.`);
  return realm;
}

// An estimate has two figures that mean something: "a unos 13,8 millones de", "a unas 420.000".
const around = (n) => (n >= 1e6 ? `a unos ${(n / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} millones de`
  : `a unas ${Number(n.toPrecision(2)).toLocaleString('es-ES', { useGrouping: 'always' })}`);

// The land that the peace leaves on one side or the other.
function take(realm, war, { winner, land, signed }, data) {
  const target = war.defender;
  Object.assign(realm.wars.at(-1), { land, signed });
  if (winner === 'defender') {
    realm.lost = 1 - (1 - realm.lost) * (1 - land);
    realm.wars.at(-1).land = -land;
    say(realm, `Pierdes la guerra contra {${target}} y el ${Math.round(100 * land)} % de tu país.`);
    return;
  }
  const had = realm.lands[target] ?? { share: 0, loose: 0, grown: 0 };
  const more = (1 - had.share) * land;
  const share = land >= 1 ? 1 : had.share + more;
  if (land >= 1) {
    const { tanks, aircraft } = indexed(worldOf(data, realm)).byId[target];
    realm.extra.tanks += R.capturedShare * (tanks ?? 0);
    realm.extra.aircraft += R.capturedShare * (aircraft ?? 0);
  }
  const knew = arsenalOf(realm, data);
  realm.lands[target] = { share, loose: had.loose + (signed ? 0 : more), grown: (had.grown * had.share) / share };
  realm.alarm += (signed ? R.alarmTreaty : R.alarmAnnex) * more;
  say(realm, land >= 1 ? `Te anexionas {${target}}.` : `Ganas el ${Math.round(100 * land)} % de {${target}}${signed ? ' por tratado' : ', sin tratado'}.`);
  const learnt = NAMES.filter((branch) => arsenalOf(realm, data)[branch] > knew[branch])
    .map((branch) => `«${BRANCHES[branch].levels[arsenalOf(realm, data)[branch] - 1]}»`);
  if (learnt.length) say(realm, `Aprendes de {${target}}: ${learnt.join(', ')}.`);
}
