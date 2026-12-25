// The theater on a globe: who fights, where, and how much is occupied.
// d3 and topojson are loaded by index.html.
const { d3, topojson } = globalThis;

const RAD = Math.PI / 180;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function createGlobe(canvas, tip, { countries, world, bases }) {
  const features = topojson.feature(world, world.objects.countries).features;
  const byCcn3 = new Map(countries.map((c) => [c.ccn3, c]));
  const byId = Object.fromEntries(countries.map((c) => [c.id, c]));
  const shapeOf = new Map(features.map((f) => [byCcn3.get(String(f.id))?.id, f]));
  const context = canvas.getContext('2d');
  const projection = d3.geoOrthographic().clipAngle(90).precision(0.3);
  const path = d3.geoPath(projection, context);
  const graticule = d3.geoGraticule10();

  let view = null;
  let zoom = 1;
  let size = { width: 0, height: 0 };

  const point = (id) => [byId[id].lng, byId[id].lat];

  // Frame the two main countries: rotate to between them and zoom to their gap.
  function frame() {
    const from = point(view.attackerId);
    const to = point(view.defenderId);
    const [lng, lat] = d3.geoInterpolate(from, to)(0.55);
    projection.rotate([-lng, -lat]);
    const angle = Math.max(d3.geoDistance(from, to), 12 * RAD);
    const full = Math.min(size.width, size.height) / 2 - 6;
    zoom = Math.min(3.2, Math.max(1, (0.3 * size.width) / Math.sin(angle / 2) / full));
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
    size = { width, height };
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (view) {
      applyScale();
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

  const visible = (lngLat) => d3.geoDistance(lngLat, projection.invert([size.width / 2, size.height / 2]))
    < Math.PI / 2 - 0.05;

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
    const shape = shapeOf.get(member.id);
    if (shape) fillShape(shape, color, alpha);
    if (!shape || byId[member.id].areaKm2 < 2000) dot(member.id, color, member.role === 'principal' ? 6 : 4);
  }

  // Red advances across the defender from the side that faces the attacker.
  function paintOccupation() {
    const shape = shapeOf.get(view.defenderId);
    if (!shape || view.control <= 0) return;
    const [[x0, y0], [x1, y1]] = path.bounds(shape);
    const centre = projection(point(view.defenderId));
    const toward = projection(d3.geoInterpolate(point(view.defenderId), point(view.attackerId))(0.05));
    let ux = toward[0] - centre[0];
    let uy = toward[1] - centre[1];
    const length = Math.hypot(ux, uy) || 1;
    ux /= length;
    uy /= length;
    const mid = [(x0 + x1) / 2, (y0 + y1) / 2];
    const half = (Math.abs(ux) * (x1 - x0) + Math.abs(uy) * (y1 - y0)) / 2;
    const gradient = context.createLinearGradient(mid[0] + ux * half, mid[1] + uy * half,
      mid[0] - ux * half, mid[1] - uy * half);
    const stop = Math.min(0.999, view.control);
    gradient.addColorStop(0, css('--attacker'));
    gradient.addColorStop(stop, css('--attacker'));
    gradient.addColorStop(stop + 0.001, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.save();
    context.beginPath();
    path(shape);
    context.clip();
    context.fillStyle = gradient;
    context.fillRect(x0, y0, x1 - x0, y1 - y0);
    context.restore();
  }

  function arrow(fromId, toId, color, width) {
    const from = point(fromId);
    const to = point(toId);
    if (d3.geoDistance(from, to) < 1 * RAD) return;
    const along = d3.geoInterpolate(from, to);
    context.beginPath();
    path({ type: 'LineString', coordinates: [from, along(0.9)] });
    context.setLineDash([6, 4]);
    context.lineWidth = width;
    context.strokeStyle = color;
    context.stroke();
    context.setLineDash([]);
    if (!visible(along(0.9))) return;
    const [x, y] = projection(along(0.9));
    const [px, py] = projection(along(0.86));
    const heading = Math.atan2(y - py, x - px);
    const head = 4 + width * 2;
    context.beginPath();
    context.moveTo(x + Math.cos(heading) * head, y + Math.sin(heading) * head);
    context.lineTo(x + Math.cos(heading + 2.5) * head, y + Math.sin(heading + 2.5) * head);
    context.lineTo(x + Math.cos(heading - 2.5) * head, y + Math.sin(heading - 2.5) * head);
    context.closePath();
    context.fillStyle = color;
    context.fill();
  }

  function label(id, strong) {
    if (!visible(point(id))) return;
    const [x, y] = projection(point(id));
    context.font = `${strong ? 600 : 500} ${strong ? 15 : 12}px "IBM Plex Sans", system-ui, sans-serif`;
    context.textAlign = 'center';
    context.lineWidth = 3;
    context.strokeStyle = css('--panel');
    context.strokeText(byId[id].name, x, y - 8);
    context.fillStyle = css('--ink');
    context.fillText(byId[id].name, x, y - 8);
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

    for (const member of view.attackers.filter((m) => m.role === 'aliado')) {
      arrow(member.id, view.defenderId, css('--attacker'), 1.5);
    }
    for (const member of view.defenders.filter((m) => m.role === 'aliado')) {
      arrow(member.id, view.defenderId, css('--defender'), 1.5);
    }
    arrow(view.attackerId, view.defenderId, css('--attacker'), 2.5);

    // US bases, if the United States is fighting.
    const usa = [...view.attackers, ...view.defenders].find((m) => m.id === 'USA' && m.role !== 'socio');
    if (usa) {
      context.fillStyle = css('--ink');
      for (const base of bases.filter((b) => b.owner === 'USA' && b.troops >= 1000)) {
        if (!visible([base.lng, base.lat])) continue;
        const [x, y] = projection([base.lng, base.lat]);
        context.fillRect(x - 2.5, y - 2.5, 5, 5);
      }
    }

    const named = [...view.attackers, ...view.defenders].filter((m) => m.role !== 'socio').slice(0, 12);
    for (const member of named) label(member.id, member.role === 'principal');
  }

  function roleOf(id) {
    const find = (list) => list.find((m) => m.id === id);
    const attacking = find(view.attackers);
    const defending = find(view.defenders);
    if (attacking) return attacking.role === 'principal' ? 'atacante' : `del lado atacante (${attacking.role})`;
    if (defending) return defending.role === 'principal' ? 'defensor' : `del lado defensor (${defending.role})`;
    return null;
  }

  function hover(event) {
    if (!view) return;
    const box = canvas.getBoundingClientRect();
    const xy = [event.clientX - box.left, event.clientY - box.top];
    const lngLat = projection.invert(xy);
    const hit = lngLat && visible(lngLat) && features.find((f) => d3.geoContains(f, lngLat));
    const country = hit && byCcn3.get(String(hit.id));
    if (!country) {
      tip.hidden = true;
      return;
    }
    const role = roleOf(country.id);
    tip.textContent = role ? `${country.name} · ${role}` : country.name;
    tip.style.left = `${Math.min(xy[0] + 12, size.width - 160)}px`;
    tip.style.top = `${xy[1] + 12}px`;
    tip.hidden = false;
  }

  canvas.addEventListener('pointermove', hover);
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; });

  function turn(dx, dy) {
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
    show(next, { recentre = false } = {}) {
      view = next;
      if (!size.width) resize();
      if (!size.width) return;
      if (recentre) frame();
      draw();
    },
    zoomBy(factor) {
      zoom = Math.min(6, Math.max(1, zoom * factor));
      applyScale();
      draw();
    },
    recentre() {
      if (!view) return;
      frame();
      draw();
    },
    redraw: draw,
  };
}
