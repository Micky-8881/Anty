// The research of a campaign: for each branch of a field, its levels, what it is
// worth now and what the next one costs. engine/arsenal.js has the rules.
import { BRANCHES, CLEANS, FIELDS, NAMES, POWER, STOPS, deadly, mastered, stageOf } from '../engine/arsenal.js';
import { able, needed, programme, scientists } from '../engine/atom.js';
import { budget, project } from '../engine/realm.js';
import { R } from '../engine/params.js';
import { opened } from './arms.js';
import { decimal, dollars, list, num, pct, span } from './format.js';

const ICONS = { fighters: 'stealth', bombers: 'wing', ships: 'destroyer', land: 'tank', missiles: 'missile', bombs: 'burst',
  nuclear: 'nuclear', shield: 'shield', industry: 'factory', clean: 'leaf', medicine: 'medicine' };
const YEAR = 52;

// What a level is worth; `steps` are those above what the country mastered at the start.
const WORTH = {
  fighters: (level, steps) => `+${pct(R.techEdge * steps)} de fuerza aérea`,
  bombers: (level, steps) => `+${pct(R.techBombing * steps)} de daño de tus bombardeos`,
  ships: (level, steps) => `+${pct(R.techEdge * steps)} de fuerza naval`,
  land: (level, steps) => `+${pct(R.techEdge * steps)} de fuerza en tierra`,
  missiles: (level, steps) => `+${pct(R.techFire * steps)} de bajas que causa tu bando`,
  bombs: (level) => `${R.bombsPerWar} por guerra, y cada una elimina el ${pct(R.bombTroops * POWER[level])} de las tropas enemigas del teatro y ${
    decimal(R.bombMorale * POWER[level])} puntos de moral`,
  nuclear: (level) => `un ataque tuyo mata al ${pct(deadly({ id: '', nuclear: level }))} de la gente del país alcanzado`,
  shield: (level) => `detiene el ${pct(STOPS[level])} de los misiles nucleares`,
  industry: (level, steps) => `tus fábricas de armas hacen un ${pct(R.techMore * steps)} más y un ${pct(R.techCheap * steps)} más barato, y tu industria civil nueva rinde un ${pct(R.techCivil * steps)} más`,
  clean: (level) => `tu contaminación baja un ${pct(CLEANS[level])} y tu industria civil nueva rinde un ${pct(R.cleanCivil * level)} más`,
  medicine: (level) => `en la guerra muere un ${pct(R.techCure * level)} menos de los tuyos`,
};
const ABSOLUTE = ['shield', 'bombs', 'nuclear', 'clean', 'medicine']; // their worth is that of the level, whoever reached it
const NOTES = {
  missiles: 'Cada nivel abre un tipo de misil, que se compra en «Ejército».',
  shield: `Si detiene el ${pct(R.shieldHolds)} o más, tu campaña sigue después de un ataque nuclear.`,
  bombs: 'Se lanzan en la guerra, desde la estación Aire.',
  nuclear: `Las ojivas se compran en «Ejército» y se lanzan en la guerra, desde la estación Nuclear.`,
  clean: `Los demás países copian el ${pct(R.cleanSpread)} de lo que bajas tú: mejora el aire de todo el planeta.`,
};
const ABOUT = {
  Armas: 'La tecnología multiplica las fuerzas que tienes: si son pocas, te rinde más comprar armas.',
  Nuclear: 'La bomba atómica pide dinero y científicos, y trae sanciones. El escudo solo pide dinero.',
  Civil: 'Más producción, menos contaminación y menos muertos.',
};

