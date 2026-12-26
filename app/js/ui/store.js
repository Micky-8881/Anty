// The saved game. It holds what the player decided, not the state of the war:
// when it is opened the war is played again, and it is used only if it comes
// out the same. It stays in this browser.
import { STATE_VERSION, losses } from '../engine/campaign.js';
import { replay } from '../engine/replay.js';
import { checkedRealm, warConfig } from '../engine/realm.js';
import { worldOf } from '../engine/world.js';
import { checkedSetup, configOf, sideOf } from './setup.js';

const KEY = 'simulador-de-guerra';
const POSTURES = ['ofensiva', 'equilibrada', 'defensiva'];

// A few figures that no other war has.
const stamp = (war) => JSON.stringify([war.week, war.over?.cause ?? '', war.control, war.airShare, war.seaShare,
  ...['attacker', 'defender'].flatMap((side) => [war.sides[side].morale, losses(war, side).soldiers, losses(war, side).aircraft]),
  ...(war.peace?.closed || war.peace?.round > 1 ? [war.peace.round, war.peace.signed, war.peace.land] : [])]
  .map((x) => (typeof x === 'number' ? Number(x.toPrecision(9)) : x)));

const share = (x) => typeof x === 'number' && x >= 0 && x <= 1;
const valid = (orders) => Boolean(orders) && ['land', 'air', 'sea'].every((key) => share(orders[key]))
  && POSTURES.includes(orders.posture);

/**
 * game = { setup, moves, orders, war, realm, fighting } → what is saved. `realm`
 * is the campaign, if there is one, and `fighting` whether one of its wars is
 * under way; if not, `war` is only the one that is being thought about.
 */
export const pack = ({ setup, moves, orders, war, realm, fighting }) => (
  { version: STATE_VERSION, setup, moves, orders, check: stamp(war), ...(realm && { realm, fighting }) });

/**
 * The saved game played again, { setup, war, moves, orders, realm, fighting }, or
 * null when it is broken, of another version, or the rules or the figures changed since.
 * A campaign is not lost with that: it goes on from before the war that was being fought.
 */
export function unpack(saved, data) {
  try {
    const { version, moves, orders, check } = saved;
    const setup = checkedSetup(saved.setup, data.countries);
    if (version !== STATE_VERSION || !setup || setup.me === setup.rival || !valid(orders)) return null;
    if (moves.some((move) => move.do === 'week' && !valid(move.orders))) return null;
    const realm = saved.realm ? checkedRealm(saved.realm, data) : null;
    if (saved.realm && !realm) return null;
    const conquest = setup.mode === 'conquest';
    if (conquest && realm?.you !== setup.me) return null;
    const again = (made) => (conquest ? replay(warConfig(realm, setup.rival, data), 'attacker', made, worldOf(data, realm))
      : replay(configOf(setup), sideOf(setup), made, data));
    const war = again(moves);
    if (realm && stamp(war) !== check) return { setup, war: again([]), moves: [], orders, realm, fighting: false };
    return stamp(war) === check ? { setup, war, moves, orders, ...(realm && { realm, fighting: conquest && saved.fighting === true }) } : null;
  } catch {
    return null;
  }
}

/** Reads and writes in `storage`; without one, or when it fails, nothing is saved. */
export function createStore(storage) {
  return {
    save(game) {
      try {
        storage.setItem(KEY, JSON.stringify(game));
        return true;
      } catch {
        return false; // private window, full or blocked
      }
    },
    load() {
      try {
        return JSON.parse(storage.getItem(KEY));
      } catch {
        return null;
      }
    },
  };
}
