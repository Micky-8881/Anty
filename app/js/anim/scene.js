// What the animated map shows: groups of aircraft, ships, convoys and troops
// worked out from the war state, and where each icon is at a given moment.
// Pure: no DOM, no randomness.
import { PARAMS } from '../engine/params.js';
import { seaRoute } from '../engine/sea.js';
import { casualties } from '../engine/tally.js';
import { clamp, fract, dist, between, shifted, extent, track, along, beside } from './paths.js';
import { seaward, offing, berths, columns } from './afloat.js';
import { theatre, fighting, FRAME_KM } from './theatre.js';

const MAX_ICONS = { aircraft: 24, ships: 20, soldiers: 20 }; // per side
const SIDES = ['attacker', 'defender'];
const GOLDEN = 0.618034;
const OFFSHORE = { attacker: 4, defender: 1.5 }; // from the port to the station, in gaps between ships
const LANES = { warships: 3, transports: 4 }; // columns of a fleet under way
const value = (name) => PARAMS[name].value;

// Kilometres between ships so that they do not cover each other on a map that
// shows these places: the room of an icon on one of some 630 × 440 pixels. In
// steps of 8 %, so that it does not change every week.
function spacing(places) {
  const { wide, tall } = extent(places);
  return clamp(1.08 ** Math.ceil(Math.log(21 * Math.max(wide / 630, tall / 440)) / Math.log(1.08)), 6, 160);
}

/** The smallest of 1, 2, 5 × a power of ten that is at least x. */
function nice(x) {
  if (!(x > 1)) return 1;
  const power = 10 ** Math.floor(Math.log10(x));
  return [1, 2, 5, 10].map((m) => m * power).find((u) => u >= x * (1 - 1e-12));
}

// Shares out the icons of one side among its groups, in proportion to what each has.
function allot(groups, unit, most) {
  const total = groups.reduce((sum, g) => sum + g.count, 0);
  if (!(total > 0)) return [];
  const n = Math.min(most, Math.ceil(total / unit));
  const parts = groups.map((group) => ({ group, exact: (group.count / total) * n }));
  const spare = n - parts.reduce((sum, p) => sum + Math.floor(p.exact), 0);
  return parts.sort((a, b) => (b.exact % 1) - (a.exact % 1))
    .map((p, i) => ({ ...p.group, icons: Math.floor(p.exact) + (i < spare ? 1 : 0) }));
}

// People and equipment of a member, from its points.
function strength(member) {
  const g = member.ground;
  const points = g.home + g.theater + g.reserve + g.transit.reduce((sum, t) => sum + t.pts, 0);
  const soldiers = member.counts.soldiers + member.recruits - member.toll.soldiers;
  const perPoint = points > 0 ? soldiers / points : 0;
  const aircraft = member.counts.aircraft + member.built.aircraft - member.toll.aircraft;
  const ships = member.counts.ships + member.built.ships - member.toll.ships;
  return {
    perPoint,
    theater: g.theater * perPoint,
    aircraft: member.air.pts > 0 ? aircraft * (member.airNow / member.air.pts) : 0,
    ships,
    present: member.navy.pts > 0 ? ships * (member.seaNow / member.navy.pts) : 0,
  };
}

const fields = (data, id) => (data.airbases?.[id] ?? [])
  .map(([name, lat, lng]) => ({ name, lng, lat, country: id }));

const away = (base, front) => Math.min(...front.map((point) => dist([base.lng, base.lat], point)));
const nearest = (bases, n, front) => bases.map((base) => ({ base, km: away(base, front) }))
  .sort((a, b) => a.km - b.km).slice(0, n).map((x) => x.base);

function airfields(member, side, state, geo, data) {
  const near = (bases, n) => nearest(bases, n, geo.front);
  const own = fields(data, member.id);
  const inRange = own.filter((base) => away(base, geo.front) <= value('airRangeKm'));
  if (inRange.length) return near(inRange, 5);
  if (member.id === state.defender || member.access.airHome) return near(own, 3);
  if (side === 'defender') return near(fields(data, state.defender), 3); // the host lends its bases
  if (member.access.airNear && member.id !== state.attacker) return near(fields(data, state.attacker), 3);
  return [];
}

