// The losses of a war, country by country and week by week. Pure.
const KINDS = ['soldiers', 'tanks', 'aircraft', 'ships'];

/**
 * What each country that fights has lost so far, by side: { id, role, soldiers,
 * tanks, aircraft, ships }. The country at war comes first, then its allies, the
 * hardest hit first.
 */
export function casualties(war) {
  const rows = (side) => {
    const [first, ...allies] = war.sides[side].members.filter((m) => m.role !== 'socio')
      .map(({ id, role, toll }) => ({ id, role, ...Object.fromEntries(KINDS.map((kind) => [kind, toll[kind]])) }));
    return [first, ...allies.sort((a, b) => b.soldiers - a.soldiers || b.aircraft - a.aircraft || b.ships - a.ships)];
  };
  return { attacker: rows('attacker'), defender: rows('defender') };
}

/** What a country lost in each week, from the running totals of the history. */
export function weekly(history, id, kind) {
  const total = (entry) => entry.members[id]?.[kind] ?? 0;
  return history.slice(1).map((entry, i) => ({ week: entry.week, value: total(entry) - total(history[i]) }));
}
