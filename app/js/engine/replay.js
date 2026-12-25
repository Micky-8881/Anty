// Plays a war again from what the player decided. A move is one decision:
// { do: 'week', orders }, { do: 'alto' }, { do: 'combatir', target }, one of the
// diplomatic actions of statecraft.js, { do: kind, target }, or one at the peace
// table, { do: 'paz' | 'ofrecer', land }, { do: 'firmar' }, { do: 'anexar' } or { do: 'levantarse' }.
import { createWar, playWeek, proposeCeasefire, askPartner } from './campaign.js';
import { negotiate } from './peace.js';
import { act } from './statecraft.js';

/** Make one move for `side`: { state, accepted, probability }; a week only has a state. */
export function play(war, side, move, data) {
  switch (move.do) {
    case 'week': return { state: playWeek(war, { [side]: move.orders }) };
    case 'alto': return proposeCeasefire(war, side);
    case 'combatir': return askPartner(war, side, move.target);
    case 'paz':
    case 'anexar':
    case 'ofrecer':
    case 'firmar':
    case 'levantarse': return negotiate(war, side, move);
    default: return act(war, side, { kind: move.do, target: move.target }, data);
  }
}

export const replay = (config, side, moves, data) => moves
  .reduce((war, move) => play(war, side, move, data).state, createWar(config, data));
