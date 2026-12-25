// How advanced a country is, from what it publishes, and what that changes. Pure.
import { R } from './params.js';

const PATENTS = 6.5; // log10 of the patents of a year that count as the most
const EXPORTS = 12; // log10 of the dollars of high-technology exports that do

/**
 * From 0 to 1: the mean of its spending on research, its patents and its
 * high-technology exports, or of those it publishes. null without the first.
 * `row` is its entry in tech.json, { rd: [value, year, source], ... }.
 */
export function techIndex(row) {
  if (!row?.rd) return null;
  const parts = [Math.min(1, row.rd[0] / R.techFull)];
  if (row.patents) parts.push(Math.min(1, Math.log10(Math.max(1, row.patents[0])) / PATENTS));
  if (row.hitech) parts.push(Math.min(1, Math.log10(Math.max(1, row.hitech[0])) / EXPORTS));
  return parts.reduce((sum, x) => sum + x, 0) / parts.length;
}

/** What it multiplies the quality of its forces by; 1 for a country without data. */
export function techFactor(row) {
  const index = techIndex(row);
  return index === null ? 1 : 1 + R.techEffect * (index - 0.5);
}
