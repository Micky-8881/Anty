// Who joins a war, and why. Defence treaties act only for the country that is
// attacked; the player can join others to either side (blocs.js). Notes name
// countries as {ISO3} so the screen can show their names.
import { blocOf, membersOf } from './blocs.js';
import { SIDES, other } from './roster.js';

// Countries whose attack on the United States falls in the Pacific area.
const PACIFIC = new Set(['CHN', 'PRK', 'RUS', 'JPN', 'KOR', 'TWN', 'VNM', 'PHL', 'IDN', 'MYS', 'THA', 'KHM',
  'SGP', 'BRN', 'AUS', 'NZL', 'PNG', 'FJI']);
const SMALL = 3; // treaties this small also bring the aggressor material support

const inTreaty = (treaty, id) => treaty.protects.includes(id) || treaty.guarantors.includes(id);
const size = (treaty) => new Set([...treaty.protects, ...treaty.guarantors]).size;

/** Why a country is in the war when the player called it by its name. */
export const CALLED = 'coalición';

/**
 * config = { attacker, defender, choices: { ambiguous: { ID: 'si' | 'no' },
 *   joined and helping: { attacker, defender } } }, lists of alliances (blocs.js) and
 *   countries that the player brings to fight and to send material alone
 * → { attackers, defenders: [{id, role, via}], ambiguous: [{id, via, note}], notes }
 * role: 'principal' | 'aliado' (sends forces) | 'socio' (material support)
 */
export function coalitions({ attacker, defender, choices = {} }, treaties) {
  const defenders = new Map([[defender, { id: defender, role: 'principal', via: null }]]);
  const attackers = new Map([[attacker, { id: attacker, role: 'principal', via: null }]]);
  const ambiguous = new Map();
  const notes = [];
  const add = (side, id, role, via) => {
    if (id === attacker || id === defender) return;
    const current = side.get(id);
    if (!current || (current.role === 'socio' && role === 'aliado')) side.set(id, { id, role, via });
  };
  // Bound to the aggressor by a defence treaty: they will not help its victim.
  const friendsOfAttacker = new Set(treaties
    .filter((t) => t.level === 'defense' && inTreaty(t, attacker))
    .flatMap((t) => [...t.protects, ...t.guarantors]));

  for (const treaty of treaties.filter((t) => t.protects.includes(defender))) {
    if (inTreaty(treaty, attacker)) {
      notes.push(`«${treaty.name}» no se activa: {${attacker}} también es parte.`);
      continue;
    }
    if (treaty.pacific && defender === 'USA' && !PACIFIC.has(attacker)) {
      notes.push(`«${treaty.name}» no se activa: el ataque queda fuera del área del Pacífico.`);
      continue;
    }
    for (const id of treaty.guarantors) {
      if (id === defender) continue;
      if (treaty.level === 'defense') add(defenders, id, 'aliado', treaty.name);
      if (treaty.level === 'ambiguous') {
        ambiguous.set(id, { id, via: treaty.name, note: treaty.note });
        if (choices.ambiguous?.[id] === 'si') add(defenders, id, 'aliado', treaty.name);
      }
      if (treaty.level === 'partner' && !friendsOfAttacker.has(id)) add(defenders, id, 'socio', treaty.name);
    }
  }

  for (const treaty of treaties.filter((t) => t.protects.includes(attacker))) {
    const supportAgreement = treaty.level === 'partner' && treaty.protects.length === 1;
    if (size(treaty) > SMALL && !supportAgreement) continue;
    for (const id of treaty.guarantors) {
      if (!defenders.has(id)) add(attackers, id, 'socio', treaty.name);
    }
  }

  // A partner of both sides stays out.
  for (const [id, entry] of [...attackers]) {
    if (entry.role === 'socio' && defenders.get(id)?.role === 'socio') {
      attackers.delete(id);
      defenders.delete(id);
      notes.push(`{${id}} tiene acuerdos con los dos bandos y se mantiene al margen.`);
    }
  }
  gather(choices, { attacker: attackers, defender: defenders }, { ambiguous, notes }, treaties);

  for (const [id, entry] of [...ambiguous]) {
    if (defenders.get(id)?.role === 'aliado' && defenders.get(id).via !== entry.via) ambiguous.delete(id);
  }

  return {
    attackers: [...attackers.values()],
    defenders: [...defenders.values()],
    ambiguous: [...ambiguous.values()],
    notes,
  };
}

// Puts on each side the countries and the alliances that the player brought to it.
function gather({ joined, helping }, sides, { ambiguous, notes }, treaties) {
  const ways = [['aliado', joined], ['socio', helping]].filter(([, lists]) => lists);
  if (!ways.length) return;
  const principals = [...sides.attacker.values(), ...sides.defender.values()].filter((e) => e.role === 'principal').map((e) => e.id);
  const byName = new Set(principals);
  const enter = (side, id, role, via) => {
    sides[other(side)].delete(id);
    ambiguous.delete(id);
    sides[side].set(id, { id, role, via });
  };
  // By its name, a country leaves any other commitment.
  for (const [role, lists] of ways) {
    for (const side of SIDES) {
      for (const id of lists[side].filter((one) => !blocOf(one) && !byName.has(one))) {
        byName.add(id);
        enter(side, id, role, CALLED);
      }
    }
  }
  const brought = (side) => ways.flatMap(([, lists]) => lists[side].filter(blocOf)).flatMap((id) => membersOf(id, treaties));
  const coming = Object.fromEntries(SIDES.map((side) => [side, new Set(brought(side))]));
  const torn = [];
  for (const [role, lists] of ways) {
    for (const side of SIDES) {
      for (const bloc of lists[side].filter(blocOf)) {
        for (const id of membersOf(bloc, treaties)) {
          if (byName.has(id)) continue;
          // With its alliance it does not fight whom it is bound to defend…
          const bound = SIDES.find((s) => sides[s].get(id)?.role === 'aliado');
          if (bound) continue;
          // …and one with friends on both sides stays out.
          if (coming[other(side)].has(id)) torn.push(id);
          else enter(side, id, role, blocOf(bloc).name);
        }
      }
    }
  }
  const out = [...new Set(torn)];
  for (const id of out) for (const side of SIDES) sides[side].delete(id);
  if (out.length) {
    notes.push(`${out.map((id) => `{${id}}`).join(', ')}: ${out.length > 1 ? 'están' : 'está'} en dos alianzas de bandos opuestos y no ${out.length > 1 ? 'entran' : 'entra'}.`);
  }
}
