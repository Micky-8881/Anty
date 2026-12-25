// The land of a campaign on the map: the countries taken whole and the strips
// of others, next to the empire. Pure.
import { dist } from './paths.js';
import { soil } from './theatre.js';

const LEAST = 10; // patches of a country that the map can cut
const WHOLE = 1 - 1e-9;

/**
 * What the realm holds: [{ id, share, whole, entry, km }]. Of a country held in
 * part, the land within `km` of the `entry` points: the border with the empire
 * or, without one, the nearest coast.
 */
export function holdings({ you, lands }, data) {
  const own = [you, ...Object.keys(lands).filter((id) => lands[id].share >= WHOLE)];
  const place = (id) => data.countries.find((c) => c.id === id);
  const outline = (id) => data.points?.[id]?.map(([lat, lng]) => [lng, lat]) ?? [[place(id).lng, place(id).lat]];
  return Object.entries(lands).map(([id, { share }]) => {
    if (share >= WHOLE) return { id, share, whole: true, entry: [], km: 0 };
    if (data.land.patches(id).length < LEAST) return { id, share, whole: false, entry: [], km: 0 };
    const neighbours = own.filter((other) => place(id).borders.includes(other));
    const border = neighbours.length ? data.land.border(id, neighbours) : [];
    const from = border.length ? [] : own.flatMap(outline);
    const far = (point) => Math.min(...from.map((q) => dist(point, q)));
    const entry = border.length ? border : [outline(id).reduce((best, p) => (far(p) < far(best) ? p : best))];
    return { id, share, whole: false, entry, km: soil(id, entry, data, `${id}|empire|${border.length ? neighbours : entry}`).reach(share) };
  });
}
