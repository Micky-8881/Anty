// The theater of the war on the satellite globe: who fights, where, and how the
// forces move. Three canvases, one over the other: the picture, what stands
// still and the icons, which are the only thing drawn in each frame.
import { place } from '../anim/scene.js';
import { aimAt, named } from '../anim/aim.js';
import { dist, ease } from '../anim/paths.js';
import { createCamera, mix } from './camera.js';
import { createOutlines } from './outlines.js';
import { createGround } from './ground.js';
import { createStill, write, BODY } from './still.js';
import { createSprites } from './sprites.js';
import { createBlasts } from './blast.js';
import { drawAim, drawHit, drawFigure, drawContact, drawMark, drawSonar } from './effects.js';
import { drawExchange } from './exchange.js';
import { listen } from './gestures.js';
import { describe } from './tips.js';
import { pct1 } from './format.js';

const LAYERS = ['troop', 'convoy', 'sub', 'ship', 'carrier', 'air']; // from the ground up
const REACH = { mouse: 14, touch: 24 }; // px around an icon that count as touching it
const EDGE = { large: 26, small: 14 }; // px left free around what the map frames
const PHONE = 700; // px of a map that counts as small
const CLOSEST = { framed: 7000, byHand: 9000 }; // radius of the globe, in px
const TRAVEL = 650; // ms to go from one view to another
const HEAVY = 45; // ms between two frames that are too many
const FINGER = 36; // px around a place that count as choosing it
const EARTH_KM = 6371.0088;
const DENSE = 2; // pixels per point at most: more take longer to draw and hardly show
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

/**
 * elements = { ground, still, icons, tip }: three canvases that fill the same
 * box, and the element for what is pointed at. data = { countries, world,
 * bases, land, ground (index of the picture), air, byId (its countries by code, if they change) }.
 */
