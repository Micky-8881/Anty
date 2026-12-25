// How advanced a country is, from what it publishes, and what that changes. Pure.
import { R } from './params.js';

const PATENTS = 6.5; // log10 of the patents of a year that count as the most
const EXPORTS = 12; // log10 of the dollars of high-technology exports that do

/** The kinds of weapon that are counted; the last five are the most advanced. */
export const KINDS = ['aircraft', 'tanks', 'ship', 'submarine', 'missile', 'defence', 'drone', 'space',
  'stealth', 'bomber', 'nuclearSub', 'hypersonic', 'satnav'];

// The mean of its spending on research, its patents and its high-technology
// exports, or of those it publishes. null without the first.
function civil(row) {
  if (!row?.rd) return null;
  const parts = [Math.min(1, row.rd[0] / R.techFull)];
  if (row.patents) parts.push(Math.min(1, Math.log10(Math.max(1, row.patents[0])) / PATENTS));
  if (row.hitech) parts.push(Math.min(1, Math.log10(Math.max(1, row.hitech[0])) / EXPORTS));
  return parts.reduce((sum, x) => sum + x, 0) / parts.length;
}

/**
 * From 0 to 1: { civil, arms, index }. `arms` is the part of the KINDS of weapon
 * it makes; the index, the civil level or the mean of both if that is higher, so
 * that who buys its weapons does not lose by it. `row` is its entry in tech.json,
 * { rd: [value, year, source], …, makes }, and `made` what it makes in industry.json.
 */
export function techLevels(row, made) {
  const all = { ...made, ...row?.makes };
  const arms = Math.min(1, KINDS.filter((kind) => all[kind]).length / R.techArms);
  const known = civil(row);
  return { civil: known, arms, index: known === null ? null : Math.max(known, (known + arms) / 2) };
}

/** The level of a country, 0 to 1; null if it does not publish what it spends on research. */
export const techIndex = (row, made) => techLevels(row, made).index;

/** What it multiplies the quality of its forces by; 1 for a country without data. */
export function techFactor(row, made) {
  const index = techIndex(row, made);
  return index === null ? 1 : 1 + R.techEffect * (index - 0.5);
}
