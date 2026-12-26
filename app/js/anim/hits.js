// The explosions of the week: as many as the losses say, and none if there were
// none. Pure.
import { fract, dist, between, shifted } from './paths.js';

const GOLDEN = 0.618034;
const MOST = 5; // of each kind, per side
const EACH = 4; // explosions for the losses that an icon of the map stands for
const SIZE = { least: 0.8, most: 1.5, grows: 0.3 }; // of an explosion, with what it stands for
// Parts of the week: the first strike lands within these, and it is answered after.
const STRIKE = { from: 0.14, to: 0.4 };
const ANSWER = 0.5;
const BOMB = { start: 0.3, least: 1.6, grows: 2 }; // moment of the week, and size with its power
// The missiles of a campaign: how what they hit shows and is counted, when they arrive, one after another, and how large they look.
const SALVO = { ground: ['ground', 'soldiers'], navy: ['sea', 'ships'], air: ['air', 'aircraft'], works: ['works', null] };
const PLACES = ['land', 'sea', 'air'];
const VOLLEY = { from: 0.24, to: 0.62, most: 6, size: 1.1 };

// What each member has lost in the last week, from the running totals.
function lastWeek(state, key) {
  const [before, last] = [state.history.at(-2)?.members, state.history.at(-1)?.members];
  // Those of a bomb without radiation have an explosion of their own.
  const { bomb, salvos = [] } = state.history.at(-1) ?? {};
  // And so do the missiles.
  const apart = [...(key === 'soldiers' && bomb ? [bomb.hurt] : []), ...salvos.filter(({ what }) => SALVO[what][1] === key).map(({ hurt }) => hurt)];
  return (id) => (last?.[id]?.[key] ?? 0) - (before?.[id]?.[key] ?? 0) - apart.reduce((sum, hurt) => sum + (hurt[id] ?? 0), 0);
}

// One of a list for each number, far from the one before.
const pickOf = (list, i) => (list.length ? list[Math.floor(fract((i + 0.5) * GOLDEN) * list.length)] : null);

/** The points of the map where a side has what launches from 'land', 'sea' or 'air': [[lng, lat]]. */
export function padsOf(scene, side, from) {
  const mine = (list) => list.filter((icon) => icon.side === side);
  if (from === 'sea') return mine([...scene.fleets, ...scene.carriers, ...scene.subs]).map(({ at }) => at);
  if (from === 'air') return mine(scene.air).filter((flight) => flight.to).map((flight) => between(flight.from, flight.to, 0.35));
  return [...mine(scene.troops).map(({ at }) => at), ...mine(scene.posts).map(({ lng, lat }) => [lng, lat])];
}

const nearest = (list, at) => list.reduce((best, x) => (!best || dist(x.at, at) < dist(best.at, at) ? x : best), null);

/**
 * [{ side, member, kind, lost, at, from, start, size, says, first, sub }] for a
 * scene that already has its icons: who lost, 'ground' | 'air' | 'sea' | 'works' (the part of its arms factories), how much
 * in the week, where, where the shot came from (or null), at what moment and how
 * large it looks. One explosion for each country and kind `says` how much was
 * lost. Of the ships lost, the enemy's submarines take the part they are of its
 * vessels; `sub` is the one that closes in to do it. In the week of the `first`
 * strike the defender is hit before it answers, and its aircraft at their bases.
 * `bomb` is the level of the bomb without radiation (engine/bomb.js) that caused it, if one did,
 * and `missile` the type of the missiles of a campaign (engine/salvo.js), that come from where they were launched and
 * fall where they were told to. `zones` gives the industrial areas drawn for a country.
 */