// What the next level of nuclear weapons asks for, and what the world does about it.
function atom(realm, { next, price, minds, ready }, data) {
  const { exempt, work, armed, going, found } = programme(realm, data);
  const { total: money, own, lands, civil } = budget(realm, data);
  const { total, year, known } = scientists(realm, data);
  const lost = dollars(R.atomIncome * (own + lands + civil));
  const need = (name, met, has) => `<li class="${met ? 'met' : 'unmet'}"><strong>${name}<span>${met ? 'listo' : 'te falta'}</span></strong><small>${has}</small></li>`;
  const saved = (price - realm.chest) / money;
  const wants = next && ready === null ? `<ul class="needs">${need(`Dinero: ${dollars(price)}`, realm.chest >= price,
    `Tienes ${dollars(realm.chest)}.${realm.chest >= price ? '' : money > 0 ? ` A tu ritmo lo juntas en ${span(saved)}.` : ' Ahora gastas más de lo que entra.'}`)}${
    need(`Científicos: ${num(minds)}`, total >= minds, `Tienes ${num(Math.floor(total))} (${known ? `Banco Mundial, ${year}` : 'cálculo del juego: tu país no publica la cifra'}${
      realm.minds > 0 || lands > 0 ? ', con los que has sumado' : ''}). El programa ocupa a ${num(minds * R.atomPart)} y no puede llevarse a más del ${pct(R.atomPart)} de los del país.`)}</ul>` : '';
  const risk = exempt ? '<p class="hint">Tu país ya tenía armas nucleares antes de la campaña: no le imponen sanciones por mejorarlas.</p>'
    : found ? `<p class="error">${armed ? 'El mundo sabe que tienes armas nucleares' : 'Han descubierto tu programa nuclear'}: las sanciones te quitan ${lost} al año y nadie te vende armas.${
      work && !armed ? ` Cada año hay un ${pct(R.atomStrike)} de que bombardeen tus instalaciones y lo retrasen ${decimal(R.atomSetback)} años.` : ''}</p>`
      : work ? `<p>Tu programa es secreto. Cada año hay un ${pct(R.atomFound)} de que lo descubran, y con la bomba hecha lo sabrá todo el mundo.</p>`
        : `<p>Si empiezas, cada año hay un ${pct(R.atomFound)} de que te descubran. Entonces te sancionan como a Irán: pierdes el ${pct(R.atomIncome)} de tus ingresos, unos ${lost} al año, nadie te vende armas y pueden bombardear tus instalaciones. Las sanciones duran hasta que renuncies.</p>`;
  const quit = going ? '<button type="button" id="disarm">Renunciar a las armas nucleares</button>' : '';
  return { wants, risk, quit, going, lacks: total < minds };
}

function card(realm, branch, data, icon, school) {
  const { name, levels } = BRANCHES[branch];
  const plan = project(realm, branch, data);
  const { level, next, price, weeks, ready } = plan;
  const special = branch === 'nuclear' ? atom(realm, plan, data) : null;
  const base = mastered(realm.you, data)[branch];
  const steps = levels.map((title, i) => `<li class="${i < level ? 'done' : ready !== null && i === level ? 'doing' : ''}">${title}<small>${stageOf(branch, i + 1)}</small></li>`).join('');
  const now = !level ? 'Todavía nada.' : level > base || ABSOLUTE.includes(branch) ? `Ahora: ${WORTH[branch](level, level - base)}.`
    : 'Tu país ya lo domina: cuenta en su nivel tecnológico.';
  const short = price > realm.chest;
  const opens = next ? opened(branch, next) : [];
  const ask = ready !== null ? `<p class="doing">Investigando «${levels[level]}»: listo en ${span((ready - realm.week) / YEAR)}.</p>`
    : !next ? '<p class="doing">Has llegado al nivel máximo.</p>'
      : `<button type="button" id="research-${branch}" data-research="${branch}" ${short || special?.lacks ? 'disabled' : ''}>Investigar «${levels[level]}»</button>
        <p class="hint">${dollars(price)} · ${span(weeks / YEAR)} · ${WORTH[branch](next, next - base)}.${opens.length ? ` Permite comprar ${list(opens)}.` : ''}${
  short ? ` <strong>Te faltan ${dollars(price - realm.chest)}.</strong>` : ''}</p>`;
  return `<h3 class="branch"><img src="${icon(ICONS[branch])}" width="30" height="24" alt="">${name}</h3>
    <ol class="levels" style="--levels:${levels.length}">${steps}</ol><p>${now}${NOTES[branch] ? ` ${NOTES[branch]}` : ''}</p>${
  !special ? '' : special.going ? `${special.risk}${special.wants}${next ? school : ''}` : `${special.wants}${next ? school : ''}${special.risk}`}${ask}${special?.quit ?? ''}`;
}

/** The page of the government with the branches of a field; icon(name) gives the address of a picture and `school` is where scientists are trained. */
export const labPage = (realm, data, icon, field = FIELDS[0], school = '') => `<h3>Investigación</h3>
  <dl class="rows"><div class="total"><dt>En caja</dt><dd>${dollars(realm.chest)}</dd></div></dl>
  <div class="fields" role="group" aria-label="Campo de investigación">${FIELDS.map((one) => (
    `<button type="button" id="field-${one}" data-field="${one}" aria-pressed="${one === field}">${one}</button>`)).join('')}</div>
  <p class="hint">${ABOUT[field]} Cada programa se paga entero al empezar. Los precios salen de programas reales, ajustados a lo que cuestan las cosas en tu país; lo «futurista» no existe: su precio y su efecto son reglas del juego.</p>
  ${NAMES.filter((branch) => BRANCHES[branch].field === field).map((branch) => card(realm, branch, data, icon, school)).join('')}${field === 'Nuclear' ? `<p class="hint">Hoy ${able(data).size} de los ${
    data.countries.length} países tienen los ${num(needed(1))} científicos que pide la bomba atómica. Conquistar un país te da también los suyos.</p>` : ''}`;
