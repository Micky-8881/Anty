// The losses of a war, country by country and week by week. Pure.
const KINDS = ['soldiers', 'tanks', 'aircraft', 'ships'];

// Whole numbers that add up to the total as it is rounded: the amounts with the
// largest fractions are the ones rounded up.
function whole(amounts) {
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const out = amounts.map(Math.floor);
  const missing = Math.round(sum(amounts)) - sum(out);
  const rest = amounts.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of rest.slice(0, missing)) out[i]++;
  return out;
}

/**
 * What each country that fights has lost so far, by side: { id, role, soldiers,
 * tanks, aircraft, ships }, in whole numbers that add up to the losses of the
 * side. The country at war comes first, then its allies, the hardest hit first.
 */
export function casualties(war) {
  const rows = (side) => {
    const members = war.sides[side].members.filter((m) => m.role !== 'socio');
    const lost = KINDS.map((kind) => whole(members.map((m) => m.toll[kind])));
    const [first, ...allies] = members.map(({ id, role }, i) => (
      { id, role, ...Object.fromEntries(KINDS.map((kind, k) => [kind, lost[k][i]])) }));
    return [first, ...allies.sort((a, b) => b.soldiers - a.soldiers || b.aircraft - a.aircraft || b.ships - a.ships)];
  };
  return { attacker: rows('attacker'), defender: rows('defender') };
}

/** What a country lost in each week, from the running totals of the history. */
export function weekly(history, id, kind) {
  const total = (entry) => entry.members[id]?.[kind] ?? 0;
  return history.slice(1).map((entry, i) => ({ week: entry.week, value: total(entry) - total(history[i]) }));
}