export function createGlobe(elements, { countries, world, bases, land, ground: index, air,
  byId = Object.fromEntries(countries.map((c) => [c.id, c])) }) {
  const { tip } = elements;
  const canvas = elements.icons;
  const [under, top] = [elements.still.getContext('2d'), canvas.getContext('2d')];
  const outlines = createOutlines({ land, world, topojson: globalThis.topojson });
  const still = createStill({ byId, land, outlines, bases });
  const sprites = createSprites();
  const blasts = createBlasts();
  const picture = createGround(elements.ground, { index, flat: outlines.ground, changed: () => request() });
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let view = null;
  let bare = null; // the same without the war, for the nuclear attack that ends it
  let camera = createCamera({ lng: 20, lat: 20, scale: 200 });
  let framed = null; // 'front', 'all' or some places while the map shows that, null once it is moved by hand
  let size = { width: 0, height: 0, ratio: 1 };
  let inset = { top: 0, right: 0, bottom: 0, left: 0 }; // covered by panels
  let boxes = []; // the ones that cover part of what is left
  let moment = 1; // of the week being shown, 0 to 1
  let resting = true; // between weeks
  let launched = 1; // moment of the nuclear attack that ends a war, 0 to 1
  let touchable = []; // icons on screen: { x, y, icon }
  let spots = []; // the same, of what stands still
  let written = { names: [], held: null }; // over the icons
  let due = 0; // the next drawing of the whole map
  let moving = false;
  let slow = false; // this machine cannot redraw the whole map in every frame
  let last = 0;
  let trip = 0; // the travel under way
  let pins = []; // where the missiles of the coming week fall: [[lng, lat]]
  let aiming = null; // the player is choosing that: { marks (anim/aim.js), pick, near (the one pointed at) }

  const free = () => ({ x0: inset.left, y0: inset.top, x1: size.width - inset.right, y1: size.height - inset.bottom, boxes });
  // The globe whole, in the part of the map that no panel covers.
  const least = () => {
    const { x0, y0, x1, y1 } = free();
    return Math.max(60, Math.min(x1 - x0, y1 - y0) / 2 - 8);
  };

  function target(what) {
    const next = camera.copy();
    const places = Array.isArray(what) ? what : what === 'all' || !view.scene.focus.length
      ? [...still.patches(view.attackerId), ...still.patches(view.defenderId)] : view.scene.focus;
    const { x0, y0, x1, y1 } = free();
    const edge = EDGE[size.width < PHONE ? 'small' : 'large'];
    next.fit(places, { x0: x0 + edge, y0: y0 + edge, x1: x1 - edge, y1: y1 - edge }, { least: least(), most: CLOSEST.framed });
    return next;
  }

  // Go to another view; without animations, at once.
  function travel(next) {
    cancelAnimationFrame(trip);
    if (calm.matches || document.hidden || !written.names.length) {
      camera = next;
      moving = false;
      draw();
      return;
    }
    const from = camera.copy();
    const start = performance.now();
    moving = true;
    const step = (now) => {
      const part = clamp((now - start) / TRAVEL, 0, 1);
      camera = mix(from, next, ease(part));
      moving = part < 1;
      draw();
      if (moving) trip = requestAnimationFrame(step);
    };
    trip = requestAnimationFrame(step);
  }

  function look(what) {
    framed = what;
    travel(target(what));
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, DENSE);
    if (width === size.width && height === size.height && ratio === size.ratio) return;
    size = { width, height, ratio };
    for (const surface of [canvas, elements.still]) {
      surface.width = Math.round(width * ratio);
      surface.height = Math.round(height * ratio);
    }
    settle();
  }
  // After the map or its panels change size.
  function settle() {
    if (!size.width) return;
    Object.assign(camera, { width: size.width, height: size.height });
    if (!view) return;
    cancelAnimationFrame(trip);
    moving = false;
    if (framed) {
      camera = target(framed);
    } else {
      const { x0, y0, x1, y1 } = free();
      [camera.x, camera.y] = [(x0 + x1) / 2, (y0 + y1) / 2];
      camera.scale = Math.max(camera.scale, least());
    }
    draw();
  }

  function request() {
    due ||= requestAnimationFrame(() => {
      due = 0;
      draw();
    });
  }

  function draw() {
    if (!view || !size.width) return;
    cancelAnimationFrame(due);
    due = 0;
    const now = performance.now();
    if (moving && now - last < 1000) slow ||= now - last > HEAVY;
    last = now;
    // While it moves, a slow machine draws the picture with fewer pixels.
    const fine = moving && slow ? Math.min(1, size.ratio) : size.ratio;
    const [wide, tall] = [Math.round(size.width * fine), Math.round(size.height * fine)];
    if (elements.ground.width !== wide || elements.ground.height !== tall) {
      Object.assign(elements.ground, { width: wide, height: tall });
    }
    picture.draw(camera, fine);
    settleStill();
    compose();
  }

  // The map without the war: the countries that launch or are reached, and nothing else on them.
  function strip() {
    if (!view.exchange) return null;
    const empty = Object.fromEntries(Object.entries(view.scene).map(([key, value]) => [key, Array.isArray(value) ? [] : value]));
    return { ...view, scene: { ...empty, occupied: { ...view.scene.occupied, share: [0, 0] } },
      only: new Set(view.exchange.waves.flatMap(({ by, to }) => [by, ...to])) };
  }
  const attacked = () => (resting ? bare : null);

  // What stands still, for the moment that the map shows.
  function settleStill() {
    under.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
    under.clearRect(0, 0, size.width, size.height);
    ({ spots, ...written } = still.paint(under, camera, attacked() ?? view,
      { free: free(), plain: moving && slow, small: size.width < PHONE, playing: !resting }));
  }
  // Whether the front moves in the week being shown.
  const advancing = () => view.scene.occupied.before !== view.scene.occupied.km;

  const project = (at) => (camera.visible(at) ? camera.project(at) : null);

  // The icons, the explosions and the names, at this moment.
  function compose() {
    if (!view || !size.width) return;
    const { scene } = view;
    const { width, height, ratio } = size;
    top.setTransform(ratio, 0, 0, ratio, 0, 0);
    top.clearRect(0, 0, width, height);
    touchable = [];
    const scale = clamp(width / 1000, 0.76, 1);
    if (attacked()) {
      drawExchange(top, camera, view.exchange, launched, { blasts, scale });
      still.paintNames(top, written, bare, moment);
      return;
    }
    if (!resting && advancing()) still.advance(top, camera, view, moment, ratio);
    const paint = (icon) => {
      const at = project([icon.lng, icon.lat]);
      if (!at || at[0] < -60 || at[1] < -60 || at[0] > width + 60 || at[1] > height + 60) return;
      const [x, y] = at;
      const [nx, ny] = camera.project(icon.next);
      const angle = nx === x && ny === y ? 0 : Math.atan2(ny - y, nx - x);
      if (icon.contact) drawContact(top, x, y, scale);
      else if (icon.kind === 'sub') drawSonar(top, x, y, icon.side, moment, scale);
      sprites.draw(top, icon.shape, icon.side, x, y, angle, { scale, ratio, height: icon.height,
        deep: icon.kind === 'sub' && !icon.contact,
        moving: icon.kind === 'air' ? !icon.waiting : icon.kind !== 'sub' && icon.kind !== 'troop' && !icon.land });
      touchable.push({ x, y, icon });
    };
    const hits = (kinds) => {
      for (const hit of scene.hits.filter((h) => kinds.includes(h.kind))) {
        const at = project(hit.at);
        if (!at) continue;
        drawHit(top, blasts, hit, { at, from: hit.from && project(hit.from), t: resting ? null : moment, scale });
        touchable.push({ x: at[0], y: at[1], icon: { ...hit, kind: 'hit', what: hit.kind } });
      }
    };
    const icons = place(scene, moment, resting).sort((a, b) => LAYERS.indexOf(a.kind) - LAYERS.indexOf(b.kind));
    for (const icon of icons.filter((i) => i.kind !== 'air')) paint(icon);
    hits(['ground', 'sea', 'works']);
    for (const icon of icons.filter((i) => i.kind === 'air')) paint(icon);
    hits(['air']);
    still.paintNames(top, written, view, moment);
    for (const mark of aiming?.marks ?? []) {
      const at = project(mark.at);
      if (at) drawMark(top, ...at, mark.what, mark === aiming.near, scale);
    }
    for (const pin of resting && !aiming ? pins : []) {
      const at = project(pin);
      if (at) drawAim(top, ...at, scale);
    }
    if (!resting) {
      const taken = [];
      const said = scene.hits.filter((hit) => hit.says).sort((a, b) => a.start - b.start);
      for (const hit of said) {
        const at = project(hit.at);
        if (at) drawFigure(top, hit, { at, t: moment, scale }, taken);
      }
    }
    for (const { x, y, icon } of touchable) {
      if (icon.contact) write(top, 'Submarino detectado', x, y + 46 * scale, `600 13px ${BODY}`, '#ffc9bf');
    }
  }

  function countryAt(xy) {
    const at = camera.invert(xy);
    const country = at && byId[land.owner(at)];
    if (!country) return null;
    const { deal } = view;
    if (deal && deal.id === country.id && deal.entry.some((spot) => dist(spot, at) <= deal.km)) {
      const taker = byId[deal.side === 'attacker' ? view.attackerId : view.defenderId].name;
      return [country.name, `${{ talks: `Pasaría a ${taker}`, taken: `Será de ${taker}`, signed: `Cedido a ${taker}`, held: `Ocupado por ${taker}, sin tratado` }[deal.stage]}: ${
        pct1(deal.share)} del país.`];
    }
    const mine = view.lands?.find((held) => held.id === country.id);
    if (mine?.whole || mine?.entry.some((spot) => dist(spot, at) <= mine.km)) {
      const taker = byId[view.attackerId].name;
      return [country.name, mine.whole ? `Es de ${taker} desde que lo conquistó.` : `${taker} se quedó con el ${pct1(mine.share)} del país.`];
    }
    for (const [side, members] of [['atacante', view.attackers], ['defensor', view.defenders]]) {
      const member = members.find((m) => m.id === country.id);
      const { km, entry, share } = view.scene.occupied;
      if (country.id === view.defenderId && entry.some((spot) => dist(spot, at) <= km)) {
        return [country.name, `Zona ocupada por ${byId[view.attackerId].name}: ${pct1(share[1])} del país.`];
      }
      if (member) return [country.name, member.role === 'principal' ? `Es el ${side}.` : `Del lado ${side}, como ${member.role}.`];
    }
    return [country.name];
  }

  // While the player chooses where the missiles fall, all that counts is what is there of the enemy.
  function seek(xy) {
    const at = camera.invert(xy);
    const found = at && aimAt(aiming.marks, at, (FINGER * EARTH_KM) / camera.scale);
    aiming.near = found?.mark ?? null;
    compose();
    say(found ? [named(found.mark, byId[found.mark.who].name).replace(/^./, (c) => c.toUpperCase()), 'Toca para que caigan aquí.']
      : ['Aquí no hay nada del rival', 'Toca cerca de una de las marcas rojas.'], xy);
    return found;
  }
  function touched(xy, touch) {
    const found = aiming && seek(xy);
    if (found) aiming.pick(found);
    else if (!aiming) point(xy, touch);
  }

  function point(xy, touch = false) {
    if (!view) return;
    if (aiming) {
      seek(xy);
      return;
    }
    let near = null;
    // Whatever is on top first: an icon before the base it takes off from.
    for (const spot of [...touchable, ...spots]) {
      const away = Math.hypot(spot.x - xy[0], spot.y - xy[1]);
      if (away < (near?.away ?? (touch ? REACH.touch : REACH.mouse))) near = { away, icon: spot.icon };
    }
    say(near ? describe(near.icon, { scene: view.scene, byId, air }) : countryAt(xy), xy);
  }

  // Some lines of text next to a point of the map.
  function say(text, xy) {
    tip.hidden = !text;
    if (!text) return;
    tip.replaceChildren(...text.filter(Boolean).map((line, i) => (
      Object.assign(document.createElement(i ? 'span' : 'strong'), { textContent: line }))));
    const { x0, y0, x1, y1 } = free();
    tip.style.left = `${clamp(xy[0] + 14, x0 + 4, Math.max(x0 + 4, x1 - tip.offsetWidth - 4))}px`;
    const below = xy[1] + 16;
    tip.style.top = `${below + tip.offsetHeight > y1 ? Math.max(y0 + 4, xy[1] - tip.offsetHeight - 12) : below}px`;
  }

  // Moved by hand: false if it could not go further.
  function change(act) {
    if (!view) return false;
    cancelAnimationFrame(trip);
    const before = [camera.lng, camera.lat, camera.scale];
    act();
    if ([camera.lng, camera.lat, camera.scale].every((x, i) => Math.abs(x - before[i]) < 1e-9)) return false;
    framed = null;
    moving = true;
    tip.hidden = true;
    request();
    return true;
  }
  const zoomAt = (factor, at) => change(() => camera.zoomAt(factor, at, [least(), CLOSEST.byHand]));

  listen(canvas, {
    turn: (dx, dy) => change(() => camera.turn(dx, dy)),
    zoom: zoomAt,
    tap: touched,
    hover: point,
    leave: () => { tip.hidden = true; },
    rest() {
      if (!moving) return;
      moving = false;
      draw();
    },
  });
  new ResizeObserver(resize).observe(canvas);
  document.fonts?.ready.then(request);

  return {
    /** Draw a week of the war as it ends: the coalitions and the scene of buildScene(). */
    show(next, { recentre = false } = {}) {
      if (next.exchange !== view?.exchange) launched = 1;
      view = next;
      bare = strip();
      moment = 1;
      resting = true;
      if (!size.width) {
        // The first time there is nowhere to travel from; without a size yet,
        // it is framed when it gets one.
        if (recentre) framed = 'front';
        resize();
      } else if (recentre) look('front');
      else draw();
    },
    /** Mark where the missiles of the coming week fall. */
    pin(places) {
      pins = places;
      if (view) compose();
    },
    /** Let the player touch one of the `marks` (anim/aim.js): `pick` gets what aimAt() says. null: no more. */
    aim(marks, pick) {
      if (!marks && !aiming) return;
      aiming = marks && { marks, pick, near: null };
      tip.hidden = true;
      canvas.classList.toggle('aiming', Boolean(marks));
      if (view) compose();
    },
    /** Another border on the table: what frontier() says of it and its `stage` ('talks', 'taken', 'signed' or 'held'), or null. */
    propose(deal) {
      if (!view) return;
      view.deal = deal;
      request();
    },
    zoomBy(factor) {
      if (!view) return;
      const next = camera.copy();
      next.zoomAt(factor, undefined, [least(), CLOSEST.byHand]);
      framed = null;
      travel(next);
    },
    /** The nuclear attack of the view, at moment `t` (0 to 1). */
    launch(t) {
      launched = t;
      compose();
    },
    /** Frame the 'front', 'all' of the two main countries or some places [[lng, lat]]. */
    look(what) {
      if (view) look(what);
    },
    /** Move the icons to moment `t` (0 to 1) of the week. */
    frame(t) {
      const starts = resting;
      moment = t;
      resting = false;
      if (starts && (bare || advancing())) settleStill();
      compose();
    },
    /** The week is over: everything at its place, with what was hit. */
    rest() {
      moment = 1;
      resting = true;
      if (bare || advancing()) settleStill();
      compose();
    },
    /** The size of the part where the map frames the war, in px; null while it has none. */
    free() {
      if (!size.width) resize();
      if (!size.width) return null;
      const { x0, y0, x1, y1 } = free();
      const edge = 2 * EDGE[size.width < PHONE ? 'small' : 'large'];
      return { width: Math.max(120, x1 - x0 - edge), height: Math.max(120, y1 - y0 - edge) };
    },
    /** The sides of the map that panels cover, in px, and the `over` ones { x0, y0, x1, y1 } that no name goes under. */
    inset(next, over = []) {
      boxes = over;
      if (Object.keys(inset).every((side) => inset[side] === (next[side] ?? 0))) return;
      inset = { top: 0, right: 0, bottom: 0, left: 0, ...next };
      settle();
    },
    redraw: draw,
  };
}
