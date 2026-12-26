// What stands still on the map while the week goes by: who holds each country,
// what is occupied, the sea lanes, the air bases, the headquarters and the names.
import { place } from '../anim/scene.js';
import { dist, ease } from '../anim/paths.js';
import { ring, stroke, pack, circle } from './outlines.js';
import { drawFactory, drawPost, drawRunway, TINTS } from './sprites.js';
import { placeNames, spread, over, around } from './labels.js';
import { num, pct, pct1 } from './format.js';

const KM_PER_DEGREE = 111.2;
const FILL = { attacker: '224, 64, 47', defender: '47, 143, 232' };
const EDGE = { attacker: '#ff8a7a', defender: '#8cc8ff' }; // of the countries of each side
// How strong the colour of a country is, by its part in the war.
const STRENGTH = { principal: { fill: 0.24, line: 1.4 }, aliado: { fill: 0.16, line: 1 }, socio: { fill: 0, line: 0.8 } };
const NAMES = 12; // countries with their name on
const LONG = 18; // letters of a place that is written up to its comma
const FRONT_STEPS = 24; // places the front goes through in a week
const EARTH_KM = 6371;
const LANE_STEP = 3; // degrees between the points of a sea lane
const FACTORY = { apart: 34, smog: 54 }; // px between two of a campaign, and of the dirty air around an old one
export const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
export const BODY = '"IBM Plex Sans", system-ui, sans-serif';

// A name without accents or capitals, to compare it.
const plainly = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Text with a dark edge, to be read over the picture. */
export function write(c, text, x, y, font, color) {
  c.font = font;
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.lineWidth = 3.5;
  c.strokeStyle = 'rgba(5, 10, 16, 0.82)';
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
}

