// The people of each country: those a war kills, those that are left and those
// that are missing in a campaign. Nobody can lose more than it has. Pure.
import { R } from './params.js';
import { dead } from './tally.js';

/** The people of a member of a coalition who have died in the war, as the model estimates: soldiers and civilians. */
export function killed({ toll, pop, cure = 0 }) {
  const { troops, civilians } = dead(toll);
  return Math.min(pop, Math.round((troops + civilians) * (1 - cure)));
}

/** The people that a member of a coalition has left. */
export const living = (member) => Math.max(0, member.pop - killed(member));

/** Whether a country has lost so many of its people that it cannot go on with the war. */
export const emptied = (member) => member.pop > 0 && killed(member) >= R.peopleLimit * member.pop;

/** The part of its people that a country has in a campaign, 1 if nobody is missing. */
export const part = ({ gone }, { id, pop }) => (pop > 0 ? 1 - Math.min(1, (gone?.[id] ?? 0) / pop) : 1);

/** A country with the people that it has left, and what they produce. */
export function peopled(realm, country) {
  const here = part(realm, country);
  return here === 1 ? country : { ...country, pop: country.pop * here, gdp: (country.gdp ?? 0) * here };
}

/** `n` people more are missing in a country. Changes `realm` itself. */
export function miss(realm, { id, pop }, n) {
  if (n > 0 && pop > 0) realm.gone[id] = Math.min(pop, (realm.gone[id] ?? 0) + n);
}

/** What is missing is born again with the years. Changes `realm` itself. */
export function grow(realm, years, byId) {
  for (const [id, n] of Object.entries(realm.gone)) {
    const left = n - R.popGrowth * (byId[id].pop - n) * years;
    // With nobody left, nobody is born.
    if (left > 0.5) realm.gone[id] = left;
    else delete realm.gone[id];
  }
}
