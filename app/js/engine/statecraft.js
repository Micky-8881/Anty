// Diplomacy the player can try during a war: a country or a whole alliance that
// fights at its side, material from a neutral country, a mediator, sanctions by third countries, the United Nations and the red
// telephone. Every action shows its odds first; the computer only uses the
// telephone (escalation.js).
import { R } from './params.js';
import { makeRng } from './rng.js';
import { cloneState, join, losses } from './campaign.js';
import { answers, line, talk } from './escalation.js';
import { BLOCS, blocOf, membersOf } from './blocs.js';
import { CALLED } from './diplomacy.js';

const other = (side) => (side === 'attacker' ? 'defender' : 'attacker');
const odds = (x) => Math.min(0.9, Math.max(0.02, x));
const P5 = ['CHN', 'RUS', 'USA', 'GBR', 'FRA'];
// Countries that have often offered to mediate (the model's choice of candidates).
const MEDIATORS = ['CHE', 'TUR', 'QAT', 'SAU', 'ARE', 'CHN', 'IND', 'BRA', 'EGY', 'NOR', 'AUT', 'MEX', 'ZAF'];

const holds = (treaty, id) => treaty.protects.includes(id) || treaty.guarantors.includes(id);
const size = (treaty) => new Set([...treaty.protects, ...treaty.guarantors]).size;

// The strongest treaty that joins two countries, or null.
function bond(treaties, a, b) {
  const levels = treaties
    .filter((t) => holds(t, a) && holds(t, b) && (t.protects.includes(a) || t.protects.includes(b)))
    .map((t) => t.level);
  return ['defense', 'ambiguous', 'partner'].find((level) => levels.includes(level)) ?? null;
}

// Whether a treaty would move `id` to help `friend`. An agreement of support
// binds only who gives it: Japan backs Ukraine, not the other way round.
function backs(treaties, id, friend) {
  return ['defense', 'ambiguous'].includes(bond(treaties, id, friend)) || treaties
    .some((t) => t.level === 'partner' && t.guarantors.includes(id) && t.protects.includes(friend));
}

// Whether the Council member `member` would protect `accused` with its veto.
function shields(treaties, member, accused) {
  return treaties.some((t) => t.protects.includes(accused) && t.guarantors.includes(member)
    && (t.level !== 'partner' || t.protects.length === 1 || size(t) <= 3));
}

function veto(state, side, treaties) {
  const enemy = other(side);
  const accused = state[enemy];
  const involved = state.sides[enemy].members.map((m) => m.id);
  const ours = state.sides[side].members.map((m) => m.id);
  if (P5.includes(accused)) return accused;
  return P5.find((id) => involved.includes(id))
    ?? P5.find((id) => !ours.includes(id) && shields(treaties, id, accused)) ?? null;
}

// Common to asking for material or for sanctions.
function willingness(state, side, country, treaties) {
  const enemy = other(side);
  let odd = backs(treaties, country.id, state[side]) ? R.askTreaty : 0;
  const against = bond(treaties, country.id, state[enemy]);
  if (against === 'defense') odd -= R.askEnemyDefense;
  else if (against) odd -= R.askEnemyPartner;
  if (side === 'defender') odd += R.askVictim;
  return { odd, against };
}

// How likely `country` is to fight for `side`. A defence treaty binds it only if that side was attacked.
function fightOdds(state, side, country, treaties, bordering) {
  const enemy = other(side);
  const accused = state[enemy];
  const victim = side === 'defender';
  let odd = R.fightBase;
  if (['defense', 'ambiguous'].includes(bond(treaties, country.id, state[side]))) odd += victim ? R.askTreaty : R.fightTreaty;
  const against = bond(treaties, country.id, accused);
  if (against) odd -= against === 'defense' ? R.askEnemyDefense : R.askEnemyPartner;
  if (victim) odd += R.fightVictim;
  if (bordering) odd += R.fightThreatened;
  if (state.resolution === accused) odd += R.fightResolution;
  if (state.condemned.includes(accused)) odd += R.fightCondemned;
  if (state.sides[enemy].members[0].nukes > 0) odd -= R.fightArmed;
  return Math.min(0.9, Math.max(R.fightLeast, odd));
}

