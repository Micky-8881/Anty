// What the player of a campaign can buy, as it is shown: in groups to choose a
// type from, with what each one is worth in the game. engine/realm.js has the rules.
import { R } from '../engine/params.js';
import { DRONES, FIGHTERS, FLEET, MISSILES, VEHICLES } from '../engine/arsenal.js';
import { ARMS } from '../engine/realm.js';
import { decimal, dollars, num, pct } from './format.js';

const force = (points) => `${points} ${points === 1 ? 'punto' : 'puntos'} de mar`;
const ahead = ({ worth }) => `Vale por ${worth} cazas de hoy.`;
const tanks = ({ worth }) => `En tierra vale por ${decimal(worth)} tanques de hoy.`;
const hits = ({ price, worth }) => `Destruye armas por ${dollars(price * worth)}.`;

/** name: of many; one: of one; icon: of the map; worth: what it does in a war. */
export const ARMORY = {
  tanks: { name: 'Tanques de hoy', one: 'tanque', icon: 'tank1', worth: 'Refuerza a tu ejército en tierra.' },
  tank2: { name: 'Tanques de nueva generación', one: 'tanque de nueva generación', icon: 'tank2', worth: tanks(VEHICLES.tank2) },
  tank3: { name: 'Tanques sin tripulación', one: 'tanque sin tripulación', icon: 'tank3', worth: tanks(VEHICLES.tank3) },
  tank4: { name: 'Tanques láser', one: 'tanque láser', icon: 'tank4', worth: tanks(VEHICLES.tank4) },
  uav: { name: 'Drones de combate', one: 'dron de combate', icon: 'drone', worth: `${tanks(VEHICLES.uav)} Se compra sin investigar nada: el precio es el de un Bayraktar TB2.` },
  hive: { name: 'Enjambres de drones', one: 'enjambre de drones', icon: 'hive', worth: tanks(VEHICLES.hive) },
  auto: { name: 'Drones autónomos', one: 'dron autónomo', icon: 'wing', worth: tanks(VEHICLES.auto) },
  robots: { name: 'Robots de combate', one: 'robot de combate', icon: 'robot', worth: tanks(VEHICLES.robots) },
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
  interceptors: { name: 'Satélites interceptores', one: 'satélite interceptor', icon: 'satellite', worth: 'Para desde el espacio una parte de los misiles nucleares que pasan tu escudo.' },
  defenders: { name: 'Naves de defensa espacial', one: 'nave de defensa', icon: 'starship', worth: `Vale por ${num(R.perDefender)} satélites interceptores.` },
  warheads: { name: 'Ojivas nucleares', one: 'ojiva', icon: 'nuclear', worth: `Basta una para poder atacar; cada ataque gasta hasta ${R.nuclearSpent}.` },
};

/** The groups with more than one type, of which the panel shows the one that is chosen. */
export const GROUPS = {
  tanks: { title: 'Tanques', kinds: ['tanks', 'tank2', 'tank3', 'tank4'], first: 'tanks' },
  drones: { title: 'Drones y robots', kinds: DRONES, first: 'uav', about: 'Pelean junto a tu ejército y se pierden en el frente en la misma proporción que tus soldados.' },
  fighters: { title: 'Cazas', kinds: ['aircraft', ...Object.keys(FIGHTERS)], first: 'aircraft' },
  ships: { title: 'Buques y submarinos', kinds: ['carriers', 'amphib', 'destroyers', 'frigates', 'subsNuclear', 'subsConv'], first: 'frigates' },
  missiles: { title: 'Misiles', kinds: Object.keys(MISSILES), first: 'cruise',
    about: `En la guerra eliges cuántos lanzas desde tierra, mar y aire, contra qué y en qué lugar del mapa caen. En una semana, los de un mismo sitio destruyen como mucho el ${pct(R.salvoMost)} de lo que atacan.` },
  space: { title: 'Flota espacial de defensa', kinds: Object.keys(FLEET), first: 'interceptors',
    about: `Nadie la vende: la hace tu industria espacial. Al parar un ataque nuclear se gasta el ${pct(R.fleetSpent)} de los satélites. En la realidad un satélite así dura unos 5 años; en el juego no caduca.` },
};

/** What a level of research lets one buy: the names, in small letters. */
export const opened = (branch, level) => Object.keys(ARMS).filter((kind) => ARMS[kind].needs?.[0] === branch && ARMS[kind].needs[1] === level)
  .map((kind) => ARMORY[kind].name[0].toLowerCase() + ARMORY[kind].name.slice(1));

/** How many of a kind the country has; `row` is its row in the world of the campaign. */
export function owned(kind, { extra }, row) {
  if (kind in MISSILES || kind in FLEET) return Math.floor(extra[kind]);
  if (kind === 'tanks') return (row.tanks ?? 0) - ['tank2', 'tank3', 'tank4'].reduce((sum, type) => sum + (row[type] ?? 0), 0);
  if (kind === 'aircraft') return (row.aircraft ?? 0) - Object.keys(FIGHTERS).reduce((sum, type) => sum + (row[type] ?? 0), 0);
  return row[kind === 'warheads' ? 'nukes' : kind] ?? 0;
}
