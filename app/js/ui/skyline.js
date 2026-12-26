// The industry of a campaign as a landscape: old factories with their smoke, the
// new ones that take their place, arms plants and what is being built. The air
// clears as the CO2 goes down. A drawing: anim/park.js counts what is in it.
import { num } from './format.js';

const [WIDE, HIGH, GROUND] = [400, 168, 138];
const GAP = 6;
const SIGNS = { tanks: 'TANQUES', aircraft: 'CAZAS', ships: 'BUQUES', missiles: 'MISILES', drones: 'DRONES', space: 'ESPACIO' };
const mix = (a, b, part) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * part)).join(', ')})`;
const box = (x, y, w, h, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`;
const shape = (points, fill, more = '') => `<path d="M${points.map((p) => p.join(' ')).join('L')}Z" fill="${fill}" ${more}/>`;
const windows = (x, y, n, step, fill) => Array.from({ length: n }, (_, i) => box(x + i * step, y, step * 0.55, 5, fill)).join('');

// Smoke that leaves a chimney: `thick` from 0 (none) to 1.
function smoke(x, y, thick, dark) {
  if (thick < 0.04) return '';
  const puffs = [[0, 0, 4], [4, -8, 6], [10, -17, 8.5], [19, -26, 11], [31, -33, 13]];
  return `<g class="smoke" fill="${dark ? '#3a332d' : '#dfe6ea'}" opacity="${(0.25 + 0.55 * thick).toFixed(2)}">${
    puffs.slice(0, 2 + Math.round(3 * thick)).map(([dx, dy, r], i) => `<circle cx="${x + dx}" cy="${y + dy - 4}" r="${r}" opacity="${(1 - i * 0.16).toFixed(2)}"/>`).join('')}</g>`;
}

const DRAW = {
  // Brick, a saw-tooth roof and two chimneys.
  old: (w, { smog }) => {
    const teeth = 3;
    const each = w / teeth;
    const roof = Array.from({ length: teeth }, (_, i) => [[i * each, -28], [i * each, -38], [(i + 1) * each, -28]]).flat();
    return smoke(w * 0.62, -66, smog, true) + smoke(w * 0.84, -56, smog, true)
      + box(w * 0.56, -66, 6, 40, '#6d5648') + box(w * 0.56, -66, 6, 4, '#a4472f') + box(w * 0.78, -56, 6, 30, '#5f4b3f') + box(w * 0.78, -56, 6, 4, '#a4472f')
      + shape([[0, 0], ...roof, [w, -28], [w, 0]], '#8a6a55') + box(0, -28, w, 3, '#5f4b3f') + windows(4, -20, Math.floor((w - 6) / 9), 9, '#e8c988') + box(w * 0.4, -10, 9, 10, '#3d312a');
  },
  // White, with glass; its roof and what stands next to it depend on its energy.
  civil: (w, { clean, robots }) => smoke(w * 0.8, -50, clean ? 0 : 0.35, false)
    + (clean < 2 ? box(w * 0.76, -50, 5, 24, '#c8d3dc') : '')
    + box(0, -32, w, 32, '#e9eff4') + box(0, -32, w, 4, robots > 1 ? '#39c2d7' : '#5fa8dc') + windows(4, -22, Math.floor((w - 6) / 8), 8, '#7fc4ee') + windows(4, -13, Math.floor((w - 6) / 8), 8, '#a9d8f4')
    + (clean ? Array.from({ length: Math.floor(w / 13) }, (_, i) => shape([[2 + i * 13, -33], [6 + i * 13, -41], [14 + i * 13, -41], [10 + i * 13, -33]], '#255f9e', 'stroke="#9fd0f5" stroke-width="0.8"')).join('') : ''),
  // A long hangar with the sign of what it makes.
  arms: (w, { makes }) => shape([[0, 0], [0, -22], [w * 0.5, -33], [w, -22], [w, 0]], '#5d7387') + shape([[0, -22], [w * 0.5, -33], [w, -22], [w, -18], [w * 0.5, -29], [0, -18]], '#8fa6b8')
    + box(w * 0.2, -12, w * 0.6, 12, '#33434f') + `<text x="${w / 2}" y="-14.5" text-anchor="middle" font-size="${Math.min(7.4, w / 6.6).toFixed(1)}" font-weight="700" fill="#f3f7fa">${SIGNS[makes] ?? ''}</text>`,
};
// A crane, and bare beams under it for what is new.
const crane = (w) => `<path d="M${w * 0.22} 0V-58M${w * 0.22 - 9} -52H${w - 1}M${w * 0.22} -58L${w - 6} -52M${w * 0.74} -52v12" fill="none" stroke="#e8b04a" stroke-width="1.8"/>${box(w * 0.74 - 4, -40, 8, 6, '#c2ccd4')}`;
const rising = (w) => `<path d="M2 0V-24H${w - 2}V0M${w / 2} 0V-24M2 -12H${w - 2}" fill="none" stroke="#e8b04a" stroke-width="1.8"/>${crane(w)}`;

