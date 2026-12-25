// Before a war of a campaign: some quick ones, with the computer on both sides,
// to know how it could go.
import { createWar, stepWeek, losses } from './campaign.js';
import { percentile } from './montecarlo.js';

/**
 * Yields after each war, for the screen to breathe, and returns { runs, win,
 * annex, nuclear (how often the attacker wins, can take the whole country, or
 * it ends in a nuclear war), weeks and soldiers (medians: how long and what
 * the attackers lose), reachable, way ('land', 'sea' or null: how the army of
 * the attacker gets there), stuck (how often it never sets foot there) }.
 */
export function* scout(config, data, { runs = 40 } = {}) {
  const wars = [];
  for (let i = 0; i < runs; i++) {
    const war = createWar({ ...config, seed: (Math.imul(config.seed, 100003) + i) >>> 0 }, data);
    if (war.over) return { runs: 1, win: 0, annex: 0, nuclear: 0, weeks: 0, soldiers: 0, reachable: false, way: null, stuck: 1 };
    war.lite = true;
    while (!war.over) stepWeek(war);
    wars.push(war);
    if (i < runs - 1) yield (i + 1) / runs;
  }
  const share = (test) => wars.filter(test).length / runs;
  const { land, sea } = wars[0].sides.attacker.members[0].access;
  const middle = (f) => percentile(wars.map(f), 0.5);
  return { runs, win: share(({ over }) => over.result === 'agresor'), annex: share(({ peace }) => peace?.annex),
    nuclear: share(({ over }) => over.result === 'nuclear'), weeks: middle(({ week }) => week),
    soldiers: middle((war) => losses(war, 'attacker').troops), reachable: true,
    way: land ? 'land' : sea ? 'sea' : null, stuck: share(({ over }) => over.cause === 'sin_invasion') };
}
