// What the animated map shows: groups of aircraft, ships, convoys and troops
// worked out from the war state, and where each icon is at a given moment.
// Pure: no DOM, no randomness.
import { PARAMS } from '../engine/params.js';
import { distanceKm } from '../engine/geodesy.js';
import { seaRoute } from '../engine/sea.js';

const MAX_ICONS = 40; // per kind and side
const SIDES = ['attacker', 'defender'];
const GOLDEN = 0.618034;
const STANDOFF_KM = { attacker: 150, ally: 80, home: 150 };
const value = (name) => PARAMS[name].value;

const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const fract = (x) => x - Math.floor(x);
const dist = (a, b) => distanceKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
const wrap = (lng) => (lng > 180 ? lng - 360 : lng < -180 ? lng + 360 : lng);

/** The point a fraction `f` of the way from a to b ([lng, lat]). */
function between(a, b, f) {
  const turn = wrap(b[0] - a[0]);
  return [wrap(a[0] + turn * f), clamp(a[1] + (b[1] - a[1]) * f, -89, 89)];
}

/** A path with the distance at each of its points. */
function track(points) {
  const km = [0];
  for (let i = 1; i < points.length; i++) km.push(km[i - 1] + dist(points[i - 1], points[i]));
  return { points, km, total: km.at(-1) };
}

/** The point `at` km along a track. */
function along({ points, km, total }, at) {
  if (points.length < 2 || total <= 0) return points[0];
  const d = clamp(at, 0, total);
  let low = 0;
  let high = km.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (km[mid] <= d) low = mid;
    else high = mid;
  }
  return between(points[low], points[high], (d - km[low]) / (km[high] - km[low] || 1));
}

/** The smallest of 1, 2, 5 × a power of ten that is at least x. */
function nice(x) {
  if (!(x > 1)) return 1;
  const power = 10 ** Math.floor(Math.log10(x));
  return [1, 2, 5, 10].map((m) => m * power).find((u) => u >= x * (1 - 1e-12));
}

// Shares out the icons of one side among its groups, in proportion to what each has.
function allot(groups, unit) {
  const total = groups.reduce((sum, g) => sum + g.count, 0);
  if (!(total > 0)) return [];
  const n = Math.min(MAX_ICONS, Math.ceil(total / unit));
  const parts = groups.map((group) => ({ group, exact: (group.count / total) * n }));
  const spare = n - parts.reduce((sum, p) => sum + Math.floor(p.exact), 0);
  return parts.sort((a, b) => (b.exact % 1) - (a.exact % 1))
    .map((p, i) => ({ ...p.group, icons: Math.floor(p.exact) + (i < spare ? 1 : 0) }));
}

const fighting = (side) => side.members.filter((m) => m.role !== 'socio');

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

// Where the war is: the front of the invaded country and how to reach it.
function theatre(state, data) {
  const byId = new Map(data.countries.map((c) => [c.id, c]));
  const at = (id) => [byId.get(id).lng, byId.get(id).lat];
  const outline = (id) => (data.points?.[id]?.map(([lat, lng]) => [lng, lat])) ?? [at(id)];
  const principal = state.sides.attacker.members[0];
  const route = principal.access.route;
  // The invasion comes over the border, or towards the landing port, or from the capital's side.
  const from = principal.access.land ? outline(state.attacker) : [route ? route.path.at(-1) : at(state.attacker)];
  const reach = outline(state.defender)
    .map((point) => ({ point, km: Math.min(...from.map((q) => dist(point, q))) }))
    .sort((a, b) => a.km - b.km);
  const area = byId.get(state.defender).areaKm2 ?? 1e5;
  const spacing = clamp(Math.sqrt(area) / 8, 25, 300);
  const front = [];
  for (const { point } of reach) {
    if (front.every((p) => dist(p, point) >= spacing)) front.push(point);
    if (front.length === 8) break;
  }
  return {
    byId, at, front,
    anchor: front[0],
    centre: at(state.defender),
    port: principal.access.port ?? state.defender,
    depth: clamp(state.control * 0.9, 0, 0.95), // how far the front has moved inland
  };
}

const fields = (data, id) => (data.airbases?.[id] ?? [])
  .map(([name, lat, lng]) => ({ name, lng, lat, country: id }));

const nearest = (bases, n, point) => bases
  .map((base) => ({ base, km: dist([base.lng, base.lat], point) }))
  .sort((a, b) => a.km - b.km).slice(0, n).map((x) => x.base);

