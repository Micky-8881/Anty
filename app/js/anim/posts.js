// The headquarters on the map: all of the two main countries, and of each ally
// the one by the war. Pure.
import { dist } from './paths.js';
import { fighting, FRAME_KM } from './theatre.js';

const BY_THE_WAR = 1.2 * FRAME_KM;

/**
 * [{ id, side, member, branch, name, place, lng, lat, capital, main }]; `main` is
 * the one of its branch closest to the front. One abroad does not count if its
 * host is an enemy.
 */
export function postsOf(state, data, front) {
  const teams = { attacker: fighting(state.sides.attacker), defender: fighting(state.sides.defender) };
  return ['attacker', 'defender'].flatMap((side) => {
    const enemies = new Set(teams[side === 'attacker' ? 'defender' : 'attacker'].map((m) => m.id));
    return teams[side].flatMap(({ id, role }) => {
      const own = (data.posts?.[id] ?? []).map((post, i) => ({ post, i,
        km: Math.min(...front.map((spot) => dist(spot, [post.lng, post.lat]))) }))
        .filter(({ post }) => !enemies.has(post.host)).sort((a, b) => a.km - b.km);
      const shown = role === 'principal' ? own : own.slice(0, 1).filter(({ km }) => km < BY_THE_WAR);
      return shown.map(({ post, i }, k) => ({ id: `${id}:${i}`, side, member: id, branch: post.branch, name: post.name,
        place: post.place, lng: post.lng, lat: post.lat, capital: Boolean(post.capital),
        main: shown.findIndex((other) => other.post.branch === post.branch) === k }));
    });
  });
}
