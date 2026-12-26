// What the player of a campaign can buy, as it is shown: in groups to choose a
// type from, with what each one is worth in the game. engine/realm.js has the rules.
import { R } from '../engine/params.js';
import { FIGHTERS, MISSILES } from '../engine/arsenal.js';
import { ARMS } from '../engine/realm.js';
import { dollars, num, pct } from './format.js';

const force = (points) => `${points} ${points === 1 ? 'punto' : 'puntos'} de mar`;
const ahead = ({ worth }) => `Vale por ${worth} cazas de hoy.`;
const hits = ({ price, worth }) => `Destruye armas por ${dollars(price * worth)}.`;

/** name: of many; one: of one; icon: of the map; worth: what it does in a war. */
export const ARMORY = {
  tanks: { name: 'Tanques', one: 'tanque', icon: 'tank', worth: 'Refuerza a tu ejército en tierra.' },
  aircraft: { name: 'Cazas de hoy', one: 'caza', icon: 'stealth', worth: 'El precio es el de un F-35A.' },
  gen6: { name: 'Cazas de 6.ª generación', one: 'caza de 6.ª', icon: 'sixth', worth: ahead(FIGHTERS.gen6) },
  gen7: { name: 'Cazas de 7.ª generación', one: 'caza de 7.ª', icon: 'seventh', worth: ahead(FIGHTERS.gen7) },
  gen8: { name: 'Cazas de 8.ª generación', one: 'caza de 8.ª', icon: 'eighth', worth: ahead(FIGHTERS.gen8) },
  carriers: { name: 'Portaaviones', one: 'portaaviones', icon: 'carrier', worth: `${force(R.perCarrier)} y lleva cazas lejos de tus bases.` },
  amphib: { name: 'Buques de asalto anfibio', one: 'buque de asalto', icon: 'amphib', worth: `Desembarca ${num(R.liftPerAmphib)} soldados por semana en la costa enemiga.` },
  destroyers: { name: 'Destructores', one: 'destructor', icon: 'destroyer', worth: `${force(R.perDestroyer)}.` },
  frigates: { name: 'Fragatas', one: 'fragata', icon: 'frigate', worth: `${force(R.perFrigate)}.` },
  subsNuclear: { name: 'Submarinos nucleares', one: 'submarino nuclear', icon: 'sub', worth: `${force(R.perSubNuclear)} y no necesita puertos cerca.` },
  subsConv: { name: 'Submarinos diésel', one: 'submarino diésel', icon: 'sub', worth: `${force(R.perSubConv)}.` },
  cruise: { name: 'Misiles de crucero', one: 'misil de crucero', icon: 'missile', worth: hits(MISSILES.cruise) },
  hyper: { name: 'Misiles hipersónicos', one: 'misil hipersónico', icon: 'missile', worth: hits(MISSILES.hyper) },
  swarm: { name: 'Enjambres de misiles', one: 'enjambre', icon: 'missile', worth: hits(MISSILES.swarm) },
  warheads: { name: 'Ojivas nucleares', one: 'ojiva', icon: 'nuclear', worth: `Basta una para poder atacar; cada ataque gasta hasta ${R.nuclearSpent}.` },
};

/** The groups with more than one type, of which the panel shows the one that is chosen. */
export const GROUPS = {
  fighters: { title: 'Cazas', kinds: ['aircraft', ...Object.keys(FIGHTERS)], first: 'aircraft' },
  ships: { title: 'Buques y submarinos', kinds: ['carriers', 'amphib', 'destroyers', 'frigates', 'subsNuclear', 'subsConv'], first: 'frigates' },
  missiles: { title: 'Misiles', kinds: Object.keys(MISSILES), first: 'cruise',
    about: `En la guerra eliges cuántos lanzar desde tierra, mar y aire. En una semana destruyen como mucho el ${pct(R.salvoMost)} de lo que tienen delante.` },
};

/** What a level of research lets one buy: the names, in small letters. */
export const opened = (branch, level) => Object.keys(ARMS).filter((kind) => ARMS[kind].needs?.[0] === branch && ARMS[kind].needs[1] === level)
  .map((kind) => ARMORY[kind].name[0].toLowerCase() + ARMORY[kind].name.slice(1));

/** How many of a kind the country has; `row` is its row in the world of the campaign. */
export function owned(kind, { extra }, row) {
  if (kind in MISSILES) return Math.floor(extra[kind]);
  if (kind === 'aircraft') return (row.aircraft ?? 0) - Object.keys(FIGHTERS).reduce((sum, type) => sum + (row[type] ?? 0), 0);
  return row[kind === 'warheads' ? 'nukes' : kind] ?? 0;
}