function airfields(member, side, state, geo, data) {
  const near = (bases, n) => nearest(bases, n, geo.anchor);
  const own = fields(data, member.id);
  const inRange = own.filter((b) => dist([b.lng, b.lat], geo.anchor) <= value('airRangeKm'));
  if (inRange.length) return near(inRange, 5);
  if (member.id === state.defender || member.access.airHome) return near(own, 3);
  if (side === 'defender') return near(fields(data, state.defender), 3); // the host lends its bases
  if (member.access.airNear && member.id !== state.attacker) return near(fields(data, state.attacker), 3);
  return [];
}

// The voyage of a member's warships and the point where they hold station.
function patrol(member, side, state, geo, data) {
  if (!data.sea || !data.sea.ports[member.id]) return null;
  const home = member.id === state.defender;
  const route = seaRoute(data.sea, [member.id], home ? state.attacker : geo.port, { naval: true });
  let path = route?.path;
  if (!path) {
    if (!home) return null;
    const ports = data.sea.ports[member.id];
    const [, lng, lat] = ports.find((port) => port[4]) ?? ports[0];
    path = [[lng, lat]];
  }
  const way = track(path);
  const offshore = side === 'attacker' ? STANDOFF_KM.attacker : STANDOFF_KM.ally;
  const stationKm = home ? Math.min(STANDOFF_KM.home, way.total * 0.3) : Math.max(0, way.total - offshore);
  return { way, stationKm, station: along(way, stationKm) };
}

/**
 * Everything the map draws for this week of the war. `orders` are the ones the
 * player has set for the coming week, if any.
 */
