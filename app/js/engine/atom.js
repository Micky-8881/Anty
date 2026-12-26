// What a country needs to make nuclear weapons of its own in a campaign, and
// what the world does about it, as it did with Iran: the scientists it has, the
// sanctions once it is found out and the attacks on its facilities. Only sums
// of people, money and odds: game rules on published totals. realm.js calls it.
import { R } from './params.js';
import { mastered } from './arsenal.js';
import { part } from './people.js';
import { caught, indexed, yieldOf } from './world.js';

const ALIKE = 9; // countries as rich as another, to estimate what it does not publish
const YEAR = 52;

/** The scientists that a country has to have for a level of nuclear weapons: only a part of them can work on it. */
export const needed = (level) => (level * R.atomTeam) / R.atomPart;

const head = ({ gdp, pop }) => (pop > 0 && gdp > 0 ? Math.log(gdp / pop) : null);

function count(country, data, listed) {
  const { id, pop, gdp, prices } = country;
  const figure = data.science?.[id];
  if (figure) return { n: (figure[0] * pop) / 1e6, year: figure[1], known: true };
  const spent = data.tech?.[id]?.rd?.[0];
  const rich = head(country);
  let n = 0;
  if (spent && gdp > 0) n = ((spent / 100) * (gdp / 1e6)) / (R.mindCost * (prices ?? R.pricesUnknown));
  else if (rich !== null) {
    const like = [...listed].sort((a, b) => Math.abs(a.rich - rich) - Math.abs(b.rich - rich)).slice(0, ALIKE).map(({ per }) => per).sort((a, b) => a - b);
    n = ((like[Math.floor(like.length / 2)] ?? 0) * pop) / 1e6;
  }
  // Who already has nuclear weapons had the people for them.
  return { n: Math.max(n, needed(mastered(id, data).nuclear)), year: null, known: false };
}

const counts = new WeakMap();
/** The scientists of a country in the data: { n, year (null if it publishes none), known (false if the game estimates them) }. */
export function minds(id, data) {
  if (!counts.has(data.countries)) {
    const listed = data.countries.filter((c) => data.science?.[c.id] && head(c) !== null).map((c) => ({ rich: head(c), per: data.science[c.id][0] }));
    counts.set(data.countries, new Map(data.countries.map((c) => [c.id, count(c, data, listed)])));
  }
  return counts.get(data.countries).get(id);
}

/** The countries that have the scientists for a level of nuclear weapons before anything happens. */
export const able = (data, level = 1) => new Set(data.countries.filter(({ id }) => minds(id, data).n >= needed(level)).map(({ id }) => id));

/** The scientists of the player: { own, lands (of what it conquered), trained, total, year, known }. */
export function scientists(realm, data) {
  const { byId } = indexed(data);
  const { n, year, known } = minds(realm.you, data);
  const own = n * (1 - realm.lost) * part(realm, byId[realm.you]);
  const lands = Object.entries(realm.lands).reduce((sum, [id, land]) => sum + land.share * yieldOf(land) * part(realm, byId[id]) * minds(id, data).n, 0);
  const trained = realm.minds ?? 0;
  return { own, lands, trained, total: own + lands + trained, year, known };
}

/**
 * The nuclear programme of the player: { exempt (it had the weapons before the campaign: nobody puts sanctions on it),
 * work (the research under way, or null), armed (it has the bomb or warheads), going, found (the world knows it) }.
 */
export function programme(realm, data) {
  const base = mastered(realm.you, data).nuclear;
  const work = realm.works.find(({ kind, branch }) => kind === 'tech' && branch === 'nuclear') ?? null;
  const armed = (realm.tech?.nuclear ?? 0) > 0 || realm.extra.warheads > 0 || realm.orders.warheads > 0;
  const exempt = base > 0;
  return { exempt, work, armed, going: !exempt && (work !== null || armed), found: caught(realm) };
}

// The odds of something in `years` if it has those of `yearly` in one.
const within = (yearly, years) => 1 - (1 - yearly) ** years;

/** What the world does in `years` about the programme. Changes `realm` itself; draw(...words) is its luck and say(text) its annals. */
export function inspect(realm, years, data, { draw, say }) {
  const { going, armed, work, found } = programme(realm, data);
  if (!going) return;
  if (!found) {
    if (!armed && draw('inspección') >= within(R.atomFound, years)) return;
    realm.found = realm.week;
    realm.alarm = Math.min(100, realm.alarm + R.nuclearAlarm);
    say(`${armed ? 'El mundo sabe que tienes la bomba atómica' : 'Los inspectores descubren tu programa nuclear secreto'}: te imponen sanciones como las de Irán. Pierdes el ${
      Math.round(100 * R.atomIncome)} % de tus ingresos, nadie te vende armas y el rechazo mundial sube ${R.nuclearAlarm}.`);
  } else if (work && !armed && draw('instalaciones') < within(R.atomStrike, years)) {
    const weeks = Math.round(YEAR * R.atomSetback);
    work.ready += weeks;
    say(`Aviones extranjeros bombardean tus instalaciones nucleares: el programa se retrasa ${weeks} semanas.`);
  }
}

/** It gives up its weapons and its programme, and the sanctions are lifted. Changes `realm` itself. */
export function disarm(realm) {
  realm.works = realm.works.filter(({ branch }) => branch !== 'nuclear');
  realm.tech.nuclear = 0;
  realm.extra.warheads = 0;
  realm.orders.warheads = 0;
  realm.found = null;
}
