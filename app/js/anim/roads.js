// The roads by which troops go to the front over land, and the columns of tanks
// and trucks on them. Pure.
import { dist, track, along, clamp } from './paths.js';

const PACE = 30; // km between the points of a road that are looked at
export const MARCHES = 3; // columns of a country, at most
const LEAST = 3; // vehicles of a column of one of the two main countries
const LONGEST = 12; // vehicles of a country on the road
const STEP = 0.95; // from one vehicle to the next, in gaps between icons
const SHORT = 0.8; // of the front: where the first one stops, in gaps
const NEAR = 2.5; // gaps: a command closer than this to the front sends nobody by road, if there is another

/** Where the columns of a country set out: its land commands closest to the front or, without data, `centre`. */
export function depots(posts, front, gap, centre) {
  const away = (post) => Math.min(...front.map((spot) => dist(spot, [post.lng, post.lat])));
  const own = (posts ?? []).filter((post) => !post.host);
  const land = own.filter((post) => post.branch === 'land');
  const list = (land.length ? land : own.slice(0, 1)).map((post) => ({ at: [post.lng, post.lat], km: away(post) }))
    .sort((a, b) => a.km - b.km);
  const far = list.filter(({ km }) => km > NEAR * gap);
  return (far.length ? far : list).slice(0, MARCHES).map(({ at }) => at).concat(list.length ? [] : [centre]);
}

/**
 * The road through some places. It starts where the last stretch of dry land
 * begins, and stops a little before the end, where the troops already are.
 */
function road(stops, gap, dry) {
  const whole = track(stops);
  const end = whole.total - Math.min(SHORT * gap, 0.3 * whole.total);
  let start = 0;
  if (dry) {
    start = end;
    while (start > 0 && dry(along(whole, Math.max(0, start - PACE)))) start = Math.max(0, start - PACE);
    // On an island or a coast there may be nothing to go along.
    if (end - start < gap) start = Math.max(0, end - gap);
  }
  const between = whole.points.filter((_, i) => whole.km[i] > start && whole.km[i] < end);
  return track([along(whole, start), ...between, along(whole, end)]);
}

/**
 * The columns that take `icons` vehicles from the `from` places to the front:
 * [{ way, shape, behind }], `behind` as a part of the way. `via` is a place on
 * the way or null, and `spots` where the units of their army are: each column
 * goes to the closest one that no other column takes, so that it does not cross
 * the land of the enemy.
 */
export function columnsOf({ from, via, spots, icons, main, armoured, gap, dry }) {
  const n = main ? clamp(icons, LEAST, LONGEST) : icons;
  const roads = Math.min(from.length, Math.max(1, Math.floor(n / LEAST)));
  const free = [...spots];
  const ways = from.slice(0, roads).map((at) => {
    const last = via ?? at;
    const target = free.reduce((best, spot) => (dist(spot, last) < dist(best, last) ? spot : best));
    if (free.length > 1) free.splice(free.indexOf(target), 1);
    return road([at, ...(via ? [via] : []), target], gap, dry);
  });
  const longest = Math.ceil(n / roads);
  return Array.from({ length: n }, (_, i) => {
    const way = ways[i % roads];
    const place = Math.floor(i / roads);
    const step = Math.min(STEP * gap, (0.6 * way.total) / longest);
    // Two tanks for each truck.
    return { way, shape: armoured && place % 3 !== 2 ? 'tank' : 'truck', behind: way.total > 0 ? (place * step) / way.total : 0 };
  });
}
