// What the animated map shows: groups of aircraft, ships, convoys and troops
// worked out from the war state, and where each icon is at a given moment.
// Pure: no DOM, no randomness.
import { R } from '../engine/params.js';
import { seaRoute } from '../engine/sea.js';
import { groundAlive } from '../engine/roster.js';
import { casualties, strength } from '../engine/tally.js';
import { clamp, ease, fract, dist, between, shifted, heading, extent, track, along, beside } from './paths.js';
import { seaward, offing, berths, columns } from './afloat.js';
import { theatre, fighting, FRAME_KM } from './theatre.js';
import { columnsOf, depots, MARCHES } from './roads.js';
import { aircraftOf, shipsOf, deal, flights, patrolsOf } from './squadrons.js';
import { postsOf } from './posts.js';
import { hitsOf } from './hits.js';
import { zones } from './aim.js';

// The free part of the map and the room of an icon on it, in px, on a computer
// and on a phone; how many icons it takes per side and, so that the types with
// few units show too, how many more.
const SCREENS = {
  large: { width: 816, height: 580, room: 28, most: { aircraft: 16, ships: 14, soldiers: 16 }, extra: { aircraft: 8, ships: 5 } },
  small: { width: 330, height: 290, room: 21, most: { aircraft: 10, ships: 8, soldiers: 10 }, extra: { aircraft: 6, ships: 4 } },
};
const CROWD = [0.7, 1.3]; // how much fewer or more icons a map of another size takes
const MOST_HELICOPTERS = 3; // icons per country
const SIDES = ['attacker', 'defender'];
const GOLDEN = 0.618034;
const OFFSHORE = { attacker: 4, defender: 1.5 }; // from the port to the station, in gaps between ships
const LANES = { warships: 3, transports: 4 }; // columns of a fleet under way
const APART = 0.74; // from one unit of an army to the next, in gaps
const ROW = 1.3; // from one ship to the next of its column, in gaps
const COMPANY = 100; // soldiers: fewer do not make a column
const CONTACT = 0.1; // part of the week before it attacks when a submarine of the enemy comes in sight

// Kilometres between ships so that they do not cover each other on a map that
// shows these places. In steps of 8 %, so that it does not change every week.
function spacing(places, { width, height, room }) {
  const { wide, tall } = extent(places);
  return clamp(1.08 ** Math.ceil(Math.log(room * Math.max(wide / width, tall / height)) / Math.log(1.08)), 6, 200);
}