export function buildScene(state, data, orders = {}) {
  const geo = theatre(state, data);
  const { front, centre, depth } = geo;
  const inland = (i, f) => between(front[i % front.length], centre, clamp(f, 0, 0.98));
  const groups = { aircraft: {}, ships: {}, soldiers: {} };
  const convoyGroups = {};
  const members = [];
  for (const side of SIDES) {
    for (const kind of Object.keys(groups)) groups[kind][side] = [];
    convoyGroups[side] = [];
    for (const member of fighting(state.sides[side])) {
      const force = strength(member);
      const fleet = patrol(member, side, state, geo, data);
      const bases = airfields(member, side, state, geo, data);
      members.push({ side, member, force, fleet, bases });
      if (force.aircraft >= 0.5) groups.aircraft[side].push({ member: member.id, count: force.aircraft, bases, fleet,
        carriers: member.counts.carriers });
      if (fleet && force.present >= 0.5) groups.ships[side].push({ member: member.id, count: force.present, fleet,
        sailing: null });
      // The rest of the fleet on its way to the theater.
      const arrives = member.joinWeek + member.access.weeks;
      if (fleet && member.id !== state.defender && member.access.sea && state.week < arrives) {
        const most = Math.min(side === 'attacker' ? value('attackCommit') : 1,
          member.expeditionary ? value('expeditionNavy') : 1) * (orders[side]?.sea ?? 1);
        const coming = force.ships * most - force.present;
        const share = (week) => clamp((week - member.joinWeek) / Math.max(1, member.access.weeks));
        if (coming >= 0.5) groups.ships[side].push({ member: member.id, count: coming, fleet,
          sailing: { from: share(state.week) * fleet.stationKm, to: share(state.week + 1) * fleet.stationKm } });
      }
      if (force.theater >= 0.5) groups.soldiers[side].push({ member: member.id, count: force.theater });
      for (const convoy of member.ground.transit) {
        const count = convoy.pts * force.perPoint;
        if (count < 0.5) continue;
        const sailed = member.access.land || !data.sea
          ? null : seaRoute(data.sea, [member.id], geo.port);
        const path = sailed ? sailed.path : [geo.at(member.id), geo.anchor];
        const span = Math.max(1, convoy.arrives - (convoy.left ?? state.week));
        const done = (week) => clamp((week - (convoy.left ?? state.week)) / span);
        convoyGroups[side].push({ member: member.id, count, path, land: !sailed,
          p0: done(state.week), p1: done(state.week + 1) });
      }
    }
  }

  const unit = {};
  for (const kind of Object.keys(groups)) {
    const total = (side) => [...groups[kind][side], ...(kind === 'soldiers' ? convoyGroups[side] : [])]
      .reduce((sum, g) => sum + g.count, 0);
    unit[kind] = nice(Math.max(total('attacker'), total('defender')) / MAX_ICONS);
  }

  const scene = { week: state.week, unit, bases: [], carriers: [], air: [], fleets: [], convoys: [], troops: [], tolls: [] };
  const seen = new Set();
  const carriers = new Map();
  for (const side of SIDES) {
    let n = 0;
    for (const group of allot(groups.aircraft[side], unit.aircraft)) {
      const station = group.carriers > 0 && group.fleet ? group.fleet.station : null;
      if (station && !carriers.has(group.member)) carriers.set(group.member, { side, member: group.member, at: station });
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
        const deeper = side === 'attacker' ? 0.2 : 0;
        scene.air.push({
          side, member: group.member, count: group.count, base: base?.name ?? null,
          from: base ? [base.lng, base.lat] : station,
          to: between(inland(i * 3 + n, depth + deeper), centre, ((i % 3) * 0.08)),
          offset: fract(n * GOLDEN + (side === 'defender' ? 0.37 : 0)),
        });
      }
    }
    n = 0;
    for (const group of allot(groups.ships[side], unit.ships)) {
      for (let i = 0; i < group.icons; i++, n++) {
        const turn = n * 137.508 * (Math.PI / 180);
        const spread = 0.22 * Math.sqrt(i + 0.5);
        scene.fleets.push({
          side, member: group.member, count: group.count, way: group.fleet.way, sailing: group.sailing,
          station: group.fleet.station, stationKm: group.fleet.stationKm,
          shift: [spread * Math.cos(turn), spread * Math.sin(turn)], offset: fract(n * GOLDEN),
        });
      }
    }
    n = 0;
    for (const group of allot(convoyGroups[side], unit.soldiers)) {
      for (let i = 0; i < group.icons; i++, n++) {
        scene.convoys.push({ side, member: group.member, count: group.count, path: group.path, way: track(group.path),
          land: group.land, p0: group.p0, p1: group.p1,
          lag: group.icons > 1 ? (i / (group.icons - 1)) * 0.2 : 0 });
      }
    }
    n = 0;
    for (const group of allot(groups.soldiers[side], unit.soldiers)) {
      for (let i = 0; i < group.icons; i++, n++) {
        const slot = n % front.length;
        const rank = Math.floor(n / front.length);
        const f = side === 'attacker' ? depth - 0.02 - rank * 0.025 : depth + 0.18 * (1 - depth) + rank * 0.05;
        scene.troops.push({ side, member: group.member, count: group.count, at: inland(slot, f) });
      }
    }
  }
  scene.carriers = [...carriers.values()];

  for (const { side, member } of members) {
    const { soldiers, tanks, aircraft, ships } = member.toll;
    if (soldiers + tanks + aircraft + ships < 0.5) continue;
    const [lng, lat] = geo.at(member.id);
    scene.tolls.push({ id: member.id, side, lng, lat, soldiers, tanks, aircraft, ships });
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
  for (const ship of scene.fleets) {
    if (ship.sailing) {
      const km = ship.sailing.from + (ship.sailing.to - ship.sailing.from) * week;
      const [x, y] = along(ship.way, km);
      const move = [wrap(x + ship.shift[0] * 0.3), clamp(y + ship.shift[1] * 0.3, -89, 89)];
      out.push(sprite('ship', ship, move, along(ship.way, km + 50), { sailing: true }));
      continue;
    }
    const angle = 2 * Math.PI * fract(t * 0.5 + ship.offset);
    const [x, y] = ship.station;
    const move = (a) => [wrap(x + ship.shift[0] + 0.12 * Math.cos(a)), clamp(y + ship.shift[1] + 0.12 * Math.sin(a), -89, 89)];
    out.push(sprite('ship', ship, move(angle), move(angle + 0.3), { sailing: false }));
  }
  for (const convoy of scene.convoys) {
    const progress = clamp(convoy.p0 + (convoy.p1 - convoy.p0) * week - convoy.lag);
    const km = progress * convoy.way.total;
    out.push(sprite('convoy', convoy, along(convoy.way, km), along(convoy.way, km + 50),
      { progress, land: convoy.land }));
  }
  for (const troop of scene.troops) out.push(sprite('troop', troop, troop.at, troop.at));
  return out;
}
