// Where the war is: the land already occupied, the front, where the units of
// each army stand and what its aircraft attack. Pure.
import { clamp, fract, dist, between, shifted } from './paths.js';

export const FRAME_KM = 1100; // what the map shows around the front
const FRAME_SHARE = 0.6; // and how much of the invaded country, at most
const GOLDEN = 0.618034;
const MOST_UNITS = 40; // per army

export const fighting = (side) => side.members.filter((m) => m.role !== 'socio');

// Who opens the front: the attacker or, if it has no way by land, its strongest ally that does.
function opener({ sides: { attacker } }) {
  const [principal] = attacker.members;
  if (principal.access.land) return principal;
  const across = fighting(attacker).filter((m) => m.access.land && m.ground.initial > 0);
  return across.reduce((best, m) => (m.ground.initial > best.ground.initial ? m : best), across[0] ?? principal);
}

// Where the attackers set out from and the outline of the invaded country, the nearest first.
function approach(state, data) {
  const byId = new Map(data.countries.map((c) => [c.id, c]));
  const at = (id) => [byId.get(id).lng, byId.get(id).lat];
  const outline = (id) => (data.points?.[id]?.map(([lat, lng]) => [lng, lat])) ?? [at(id)];
  const { id, access } = opener(state);
  const from = access.land ? outline(access.via ?? id)
    : [access.route ? access.route.path.at(-1) : at(id)];
  const reach = outline(state.defender)
    .map((point) => ({ point, km: Math.min(...from.map((q) => dist(point, q))) }))
    .sort((a, b) => a.km - b.km).map(({ point }) => point);
  return { at, reach, landing: access.route && !access.land && !access.via ? from[0] : reach[0] };
}

const grounds = new WeakMap(); // land → key → the patches of a country and the reach of an advance
/** The land of a country from some `entry` points: its patches, the nearest first, and how far a share of it reaches. */
export function soil(id, entry, { land }, key = `${id}|${entry}`) {
  if (!grounds.has(land)) grounds.set(land, new Map());
  const known = grounds.get(land);
  if (!known.has(key)) {
    known.set(key, {
      entry,
      reach: land.reach(id, entry),
      patches: land.patches(id).map((patch) => ({ ...patch, km: Math.min(...entry.map((p) => dist(p, patch.at))) }))
        .sort((a, b) => a.km - b.km),
    });
  }
  return known.get(key);
}

/**
 * The land of the invaded country from where the attackers come in: across the
 * border, their own or that of the country they go through, or from the port
 * where they land. A war that was already going on has its real front, and a part
 * of what is occupied can lie outside what the map draws as that country.
 * Null if it is too small for the map.
 */
export function invaded(state, data, landing = null) {
  const { land } = data;
  if ((land?.patches(state.defender).length ?? 0) < 10) return null;
  const { borders } = data.countries.find((c) => c.id === state.defender);
  const { access } = opener(state);
  const neighbours = [...new Set([...fighting(state.sides.attacker).map((m) => m.id), access.via])]
    .filter((id) => borders.includes(id));
  const border = access.land || access.via ? land.border(state.defender, neighbours) : [];
  const { front } = state;
  const entry = front?.from ?? (border.length ? border : [landing ?? approach(state, data).landing]);
  const ground = soil(state.defender, entry, data, `${state.defender}|${front ? 'front' : border.length ? neighbours : entry}`);
  const outside = front?.apart ?? 0;
  // In a campaign a part of the country can be held already: the war is for the rest.
  const had = data.held?.[state.defender] ?? 0;
  return { ...ground, reach: (share) => ground.reach(Math.max(0, (had + (1 - had) * share - outside) / (1 - outside))), border, neighbours };
}

// The first places of a list that are at least `apart` km from each other and from `others`.
function spread(list, apart, others = []) {
  const picked = [];
  for (const spot of list) {
    if (picked.length === MOST_UNITS) break;
    if ([...others, ...picked].every((other) => dist(other, spot) >= apart)) picked.push(spot);
  }
  return picked;
}

