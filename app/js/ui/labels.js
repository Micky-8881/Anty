// Where names and icons go on the map so that they do not cover each other. Pure.
const LINE = 13; // height of a line of text, in px
const CLEAR = 9; // px from a place to its name

export const over = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
export const around = (x, y, r) => ({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });

/**
 * The names of some places { name, x, y, half } (`half` the width of the text):
 * under each place or, if that covers something `taken` or another name, over it
 * or beside it. The ones without room are left out. Returns { name, x, y, box }
 * with the middle of the text and its base line; a box is { x0, x1, y0, y1 }.
 * A name of several `lines` gives the base line of the first; `clear` is the
 * room its icon takes.
 */
export function placeNames(places, taken, { width, height, x0 = 0, y0 = 0 }) {
  const written = [];
  for (const { x, y, half, lines = 1, clear = CLEAR, ...place } of places) {
    const beside = clear + half;
    const more = (lines - 1) * LINE;
    const spots = [[x, y + clear + 9], [x, y - clear - more], [x + beside, y + 4 - more / 2], [x - beside, y + 4 - more / 2]]
      .map(([cx, line]) => ({ ...place, x: cx, y: line,
        box: { x0: cx - half, x1: cx + half, y0: line - LINE + 3, y1: line + more + 3 } }));
    const free = spots.find(({ box }) => box.x0 >= x0 && box.x1 <= width && box.y0 >= y0 && box.y1 <= height
      && ![...taken, ...written.map((n) => n.box)].some((other) => over(box, other)));
    if (free) written.push(free);
  }
  return written;
}

/**
 * Icons { x, y } that would cover each other, moved to a free place next to
 * their own, `apart` px from the others: each one gets `px` and `py`.
 */
export function spread(icons, apart) {
  const placed = [];
  const fits = ([x, y]) => placed.every((other) => Math.hypot(other.px - x, other.py - y) >= apart - 0.5);
  for (const icon of icons) {
    const spots = [[icon.x, icon.y]];
    for (const ring of [1, 1.6, 2.4]) {
      for (let turn = 0; turn < 12; turn++) {
        const angle = (turn * Math.PI) / 6;
        spots.push([icon.x + ring * apart * Math.sin(angle), icon.y - ring * apart * Math.cos(angle)]);
      }
    }
    const [px, py] = spots.find(fits) ?? spots[0];
    placed.push({ ...icon, px, py });
  }
  return placed;
}
