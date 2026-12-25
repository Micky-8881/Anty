// The theater on a globe: who fights, where, how much is occupied and how the
// forces move. d3 and topojson are loaded by index.html.
import { place } from '../anim/scene.js';
import { drawSprite } from './sprites.js';
import { placeNames } from './labels.js';
import { num } from './format.js';

const { d3, topojson } = globalThis;

const RAD = Math.PI / 180;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const LAYERS = ['troop', 'convoy', 'ship', 'carrier', 'air']; // from the ground up
const REACH = 11; // px around an icon that count as touching it
const EDGE = 34; // px left free around what the map frames
const MARGIN = 64; // px from the middle of a name to the side of the map
const KM_PER_DEGREE = 111.2;
const ZOOM = { framed: 24, most: 40 };

/** land is createLand(): the shapes of the countries and their patches. */
export function createGlobe(canvas, tip, { countries, world, bases, land }) {
  const features = topojson.feature(world, world.objects.countries).features;
  const byId = Object.fromEntries(countries.map((c) => [c.id, c]));
  // Everything that stands still is drawn once on `still`; each frame of the
  // animation copies it and draws the icons on top.
  const top = canvas.getContext('2d');
  const still = document.createElement('canvas');
  const context = still.getContext('2d');
  const projection = d3.geoOrthographic().clipAngle(90).precision(0.3);
  const path = d3.geoPath(projection, context);
  const graticule = d3.geoGraticule10();

  let view = null;
  let zoom = 1;
  let framed = null; // 'front' or 'all' while the map shows that, null once it is moved by hand
  let size = { width: 0, height: 0, ratio: 1 };
  let moment = 0; // of the week being shown, 0 to 1
  let touchable = []; // icons on screen: { x, y, icon }
  let labels = []; // names of countries on screen: { id, strong, x, y }

  const point = (id) => [byId[id].lng, byId[id].lat];

  const patchesOf = (id) => {
    const spots = land.patches(id).filter((p) => p.weight >= 0.5).map((p) => p.at);
    return spots.length ? spots : [point(id)];
  };

  // Turn and zoom the globe so that what is asked for fills the map.
  function frame(what) {
    framed = what;
    const places = what === 'all' || !view.scene?.focus.length
      ? [...patchesOf(view.attackerId), ...patchesOf(view.defenderId)] : view.scene.focus;
    const full = Math.min(size.width, size.height) / 2 - 6;
    let centre = d3.geoCentroid({ type: 'MultiPoint', coordinates: places });
    projection.scale(full).translate([size.width / 2, size.height / 2]);
    let wide = 0;
    let tall = 0;
    for (let i = 0; i < 4; i++) {
      projection.rotate([-centre[0], -Math.max(-75, Math.min(75, centre[1]))]);
      const spots = places.filter(visible).map(projection);
      const [[x0, x1], [y0, y1]] = [d3.extent(spots, (p) => p[0]), d3.extent(spots, (p) => p[1])];
      [wide, tall] = [x1 - x0, y1 - y0];
      centre = projection.invert([(x0 + x1) / 2, (y0 + y1) / 2]) ?? centre;
    }
    const least = 0.04 * full; // some 250 km, for the smallest countries
    zoom = Math.min(ZOOM.framed, Math.max(1, Math.min((size.width - 2 * EDGE) / Math.max(least, wide),
      (size.height - 2 * EDGE) / Math.max(least, tall))));
    applyScale();
  }

  function applyScale() {
    const full = Math.min(size.width, size.height) / 2 - 6;
    projection.scale(full * zoom).translate([size.width / 2, size.height / 2]);
  }

  function resize() {
    const width = canvas.clientWidth;
    if (!width) return;
    const height = Math.round(Math.min(Math.max(width * 0.72, 300), 520));
    const ratio = window.devicePixelRatio || 1;
    size = { width, height, ratio };
    canvas.style.height = `${height}px`;
    for (const surface of [canvas, still]) {
      surface.width = Math.round(width * ratio);
      surface.height = Math.round(height * ratio);
    }
    for (const c of [context, top]) c.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (view) {
      if (framed) frame(framed);
      else applyScale();
      draw();
    }
  }

  function fillShape(shape, color, alpha = 1) {
    context.globalAlpha = alpha;
    context.beginPath();
    path(shape);
    context.fillStyle = color;
    context.fill();
    context.globalAlpha = 1;
  }

  const visible = (lngLat) => {
    const [lng, lat] = projection.rotate();
    return d3.geoDistance(lngLat, [-lng, -lat]) < Math.PI / 2 - 0.05;
  };

  // A marker for places the map does not draw (very small countries).
  function dot(id, color, radius) {
    if (!visible(point(id))) return;
    const [x, y] = projection(point(id));
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.fillStyle = color;
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = css('--panel');
    context.stroke();
  }

  function paintMember(member, color) {
    const alpha = { principal: 1, aliado: 0.6, socio: 0.24 }[member.role];
    const shape = land.shape(member.id);
    if (shape) fillShape(shape, color, alpha);
    if (!shape || byId[member.id].areaKm2 < 2000) dot(member.id, color, member.role === 'principal' ? 6 : 4);
  }

  // What is occupied, in the attacker's colour: the land within so many km of
  // where the attackers came in. A hair of background marks the front line.
  function paintOccupation() {
    const shape = land.shape(view.defenderId);
    const { km, entry } = view.scene?.occupied ?? {};
    if (!shape || !(km > 0)) return;
    context.save();
    context.beginPath();
    path(shape);
    context.clip();
    const line = (1.5 / projection.scale()) * (180 / Math.PI); // 1.5 px, in degrees
    for (const [more, color] of [[line, '--panel'], [0, '--attacker']]) {
      const circle = d3.geoCircle().radius(km / KM_PER_DEGREE + more).precision(6);
      context.beginPath();
      for (const spot of entry) path(circle.center(spot)());
      context.fillStyle = css(color);
      context.fill();
    }
    context.restore();
  }

  // The sea lanes in use.
  function paintRoutes() {
    context.setLineDash([2, 5]);
    context.lineCap = 'round';
    context.lineWidth = 1.5;
    context.globalAlpha = 0.55;
    for (const { side, points } of view.scene?.routes ?? []) {
      context.beginPath();
      path({ type: 'LineString', coordinates: points });
      context.strokeStyle = css(`--${side}`);
      context.stroke();
    }
    context.globalAlpha = 1;
    context.setLineDash([]);
  }

  // An air base in use: a runway with its centre line.
  function runway(x, y, color) {
    context.save();
    context.translate(x, y);
    context.rotate(-Math.PI / 6);
    context.lineCap = 'butt';
    const strip = (length, width, style, dash = []) => {
      context.beginPath();
      context.moveTo(-length / 2, 0);
      context.lineTo(length / 2, 0);
      context.lineWidth = width;
      context.strokeStyle = style;
      context.setLineDash(dash);
      context.stroke();
    };
    strip(18, 8, css('--panel'));
    strip(15, 5, color);
    strip(12, 1, css('--panel'), [2.4, 2.4]);
    context.restore();
  }

  const FONT = '"IBM Plex Sans", system-ui, sans-serif';
  function write(text, x, y, font, color, surface = top) {
    surface.font = `${font} ${FONT}`;
    surface.textAlign = 'center';
    surface.lineWidth = 3;
    surface.lineJoin = 'round';
    surface.strokeStyle = css('--panel');
    surface.strokeText(text, x, y);
    surface.fillStyle = css(color);
    surface.fillText(text, x, y);
  }

  // The names of the air bases in use, where they cover neither an icon nor
  // the name of a country.
  function nameBases() {
    const { scene } = view;
    if (!scene) return;
    context.font = `500 11px ${FONT}`;
    const at = (lngLat) => (visible(lngLat) ? projection(lngLat) : null);
    const around = ([x, y], r) => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
    const icons = place(scene, 0).filter((icon) => icon.kind !== 'air').map((icon) => at([icon.lng, icon.lat]));
    const spots = scene.bases.map((base) => ({ base, spot: at([base.lng, base.lat]) })).filter(({ spot }) => spot);
    const taken = [...labels.map(({ x, y, half }) => ({ x0: x - half, x1: x + half, y0: y - 24, y1: y + 12 })),
      ...icons.filter(Boolean).map((spot) => around(spot, 9 * iconScale())),
      ...spots.map(({ spot }) => around(spot, 5))];
    const places = spots.map(({ base, spot: [x, y] }) => (
      { name: base.name, x, y, half: context.measureText(base.name).width / 2 + 3 }));
    for (const { name, x, y } of placeNames(places, taken, size)) write(name, x, y, '500 11px', '--muted', context);
  }

  const onScreen = (lngLat) => {
    if (!visible(lngLat)) return null;
    const [x, y] = projection(lngLat);
    return x > MARGIN && y > 46 && x < size.width - MARGIN && y < size.height - 22 ? [x, y] : null;
  };

  // Where each name goes: the middle of the country or, if that is off the map,
  // the middle of the part that shows.
  function placeLabels() {
    labels = [];
    for (const { id, role } of [...view.attackers, ...view.defenders].filter((m) => m.role !== 'socio').slice(0, 12)) {
      let spot = onScreen(point(id));
      if (!spot) {
        const seen = patchesOf(id).map(onScreen).filter(Boolean);
        const middle = [d3.mean(seen, (p) => p[0]), d3.mean(seen, (p) => p[1])];
        spot = d3.least(seen, (p) => Math.hypot(p[0] - middle[0], p[1] - middle[1]));
      }
      if (spot) labels.push({ id, strong: role === 'principal', half: role === 'principal' ? 70 : 50, x: spot[0], y: spot[1] });
    }
  }

  // The names, and under them what each country has lost.
  function paintLabels() {
    const tolls = new Map((view.scene?.tolls ?? []).map((t) => [t.id, t]));
    for (const { id, strong, x, y } of labels) {
      write(byId[id].name, x, y - 8, strong ? '600 15px' : '500 12px', '--ink');
      const toll = tolls.get(id);
      const [lost, what] = toll?.soldiers >= 1 ? [toll.soldiers, 'soldados']
        : toll?.aircraft >= 1 ? [toll.aircraft, 'aviones'] : toll?.ships >= 1 ? [toll.ships, 'buques'] : [0];
      if (lost) write(`−${num(lost)} ${what}`, x, y + (strong ? 7 : 5), '500 12px', '--muted');
    }
  }

  const iconScale = () => Math.min(1, Math.max(0.68, size.width / 640));

  function paintIcons() {
    touchable = [];
    const { scene } = view;
    if (!scene) return;
    const colors = { attacker: css('--attacker'), defender: css('--defender') };
    const halo = css('--panel');
    const scale = iconScale();
    const icons = place(scene, moment).sort((a, b) => LAYERS.indexOf(a.kind) - LAYERS.indexOf(b.kind));
    for (const icon of icons) {
      const at = [icon.lng, icon.lat];
      if (!visible(at)) continue;
      const [x, y] = projection(at);
      if (x < -10 || y < -10 || x > size.width + 10 || y > size.height + 10) continue;
      const [nx, ny] = projection(icon.next);
      const angle = nx === x && ny === y ? 0 : Math.atan2(ny - y, nx - x);
      const shape = icon.kind === 'convoy' && icon.land ? 'truck' : icon.kind;
      drawSprite(top, shape, x, y, angle, { fill: colors[icon.side], halo, scale });
      touchable.push({ x, y, icon });
    }
    for (const base of scene.bases) {
      if (!visible([base.lng, base.lat])) continue;
      const [x, y] = projection([base.lng, base.lat]);
      touchable.push({ x, y, icon: { ...base, kind: 'base' } });
    }
  }

  // The still part and, over it, the icons at this moment.
  function compose() {
    if (!view || !size.width) return;
    top.setTransform(1, 0, 0, 1, 0, 0);
    top.clearRect(0, 0, canvas.width, canvas.height);
    top.drawImage(still, 0, 0);
    top.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
    paintIcons();
    paintLabels();
  }

  function draw() {
    if (!view || !size.width) return;
    context.clearRect(0, 0, size.width, size.height);
    context.beginPath();
    path({ type: 'Sphere' });
    context.fillStyle = css('--ocean');
    context.fill();
    context.lineWidth = 1;
    context.strokeStyle = css('--rule');
    context.stroke();
    context.beginPath();
    path(graticule);
    context.strokeStyle = css('--rule');
    context.lineWidth = 0.5;
    context.stroke();

    for (const shape of features) fillShape(shape, css('--land'));
    for (const member of view.attackers) paintMember(member, css('--attacker'));
    for (const member of view.defenders) paintMember(member, css('--defender'));
    paintOccupation();
    context.beginPath();
    for (const shape of features) path(shape);
    context.lineWidth = 0.6;
    context.strokeStyle = css('--ocean');
    context.stroke();

    paintRoutes();

    // US bases, if the United States is fighting.
    const usa = [...view.attackers, ...view.defenders].find((m) => m.id === 'USA' && m.role !== 'socio');
    if (usa) {
      context.fillStyle = css('--ink');
      for (const base of bases.filter((b) => b.owner === 'USA' && b.troops >= 1000)) {
        if (!visible([base.lng, base.lat])) continue;
        const [x, y] = projection([base.lng, base.lat]);
        context.beginPath();
        for (const [dx, dy] of [[0, -4], [4, 0], [0, 4], [-4, 0]]) context.lineTo(x + dx, y + dy);
        context.fill();
      }
    }

    for (const base of view.scene?.bases ?? []) {
      if (visible([base.lng, base.lat])) runway(...projection([base.lng, base.lat]), css(`--${base.side}`));
    }
    placeLabels();
    nameBases();
    compose();
  }

  function roleOf(id) {
    const find = (list) => list.find((m) => m.id === id);
    const attacking = find(view.attackers);
    const defending = find(view.defenders);
    if (attacking) return attacking.role === 'principal' ? 'atacante' : `del lado atacante (${attacking.role})`;
    if (defending) return defending.role === 'principal' ? 'defensor' : `del lado defensor (${defending.role})`;
    return null;
  }

  // What an icon stands for, with the exact figure of its group.
  function describe(icon) {
    const { name } = byId[icon.member];
    const each = (kind) => `(cada icono = ${num(view.scene.unit[kind])})`;
    const n = num(icon.count);
    return {
      air: () => `${name}: ${n} aviones de combate en el teatro ${each('aircraft')}`,
      ship: () => `${name}: ${n} buques de guerra ${icon.sailing ? 'navegando hacia el teatro' : 'en el teatro'} ${each('ships')}`,
      carrier: () => `${name}: ${n} portaaviones${Math.round(icon.count) === 1 ? '' : ' en total'}${
        icon.sailing ? ', navegando hacia el teatro' : ''}`,
      convoy: () => `${name}: ${n} soldados en camino por ${icon.land ? 'tierra' : 'mar'} ${each('soldiers')}`,
      troop: () => `${name}: ${n} soldados en el frente ${each('soldiers')}`,
      base: () => `Base aérea ${icon.name} (${name})`,
    }[icon.kind]();
  }

  function countryAt(xy) {
    const lngLat = projection.invert(xy);
    const hit = lngLat && visible(lngLat) && features.find((f) => d3.geoContains(f, lngLat));
    const country = hit && byId[land.idOf(hit)];
    if (!country) return null;
    const role = roleOf(country.id);
    return role ? `${country.name} · ${role}` : country.name;
  }

  function hover(event) {
    if (!view) return;
    const box = canvas.getBoundingClientRect();
    const xy = [event.clientX - box.left, event.clientY - box.top];
    let near = null;
    for (const spot of touchable) {
      const away = Math.hypot(spot.x - xy[0], spot.y - xy[1]);
      if (away < (near?.away ?? REACH)) near = { away, icon: spot.icon };
    }
    const text = near ? describe(near.icon) : countryAt(xy);
    tip.hidden = !text;
    if (!text) return;
    tip.textContent = text;
    tip.style.left = `${Math.max(4, Math.min(xy[0] + 12, size.width - 232))}px`;
    tip.style.top = `${xy[1] + 14}px`;
  }

  canvas.addEventListener('pointermove', hover);
  canvas.addEventListener('click', hover); // a tap on a phone
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; });

  function turn(dx, dy) {
    framed = null;
    const [lng, lat] = projection.rotate();
    const step = 70 / projection.scale();
    projection.rotate([lng + dx * step, Math.max(-75, Math.min(75, lat - dy * step))]);
    draw();
  }
  // The mouse turns the globe any way. A finger only sideways, so that a
  // vertical swipe over the map still scrolls the page.
  d3.select(canvas).call(d3.drag()
    .filter((event) => event.type === 'mousedown' && !event.ctrlKey && !event.button)
    .on('drag', (event) => turn(event.dx, event.dy)));
  canvas.style.touchAction = 'pan-y';
  let finger = null;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') finger = event.clientX;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'touch' || finger === null) return;
    turn(event.clientX - finger, 0);
    finger = event.clientX;
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { finger = null; });

  new ResizeObserver(resize).observe(canvas.parentElement);

  return {
    /** Draw a week of the war: the coalitions and the scene of buildScene(). */
    show(next, { recentre = false } = {}) {
      view = next;
      moment = 0;
      if (!size.width) resize();
      if (!size.width) return;
      if (recentre) frame('front');
      draw();
    },
    zoomBy(factor) {
      framed = null;
      zoom = Math.min(ZOOM.most, Math.max(1, zoom * factor));
      applyScale();
      draw();
    },
    /** Frame the 'front', or 'all' of the two main countries. */
    look(what) {
      if (!view) return;
      frame(what);
      draw();
    },
    /** Move the icons to moment `t` (0 to 1) of the week. */
    frame(t) {
      moment = t;
      compose();
    },
    redraw: draw,
  };
}
