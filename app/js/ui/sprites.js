// The icons of the map: simple shapes that point to the right (east) before
// they are turned to their heading. The same shapes draw the legend.

const SHAPES = {
  // A swept-wing aircraft.
  air: [[8, 0], [2.4, 1.2], [-1.4, 6.6], [-3.2, 6.6], [-1.6, 1.3], [-5, 1], [-6.6, 3], [-7.6, 3], [-6.8, 0],
    [-7.6, -3], [-6.6, -3], [-5, -1], [-1.6, -1.3], [-3.2, -6.6], [-1.4, -6.6], [2.4, -1.2]],
  // A warship: a long hull with a sharp bow.
  ship: [[8, 0], [3, 2.6], [-7, 2.6], [-7, -2.6], [3, -2.6]],
  // A flight deck.
  carrier: [[9, -1.5], [6.5, 4], [-9, 4], [-9, -4], [6.5, -4]],
  // A transport ship, wider than a warship.
  convoy: [[7, 0], [4, 3.8], [-6.5, 3.8], [-6.5, -3.8], [4, -3.8]],
  // A column on land: a lorry seen from above.
  truck: [[7, 3], [2.2, 3], [2.2, 3.6], [-7, 3.6], [-7, -3.6], [2.2, -3.6], [2.2, -3], [7, -3]],
  // Troops at the front: a unit marker.
  troop: [[4.5, 3.2], [-4.5, 3.2], [-4.5, -3.2], [4.5, -3.2]],
};
const STILL = new Set(['troop']); // always drawn upright

function trace(context, shape, scale) {
  context.beginPath();
  shape.forEach(([x, y], i) => (i ? context.lineTo(x * scale, y * scale) : context.moveTo(x * scale, y * scale)));
  context.closePath();
}

/** Draws one icon at (x, y), turned to `angle` (radians), with a halo to stand out from the land. */
export function drawSprite(context, kind, x, y, angle, { fill, halo, scale = 1 }) {
  context.save();
  context.translate(x, y);
  if (!STILL.has(kind)) context.rotate(angle);
  trace(context, SHAPES[kind], scale);
  context.lineJoin = 'round';
  context.lineWidth = 2.5;
  context.strokeStyle = halo;
  context.stroke();
  context.fillStyle = fill;
  context.fill();
  if (kind === 'convoy' || kind === 'troop') {
    // The hold of a transport and the badge of a unit.
    context.fillStyle = halo;
    if (kind === 'convoy') context.fillRect(-4 * scale, -1.6 * scale, 5 * scale, 3.2 * scale);
    else context.fillRect(-1.2 * scale, -1.2 * scale, 2.4 * scale, 2.4 * scale);
  }
  context.restore();
}

/** The same icon as an inline SVG, for the legend. */
export function iconSvg(kind) {
  const d = SHAPES[kind].map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('');
  return `<svg class="icon" viewBox="-10 -10 20 20" width="18" height="18" aria-hidden="true"><path d="${d}Z"/></svg>`;
}
