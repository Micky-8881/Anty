// Many wars with the computer on both sides: how often each ending happens,
// how long it takes, what it costs and what decides it.
import { createWar, stepWeek, losses } from './campaign.js';
import { coalitions } from './diplomacy.js';
import { R } from './params.js';

const RESULTS = ['agresor', 'defensor', 'estancada', 'nuclear', 'alto_el_fuego', 'sin_alcance'];
const METRICS = ['troops', 'civilians', 'soldiers', 'tanks', 'aircraft', 'ships'];
const DOMINANT = 0.65; // share of the air or sea that counts as controlling it

// Each way a war can end, told without the details of any one run.
export const ENDINGS = {
  sin_alcance: 'El atacante no puede llegar al territorio del defensor.',
  nuclear: 'Un bando usa armas nucleares: pierden todos.',
  ambos_derrumbe: 'Los dos bandos se derrumban a la vez.',
  defensor_rendido: 'El defensor se derrumba: gana el atacante.',
  ofensiva_rota: 'La ofensiva se derrumba: gana el defensor.',
  territorio: `El atacante ocupa al menos el ${Math.round(100 * R.objective)} % del territorio.`,
  atacante_sin_fuerzas: 'El atacante se queda sin fuerzas.',
  defensor_sin_fuerzas: 'El defensor se queda sin fuerzas.',
  atacante_sin_gente: 'El atacante pierde a tanta gente que no puede seguir.',
  defensor_sin_gente: 'El defensor pierde a tanta gente que no puede seguir.',
  renuncia: 'El atacante no puede invadir y renuncia: gana el defensor.',
  paz_impuesta: 'El defensor, superado en el aire y en el mar, acepta la paz que le impone el atacante.',
  sin_invasion: 'Sin invasión, los dos bandos acuerdan un alto el fuego.',
  agotamiento: 'Los dos bandos, agotados, acuerdan un alto el fuego.',
  dos_anos: 'Dos años de guerra sin desenlace.',
};

/** 95 % Wilson interval for k successes in n trials. */
export function wilson(k, n) {
  if (!n) return [0, 1];
  const z = 1.959964;
  const p = k / n;
  const scale = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / scale;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / scale;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

/** Nearest-rank percentile, q between 0 and 1. */
export function percentile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

const spread = (values) => ({ p10: percentile(values, 0.1), p50: percentile(values, 0.5),
  p90: percentile(values, 0.9) });

// Everyone who would fight next to either side if every ambiguous ally joined.
function allAllies({ attacker, defender, choices: { joined, helping } = {} }, treaties) {
  const ambiguous = Object.fromEntries(
    coalitions({ attacker, defender, choices: { joined, helping } }, treaties).ambiguous.map((a) => [a.id, 'si']));
  const lineup = coalitions({ attacker, defender, choices: { ambiguous, joined, helping } }, treaties);
  return [...lineup.attackers, ...lineup.defenders].filter((e) => e.role === 'aliado').map((e) => e.id);
}

const BATCH = 50; // wars between two progress reports

function* runMany(config, data, runs, seed, progress) {
  const wars = [];
  for (let i = 0; i < runs; i++) {
    if (i > 0 && i % BATCH === 0) yield progress(i);
    const state = createWar({ ...config, seed: (Math.imul(seed, 100003) + i) >>> 0 }, data);
    state.lite = true; // no need to keep each country's losses week by week
    let landed = false;
    while (!state.over) {
      stepWeek(state);
      landed ||= state.sides.attacker.members.some((m) => m.role !== 'socio' && m.ground.theater > 0);
    }
    wars.push({ state, landed });
  }
  return wars;
}

function summarise(wars) {
  const runs = wars.length;
  const share = (test) => wars.filter(test).length / runs;
  const outcomes = {};
  const ci = {};
  for (const result of RESULTS) {
    const k = wars.filter((w) => w.state.over.result === result).length;
    outcomes[result] = k / runs;
    ci[result] = wilson(k, runs);
  }
  return { outcomes, ci, share };
}

/** simulate() in batches: yields the fraction done, returns the result. */
export function* simulateSteps(config, data, { runs = 1000, seed = 1 } = {}) {
  const allies = allAllies(config, data.treaties);
  const extra = allies.length ? Math.min(runs, 300) : 0;
  const total = runs + extra;
  const wars = yield* runMany(config, data, runs, seed, (i) => i / total);
  const { outcomes, ci, share } = summarise(wars);

  const lossSpread = {};
  for (const side of ['attacker', 'defender']) {
    const each = wars.map((w) => losses(w.state, side));
    lossSpread[side] = Object.fromEntries(METRICS.map((m) => [m, spread(each.map((l) => l[m]))]));
  }

  // How often each way of ending happens.
  const endings = new Map();
  for (const { state } of wars) {
    const { result, cause } = state.over;
    const entry = endings.get(cause) ?? { result, cause, reason: ENDINGS[cause], count: 0 };
    entry.count++;
    endings.set(cause, entry);
  }

  // Who keeps land of the other country, and how it was settled.
  const peace = Object.fromEntries(['attacker', 'defender'].map((side) => {
    const kept = wars.map((w) => w.state.peace).filter((p) => p?.closed && p.winner === side && p.land > 0);
    const ceded = kept.filter((p) => p.signed).map((p) => p.land);
    return [side, { ceded: ceded.length / runs, held: (kept.length - ceded.length) / runs,
      land: ceded.length ? percentile(ceded, 0.5) : 0 }];
  }));

  let withoutAllies = null;
  if (allies.length) {
    yield runs / total;
    const excluded = [...(config.choices?.excluded ?? []), ...allies];
    const alone = yield* runMany({ ...config, choices: { ...config.choices, excluded } }, data,
      extra, seed, (i) => (runs + i) / total);
    const summary = summarise(alone);
    withoutAllies = { runs: alone.length, outcomes: summary.outcomes, ci: summary.ci };
  }

  return {
    runs,
    outcomes,
    ci,
    weeks: spread(wars.map((w) => w.state.week)),
    losses: lossSpread,
    factors: {
      airAttacker: share((w) => w.state.airShare >= DOMINANT),
      airDefender: share((w) => w.state.airShare <= 1 - DOMINANT),
      seaAttacker: share((w) => w.state.seaShare >= DOMINANT),
      seaDefender: share((w) => w.state.seaShare <= 1 - DOMINANT),
      landed: share((w) => w.landed),
      control: spread(wars.map((w) => w.state.control)),
      peace,
      endings: [...endings.values()].sort((a, b) => b.count - a.count).slice(0, 4)
        .map(({ count, ...entry }) => ({ ...entry, share: count / runs })),
    },
    allies,
    withoutAllies,
  };
}

export function simulate(config, data, options) {
  const steps = simulateSteps(config, data, options);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
