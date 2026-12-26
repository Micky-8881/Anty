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

// What each member has lost in the last week, from the running totals.
function lastWeek(state, key) {
  const [before, last] = [state.history.at(-2)?.members, state.history.at(-1)?.members];
  // Those of a bomb without radiation have an explosion of their own.
  const apart = key === 'soldiers' ? state.history.at(-1)?.bomb?.hurt : null;
  return (id) => (last?.[id]?.[key] ?? 0) - (before?.[id]?.[key] ?? 0) - (apart?.[id] ?? 0);
}

const nearest = (list, at) => list.reduce((best, x) => (!best || dist(x.at, at) < dist(best.at, at) ? x : best), null);

/**
 * [{ side, member, kind, lost, at, from, start, size, says, first, sub }] for a
 * scene that already has its icons: who lost, 'ground' | 'air' | 'sea', how much
 * in the week, where, where the shot came from (or null), at what moment and how
 * large it looks. One explosion for each country and kind `says` how much was
 * lost. Of the ships lost, the enemy's submarines take the part they are of its
 * vessels; `sub` is the one that closes in to do it. In the week of the `first`
 * strike the defender is hit before it answers, and its aircraft at their bases.
 * `bomb` is the level of the bomb without radiation (engine/bomb.js) that caused it, if one did.
 */
export function hitsOf(state, scene, teams, stations, gap, { dry = () => false, home = null } = {}) {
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
        if (first) hit.from ??= launchers.length ? pick(launchers, i) : stations.get(state.attacker) ?? home;
        hits.push(hit);
      }
    };
    const raids = scene.air.filter((f) => f.side === enemy && !f.lag);
    const own = (list, member) => {
      const mine = list.filter((icon) => icon.side === side && icon.member === member);
      return mine.length ? mine : list.filter((icon) => icon.side === side);
    };
    const pick = (list, i) => (list.length ? list[Math.floor(fract((i + 0.5) * GOLDEN) * list.length)] : null);

    book('ground', 'soldiers', scene.unit.soldiers, (member, i) => {
      // By turns, where a raid of the enemy arrives and where the troops are.
      const raid = i % 2 ? pick(raids, i) : null;
      if (raid) return { at: raid.to, start: over(raid) };
      const troop = pick(own(scene.troops, member), i);
      return { at: troop ? shifted(troop.at, 0.3 * gap, 0.25 * gap) : scene.front[i % scene.front.length] };
    });
    book('air', 'aircraft', scene.unit.aircraft, (member, i) => {
      const field = first ? pick(fields(side).filter((b) => b.member === member), i) : null;
      if (field) return { at: shifted([field.lng, field.lat], 10 - 5 * i, 8 * (i % 2) - 4) };
      const flight = pick(own(scene.air, member), i);
      if (!flight) return { at: scene.front[i % scene.front.length] };
      return { at: shifted(between(flight.from, flight.to, 0.86), ...flight.off), start: over(flight) };
    });
    const above = scene.fleets.filter((f) => f.side === enemy);
    const below = scene.subs.filter((s) => s.side === enemy && s.shape === 'sub');
    book('sea', 'ships', scene.unit.ships, (member, i) => {
      const ship = pick(own(scene.fleets, member), i);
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
  const { bomb } = state.history.at(-1) ?? {};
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