/**
 * Where the war is: `occupied` is the land of the invaded country within `km`
 * of the `entry` points, as much of it as the war says, `label` a place in
 * the middle of it (null without any) and `spots` more of them; `front`, 8 points of the
 * land still free next to it; `near`, the land the map shows; target[side](i),
 * what its aircraft attack. `deploy(apart)` gives stand[side](i), where the units
 * of each army are, `apart` km from each other, and how many attackers fit on the
 * land they hold. A country too small for the map has only its outline or its centre.
 */
export function theatre(state, data) {
  const { access } = state.sides.attacker.members[0];
  const { at, reach, landing } = approach(state, data);
  const base = { at, port: access.port ?? state.defender, landing: access.land ? null : access.route?.to ?? null };

  const ground = invaded(state, data, landing);
  if (!ground) {
    const centre = at(state.defender);
    const deep = clamp(state.control * 0.9, 0, 0.95);
    const line = (side) => (i) => between(reach[i % Math.min(8, reach.length)], centre,
      clamp(deep + (side === 'attacker' ? -0.02 : 0.15) + Math.floor(i / 8) * 0.04, 0, 0.98));
    return { ...base, occupied: { km: 0, entry: [], label: null, spots: [] }, front: reach.slice(0, 8), near: [...reach.slice(0, 8), centre],
      target: { attacker: line('defender'), defender: line('attacker') },
      deploy: () => ({ held: Infinity, stand: { attacker: line('attacker'), defender: line('defender') } }) };
  }

  const { patches, border, entry } = ground;
  const km = ground.reach(state.control);
  const firm = patches.filter((p) => p.weight >= 0.4);
  const ours = firm.filter((p) => p.km <= km).map((p) => p.at).reverse(); // from the front line backwards
  const theirs = firm.filter((p) => p.km > km).map((p) => p.at);
  const beach = firm[0].at;

  function deploy(apart) {
    const held = spread(ours, apart);
    const free = spread(theirs, apart, held);
    // With more units than places, they double up a little apart.
    const stack = (list, i) => {
      const spot = list[i % list.length];
      const layer = Math.floor(i / list.length);
      const off = 0.3 * apart * layer;
      return layer ? shifted(spot, off * Math.cos(2.4 * i), off * Math.sin(2.4 * i)) : spot;
    };
    // Before crossing the border an army waits on its own side of it, in as many rows as it takes.
    const outside = [];
    for (const far of border.length ? [1.6, 2.2, 3, 4, 5.5, 7.5] : []) {
      for (let i = 0; i < 30 && outside.length < MOST_UNITS / 2; i++) {
        const point = border[Math.floor(fract((i + 0.5) * GOLDEN) * border.length)];
        const inside = patches.slice(0, 80).reduce((best, p) => (dist(p.at, point) < dist(best.at, point) ? p : best));
        const spot = between(inside.at, point, far);
        if (outside.every((other) => dist(other, spot) >= apart) && ground.neighbours.some((id) => data.land.holds(id, spot))) {
          outside.push(spot);
        }
      }
    }
    return {
      // Attackers without room on the land they hold wait across the border or, if
      // they came by sea, fight for the next `contested` places.
      held: held.length,
      stand: {
        attacker: (i) => {
          if (i < held.length) return held[i];
          if (outside.length) return stack(outside, i - held.length);
          return free[i - held.length] ?? stack([beach], i);
        },
        defender: (i, contested = 0) => stack(free.length > contested ? free.slice(contested) : [beach], i),
      },
    };
  }

  const strike = (list, share) => (i) => (list.length
    ? list[Math.floor(fract(i * GOLDEN) * Math.max(1, list.length * share))] : beach);
  const line = theirs.length ? theirs.slice(0, 40) : [beach];
  const near = patches.filter((p) => p.km <= Math.min(FRAME_KM, ground.reach(FRAME_SHARE))).map((p) => p.at);
  return {
    ...base,
    occupied: { km, entry, label: ours[Math.floor(ours.length / 2)] ?? null, spots: ours },
    front: Array.from({ length: 8 }, (_, i) => line[Math.floor((i * line.length) / 8)]),
    near: near.length ? near : [beach],
    target: { attacker: strike(theirs, 0.35), defender: strike(ours.length ? ours : theirs, ours.length ? 0.35 : 0.1) },
    deploy,
  };
}
