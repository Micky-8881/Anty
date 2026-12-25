// Shortest routes over a network of shipping lanes. The network is made for
// drawing where ships sail, not for navigating.
import { distanceKm } from './geodesy.js';

const cache = new WeakMap(); // sea data → { links, fields, routes }

function prepared(sea) {
  if (!cache.has(sea)) {
    const links = sea.nodes.map(() => []);
    for (let i = 0; i < sea.edges.length; i += 3) {
      const [a, b, km] = [sea.edges[i], sea.edges[i + 1], sea.edges[i + 2]];
      links[a].push([b, km]);
      links[b].push([a, km]);
    }
    cache.set(sea, { links, fields: new Map(), routes: new Map() });
  }
  return cache.get(sea);
}

const place = ([lng, lat]) => ({ lat, lng });
const offset = (sea, [, lng, lat, node]) => distanceKm({ lat, lng }, place(sea.nodes[node]));

// A small binary heap of [distance, node].
function push(heap, item) {
  let i = heap.push(item) - 1;
  while (i > 0) {
    const up = (i - 1) >> 1;
    if (heap[up][0] <= item[0]) break;
    heap[i] = heap[up];
    i = up;
  }
  heap[i] = item;
}

function pop(heap) {
  const top = heap[0];
  const last = heap.pop();
  if (heap.length) {
    let i = 0;
    while (2 * i + 1 < heap.length) {
      let child = 2 * i + 1;
      if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
      if (heap[child][0] >= last[0]) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
  }
  return top;
}

// Distance from the ports of one country, or from one of them, to every node of the network.
function fieldTo(sea, id, only) {
  const known = prepared(sea);
  const key = only ? `${id}/${only}` : id;
  if (!known.fields.has(key)) {
    const dist = new Float64Array(sea.nodes.length).fill(Infinity);
    const prev = new Int32Array(sea.nodes.length).fill(-1);
    const port = new Int32Array(sea.nodes.length).fill(-1);
    const heap = [];
    (sea.ports[id] ?? []).forEach((entry, i) => {
      if (only && entry[0] !== only) return;
      const node = entry[3];
      const km = offset(sea, entry);
      if (km < dist[node]) {
        dist[node] = km;
        port[node] = i;
        push(heap, [km, node]);
      }
    });
    while (heap.length) {
      const [km, node] = pop(heap);
      if (km > dist[node]) continue;
      for (const [other, step] of known.links[node]) {
        if (km + step < dist[other]) {
          dist[other] = km + step;
          prev[other] = node;
          port[other] = port[node];
          push(heap, [km + step, other]);
        }
      }
    }
    known.fields.set(key, { dist, prev, port });
  }
  return known.fields.get(key);
}

/**
 * The shortest way by sea from any port of `fromIds` to a port of `toId`:
 * { km, path: [[lng, lat]], from, to } (names of the two ports), or null.
 * With `naval`, warships leave from the countries' naval bases when marked;
 * with `port`, they go to the port of that name and not to the closest one.
 */
export function seaRoute(sea, fromIds, toId, { naval = false, port: only = null } = {}) {
  const known = prepared(sea);
  const key = `${fromIds.join('+')}>${toId}${only ? `/${only}` : ''}${naval ? '*' : ''}`;
  if (known.routes.has(key)) return known.routes.get(key);

  let route = null;
  const field = fieldTo(sea, toId, only);
  let best = null;
  for (const id of fromIds) {
    const all = sea.ports[id] ?? [];
    const bases = naval ? all.filter((port) => port[4]) : [];
    for (const port of bases.length ? bases : all) {
      const km = offset(sea, port) + field.dist[port[3]];
      if (Number.isFinite(km) && (!best || km < best.km)) best = { km, port };
    }
  }
  if (best) {
    const [from, lng, lat, start] = best.port;
    const path = [[lng, lat]];
    for (let node = start; node !== -1; node = field.prev[node]) path.push(sea.nodes[node]);
    const last = path.at(-1);
    const [to, toLng, toLat] = sea.ports[toId][field.port[start]];
    if (last[0] !== toLng || last[1] !== toLat) path.push([toLng, toLat]);
    route = { km: Math.round(best.km), path, from, to };
  }
  known.routes.set(key, route);
  return route;
}
