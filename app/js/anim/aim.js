// Where the missiles of a campaign can be told to fall: what the enemy has on
// the map, and which of it is hit when a point is touched. The arms factories
// are drawn by the game somewhere in their country: they are not real places. Pure.
import { AIMS, works } from '../engine/salvo.js';
import { fighting, other } from '../engine/roster.js';
import { spots } from './park.js';
import { dist } from './paths.js';

const ZONES = 5; // industrial areas drawn for each country that makes arms
const LOOSE = 150; // km from something to where they can still fall because of it

/** The industrial areas of a country, as the game draws them: [[lng, lat]]. */
export const zones = (id, data) => spots(id, ZONES, data);

/** All that the enemy of `side` has: [{ what (of AIMS), who, at, name }], from a scene of the map; `name` only of a base or a port. */
export function marks(war, scene, data, side) {
  const enemy = other(side);
  const theirs = (list) => list.filter((icon) => icon.side === enemy);
  return [
    ...theirs(scene.troops).map(({ member, at }) => ({ what: 'ground', who: member, at, name: null })),
    ...theirs([...scene.fleets, ...scene.carriers]).map(({ member, at }) => ({ what: 'navy', who: member, at, name: null })),
    ...fighting(war.sides[enemy]).flatMap((m) => [
      ...(data.sea?.ports[m.id] ?? []).map(([name, lng, lat]) => ({ what: 'navy', who: m.id, at: [lng, lat], name })),
      ...(data.airbases?.[m.id] ?? []).map(([name, lat, lng]) => ({ what: 'air', who: m.id, at: [lng, lat], name })),
      ...(works(m) > 0 ? zones(m.id, data).map((at) => ({ what: 'works', who: m.id, at, name: null })) : []),
    ]),
  ];
}

/** Which `mark` is hit by who touches the map at a point, `reach` km around, and where they fall (`at`); null if there is nothing there. */
export function aimAt(list, at, reach = 0) {
  let near = null;
  for (const mark of list) {
    const km = dist(mark.at, at);
    if (km <= Math.max(LOOSE, reach) && km < (near?.km ?? Infinity)) near = { km, mark };
  }
  if (!near) return null;
  return { mark: near.mark, at: near.km <= LOOSE ? at : near.mark.at };
}

/** What is hit, in words, with the name of its country. */
export function named({ what, name }, country) {
  if (what === 'air' && name) return `la base aérea ${name}, de ${country}`;
  if (what === 'navy' && name) return `el puerto de ${name}, de ${country}`;
  return `${AIMS[what].name.replace(/^sus/, what === 'works' || what === 'ground' ? 'las' : 'los')} de ${country}`;
}
