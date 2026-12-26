// What the map says of what you point at: a title and a few lines. Pure.
import { num, pct1 } from './format.js';
import { UNITS, BRANCHES } from './units.js';

const MODELS = 4; // aircraft named before "y N más"
const CLASSES = { destroyer: ['cruisers', 'destroyers'], frigate: ['frigates', 'corvettes'], amphib: ['amphib'] };

// The models of a type of aircraft a country has, the most numerous first.
function models(id, shape, air) {
  const list = (air?.[id]?.models ?? []).filter(([, kind]) => kind === shape).sort((a, b) => b[2] - a[2]);
  if (!list.length) return null;
  const rest = list.slice(MODELS).reduce((sum, [, , n]) => sum + n, 0);
  return `${list.slice(0, MODELS).map(([name, , n]) => `${name} (${num(n)})`).join(', ')}${rest ? ` y ${num(rest)} más` : ''}`;
}

/** [title, line, …] for an icon of place(), or a base, a headquarters or an explosion of the scene. */
export function describe(icon, { scene, byId, air }) {
  const country = byId[icon.member];
  const { name } = country;
  if (icon.kind === 'factory') {
    const energy = ['', ' con energía solar', ' con energía limpia', ' con energía de fusión'][icon.clean] ?? '';
    return [`${name} · ${icon.rising ? 'fábrica en obras' : { old: 'fábrica vieja', civil: 'fábrica nueva', arms: 'fábrica de armas' }[icon.sort]}`,
      icon.rising ? 'Produce cuando esté terminada.' : { old: 'Echa humo: las nuevas ocupan su lugar.', civil: `Da dinero${energy} y contamina menos.`, arms: 'Hace lo que compras en «Ejército».' }[icon.sort],
      'Dibujo orientativo: no es un lugar real.'];
  }
  const each = (kind) => `Cada icono = ${num(scene.unit[kind])}.`;
  const title = `${name} · ${UNITS[icon.shape]?.[0].toLowerCase()}`;
  const n = num(icon.count);
  switch (icon.kind) {
    case 'air': {
      if (icon.waiting) {
        const own = icon.shape === 'heli' ? n : models(icon.member, icon.shape, air) ?? n;
        const does = { radar: 'Vigila el cielo detrás del frente.', tanker: 'Da combustible en vuelo detrás del frente.',
          drone: 'Vuela sobre el frente.', heli: 'Vuela con las tropas.' }[icon.shape];
        return [title, `Tiene ${own}.`, does];
      }
      const known = models(icon.member, icon.shape, air);
      return [title, known ? `Tiene ${known}.` : 'Sin desglose por tipo: se dibuja un caza genérico.',
        `En el teatro, ${n} aviones de combate. ${each('aircraft')}`];
    }
    case 'ship': {
      const own = CLASSES[icon.shape].reduce((sum, key) => sum + (country[key] ?? 0), 0);
      return [title, `Tiene ${num(own)} de este tipo.`,
        `${n} buques de guerra ${icon.sailing ? 'navegan hacia el teatro' : 'en el teatro'}. ${each('ships')}`];
    }
    case 'carrier':
      return [`${name} · portaaviones`, `Tiene ${n}${icon.sailing ? ', en camino hacia el teatro' : ''}.`];
    case 'sub':
      if (icon.shape === 'missileSub') {
        return [`${name} · submarinos con misiles nucleares`, `Tiene ${n}. No combaten: si atacan a ${name} con armas nucleares, responden.`];
      }
      if (icon.contact) return [`${name} · submarino de ataque`, 'A la vista porque acaba de atacar.'];
      return [title, `${n} en el teatro, contados entre sus buques. El rival no los ve hasta que atacan.`];
    case 'convoy':
      return [`${name} · ${icon.land ? 'columna hacia el frente' : 'tropas en camino'}`,
        `${n} soldados${icon.tanks >= 1 ? ` y ${num(icon.tanks)} ${Math.round(icon.tanks) === 1 ? 'tanque' : 'tanques'}` : ''} por ${
          icon.land ? 'tierra.' : `mar. ${each('soldiers')}`}`];
    case 'troop':
      return [`${name} · tropas en el frente`, `${n} soldados. ${each('soldiers')}`];
    case 'base':
      return [`${icon.name}`, `Base aérea en uso por ${name}.`];
    case 'post':
      return icon.capital ? [`${icon.place} · ${name}`, 'Puesto de mando en la capital: no hay dato de su cuartel general.']
        : [`${icon.name} · ${name}`, `${BRANCHES[icon.branch]}, en ${icon.place}.`];
    case 'hit': {
      if (icon.what === 'works') return [`Misiles contra las fábricas de ${name}`, `Le destruyen el ${pct1(icon.lost)} de sus fábricas de armas. El lugar lo dibuja el juego: no es una fábrica real.`];
      const what = { ground: ['soldado', 'soldados'], air: ['avión', 'aviones'], sea: ['buque', 'buques'] }[icon.what][Math.round(icon.lost) <= 1 ? 0 : 1];
      if (icon.missile) return [`Misiles contra ${name}`, `Le destruyen ${icon.lost < 1 ? 'menos de 1' : num(icon.lost)} ${what}.`];
      if (icon.bomb) return ['Bomba sin radiación', `${name} pierde ${num(icon.lost)} soldados.`];
      return [`Bajas de ${name}`, `Esta semana: ${num(icon.lost)} ${what}.`];
    }
    default:
      return [name];
  }
}
