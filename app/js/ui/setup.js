// What is chosen before a war starts.
export const freshChoices = () => ({ ambiguous: {}, excluded: [] });
export const newSetup = () => ({ me: 'JPN', rival: 'CHN', who: 'rival', mode: 'command', nuclear: true, seed: 1,
  choices: freshChoices(), scope: 'principal' });

/** The side of the player. */
export const sideOf = ({ who }) => (who === 'me' ? 'attacker' : 'defender');

/** What createWar() needs. */
export function configOf({ me, rival, who, seed, choices, nuclear }) {
  const [attacker, defender] = who === 'me' ? [me, rival] : [rival, me];
  return { attacker, defender, seed, choices: { ...choices, nuclear } };
}

/** A setup that was kept, checked piece by piece; null when its countries are not known. */
export function checkedSetup(kept, countries) {
  const known = new Set(countries.map((c) => c.id));
  if (!known.has(kept?.me) || !known.has(kept?.rival)) return null;
  const fresh = newSetup();
  const one = (key, values) => (values.includes(kept[key]) ? kept[key] : fresh[key]);
  const { ambiguous, excluded } = kept.choices ?? {};
  return {
    me: kept.me,
    rival: kept.rival,
    who: one('who', ['me', 'rival']),
    mode: one('mode', ['command', 'auto']),
    nuclear: kept.nuclear !== false,
    seed: Number.isInteger(kept.seed) ? kept.seed : fresh.seed,
    choices: {
      ambiguous: Object.fromEntries(Object.entries(ambiguous ?? {})
        .filter(([id, choice]) => known.has(id) && ['azar', 'si', 'no'].includes(choice))),
      excluded: Array.isArray(excluded) ? excluded.filter((id) => known.has(id)) : [],
    },
    scope: one('scope', ['principal', 'coalition']),
  };
}
