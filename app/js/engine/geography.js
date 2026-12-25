// Who can reach whom: land and sea routes, travel time and forces already nearby.
import { R } from './params.js';
import { distanceKm } from './geodesy.js';
import { seaRoute } from './sea.js';

export { distanceKm };

const cache = new WeakMap(); // outline pair → distance, per data set

// Outline of a place; a country the map does not draw is its centre point.
function outline(id, data, fallback) {
  const points = data.points?.[id];
  if (points) return points.map(([lat, lng]) => ({ lat, lng }));
  const place = data.byId[id] ?? fallback;
  return place ? [{ lat: place.lat, lng: place.lng }] : [];
}

// Shortest distance between two territories.
export function gapKm(a, b, data, fallback) {
  if (a === b || data.byId[a]?.borders.includes(b)) return 0;
  if (!cache.has(data.points)) cache.set(data.points, new Map());
  const known = cache.get(data.points);
  const key = `${a}>${b}`;
  if (!known.has(key)) {
    const from = outline(a, data, fallback);
    const to = outline(b, data, fallback);
    let best = Infinity;
    for (const p of from) for (const q of to) best = Math.min(best, distanceKm(p, q));
    known.set(key, best);
  }
  return known.get(key);
}

// The way by land through friendly territory: how many countries are crossed
// and from which one the last border is. Null if there is none.
function landWay(from, to, byId, friends) {
  let frontier = [from];
  const seen = new Set([from]);
  for (let steps = 0; frontier.length; steps++) {
    const next = [];
    for (const id of frontier) {
      for (const neighbour of byId[id]?.borders ?? []) {
        if (neighbour === to) return { steps, last: id };
        if (!seen.has(neighbour) && friends.has(neighbour)) {
          seen.add(neighbour);
          next.push(neighbour);
        }
      }
    }
    frontier = next;
  }
  return null;
}

/**
 * How `country` gets to the war in `theater` (both country records).
 * data = { byId, bases, points, friends, sea } — friends are the ids whose
 * territory may be crossed or whose ports may be used; with `sea` (the network
 * of shipping lanes) the voyage is measured along it, else in a straight line.
 * `hosts` are the friends that fight on the side of who attacks: they lend their
 * air bases and, next to the theater, their ports.
 * `via` is the third country from whose land the war is entered, or null.
 */
export function access(country, theater, data) {
  const friends = new Set(data.friends ?? []);
  const crossing = landWay(country.id, theater.id, data.byId, friends);
  const land = crossing !== null;
  const hosts = (data.hosts ?? []).filter((id) => id !== country.id && id !== theater.id);
  const nextDoor = (ids) => theater.borders.map((id) => data.byId[id]).find((c) => c && ids.has(c.id) && !c.landlocked);
  const port = (!land && nextDoor(new Set(hosts))) || (theater.landlocked ? nextDoor(friends) : theater);
  const sea = !country.landlocked && Boolean(port);

  const route = sea && data.sea ? seaRoute(data.sea, [country.id], port.id) : null;
  const km = route?.km ?? Math.round(distanceKm(country, port ?? theater));
  let weeks = 0;
  if (land) weeks = crossing.steps;
  else if (sea) {
    weeks = Math.max(1, Math.ceil(km / R.seaKmPerWeek)) + (port === theater ? 0 : 1);
  }

  const bases = (data.bases ?? []).filter((base) => base.owner === country.id);
  const within = (base, km) => gapKm(base.host, theater.id, data, base) <= km;
  const inTheater = bases.filter((base) => within(base, R.theaterKm));
  const basedTroops = inTheater.reduce((sum, base) => sum + base.troops, 0);
  const basedGround = inTheater.reduce((sum, base) => sum + base.army + base.marines, 0);
  const airHome = gapKm(country.id, theater.id, data) <= R.airRangeKm;
  const airNear = airHome || hosts.some((id) => gapKm(id, theater.id, data) <= R.airRangeKm)
    || bases.some((base) => base.air > 0 && within(base, R.airRangeKm));
  const last = land ? crossing.last : port?.id;
  const via = last && last !== country.id && last !== theater.id ? last : null;
  return { land, sea, weeks, km, route, port: port?.id ?? null, via, basedTroops, basedGround, airHome, airNear };
}