// Whether it has already said if it fights. A resolution passed later opens the question again.
function answered(state, side, who) {
  const when = state.asked[`combate-${who}-${side}`];
  if (when === undefined) return false;
  return !(state.resolution === state[other(side)] && when < state.asked[`consejo-${side}`]);
}

const asked = (state, side, kind) => state.asked[`${kind}-${side}`] === state.week;

/**
 * What `side` can try this week: [{kind, target, probability, used, veto?}]. For
 * an alliance the target is its id, `probability` that somebody comes, `members`
 * how many could and `expected` how many would.
 * data = { countries, treaties }.
 */
export function options(state, side, data) {
  if (state.over) return [];
  const enemy = other(side);
  const accused = state[enemy];
  const inWar = new Set([...state.sides.attacker.members, ...state.sides.defender.members].map((m) => m.id));
  const outside = data.countries.filter((c) => !inWar.has(c.id));
  // The world reacts to the harm done to the people of who asks.
  const outcry = losses(state, side).civilians >= R.outcryFrom ? R.outcry : 0;
  const boycott = new Set(state.sides[enemy].boycott.map((b) => b.id));
  const byId = new Map(data.countries.map((c) => [c.id, c]));
  const list = [];
  const offer = (kind, target, probability, extra = {}) => list.push(
    { kind, target, probability, used: asked(state, side, kind), ...extra });

  const ends = line(state);
  if (ends) {
    offer('telefono', ends[enemy], answers(state, side));
    // Once they talk there is nothing to call for; a call that comes in can always be answered.
    if (state.hotline.left) list.at(-1).used = true;
    else if (state.hotline.ringing === enemy) list.at(-1).used = false;
  }
  // Who has already answered for itself does not answer again with its alliance.
  const near = new Set(byId.get(accused)?.borders ?? []);
  const fights = new Map(outside.filter((c) => c.milex > 0)
    .map((c) => [c.id, { odds: fightOdds(state, side, c, data.treaties, near.has(c.id)), used: answered(state, side, c.id) }]));
  for (const { id } of BLOCS) {
    const free = membersOf(id, data.treaties).filter((m) => fights.has(m));
    const open = free.filter((m) => !fights.get(m).used).map((m) => fights.get(m).odds);
    if (!free.length) continue;
    list.push({ kind: 'alianza', target: id, members: open.length, expected: open.reduce((sum, p) => sum + p, 0),
      probability: 1 - open.reduce((none, p) => none * (1 - p), 1), used: !open.length });
  }
  for (const [id, { odds: probability, used }] of fights) list.push({ kind: 'coalicion', target: id, probability, used });
  for (const c of outside) {
    if (!(c.milex > 0)) continue;
    const { odd, against } = willingness(state, side, c, data.treaties);
    const threatened = !against && (byId.get(accused)?.borders ?? []).includes(c.id) ? R.aidThreatened : 0;
    offer('ayuda', c.id, odds(R.aidBase + odd + threatened));
  }
  for (const id of MEDIATORS) {
    if (inWar.has(id) || !byId.has(id)) continue;
    const tied = [state.attacker, state.defender].some((p) => bond(data.treaties, id, p) === 'defense');
    offer('mediacion', id, odds(R.mediationBase - (tied ? R.mediationTies : 0)));
    if (state.mediator) list.at(-1).used = true;
  }
  for (const c of outside) {
    if (!(c.gdp > 0) || boycott.has(c.id)) continue;
    const { odd } = willingness(state, side, c, data.treaties);
    const extra = (state.condemned.includes(accused) ? R.sanctionCondemned : 0)
      + (state.resolution === accused ? R.sanctionResolution : 0) + outcry;
    offer('sanciones', c.id, odds(R.sanctionBase + odd + extra));
  }

  const blocked = veto(state, side, data.treaties);
  const victim = side === 'defender';
  offer('consejo', accused, blocked ? 0 : odds(R.councilBase + (victim ? R.councilVictim : -R.councilAggressor)),
    { veto: blocked });
  if (state.resolution === accused) list.at(-1).used = true;
  offer('asamblea', accused, odds(R.assemblyBase + (victim ? R.assemblyVictim : -R.assemblyAggressor) + outcry));
  if (state.condemned.includes(accused)) list.at(-1).used = true;
  return list;
}