// The voyage of a member's warships and the point where they hold station.
function patrol(member, side, state, geo, gap, data) {
  if (!data.sea || !data.sea.ports[member.id]) return null;
  const home = member.id === state.defender;
  const to = home ? state.attacker : geo.port;
  const route = to === member.id ? null
    : seaRoute(data.sea, [member.id], to, { naval: true, port: home ? null : geo.landing });
  let path = route?.path;
  if (!path) {
    if (!home && to !== member.id) return null;
    // In a war with a country without a coast it waits off its main port.
    const ports = data.sea.ports[member.id];
    const [, lng, lat] = ports.find((port) => port[4]) ?? ports[0];
    path = [[lng, lat], offing([lng, lat], data.sea.nodes, data.land)];
  }
  const way = track(path);
  const offshore = OFFSHORE[side] * gap;
  let stationKm = Math.max(0, way.total - offshore);
  if (!route) stationKm = way.total;
  else if (home) stationKm = Math.min(offshore, way.total * 0.3);
  return { way, stationKm, station: seaward(way, stationKm, data.land),
    there: home || state.week >= member.joinWeek + member.access.weeks };
}

/**
 * Everything the map draws for this week of the war. `orders` are the ones the
 * player has set for the coming week, if any.
 */
export function buildScene(state, data, orders = {}) {
  const geo = theatre(state, data);
  const groups = { aircraft: {}, ships: {}, soldiers: {} };
  const convoyGroups = {};
  const members = SIDES.flatMap((side) => fighting(state.sides[side])
    .map((member) => ({ side, member, bases: airfields(member, side, state, geo, data) })));
  // What is far from the front stays out of the frame of the map.
  const close = (spot) => geo.front.some((point) => dist(point, spot) < FRAME_KM);
  const shown = [...geo.near, ...members.flatMap((m) => m.bases.map((b) => [b.lng, b.lat])).filter(close)];
  const gap = spacing(shown);
  const { held, stand } = geo.deploy(0.62 * gap);
  const carriers = [];
  for (const side of SIDES) {
    for (const kind of Object.keys(groups)) groups[kind][side] = [];
    convoyGroups[side] = [];
    for (const entry of members.filter((m) => m.side === side)) {
      const { member, bases } = entry;
      const force = strength(member);
      const fleet = patrol(member, side, state, geo, gap, data);
      entry.fleet = fleet;
      if (force.aircraft >= 0.5) groups.aircraft[side].push({ member: member.id, count: force.aircraft, bases, fleet,
        carriers: member.counts.carriers });
      if (fleet && force.present >= 0.5) groups.ships[side].push({ member: member.id, count: force.present, fleet,
        sailing: null });
      // The rest of the fleet on its way to the theater.
      if (fleet && !fleet.there && member.access.sea) {
        const most = Math.min(side === 'attacker' ? value('attackCommit') : 1,
          member.expeditionary ? value('expeditionNavy') : 1) * (orders[side]?.sea ?? 1);
        const coming = force.ships * most - force.present;
        const share = (week) => clamp((week - member.joinWeek) / Math.max(1, member.access.weeks));
        if (coming >= 0.5) {
          const sailing = { from: share(state.week) * fleet.stationKm, to: share(state.week + 1) * fleet.stationKm };
          groups.ships[side].push({ member: member.id, count: coming, fleet, sailing });
          if (member.counts.carriers > 0) {
            carriers.push({ side, member: member.id, count: member.counts.carriers, way: fleet.way, ...sailing });
          }
        }
      }
      if (force.theater >= 0.5) groups.soldiers[side].push({ member: member.id, count: force.theater });
      for (const convoy of member.ground.transit) {
        const count = convoy.pts * force.perPoint;
        if (count < 0.5) continue;
        const sailed = member.access.land || !data.sea
          ? null : seaRoute(data.sea, [member.id], geo.port, { port: side === 'attacker' ? geo.landing : null });
        const path = sailed ? sailed.path : null; // by land each unit goes to its own place
        const span = Math.max(1, convoy.arrives - (convoy.left ?? state.week));
        const done = (week) => clamp((week - (convoy.left ?? state.week)) / span);
        convoyGroups[side].push({ member: member.id, count, path, land: !sailed, via: member.access.via,
          p0: done(state.week), p1: done(state.week + 1) });
      }
    }
  }

  const unit = {};
  for (const kind of Object.keys(groups)) {
    const total = (side) => [...groups[kind][side], ...(kind === 'soldiers' ? convoyGroups[side] : [])]
      .reduce((sum, g) => sum + g.count, 0);
    unit[kind] = nice(Math.max(total('attacker'), total('defender')) / MAX_ICONS[kind]);
  }

  const scene = { week: state.week, unit, occupied: geo.occupied, routes: [], bases: [], carriers: [], air: [],
    fleets: [], convoys: [], troops: [], tolls: [] };
  const seen = new Set();
  const taken = []; // places at sea
  let contested = 0;
  for (const side of SIDES) {
    let n = 0;
    for (const group of allot(groups.aircraft[side], unit.aircraft, MAX_ICONS.aircraft)) {
      const station = group.carriers > 0 && group.fleet?.there ? group.fleet.station : null;
      if (station) {
        carriers.push({ side, member: group.member, count: group.carriers, at: station, facing: group.fleet.way.points.at(-1) });
        taken.push(station);
      }
      // Carrier aircraft take their share; without bases, all of them.
      const afloat = !station ? 0 : group.bases.length
        ? Math.min(Math.floor(group.icons * 0.4), Math.ceil((group.carriers * value('carrierWing')) / unit.aircraft))
        : group.icons;
      if (!group.bases.length && !station) continue;
      for (let i = 0; i < group.icons; i++, n++) {
        const base = i < afloat ? null : group.bases[i % group.bases.length];
        if (base) {
          const key = `${base.country}:${base.name}`;
          if (!seen.has(key)) {
            seen.add(key);
            scene.bases.push({ side, member: group.member, ...base });
          }
        }
        const origin = base ? [base.lng, base.lat] : station;
        // Of a few targets, the one closest to its base.
        const to = [0, 1, 2, 3].map((k) => geo.target[side](4 * n + k + 1))
          .reduce((best, spot) => (dist(spot, origin) < dist(best, origin) ? spot : best));
        scene.air.push({
          side, member: group.member, count: group.count, base: base?.name ?? null, from: origin, to,
          offset: fract(n * GOLDEN + (side === 'defender' ? 0.37 : 0)),
        });
      }
    }
    n = 0;
    for (const group of allot(groups.ships[side], unit.ships, MAX_ICONS.ships)) {
      const { way, stationKm, station } = group.fleet;
      const ship = { side, member: group.member, count: group.count, way, sailing: Boolean(group.sailing) };
      if (group.icons && group.sailing) scene.routes.push({ side, points: way.points });
      const rows = Math.ceil(group.icons / LANES.warships);
      const tight = Math.min(gap, Math.max(stationKm, way.total * 0.4) / rows);
      // Under way it sails in columns, if they fit on the route; there, it spreads around its station.
      const places = data.land && group.icons && (!group.sailing || tight < 0.75 * gap)
        ? berths(group.sailing ? seaward(way, group.sailing.from, data.land) : station, group.icons, gap, taken, data.land)
        : null;
      if (places) {
        taken.push(...places.map(({ spot }) => spot));
        for (const { spot, loop } of places) {
          scene.fleets.push({ ...ship, spot, loop, facing: way.points.at(-1), offset: fract(n++ * GOLDEN) });
        }
        continue;
      }
      // It forms up off its port before it sets out.
      const length = (rows - 1 / LANES.warships) * tight + tight;
      const [from, to] = [group.sailing?.from ?? stationKm, group.sailing?.to ?? stationKm]
        .map((km) => Math.max(km, Math.min(length, way.total)));
      const formation = { from, to, gap: tight, step: tight / LANES.warships, lanes: LANES.warships, side: 1 };
      for (const place of columns(way, group.icons, formation, data.land)) {
        scene.fleets.push({ ...ship, ...place, from, to, offset: fract(n++ * GOLDEN) });
      }
    }
    n = 0;
    for (const group of allot(convoyGroups[side], unit.soldiers, MAX_ICONS.soldiers)) {
      const convoy = { side, member: group.member, count: group.count, land: group.land };
      if (!group.path) {
        // Each unit by its own road, one after the other.
        for (let i = 0; i < group.icons; i++, n++) {
          const path = [group.member, group.via].filter(Boolean).map(geo.at).concat([stand[side](n)]);
          scene.convoys.push({ ...convoy, path, way: track(path), p0: group.p0, p1: group.p1,
            behind: (0.2 * i) / Math.max(1, group.icons - 1) });
        }
        continue;
      }
      // The transports in columns of their own, on the other side of the sea lane.
      const way = track(group.path);
      if (group.icons) scene.routes.push({ side, points: group.path });
      const step = Math.min((0.8 * gap) / LANES.transports, (0.2 * way.total) / group.icons);
      const [p0, p1] = [group.p0, group.p1].map((p) => Math.max(p, Math.min(1, (group.icons * step) / way.total)));
      const formation = { from: p0 * way.total, to: p1 * way.total, gap: 0.8 * gap, step, lanes: LANES.transports, side: -1 };
      for (const place of columns(way, group.icons, formation, data.land)) {
        scene.convoys.push({ ...convoy, ...place, path: group.path, way, p0, p1, behind: place.behind / way.total });
      }
    }
    n = 0;
    for (const group of allot(groups.soldiers[side], unit.soldiers, MAX_ICONS.soldiers)) {
      for (let i = 0; i < group.icons; i++, n++) {
        scene.troops.push({ side, member: group.member, count: group.count, at: stand[side](n, contested) });
      }
    }
    contested = Math.max(0, n - held); // the attackers are placed first
  }
  scene.carriers = carriers.map((c) => ({ ...c, at: c.at ?? along(c.way, c.from) }));
  scene.focus = [...geo.near, ...[...scene.bases.map((b) => [b.lng, b.lat]),
    ...members.filter((m) => m.fleet).map((m) => m.fleet.station)].filter(close)];

  const lost = casualties(state);
  for (const side of SIDES) {
    for (const { id, soldiers, tanks, aircraft, ships } of lost[side]) {
      if (soldiers + tanks + aircraft + ships) scene.tolls.push({ id, side, soldiers, tanks, aircraft, ships });
    }
  }
  return scene;
}

