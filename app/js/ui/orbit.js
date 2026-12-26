// The defence of a country against a nuclear attack, drawn: the Earth, each level
// of its shield as a layer over it and what it has in orbit. A drawing, not to scale.
import { num } from './format.js';

const [WIDE, HIGH] = [400, 176];
const [X, Y, EARTH] = [200, 330, 226]; // the centre of the Earth, far below, and its radius
const LAYERS = [244, 262, 280, 296, 312]; // radius of the layer of each level
const [OPEN, COLORS] = [0.62, ['#7fd1a0', '#8fd3ff', '#6ff0ff', '#c9b6ff', '#ffe08a']]; // half the angle that is seen
const [MOST_SATELLITES, MOST_SHIPS] = [16, 5]; // drawn
const at = (r, turn) => [X + r * Math.sin(turn), Y - r * Math.cos(turn)].map((x) => x.toFixed(1));
const arc = (r, more) => `<path d="M${at(r, -OPEN)}A${r} ${r} 0 0 1 ${at(r, OPEN)}" fill="none" ${more}/>`;

/** How many satellites and ships are drawn: more when there are more, but not one for each. */
export const drawn = (n, most) => (n >= 1 ? Math.min(most, 1 + Math.round(3.6 * Math.log10(n))) : 0);
// Points along a layer, the first ones at its middle.
const along = (n, r, off = 0) => Array.from({ length: n }, (_, i) => {
  const turn = ((n === 1 ? 0 : (2 * i) / (n - 1) - 1) + off) * (OPEN - 0.08);
  return { spot: at(r, turn), tilt: ((turn * 180) / Math.PI).toFixed(1) };
});

const satellite = ({ spot, tilt }) => `<g transform="translate(${spot.join(' ')}) rotate(${tilt})"><path d="M-9 -2.4H-3V2.4H-9ZM3 -2.4H9V2.4H3Z" fill="#5aa2ee"/><path d="M-2.4 -3.4H2.4V3.4H-2.4Z" fill="#eef6ff"/></g>`;
const ship = ({ spot, tilt }) => `<g transform="translate(${spot.join(' ')}) rotate(${tilt})"><path d="M14 0L4 -4L-8 -4.6L-13 -9L-11 0L-13 7L-8 3.6L4 3Z" fill="#e6dcff" stroke="#8f7ad6"/><path d="M-13 -2h-7M-13 2h-5" stroke="#6ff0ff" stroke-width="1.6"/></g>`;

/** An SVG as text; `level` is that of the shield, 0 to 5. */
export function orbit({ level, interceptors = 0, defenders = 0 }) {
  const satellites = along(drawn(interceptors, MOST_SATELLITES), LAYERS[1]);
  const ships = along(drawn(defenders, MOST_SHIPS), LAYERS[3], 0.06);
  const layers = LAYERS.map((r, i) => (i < level ? arc(r, `stroke="${COLORS[i]}" stroke-width="${i === 4 ? 5 : 2.4}" opacity="${i === 4 ? 0.55 : 0.8}"`)
    : arc(r, 'stroke="#7d93a8" stroke-width="1" stroke-dasharray="2 6" opacity="0.5"')));
  // The missiles of the enemy that come in, and the lasers that wait for them from the third level.
  const beams = level > 2 ? along(5, EARTH).map(({ spot }, i) => `<path d="M${spot}L${along(5, LAYERS[4] - 8)[i].spot}" stroke="#6ff0ff" stroke-width="1.6" opacity="0.7"/>`).join('') : '';
  const bases = level ? along(4, EARTH, 0.04).map(({ spot, tilt }) => `<path transform="translate(${spot.join(' ')}) rotate(${tilt})" d="M-5 2V-3L0 -9L5 -3V2Z" fill="#7fd1a0" stroke="#0a1119"/>`).join('') : '';
  const stars = Array.from({ length: 46 }, (_, i) => `<circle cx="${((i * 137.5) % WIDE).toFixed(1)}" cy="${((i * 61.8) % 90).toFixed(1)}" r="${i % 5 ? 0.7 : 1.2}"/>`).join('');
  return `<svg class="skyline orbit" viewBox="0 0 ${WIDE} ${HIGH}" role="img" aria-label="Escudo de nivel ${level} de 5, con ${num(Math.floor(interceptors))} satélites interceptores y ${num(Math.floor(defenders))} naves de defensa">
    <defs><radialGradient id="orbit-sea" cx="0.5" cy="0.1" r="0.9"><stop offset="0" stop-color="#4f9be0"/><stop offset="0.5" stop-color="#1d5a9c"/><stop offset="1" stop-color="#0b2747"/></radialGradient></defs>
    <rect width="${WIDE}" height="${HIGH}" fill="#070d16"/><g fill="#dfe9f5" opacity="0.8">${stars}</g>
    <circle cx="${X}" cy="${Y}" r="${EARTH + 7}" fill="#6db7ff" opacity="0.22"/><circle cx="${X}" cy="${Y}" r="${EARTH}" fill="url(#orbit-sea)"/>
    <path d="M92 146q18 -20 44 -24q22 2 30 12q-8 16 -30 18q-20 14 -44 8zM196 122q26 -10 52 -4q30 6 44 22q-16 14 -40 10q-14 16 -34 8q-24 -14 -22 -36z" fill="#5b8a4a" opacity="0.85"/>
    ${layers.join('')}${beams}${bases}${satellites.map(satellite).join('')}${ships.map(ship).join('')}</svg>`;
}