// The same screen with another room: fewer icons where they would not fit.
function fitted(screen, free) {
  if (!free) return screen;
  const crowd = clamp(Math.sqrt((free.width * free.height) / (screen.width * screen.height)), ...CROWD);
  const scaled = (kinds) => Object.fromEntries(Object.entries(kinds).map(([kind, n]) => [kind, Math.round(crowd * n)]));
  return { ...free, room: screen.room, most: scaled(screen.most), extra: scaled(screen.extra) };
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

const fields = (data, id) => (data.airbases?.[id] ?? [])
  .map(([name, lat, lng]) => ({ name, lng, lat, country: id }));

const away = (base, front) => Math.min(...front.map((point) => dist([base.lng, base.lat], point)));
const nearest = (bases, n, front) => bases.map((base) => ({ base, km: away(base, front) }))
  .sort((a, b) => a.km - b.km).slice(0, n).map((x) => x.base);

function airfields(member, side, state, geo, data) {
  const near = (bases, n) => nearest(bases, n, geo.front);
  const own = fields(data, member.id);
  const inRange = own.filter((base) => away(base, geo.front) <= R.airRangeKm);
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
  const station = seaward(way, stationKm, data.land);
  // On station the whole fleet keeps one course: towards the landing, or towards who comes to do it.
  const ahead = side === 'attacker' || home ? way.points.at(-1) : geo.at(state.attacker);
  return { way, stationKm, station, course: heading(station, ahead),
    there: home || state.week >= member.joinWeek + member.access.weeks };
}

/**
 * Everything the map draws for this week of the war. `orders` are the ones the
 * player has set for the coming week, if any. `viewer` is the player's side,
 * who only sees a submarine of the other one once it attacks. A `small` map
 * takes fewer icons, further apart; `free` is the room there is, { width, height }.
 */
export function buildScene(war, data, orders = {}, { viewer = null, small = false, free = null } = {}) {
  const settled = war.peace?.closed ? (war.peace.winner === 'attacker' ? war.peace.land : 0) : null;
  const state = settled === null ? war : { ...war, control: settled };
  const screen = fitted(SCREENS[small ? 'small' : 'large'], free);
  const byId = new Map(data.countries.map((c) => [c.id, c]));
  const geo = theatre(state, data);
  const groups = { aircraft: {}, ships: {}, soldiers: {} };
  const convoyGroups = {};
  const members = SIDES.flatMap((side) => fighting(state.sides[side])
    .map((member) => ({ side, member, bases: airfields(member, side, state, geo, data) })));
  // What is far from the front stays out of the frame of the map.
  const close = (spot) => geo.front.some((point) => dist(point, spot) < FRAME_KM);
  const shown = [...geo.near, ...members.flatMap((m) => m.bases.map((b) => [b.lng, b.lat])).filter(close)];
  const gap = spacing(shown, screen);
  const { held, stand } = geo.deploy(APART * gap);
  // Where the war was a week before: the troops and the front move from there.
  const since = settled ?? state.history?.[state.week - 1]?.control ?? state.control;
  const past = since === state.control ? null : theatre({ ...state, control: since }, data);
  const stood = past?.deploy(APART * gap).stand;
  const carriers = [];
  for (const side of SIDES) {
    for (const kind of Object.keys(groups)) groups[kind][side] = [];
    convoyGroups[side] = [];
    for (const entry of members.filter((m) => m.side === side)) {
      const { member, bases } = entry;
      const force = strength(member);
      const fleet = patrol(member, side, state, geo, gap, data);
      entry.fleet = fleet;
      if (force.flying >= 0.5) groups.aircraft[side].push({ member: member.id, count: force.flying, bases, fleet,
        carriers: member.counts.carriers });
      const part = (ships) => ships / (member.counts.ships + member.built.ships || 1);
      if (fleet && force.sailing >= 0.5) groups.ships[side].push({ member: member.id, count: force.sailing,
        part: part(force.sailing), fleet, sailing: null });
      // The rest of the fleet on its way to the theater.
      if (fleet && !fleet.there && member.access.sea) {
        const most = Math.min(side === 'attacker' ? R.attackCommit : 1,
          member.expeditionary ? R.expeditionNavy : 1) * (orders[side]?.sea ?? 1);
        const coming = force.ships * most - force.sailing;
        const share = (week) => clamp((week - member.joinWeek) / Math.max(1, member.access.weeks));
        if (coming >= 0.5) {
          const sailing = { from: share(state.week) * fleet.stationKm, to: share(state.week + 1) * fleet.stationKm };
          groups.ships[side].push({ member: member.id, count: coming, part: part(coming), fleet, sailing });
          if (member.counts.carriers > 0) {
            carriers.push({ side, member: member.id, count: member.counts.carriers, way: fleet.way, ...sailing });
          }
        }
      }
      const points = groundAlive(member);
      const tanks = (pts) => (points > 0 ? (force.tanks * pts) / points : 0);
      // In its own country a week is enough: they leave and arrive.
      if (member.id === state.defender && member.ground.sent * force.perPoint >= 1) {
        entry.sent = { count: member.ground.sent * force.perPoint, tanks: tanks(member.ground.sent) };
      }
      if (force.front >= 0.5) groups.soldiers[side].push({ member: member.id, count: force.front });
      for (const convoy of member.ground.transit) {
        const count = convoy.pts * force.perPoint;
        if (count < 0.5) continue;
        const sailed = member.access.land || !data.sea
          ? null : seaRoute(data.sea, [member.id], geo.port, { port: side === 'attacker' ? geo.landing : null });
        const path = sailed ? sailed.path : null; // by land each unit goes to its own place
        const span = Math.max(1, convoy.arrives - (convoy.left ?? state.week));
        const done = (week) => clamp((week - (convoy.left ?? state.week)) / span);
        convoyGroups[side].push({ member: member.id, count, tanks: tanks(convoy.pts), path, land: !sailed, via: member.access.via,
          p0: done(state.week), p1: done(state.week + 1) });
      }
    }
  }

  const unit = {};
  for (const kind of Object.keys(groups)) {
    const total = (side) => [...groups[kind][side], ...(kind === 'soldiers' ? convoyGroups[side] : [])]
      .reduce((sum, g) => sum + g.count, 0);
    unit[kind] = nice(Math.max(total('attacker'), total('defender')) / screen.most[kind]);
  }

  const occupied = { ...geo.occupied, before: past ? past.occupied.km : geo.occupied.km, share: [since, state.control] };
  const scene = { week: state.week, unit, occupied, front: geo.front, routes: [], roads: [], bases: [], carriers: [],
    air: [], patrols: [], fleets: [], subs: [], convoys: [], troops: [], tolls: [], posts: postsOf(state, data, geo.front) };
  const seen = new Set();
  const taken = []; // places at sea
  const submerged = [];
  let contested = 0;
  for (const side of SIDES) {
    let n = 0;
    let spare = screen.extra.aircraft;
    const rivals = members.filter((m) => m.side !== side).flatMap((m) => m.bases.map((b) => [b.lng, b.lat]));
    const helped = new Set(); // which aircraft that help are there already
    for (const group of allot(groups.aircraft[side], unit.aircraft, screen.most.aircraft)) {
      const station = group.carriers > 0 && group.fleet?.there ? group.fleet.station : null;
      if (station) {
        carriers.push({ side, member: group.member, count: group.carriers, at: station, course: group.fleet.course });
        // It takes as much room as three ships in a line.
        taken.push(...[0, gap, -gap].map((km) => shifted(station, ...group.fleet.course.map((x) => x * km))));
      }
      // Carrier aircraft take their share; without bases, all of them.
      const afloat = !station ? 0 : group.bases.length
        ? Math.min(Math.floor(group.icons * 0.4), Math.ceil((group.carriers * R.carrierWing) / unit.aircraft))
        : group.icons;
      if (!group.bases.length && !station) continue;
      const { combat, support } = aircraftOf(group.member, data);
      const shapes = deal(combat, group.icons, spare);
      spare -= Math.max(0, shapes.length - group.icons);
      const used = new Set();
      for (const { base, ...flight } of flights({ shapes, bases: group.bases, deck: station, afloat, gap,
        turn: () => fract(n++ * GOLDEN + (side === 'defender' ? 0.37 : 0)),
        // Of a few targets, the one closest to its base.
        target: (origin) => [0, 1, 2, 3].map((k) => geo.target[side](4 * n + k + 1))
          .reduce((best, spot) => (dist(spot, origin) < dist(best, origin) ? spot : best)) })) {
        const key = base && `${base.country}:${base.name}`;
        if (base) used.add(base.name);
        if (base && !seen.has(key)) {
          seen.add(key);
          scene.bases.push({ side, member: group.member, ...base });
        }
        scene.air.push({ side, member: group.member, count: group.count, base: base?.name ?? null, ...flight });
      }
      // The two main countries send the aircraft that help; allies, those still missing.
      const principal = group.member === state[side];
      const wanted = Object.fromEntries(Object.entries(support).filter(([shape]) => principal || !helped.has(shape)));
      // From the base closest to the front among those on the map.
      const drawn = group.bases.find((b) => used.has(b.name)) ?? group.bases[0];
      const origin = drawn ? [drawn.lng, drawn.lat] : station;
      for (const patrol of patrolsOf(wanted, origin, geo.front, gap, rivals)) {
        helped.add(patrol.shape);
        scene.patrols.push({ side, member: group.member, count: support[patrol.shape], ...patrol, offset: fract(n++ * GOLDEN) });
      }
    }
    n = 0;
    spare = screen.extra.ships;
    for (const { icons, ...group } of allot(groups.ships[side], unit.ships, screen.most.ships)) {
      const { way, stationKm, station, course } = group.fleet;
      const classes = shipsOf(byId.get(group.member));
      const every = deal(classes, icons, spare);
      spare -= Math.max(0, every.length - icons);
      const shapes = every.filter((shape) => shape !== 'sub');
      const here = group.sailing && data.land ? seaward(way, group.sailing.from, data.land) : station;
      submerged.push({ side, member: group.member, shape: 'sub', icons: every.length - shapes.length,
        count: classes.sub * group.part, spot: here, course });
      const ship = { side, member: group.member, count: group.count, way, sailing: Boolean(group.sailing) };
      if (icons && group.sailing) scene.routes.push({ side, points: way.points });
      const rows = Math.ceil(shapes.length / LANES.warships);
      const tight = Math.min(ROW * gap, Math.max(stationKm, way.total * 0.4) / rows);
      // Under way it sails in columns, if they fit on the route; there, it spreads around its station.
      const places = data.land && shapes.length && (!group.sailing || tight < 0.75 * ROW * gap)
        ? berths(here, shapes.length, gap, taken, course, data.land) : null;
      if (places) {
        taken.push(...places.map(({ spot }) => spot));
        for (const [i, { spot, loop }] of places.entries()) {
          scene.fleets.push({ ...ship, shape: shapes[i], spot, loop, course, offset: fract(n++ * GOLDEN) });
        }
        continue;
      }
      // It forms up off its port before it sets out.
      const length = (rows - 1 / LANES.warships) * tight + tight;
      const [from, to] = [group.sailing?.from ?? stationKm, group.sailing?.to ?? stationKm]
        .map((km) => Math.max(km, Math.min(length, way.total)));
      const formation = { from, to, gap: tight / ROW, step: tight / LANES.warships, lanes: LANES.warships, side: 1 };
      for (const [i, place] of columns(way, shapes.length, formation, data.land).entries()) {
        scene.fleets.push({ ...ship, shape: shapes[i], ...place, from, to, offset: fract(n++ * GOLDEN) });
      }
    }
    n = 0;
    const home = members.filter((m) => m.side === side && m.sent).map(({ member, sent }) => ({ ...sent, member: member.id, path: null,
      land: true, via: null, p0: 0, p1: 1, icons: Math.round(sent.count / unit.soldiers) || 1 }));
    // A column goes to one of the places where units of its army are, or will be the first ones.
    const standing = Math.max(MARCHES, allot(groups.soldiers[side], unit.soldiers, screen.most.soldiers).reduce((sum, g) => sum + g.icons, 0));
    for (const group of [...allot(convoyGroups[side], unit.soldiers, screen.most.soldiers), ...home]) {
      const convoy = { side, member: group.member, count: group.count, tanks: group.tanks, land: group.land, shape: 'cargo' };
      if (!group.path) {
        if (!group.icons || group.count < COMPANY) continue;
        const columns = columnsOf({ from: depots(data.posts?.[group.member], geo.front, gap, geo.at(group.member)),
          via: group.via && geo.at(group.via), spots: Array.from({ length: standing }, (_, i) => stand[side](i, side === 'defender' ? contested : 0)), icons: group.icons,
          main: group.member === state[side], armoured: byId.get(group.member).tanks > 0, gap, dry: data.land?.dry });
        for (const { way, ...vehicle } of columns) {
          scene.convoys.push({ ...convoy, ...vehicle, path: way.points, way, p0: group.p0, p1: group.p1 });
        }
        for (const way of new Set(columns.map((c) => c.way))) scene.roads.push({ side, points: way.points });
        continue;
      }
      // The transports in columns of their own, on the other side of the sea lane.
      const way = track(group.path);
      if (group.icons) scene.routes.push({ side, points: group.path });
      const step = Math.min((ROW * gap) / LANES.transports, (0.2 * way.total) / group.icons);
      const [p0, p1] = [group.p0, group.p1].map((p) => Math.max(p, Math.min(1, (group.icons * step) / way.total)));
      const formation = { from: p0 * way.total, to: p1 * way.total, gap: 0.8 * gap, step, lanes: LANES.transports, side: -1 };
      for (const place of columns(way, group.icons, formation, data.land)) {
        scene.convoys.push({ ...convoy, ...place, path: group.path, way, p0, p1, behind: place.behind / way.total });
      }
    }
    n = 0;
    // Each army looks at the other one; the attackers are placed first.
    const foes = scene.troops.length ? scene.troops.map((troop) => troop.at) : [geo.at(state.attacker)];
    for (const group of allot(groups.soldiers[side], unit.soldiers, screen.most.soldiers)) {
      const country = byId.get(group.member);
      const first = scene.troops.length;
      for (let i = 0; i < group.icons; i++, n++) {
        const at = stand[side](n, contested);
        scene.troops.push({ side, member: group.member, count: group.count, shape: country.tanks > 0 ? 'tank' : 'truck', at, from: at,
          facing: nearestOf(side === 'attacker' ? geo.front : foes, at) });
      }
      if (group.member !== state[side] || !(country.attackHelis > 0)) continue;
      const guarded = scene.troops.slice(first).filter((_, i) => i % 4 === 1).slice(0, MOST_HELICOPTERS);
      for (const [i, troop] of guarded.entries()) {
        scene.patrols.push({ side, member: group.member, count: country.attackHelis, shape: 'heli', wide: 0.7 * gap,
          at: shifted(troop.at, 0.8 * gap, 0.5 * gap), offset: fract(i * GOLDEN) });
      }
    }
    if (stood) come(scene.troops.filter((t) => t.side === side), Array.from({ length: n }, (_, i) => stood[side](i, contested)));
    contested = Math.max(0, n - held);
  }
  // Under the sea, once the ships have their places. Those with nuclear
  // missiles do not fight: one icon per country, far from the war.
  for (const { side, member, fleet } of members) {
    const { subsBallistic: count } = byId.get(member.id);
    const port = data.sea?.ports[member.id]?.[0];
    if (!(count > 0) || !port) continue;
    // Those of a country whose fleet fights in a closed sea stay in their own port.
    const spot = (state.front ? null : fleet?.station) ?? offing([port[1], port[2]], data.sea.nodes, data.land);
    submerged.push({ side, member: member.id, shape: 'missileSub', icons: 1, count, spot, course: heading(geo.front[0], spot) });
  }
  for (const { icons, spot, ...sub } of submerged.filter((s) => s.icons)) {
    const hidden = sub.shape === 'missileSub';
    const places = (data.land && berths(spot, hidden ? 6 : icons, gap, taken, sub.course, data.land))
      ?? Array.from({ length: icons }, (_, i) => ({ spot: shifted(spot, (i + 1) * gap, -gap), loop: 0 }));
    if (hidden) places.sort((a, b) => dist(b.spot, geo.front[0]) - dist(a.spot, geo.front[0]));
    for (const place of places.slice(0, icons)) {
      taken.push(place.spot);
      scene.subs.push({ ...sub, ...place, offset: fract(scene.subs.length * GOLDEN) });
    }
  }
  scene.carriers = carriers.map((c) => ({ ...c, at: c.at ?? along(c.way, c.from) }));
  scene.focus = [...geo.near, ...[...scene.bases.map((b) => [b.lng, b.lat]),
    ...members.filter((m) => m.fleet).map((m) => m.fleet.station)].filter(close)];

  for (const ship of [...scene.fleets, ...scene.subs]) ship.at = sail(ship, 0.5).at;
  scene.hits = hitsOf(state, scene, { attacker: fighting(state.sides.attacker), defender: fighting(state.sides.defender) },
    new Map(members.filter((m) => m.fleet).map((m) => [m.member.id, m.fleet.station])), gap, { dry: data.land?.dry, home: geo.at(state.attacker), zones: (id) => zones(id, data) });
  scene.subs = scene.subs.map((sub) => {
    const hit = scene.hits.find((h) => h.sub === sub);
    const known = !viewer || sub.side === viewer;
    if (!hit) return known ? sub : null;
    return { ...sub, spot: hit.from, at: hit.from, course: heading(hit.from, hit.at), loop: 0, ...(known ? {} : { contact: hit.start }) };
  }).filter(Boolean);

  const lost = casualties(state);
  for (const side of SIDES) {
    for (const { id, troops, civilians, aircraft, ships } of lost[side]) {
      if (troops + civilians + aircraft + ships) scene.tolls.push({ id, side, troops, civilians, aircraft, ships });
    }
  }
  return scene;
}

// Each unit comes from one of the places where they were, the closest pairs first.
function come(troops, spots) {
  const pairs = troops.flatMap((troop) => spots.map((spot) => ({ troop, spot, km: dist(troop.at, spot) }))).sort((a, b) => a.km - b.km);
  const taken = new Set();
  for (const { troop, spot, km } of pairs) {
    if (taken.has(troop) || taken.has(spot)) continue;
    taken.add(troop).add(spot);
    if (km > 0) troop.from = spot;
  }
}

const nearestOf = (spots, at) => spots.reduce((best, spot) => (dist(spot, at) < dist(best, at) ? spot : best));

const sprite = (kind, icon, [lng, lat], next, extra = {}) => ({
  kind, shape: icon.shape, side: icon.side, member: icon.member, count: icon.count, lng, lat, next, ...extra,
});

const ahead = (at, [east, north]) => shifted(at, 40 * east, 40 * north);

// Where a ship is at moment `t`, and the way it points. On station it makes a
// small loop a week, so that the weeks join smoothly.
function sail(ship, t) {
  const { way, loop } = ship;
  const turn = 2 * Math.PI * fract(t + ship.offset);
  if (ship.spot) {
    const at = shifted(ship.spot, loop * Math.cos(turn), loop * Math.sin(turn));
    return { at, next: ahead(at, ship.course) };
  }
  const week = clamp(t);
  const km = clamp(ship.from + (ship.to - ship.from) * week - ship.behind + loop * Math.cos(turn), 0, way.total);
  const aside = ship.aside(km) + 0.5 * loop * Math.sin(turn);
  return { at: beside(way, km, aside, ship.wide), next: beside(way, km + 40, aside, ship.wide) };
}

/**
 * Where every icon is at moment `t`: 0 to 1 covers the week (ships and convoys
 * advance), and aircraft keep flying their sorties, one per unit of t. On a map
 * that stands still (`resting`) a submarine that attacked shows as well.
 */
export function place(scene, t = 0, resting = false) {
  const week = clamp(t);
  const out = [];
  for (const flight of scene.air) {
    // Out along one side and back along the other: 0 at the base, half way over the target.
    const spot = (moment) => {
      const turn = 2 * Math.PI * moment;
      const [east, north] = [flight.to[0] - flight.from[0], flight.to[1] - flight.from[1]];
      const size = Math.hypot(east, north) || 1;
      const bend = Math.min(60, 0.1 * dist(flight.from, flight.to)) * Math.sin(turn);
      return shifted(between(flight.from, flight.to, (1 - Math.cos(turn)) / 2),
        flight.off[0] + (north / size) * bend, flight.off[1] - (east / size) * bend);
    };
    const moment = fract(t + flight.offset - flight.lag);
    out.push(sprite('air', flight, spot(moment), spot(moment + 0.01), { base: flight.base,
      height: clamp(4 * (1 - Math.cos(2 * Math.PI * moment))) }));
  }
  for (const patrol of scene.patrols) {
    const spot = (moment) => {
      const turn = 2 * Math.PI * moment;
      return shifted(patrol.at, patrol.wide * Math.cos(turn), 0.5 * patrol.wide * Math.sin(turn));
    };
    const moment = fract(t + patrol.offset);
    out.push(sprite('air', patrol, spot(moment), spot(moment + 0.01), { waiting: true }));
  }
  for (const carrier of scene.carriers) {
    const { way, from, to } = carrier;
    const km = way ? from + (to - from) * week : 0;
    const icon = { ...carrier, shape: 'carrier' };
    out.push(way ? sprite('carrier', icon, along(way, km), along(way, km + 40), { sailing: true })
      : sprite('carrier', icon, carrier.at, ahead(carrier.at, carrier.course)));
  }
  for (const ship of scene.fleets) {
    const { at, next } = sail(ship, t);
    out.push(sprite('ship', ship, at, next, { sailing: ship.sailing }));
  }
  for (const sub of scene.subs) {
    // One of the enemy is only seen once it attacks.
    if (sub.contact !== undefined && !resting && t < sub.contact - CONTACT) continue;
    const { at, next } = sail(sub, t);
    out.push(sprite('sub', sub, at, next, { contact: sub.contact !== undefined }));
  }
  for (const convoy of scene.convoys) {
    const { way, wide } = convoy;
    const progress = clamp(convoy.p0 + (convoy.p1 - convoy.p0) * week - convoy.behind);
    const km = progress * way.total;
    const aside = convoy.aside?.(km) ?? 0;
    out.push(sprite('convoy', convoy, beside(way, km, aside, wide), beside(way, km + 40, aside, wide),
      { progress, land: convoy.land, tanks: convoy.tanks }));
  }
  const moved = ease(week);
  for (const troop of scene.troops) {
    const { from, at } = troop;
    out.push(sprite('troop', troop, from === at || moved === 1 ? at : between(from, at, moved), troop.facing));
  }
  return out;
}