// A steady number from 0 to 1 for this war, week and request.
function draw(state, text) {
  let mix = 0;
  for (const letter of text) mix = Math.imul(mix ^ letter.charCodeAt(0), 0x01000193);
  return makeRng(state.seed ^ mix ^ Math.imul(state.week + 1, 0x27d4eb2d))();
}

const lower = (side, amount) => { side.morale = Math.max(0, side.morale - amount); };

const all = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0]);

// Calls to fight the countries of an alliance that have not answered yet, or a single one.
function summon(next, side, { kind, target, probability }, state, data) {
  const bloc = kind === 'alianza' && blocOf(target);
  const offers = new Map(options(state, side, data).filter((o) => o.kind === 'coalicion' && !o.used).map((o) => [o.target, o.probability]));
  const called = (bloc ? membersOf(target, data.treaties) : [target]).filter((id) => offers.has(id));
  const came = [];
  for (const id of called) {
    next.asked[`combate-${id}-${side}`] = next.week;
    if (draw(next, `combate:${id}:${side}`) >= offers.get(id)) continue;
    join(next, side, id, data, { via: bloc ? bloc.name : CALLED, fights: true });
    came.push(`{${id}}`);
  }
  const friend = `{${next[side]}}`;
  next.log.push({ week: next.week, text: bloc
    ? came.length ? `${bloc.name}: ${came.length > 1 ? 'entran' : 'entra'} en la guerra ${all(came)}.` : `${bloc.name}: nadie más entra en la guerra al lado de ${friend}.`
    : came.length ? `${came[0]} entra en la guerra al lado de ${friend}.` : `{${target}} no entra en la guerra al lado de ${friend}.` });
  return { state: next, accepted: came.length > 0, probability };
}

/** Try one action: { state, accepted, probability }. `state` is not changed. */
export function act(state, side, { kind, target }, data) {
  const choice = options(state, side, data).find((o) => o.kind === kind && o.target === target);
  if (!choice || choice.used) return { state, accepted: false, probability: choice?.probability ?? 0 };
  const enemy = other(side);
  const next = cloneState(state);
  if (kind === 'alianza' || kind === 'coalicion') return summon(next, side, choice, state, data);
  next.asked[`${kind}-${side}`] = next.week;
  const accepted = draw(next, `${kind}:${target}:${side}`) < choice.probability;
  const log = (text) => next.log.push({ week: next.week, text });

  if (kind === 'telefono') talk(next, side, accepted);
  else if (kind === 'ayuda') {
    if (accepted) {
      join(next, side, target, data);
      log(`{${target}} acepta enviar material a {${next[side]}}.`);
    } else log(`{${target}} no envía material a {${next[side]}}.`);
  } else if (kind === 'mediacion') {
    if (accepted) {
      next.mediator = target;
      log(`{${target}} acepta mediar entre {${next.attacker}} y {${next.defender}}.`);
    } else log(`{${target}} prefiere no mediar.`);
  } else if (kind === 'sanciones') {
    if (accepted) {
      const gdp = data.countries.find((c) => c.id === target).gdp;
      next.sides[enemy] = { ...next.sides[enemy], boycott: [...next.sides[enemy].boycott, { id: target, gdp }] };
      log(`{${target}} impone sanciones a {${next[enemy]}}.`);
    } else log(`{${target}} no sanciona a {${next[enemy]}}.`);
  } else if (kind === 'consejo') {
    if (choice.veto) log(`{${choice.veto}} veta en el Consejo de Seguridad la resolución contra {${target}}.`);
    else if (accepted) {
      next.resolution = target;
      lower(next.sides[enemy], R.councilMorale);
      log(`El Consejo de Seguridad condena a {${target}} y exige el fin de la guerra.`);
    } else log(`El Consejo de Seguridad no aprueba la resolución contra {${target}}.`);
  } else if (kind === 'asamblea') {
    if (accepted) {
      next.condemned = [...next.condemned, target];
      lower(next.sides[enemy], R.assemblyMorale);
      log(`La Asamblea General condena a {${target}} (no obliga a nadie).`);
    } else log(`La Asamblea General no aprueba la condena a {${target}}.`);
  }
  return { state: next, accepted: accepted && !choice.veto, probability: choice.probability };
}
