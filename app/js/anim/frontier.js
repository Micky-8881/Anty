// The land that changes hands at the peace table: a strip of the country that
// lost, next to where the winner comes from. Pure.
import { invaded, soil } from './theatre.js';
import { dist } from './paths.js';

const LEAST = 10; // patches of a country that the map can cut

// Who defended itself and won takes land across the border or, without one, on the nearest coast.
function pushedBack({ attacker, defender }, data) {
  const { land, countries, points } = data;
  if ((land?.patches(attacker).length ?? 0) < LEAST) return null;
  const border = land.border(attacker, [defender]);
  if (border.length) return soil(attacker, border, data);
  const place = (id) => countries.find((c) => c.id === id);
  const outline = (id) => points?.[id]?.map(([lat, lng]) => [lng, lat]) ?? [[place(id).lng, place(id).lat]];
  const own = outline(defender);
  const far = (point) => Math.min(...own.map((q) => dist(point, q)));
  return soil(attacker, [outline(attacker).reduce((best, p) => (far(p) < far(best) ? p : best))], data);
}

/**
 * The part `share` (0 to 1) of the country that lost: { id (that country), side
 * (who keeps it), share, entry and km (the land within so many km of those
 * points), label and spots (a place in the middle of it, and more) }. Null if
 * there is none or the country is too small to be drawn.
 */
export function frontier(state, data, share) {
  if (!state.peace || !(share > 0)) return null;
  const { winner } = state.peace;
  const found = winner === 'attacker' ? invaded(state, data) : pushedBack(state, data);
  if (!found) return null;
  const { entry, patches } = found;
  const km = found.reach(share);
  const spots = patches.filter((p) => p.weight >= 0.4 && p.km <= km).map((p) => p.at);
  return { id: state[winner === 'attacker' ? 'defender' : 'attacker'], side: winner, share, entry, km,
    label: spots[Math.floor(spots.length / 2)] ?? null, spots };
}
