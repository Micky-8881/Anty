// The explosions of the week: as many as the losses say, and none if there were
// none. Pure.
import { fract, dist, between, shifted } from './paths.js';

const GOLDEN = 0.618034;
const MOST = 5; // of each kind, per side

// What each member has lost in the last week, from the running totals.
function lastWeek(state, key) {
  const [before, last] = [state.history.at(-2)?.members, state.history.at(-1)?.members];
  return (id) => (last?.[id]?.[key] ?? 0) - (before?.[id]?.[key] ?? 0);
}

const nearest = (list, at) => list.reduce((best, x) => (!best || dist(x.at, at) < dist(best.at, at) ? x : best), null);

/**
 * [{ side, member, kind, lost, at, from, start, sub }] for a scene that already
 * has its icons: who lost, 'ground' | 'air' | 'sea', how much in the week, where,
 * where the shot came from (or null) and at what moment. Of the ships lost, the enemy's
 * submarines take the part they are of its vessels; `sub` is the one that
 * closes in to do it.
 */
export function hitsOf(state, scene, teams, stations, gap, dry = () => false) {
  const hits = [];
  const over = (flight) => fract(0.5 - flight.offset + flight.lag); // when it is over its target
  for (const side of ['attacker', 'defender']) {
    const enemy = side === 'attacker' ? 'defender' : 'attacker';
    const book = (kind, key, unit, spots) => {
      const lost = lastWeek(state, key);
      const hurt = teams[side].filter(({ id }) => lost(id) > 0).sort((a, b) => lost(b.id) - lost(a.id));
      const total = hurt.reduce((sum, { id }) => sum + lost(id), 0);
      if (total < 0.5) return;
      const n = Math.max(1, Math.min(MOST, Math.round((2 * total) / unit)));
      for (let i = 0; i < n; i++) {
        // The hardest hit first; each one where it has something.
        const member = hurt[i % Math.min(hurt.length, n)].id;
        const spot = spots(member, i);
        if (spot) hits.push({ side, member, kind, lost: lost(member), from: null, start: fract(0.15 + i * GOLDEN), ...spot });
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
  return hits;
}