// The same line through points no more than a few degrees apart, as the ships sail it.
function fine(points) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const east = ((b[0] - a[0] + 540) % 360) - 180;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(east), Math.abs(b[1] - a[1])) / LANE_STEP));
    for (let k = 1; k <= steps; k++) out.push([a[0] + (east * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
  }
  return out;
}

// Thin slanted lines, to tell occupied land from the country of the attacker.
function stripes() {
  const image = Object.assign(document.createElement('canvas'), { width: 16, height: 16 });
  const c = image.getContext('2d');
  c.strokeStyle = 'rgba(255, 214, 204, 0.34)';
  c.lineWidth = 2.6;
  for (const x of [-16, -8, 0, 8, 16]) {
    c.beginPath();
    c.moveTo(x - 2, 18);
    c.lineTo(x + 18, -2);
    c.stroke();
  }
  return image;
}

export function createStill({ byId, land, outlines, bases }) {
  const lanes = new WeakMap(); // the points of a sea lane → its line
  const fronts = new WeakMap(); // what is occupied → how far → its circles
  let hatch = null; // the pattern of the occupied land
  const strip = { of: null, key: '', box: null, canvas: null }; // the last advance drawn
  const patches = (id) => {
    const spots = land.patches(id).filter((p) => p.weight >= 0.5).map((p) => p.at);
    return spots.length ? spots : [[byId[id].lng, byId[id].lat]];
  };

  // The colour of a side over its country, stronger along the border.
  function territory(c, camera, { id, role }, side, plain) {
    const { fill, line } = STRENGTH[role];
    c.beginPath();
    if (!outlines.trace(c, id, camera)) return;
    if (fill) {
      c.fillStyle = `rgba(${FILL[side]}, ${fill})`;
      c.fill();
    }
    if (fill && !plain) {
      c.save();
      c.clip();
      c.lineWidth = 9;
      c.strokeStyle = `rgba(${FILL[side]}, 0.45)`;
      c.stroke();
      c.restore();
    }
    c.lineWidth = line;
    c.strokeStyle = EDGE[side];
    if (role === 'socio') c.setLineDash([4, 4]);
    c.stroke();
    c.setLineDash([]);
  }

  // Along a border an advance shows once it makes a strip.
  const shows = ({ entry: [first, second] }, km) => km > (second ? 0.6 * dist(first, second) : 0);

  // The land within `km` of where the attackers came in, in their colour, with
  // a bright front line if `edge`; only what is `beyond` so many km. What is
  // `ceded` goes in the plain colour of the `side` that keeps it.
  function occupation(c, camera, id, occupied, km, { edge = true, beyond = 0, side = 'attacker', ceded = false } = {}) {
    if (!shows(occupied, km)) return;
    if (!fronts.has(occupied)) fronts.set(occupied, new Map());
    const known = fronts.get(occupied);
    const cover = (far) => {
      if (!known.has(far)) known.set(far, occupied.entry.map((spot) => circle(spot, far / KM_PER_DEGREE)));
      c.beginPath();
      for (const line of known.get(far)) ring(c, line, camera);
    };
    const clear = (far) => {
      cover(far);
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = '#000';
      c.fill();
      c.globalCompositeOperation = 'source-over';
    };
    c.save();
    c.beginPath();
    if (outlines.trace(c, id, camera)) {
      c.clip();
      if (edge) {
        cover(km);
        c.lineWidth = ceded ? 7 : 5;
        c.strokeStyle = ceded ? '#ffffff' : '#ffd3c9';
        c.stroke();
      }
      clear(km);
      c.fillStyle = `rgba(${FILL[side]}, ${ceded ? 0.72 : 0.5})`;
      c.fill();
      if (!ceded) {
        hatch ??= c.createPattern(stripes(), 'repeat');
        c.fillStyle = hatch;
        c.fill();
      }
      if (shows(occupied, beyond)) clear(beyond);
    }
    c.restore();
  }

  // How much is occupied, or changes hands, in the middle of it, where it covers the least.
  function share(c, camera, area, now, word, free, covered) {
    if (!(now >= 0.005) || (camera.scale * area.km) / EARTH_KM < 16) return null;
    c.font = `600 19px ${DISPLAY}`;
    const half = c.measureText(`${word} 00,0 %`).width / 2 + 4;
    const box = ([x, y]) => ({ x0: x - half, x1: x + half, y0: y - 9, y1: y + 9 });
    const middle = camera.project(area.label);
    const best = area.spots.filter((spot) => camera.visible(spot)).map((spot) => camera.project(spot))
      .filter((at) => box(at).x0 >= free.x0 && box(at).x1 <= free.x1 && box(at).y0 >= free.y0 && box(at).y1 <= free.y1)
      .map((at) => ({ at, covers: covered(box(at)), far: Math.hypot(at[0] - middle[0], at[1] - middle[1]) }))
      .reduce((a, b) => (!a || b.covers < a.covers || (b.covers === a.covers && b.far < a.far) ? b : a), null);
    return best && { word, x: best.at[0], y: best.at[1] + 6, box: box(best.at) };
  }

  // The road of a column: a dashed line over a dark one.
  function road(c, camera, { side, points }) {
    if (!lanes.has(points)) lanes.set(points, pack(fine(points)));
    for (const [width, color, dash] of [[6, 'rgba(8, 14, 21, 0.55)', []], [2.6, TINTS[side][0], [9, 6]]]) {
      c.beginPath();
      stroke(c, lanes.get(points), camera);
      c.setLineDash(dash);
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke();
    }
    c.setLineDash([]);
  }

  // The countries too small for the map get a point.
  function islet(c, camera, { id, role }, side) {
    const spot = [byId[id].lng, byId[id].lat];
    if ((land.shape(id) && byId[id].areaKm2 >= 2000) || role === 'socio' || !camera.visible(spot)) return;
    c.beginPath();
    c.arc(...camera.project(spot), role === 'principal' ? 6 : 4, 0, 2 * Math.PI);
    [, c.fillStyle] = TINTS[side];
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = '#0a1119';
    c.stroke();
  }

  function sailed(c, camera, { side, points }) {
    if (!lanes.has(points)) lanes.set(points, pack(fine(points)));
    c.beginPath();
    stroke(c, lanes.get(points), camera);
    [c.strokeStyle] = TINTS[side];
    c.stroke();
  }

  // Where the name of each country goes: over its land, covering as few of the
  // `busy` places as it can.
  function countryNames(c, camera, view, free, busy, shields) {
    const names = [];
    const inside = (box) => box.x0 >= free.x0 && box.x1 <= free.x1 && box.y0 >= free.y0 && box.y1 <= free.y1
      && !free.boxes.some((covered) => over(box, covered));
    const members = [...view.attackers.map((m) => ({ ...m, side: 'attacker' })), ...view.defenders.map((m) => ({ ...m, side: 'defender' }))]
      .filter((m) => (view.only ? view.only.has(m.id) : m.role !== 'socio')).sort((a, b) => (b.role === 'principal') - (a.role === 'principal')).slice(0, NAMES);
    for (const { id, role, side } of members) {
      const strong = role === 'principal';
      const text = strong ? byId[id].name.toLocaleUpperCase('es') : byId[id].name;
      const font = strong ? `700 26px ${DISPLAY}` : `600 16px ${DISPLAY}`;
      c.font = font;
      const half = Math.max(44, c.measureText(text).width / 2 + 4);
      const box = ([x, y]) => ({ x0: x - half, x1: x + half, y0: y - (strong ? 24 : 16), y1: y + 20 });
      const seen = [[byId[id].lng, byId[id].lat], ...patches(id)].filter((spot) => camera.visible(spot))
        .map((spot) => camera.project(spot)).filter((at) => inside(box(at)));
      if (!seen.length) continue;
      // The middle of the country or, if that does not show, of the part that does.
      const middle = camera.visible([byId[id].lng, byId[id].lat]) && inside(box(camera.project([byId[id].lng, byId[id].lat])))
        ? seen[0] : [0, 1].map((k) => seen.reduce((sum, at) => sum + at[k], 0) / seen.length);
      const spots = seen.map((at) => ({ at, box: box(at), far: Math.hypot(at[0] - middle[0], at[1] - middle[1]) }))
        .map((spot) => {
          const covered = (boxes) => boxes.filter((other) => over(spot.box, other)).length;
          return { ...spot, covers: covered(busy) + 5 * covered(shields) + 9 * covered(names.map((n) => n.box)) };
        });
      const best = spots.reduce((a, b) => (b.covers < a.covers || (b.covers === a.covers && b.far < a.far) ? b : a));
      // With so few names on the whole globe, one that falls on another is left out.
      if (view.only && names.some((n) => over(best.box, n.box))) continue;
      names.push({ id, side, strong, text, font, x: best.at[0], y: best.at[1], box: best.box });
    }
    return names;
  }

  return {
    /**
     * Draws it all and returns what can be pointed at and what goes over the
     * icons: { spots, names, held }, the names of the countries and where to
     * say how much is occupied. `free` is the part without panels, less the
     * `boxes` of the ones inside it; `plain` leaves out the details while the
     * globe is moving, and `playing` what advance() draws while a week goes by.
     */
    paint(c, camera, view, { free, plain = false, small = false, playing = false }) {
      const { scene } = view;
      c.lineJoin = 'round';
      c.beginPath();
      outlines.borders(c, camera);
      c.lineWidth = 0.7;
      c.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      c.stroke();
      const sides = [['defender', view.defenders], ['attacker', view.attackers]];
      for (const [side, members] of sides) {
        for (const member of [...members].reverse()) territory(c, camera, member, side, plain);
      }
      for (const { id } of (view.lands ?? []).filter(({ whole }) => whole)) territory(c, camera, { id, role: 'principal' }, 'attacker', plain);
      const { km, before } = scene.occupied;
      const { deal } = view;
      const agreed = deal && deal.stage !== 'held' ? deal : null;
      const still = !(playing && km !== before);
      // Once the peace is signed nothing is occupied any more.
      if (deal?.stage !== 'signed') occupation(c, camera, view.defenderId, scene.occupied, still ? km : Math.min(km, before), { edge: still && !agreed });
      if (agreed) occupation(c, camera, agreed.id, agreed, agreed.km, { side: agreed.side, ceded: true });
      // What a campaign holds of other countries since before this war.
      for (const strip of (view.lands ?? []).filter(({ whole }) => !whole)) occupation(c, camera, strip.id, strip, strip.km, { ceded: true });
      for (const [side, members] of sides) for (const member of members) islet(c, camera, member, side);

      c.save();
      c.setLineDash([3, 6]);
      c.lineCap = 'round';
      c.lineWidth = 1.6;
      c.globalAlpha = 0.6;
      for (const lane of scene.routes) sailed(c, camera, lane);
      c.lineCap = 'butt';
      c.globalAlpha = 0.85;
      for (const way of scene.roads) road(c, camera, way);
      c.restore();

      const at = (place) => {
        if (!camera.visible([place.lng, place.lat])) return null;
        const [x, y] = camera.project([place.lng, place.lat]);
        return x > -20 && y > -20 && x < camera.width + 20 && y < camera.height + 20 ? { ...place, x, y } : null;
      };
      // The bases of the United States, if it is fighting.
      if (!view.only && [...view.attackers, ...view.defenders].some((m) => m.id === 'USA' && m.role !== 'socio')) {
        c.fillStyle = '#ffffff';
        c.strokeStyle = '#0a1119';
        c.lineWidth = 1.5;
        for (const spot of bases.filter((b) => b.owner === 'USA' && b.troops >= 1000).map(at).filter(Boolean)) {
          c.beginPath();
          for (const [dx, dy] of [[0, -4], [4, 0], [0, 4], [-4, 0]]) c.lineTo(spot.x + dx, spot.y + dy);
          c.closePath();
          c.stroke();
          c.fill();
        }
      }
      const strips = scene.bases.map(at).filter(Boolean);
      for (const strip of strips) drawRunway(c, strip.x, strip.y, strip.side, small ? 0.85 : 1);
      const r = small ? 11 : 13;
      const posts = spread(scene.posts.map(at).filter(Boolean).sort((a, b) => b.main - a.main), 2 * r + 2);
      for (const post of posts) {
        if (Math.hypot(post.px - post.x, post.py - post.y) > 2) {
          // Moved to leave room: a line to where it is.
          c.beginPath();
          c.moveTo(post.x, post.y);
          c.lineTo(post.px, post.py);
          c.lineWidth = 1.2;
          [c.strokeStyle] = TINTS[post.side];
          c.stroke();
        }
      }
      // The factories of a campaign, where there is room for them.
      const works = [];
      for (const place of (view.factories ?? []).map(({ at: [lng, lat], ...f }) => at({ ...f, lng, lat })).filter(Boolean)) {
        if ([...works, ...posts.map((p) => ({ x: p.px, y: p.py }))].every((other) => Math.hypot(other.x - place.x, other.y - place.y) > FACTORY.apart * (small ? 0.85 : 1))) works.push(place);
      }
      for (const { x, y } of works.filter((f) => f.kind === 'old' && !f.rising)) {
        const smog = c.createRadialGradient(x, y - 8, 0, x, y - 8, FACTORY.smog);
        smog.addColorStop(0, 'rgba(92, 70, 48, 0.5)');
        smog.addColorStop(1, 'rgba(92, 70, 48, 0)');
        c.fillStyle = smog;
        c.fillRect(x - FACTORY.smog, y - 8 - FACTORY.smog, 2 * FACTORY.smog, 2 * FACTORY.smog);
      }
      for (const f of works) drawFactory(c, f.x, f.y, { ...f, scale: small ? 0.95 : 1.35 });
      for (const post of posts) drawPost(c, post.branch, post.px, post.py, post.side, r);
      const spots = [...strips.map((s) => ({ x: s.x, y: s.y, icon: { ...s, kind: 'base' } })),
        ...posts.map((p) => ({ x: p.px, y: p.py, icon: { ...p, kind: 'post' } })),
        ...works.map((f) => ({ x: f.x, y: f.y, icon: { ...f, kind: 'factory', sort: f.kind, member: f.id } }))];
      const shields = posts.map((p) => around(p.px, p.py, r));
      const icons = place(scene, 1, true).map(at).filter(Boolean).map(({ x, y }) => around(x, y, 10));
      const names = countryNames(c, camera, view, free, [...strips.map((s) => around(s.x, s.y, 6)), ...works.map((f) => around(f.x, f.y, 14)), ...icons], shields);
      const covers = (box) => {
        const covered = (boxes) => boxes.filter((other) => over(box, other)).length;
        return covered(icons) + 5 * covered(shields) + 9 * covered(names.map((n) => n.box));
      };
      const whole = deal?.stage === 'held' && deal.share >= 1;
      const held = agreed ? share(c, camera, agreed, agreed.share, { signed: 'Cedido', taken: 'Tuyo:' }[agreed.stage] ?? 'Se cedería', free, covers)
        : share(c, camera, scene.occupied, scene.occupied.share[1], whole ? 'Anexionado' : deal ? 'Sin tratado' : 'Ocupado', free, covers);
      if (plain) return { spots, names, held };

      // The names of the headquarters and, where there is room left, of the bases.
      const taken = [...free.boxes, ...names.map((n) => n.box), ...(held ? [held.box] : []), ...shields, ...strips.map((s) => around(s.x, s.y, 5)), ...works.map((f) => around(f.x, f.y, 13))];
      const [bold, thin, deep] = [`600 15px ${DISPLAY}`, `500 12px ${BODY}`, `600 12px ${BODY}`];
      const measured = (text, font) => {
        c.font = font;
        return c.measureText(text).width / 2 + 3;
      };
      const room = { width: free.x1, height: free.y1, x0: free.x0, y0: free.y0 };
      // One name for each place, with the first of its headquarters under it.
      const seats = placeNames(posts.filter((p, i) => p.main && posts.findIndex((other) => other.place === p.place) === i).map((p) => {
        const title = p.place.length > LONG ? p.place.split(',')[0] : p.place;
        const below = p.capital ? 'Puesto de mando' : p.name;
        // On a phone there is only room for the place.
        return { title, below: small ? null : below, x: p.px, y: p.py, lines: small ? 1 : 2, clear: r + 2,
          half: Math.max(measured(title, bold), small ? 0 : measured(below, thin)) };
      }), taken, room);
      for (const { title, below, x, y } of seats) {
        write(c, title, x, y, bold, '#ffffff');
        if (below) write(c, below, x, y + 13, thin, '#c9d6e2');
      }
      taken.push(...seats.map((s) => s.box));
      // How many submarines each country has there, by the one with room for it.
      const boats = scene.subs.filter((sub) => sub.contact === undefined)
        .map((sub) => at({ lng: sub.at[0], lat: sub.at[1], ...sub })).filter(Boolean);
      const counted = new Set();
      for (const { member, shape, count, side, x, y } of boats) {
        const kind = `${member}|${shape}`;
        if (counted.has(kind)) continue;
        const n = num(Math.max(1, count));
        const name = shape === 'missileSub' ? `${n} con misiles nucleares` : `${n} ${n === '1' ? 'submarino' : 'submarinos'}`;
        const [label] = placeNames([{ x, y, half: measured(name, deep), clear: small ? 12 : 15 }], [...taken, ...icons], room);
        if (!label) continue;
        write(c, name, label.x, label.y, deep, TINTS[side][0]);
        taken.push(label.box);
        counted.add(kind);
      }
      const called = strips.filter((s) => !seats.some((seat) => plainly(seat.title).startsWith(plainly(s.name))))
        .map((s) => ({ name: s.name, x: s.x, y: s.y, half: measured(s.name, thin) }));
      for (const { name, x, y } of placeNames(called, taken, room)) {
        write(c, name, x, y, thin, '#dbe5ee');
      }
      return { spots, names, held };
    },

    /** The advance of the week, up to where the front is at moment `t`; `ratio`, pixels per point of `c`. */
    advance(c, camera, view, t, ratio) {
      const { occupied } = view.scene;
      const { before, km, entry } = occupied;
      const step = Math.round(t * FRONT_STEPS);
      const { lng, lat, scale, x, y, width, height } = camera;
      const key = [step, lng, lat, scale, x, y, width, height, ratio].join();
      if (strip.of !== occupied || strip.key !== key) {
        Object.assign(strip, { of: occupied, key, box: null });
        const now = before + (km - before) * ease(step / FRONT_STEPS);
        // Only the part of the map where it can be, which is kept until the front moves again.
        const reach = (scale * Math.max(now, before)) / EARTH_KM + 6;
        const seen = entry.filter((spot) => camera.visible(spot)).map((spot) => camera.project(spot));
        const [x0, y0] = [0, 1].map((k) => Math.max(0, Math.floor(Math.min(...seen.map((at) => at[k])) - reach)));
        const [x1, y1] = [width, height].map((most, k) => Math.min(most, Math.ceil(Math.max(...seen.map((at) => at[k])) + reach)));
        if (x1 > x0 && y1 > y0) {
          strip.box = [x0, y0, x1 - x0, y1 - y0];
          strip.canvas ??= document.createElement('canvas');
          Object.assign(strip.canvas, { width: Math.round((x1 - x0) * ratio), height: Math.round((y1 - y0) * ratio) });
          const inside = strip.canvas.getContext('2d');
          inside.setTransform(ratio, 0, 0, ratio, -x0 * ratio, -y0 * ratio);
          occupation(inside, camera, view.defenderId, occupied, now, { beyond: Math.min(before, km) });
        }
      }
      if (strip.box) c.drawImage(strip.canvas, ...strip.box);
    },

    /** The names of the countries, under them what each one has lost, and how much is occupied at moment `t`. */
    paintNames(c, { names, held }, { scene: { tolls, occupied }, deal }, t) {
      if (held) {
        const [from, to] = deal ? [deal.share, deal.share] : occupied.share;
        const now = from + (to - from) * ease(t);
        write(c, `${held.word} ${deal || now < 0.1 ? pct1(now) : pct(now)}`, held.x, held.y, `600 19px ${DISPLAY}`, '#ffe9e4');
      }
      for (const { id, side, strong, text, font, x, y } of names) {
        write(c, text, x, y, font, strong ? { attacker: '#ffd6ce', defender: '#d6ecff' }[side] : '#ffffff');
        const toll = tolls.find((t) => t.id === id);
        const lines = !toll ? [] : [[toll.troops, 'militar', 'militares'], [toll.civilians, 'civil', 'civiles'],
          [toll.aircraft, 'avión', 'aviones'], [toll.ships, 'buque', 'buques']].filter(([n]) => n >= 1).slice(0, strong ? 2 : 1);
        for (const [i, [n, one, many]] of lines.entries()) {
          write(c, `−${num(n)} ${n === 1 ? one : many}`, x, y + 15 * (i + 1), `600 13px ${BODY}`, many === 'civiles' ? '#ffffff' : '#ffe2a8');
        }
      }
    },
    patches,
  };
}
