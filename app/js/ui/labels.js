// Where names go on the map. Pure.
const HEIGHT = 13; // of a line of text, in px
const CLEAR = 9; // px from a place to its name

const over = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * The names of some places { name, x, y, half } (`half` the width of the text):
 * under each place or, if that covers something `taken` or another name, over it
 * or beside it. The ones without room are left out. Returns { name, x, y, box }
 * with the middle of the text and its base line; a box is { x0, x1, y0, y1 }.
 */
export function placeNames(places, taken, { width, height }) {
  const written = [];
  for (const { name, x, y, half } of places) {
    const beside = CLEAR + half;
    const spots = [[x, y + CLEAR + 9], [x, y - CLEAR], [x + beside, y + 4], [x - beside, y + 4]]
      .map(([cx, line]) => ({ name, x: cx, y: line,
        box: { x0: cx - half, x1: cx + half, y0: line - HEIGHT + 3, y1: line + 3 } }));
    const free = spots.find(({ box }) => box.x0 >= 0 && box.x1 <= width && box.y0 >= 0 && box.y1 <= height
      && ![...taken, ...written.map((n) => n.box)].some((other) => over(box, other)));
    if (free) written.push(free);
  }
  return written;
}