export function hitsOf(state, scene, teams, stations, gap, { dry = () => false, home = null, zones = () => [] } = {}) {
  const hits = [];
  const over = (flight) => fract(0.5 - flight.offset + flight.lag); // when it is over its target
  const opening = state.week > 0 && state.struck === state.week;
  const fields = (side) => scene.bases.filter((b) => b.side === side);
  // Where the first strike takes off from: the attacker's bases and ships.
  const launchers = !opening ? [] : [...fields('attacker').map((b) => [b.lng, b.lat]),
    ...[...scene.carriers, ...scene.fleets].filter((ship) => ship.side === 'attacker').map((ship) => ship.at)];
  for (const side of ['attacker', 'defender']) {
    const enemy = side === 'attacker' ? 'defender' : 'attacker';
    const first = opening && side === 'defender';
    const timed = (start, i) => (first ? STRIKE.from + (STRIKE.to - STRIKE.from) * fract((i + 0.5) * GOLDEN)
      : opening ? ANSWER + (1 - ANSWER) * 0.8 * start : start);
    const book = (kind, key, unit, spots) => {
      const lost = lastWeek(state, key);
      const hurt = teams[side].filter(({ id }) => lost(id) > 0).sort((a, b) => lost(b.id) - lost(a.id));
      const total = hurt.reduce((sum, { id }) => sum + lost(id), 0);
      if (total < 0.5) return;
      const n = Math.max(1, Math.min(MOST, Math.round((EACH * total) / unit)));
      const size = Math.max(SIZE.least, Math.min(SIZE.most, ((EACH * total) / unit / n) ** SIZE.grows));
      for (let i = 0; i < n; i++) {
        // The hardest hit first; each one where it has something.
        const member = hurt[i % Math.min(hurt.length, n)].id;
        const spot = spots(member, i);
        if (!spot) continue;
        const hit = { side, member, kind, lost: lost(member), from: null, start: fract(0.15 + i * GOLDEN), ...spot, size,
          says: !hits.some((h) => h.side === side && h.member === member && h.kind === kind), first };
        hit.start = timed(hit.start, i);
        if (first) hit.from ??= launchers.length ? pickOf(launchers, i) : stations.get(state.attacker) ?? home;
        hits.push(hit);
      }
    };
    const raids = scene.air.filter((f) => f.side === enemy && !f.lag);
    const own = (list, member) => {
      const mine = list.filter((icon) => icon.side === side && icon.member === member);
      return mine.length ? mine : list.filter((icon) => icon.side === side);
    };

    book('ground', 'soldiers', scene.unit.soldiers, (member, i) => {
      // By turns, where a raid of the enemy arrives and where the troops are.
      const raid = i % 2 ? pickOf(raids, i) : null;
      if (raid) return { at: raid.to, start: over(raid) };
      const troop = pickOf(own(scene.troops, member), i);
      return { at: troop ? shifted(troop.at, 0.3 * gap, 0.25 * gap) : scene.front[i % scene.front.length] };
    });
    book('air', 'aircraft', scene.unit.aircraft, (member, i) => {
      const field = first ? pickOf(fields(side).filter((b) => b.member === member), i) : null;
      if (field) return { at: shifted([field.lng, field.lat], 10 - 5 * i, 8 * (i % 2) - 4) };
      const flight = pickOf(own(scene.air, member), i);
      if (!flight) return { at: scene.front[i % scene.front.length] };
      return { at: shifted(between(flight.from, flight.to, 0.86), ...flight.off), start: over(flight) };
    });
    const above = scene.fleets.filter((f) => f.side === enemy);
    const below = scene.subs.filter((s) => s.side === enemy && s.shape === 'sub');
    book('sea', 'ships', scene.unit.ships, (member, i) => {
      const ship = pickOf(own(scene.fleets, member), i);
      const at = ship?.at ?? stations.get(member) ?? [...stations.values()][0];
      if (!at) return null;
      // By turns through the weeks, as many as their part.
      const dive = fract((MOST * state.week + i) * GOLDEN) * (below.length + above.length) < below.length;
      const sub = dive ? nearest(below.filter((s) => !hits.some((hit) => hit.sub === s)), at) : null;
      if (!sub) return { at, from: nearest(above, at)?.at ?? null };
      const near = between(at, sub.at, Math.min(1, (1.6 * gap) / Math.max(1, dist(at, sub.at))));
      return { at, sub, from: dry(near) ? sub.at : near };
    });
  }
  const { bomb, salvos = [] } = state.history.at(-1) ?? {};
  for (const { by, from, what, at: told, kind: missile, n, hurt } of salvos) {
    const side = by === 'attacker' ? 'defender' : 'attacker';
    const [kind, unit] = SALVO[what];
    const struck = Object.entries(hurt).filter(([, lost]) => lost > 0).sort((a, b) => b[1] - a[1]);
    if (!struck.length) continue;
    const pads = padsOf(scene, by, from);
    const has = { ground: scene.troops, sea: scene.fleets,
      air: scene.bases.map((b) => ({ side: b.side, member: b.member, at: [b.lng, b.lat] })),
      works: struck.flatMap(([member]) => zones(member).map((at) => ({ side, member, at }))) }[kind].filter((icon) => icon.side === side);
    const drawn = Math.min(VOLLEY.most, Math.max(2, Math.round(1.5 * Math.log2(1 + n)))); // more missiles, more explosions, but not one for each
    const total = struck.reduce((sum, [, lost]) => sum + lost, 0);
    for (let i = 0; i < drawn; i++) {
      const [member, lost] = struck[i % struck.length];
      const own = has.filter((icon) => icon.member === member);
      const spot = told ?? pickOf(own.length ? own : has, i)?.at ?? scene.front[i % scene.front.length] ?? stations.get(member);
      if (!spot) break;
      hits.push({ side, member, kind, lost, at: shifted(spot, gap * (0.7 * fract(i * GOLDEN) - 0.35), gap * (0.7 * fract((i + 3) * GOLDEN) - 0.35)),
        from: pickOf(pads, i) ?? stations.get(state[by]) ?? home, start: VOLLEY.from + ((VOLLEY.to - VOLLEY.from) * (i + 0.3 * PLACES.indexOf(from))) / drawn,
        size: Math.max(SIZE.least, Math.min(SIZE.most, VOLLEY.size * (unit ? (total / scene.unit[unit]) ** SIZE.grows : 1))), says: i < struck.length, first: false, missile });
    }
  }
  if (bomb) {
    const side = bomb.by === 'attacker' ? 'defender' : 'attacker';
    const [[member, lost] = [state[side], 0]] = Object.entries(bomb.hurt).sort((a, b) => b[1] - a[1]);
    const at = scene.troops.find((icon) => icon.side === side && icon.member === member)?.at ?? scene.front[0];
    if (at) {
      hits.push({ side, member, kind: 'ground', lost, at, from: null, start: BOMB.start, size: BOMB.least + BOMB.grows * bomb.power,
        says: true, first: false, bomb: bomb.level });
    }
  }
  return hits;
}