const turbine = (x, y, size) => `<g transform="translate(${x} ${y}) scale(${size})" stroke="#f7fbff" stroke-linecap="round"><path d="M0 0V-34" stroke-width="2"/><g class="blades"><path d="M0 -34V-51M0 -34L14.7 -25.5M0 -34L-14.7 -25.5" stroke-width="2.4"/></g></g>`;
// The fusion reactor: a dome with a ring of plasma.
const reactor = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-26 0V-14A26 24 0 0 1 26 -14V0Z" fill="#d9e4ec"/><ellipse cx="0" cy="-15" rx="16" ry="6.5" fill="none" stroke="#6ff0ff" stroke-width="3.4"/><ellipse cx="0" cy="-15" rx="16" ry="6.5" fill="none" stroke="#ffffff" stroke-width="1"/></g>`;

/** The words for what the picture has. */
export function counted({ old, fresh, rising: under, arms }) {
  const some = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
  return [old ? some(old, 'fábrica vieja', 'fábricas viejas') : '', fresh ? some(fresh, 'fábrica nueva', 'fábricas nuevas') : '',
    arms.length ? `${some(arms.length, 'planta', 'plantas')} de armas` : '',
    under + arms.filter((plant) => plant.rising).length ? `${num(under + arms.filter((plant) => plant.rising).length)} en obras` : ''].filter(Boolean).join(' · ');
}

/** The picture of a park(): an SVG as text. */
export function skyline(park) {
  const { old, fresh, rising: under, arms, clean, robots, smog } = park;
  const row = [...Array.from({ length: fresh }, () => ['civil', DRAW.civil]), ...Array.from({ length: under }, () => ['rising', rising]),
    ...Array.from({ length: old }, () => ['old', DRAW.old]), ...arms.map(({ kind, rising: more }) => [more ? 'rising arms' : 'arms', DRAW.arms, kind, more])];
  const each = Math.min(64, (WIDE - 16 - GAP * (row.length - 1)) / row.length);
  const start = (WIDE - each * row.length - GAP * (row.length - 1)) / 2;
  const dirt = Math.max(0, Math.min(1, smog)) * (old ? 1 : 0.6);
  const sky = [mix([66, 134, 198], [112, 96, 78], dirt), mix([188, 224, 246], [196, 168, 128], dirt)];
  const field = [mix([88, 146, 74], [110, 100, 74], dirt), mix([54, 104, 52], [74, 68, 52], dirt)];
  return `<svg class="skyline" viewBox="0 0 ${WIDE} ${HIGH}" role="img" aria-label="Tu industria: ${counted(park)}.">
    <defs><linearGradient id="skyline-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
      <linearGradient id="skyline-field" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${field[0]}"/><stop offset="1" stop-color="${field[1]}"/></linearGradient></defs>
    ${box(0, 0, WIDE, HIGH, 'url(#skyline-sky)')}<circle cx="342" cy="34" r="15" fill="#fff3c4" opacity="${(1 - 0.72 * dirt).toFixed(2)}"/>
    <path d="M0 ${GROUND}V104Q60 78 128 100T262 92T400 98V${GROUND}Z" fill="${mix([92, 142, 128], [128, 112, 88], dirt)}" opacity="0.75"/>
    ${clean > 0 ? [[36, 104, 0.62], [92, 98, 0.8], [236, 96, 0.72], [372, 101, 0.66]].map((at) => turbine(...at)).join('') : ''}
    ${clean > 2 ? reactor(306, 104) : ''}
    ${box(0, GROUND - 4, WIDE, HIGH - GROUND + 4, 'url(#skyline-field)')}${box(0, GROUND + 14, WIDE, 9, '#4a5157')}<path d="M0 ${GROUND + 18.5}H${WIDE}" stroke="#d9dee2" stroke-width="1" stroke-dasharray="9 8"/>
    ${row.map(([name, draw, makes, more], i) => `<g class="${name}" transform="translate(${(start + i * (each + GAP)).toFixed(1)} ${GROUND + 6})">${draw(each, { smog, clean, robots, makes })}${more ? crane(each) : ''}</g>`).join('')}
    ${dirt > 0.05 ? box(0, 0, WIDE, HIGH, '#8c6f4a', `opacity="${(0.2 * dirt).toFixed(2)}"`) : ''}</svg>`;
}
