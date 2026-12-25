// The alliances that a player can bring whole to a war. Their members are those
// of their treaties (data/treaties.json).
export const BLOCS = [
  { id: 'nato', name: 'OTAN', from: ['nato'] },
  { id: 'eu', name: 'Unión Europea', from: ['eu', 'eu-neutral'] },
  { id: 'csto', name: 'OTSC', from: ['csto'] },
  { id: 'mecca', name: 'Alianza de La Meca', from: ['mecca'] },
  { id: 'rio', name: 'TIAR', from: ['rio'] },
  { id: 'fpda', name: 'Cinco Potencias', from: ['fpda'] },
];

export const blocOf = (id) => BLOCS.find((bloc) => bloc.id === id);

/** The treaty that founds an alliance, with its source. */
export const treatyOf = (id, treaties) => treaties.find((t) => t.id === blocOf(id).from[0]);

/** Its countries, once each. */
export const membersOf = (id, treaties) => [...new Set(treaties.filter((t) => blocOf(id).from.includes(t.id))
  .flatMap((t) => [...t.protects, ...t.guarantors]))];