const sprite = (kind, icon, [lng, lat], next, extra = {}) => ({
  kind, side: icon.side, member: icon.member, count: icon.count, lng, lat, next, ...extra,
});

/**
 * Where every icon is at moment `t`: 0 to 1 covers the week (ships and convoys
 * advance), and aircraft keep flying their sorties, one per unit of t.
 */
export function place(scene, t = 0) {
  const week = clamp(t);
  const out = [];
  for (const flight of scene.air) {
    const phase = fract(t + flight.offset);
    const outward = phase < 0.5;
    const s = outward ? phase * 2 : (1 - phase) * 2; // 0 at base, 1 over the target
    const position = between(flight.from, flight.to, s);
    const next = between(flight.from, flight.to, outward ? s + 0.02 : s - 0.02);
    out.push(sprite('air', flight, position, next, { base: flight.base }));
  }
  for (const carrier of scene.carriers) {
    const { way, from, to } = carrier;
    const km = way ? from + (to - from) * week : 0;
    out.push(way ? sprite('carrier', carrier, along(way, km), along(way, km + 40), { sailing: true })
      : sprite('carrier', carrier, carrier.at, between(carrier.at, carrier.facing, 0.1)));
  }
  for (const ship of scene.fleets) {
    const { way, loop } = ship;
    const turn = 2 * Math.PI * fract(t + ship.offset); // a small loop a week, so weeks join smoothly
    if (ship.spot) {
      const at = shifted(ship.spot, loop * Math.cos(turn), loop * Math.sin(turn));
      out.push(sprite('ship', ship, at, between(at, ship.facing, 0.1), { sailing: ship.sailing }));
      continue;
    }
    const first = ship.from + (ship.to - ship.from) * week;
    const km = clamp(first - ship.behind + loop * Math.cos(turn), 0, way.total);
    const aside = ship.aside + ship.turn * week + 0.5 * loop * Math.sin(turn);
    out.push(sprite('ship', ship, beside(way, km, aside, ship.wide), beside(way, km + 40, aside, ship.wide),
      { sailing: ship.sailing }));
  }
  for (const convoy of scene.convoys) {
    const { way, wide } = convoy;
    const progress = clamp(convoy.p0 + (convoy.p1 - convoy.p0) * week - convoy.behind);
    const km = progress * way.total;
    const aside = (convoy.aside ?? 0) + (convoy.turn ?? 0) * week;
    out.push(sprite('convoy', convoy, beside(way, km, aside, wide), beside(way, km + 40, aside, wide),
      { progress, land: convoy.land }));
  }
  for (const troop of scene.troops) out.push(sprite('troop', troop, troop.at, troop.at));
  return out;
}
