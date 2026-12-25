// The red telephone rings: a notice over the map with a button to answer.
import { escapeHtml } from './format.js';

/** answer() picks it up; sound.ring() makes it heard. */
export function createRing(root, { byId, answer, sound }) {
  let [heard, aside] = [null, null]; // the wars whose call has sounded, or that the player put aside
  let current = null;
  root.addEventListener('click', ({ target }) => {
    const chosen = target.closest('button')?.dataset.ring;
    if (chosen === 'answer') answer();
    if (chosen === 'later') {
      aside = current;
      root.hidden = true;
    }
  });
  return {
    /** `line` is what hotline() of facts.js says of the player's side of `war`, or null. */
    render(line, war) {
      const ringing = line?.status === 'ringing' && aside !== war;
      if (!ringing || current !== war) root.hidden = true;
      current = war;
      if (!ringing || !root.hidden) return;
      const { flag, name } = byId[line.theirs];
      root.innerHTML = `<p><strong>Teléfono rojo</strong><span><span aria-hidden="true">${flag}</span> ${escapeHtml(name)} está llamando.</span></p>
        <div class="actions"><button type="button" class="phone" data-ring="answer">Contestar</button>
        <button type="button" data-ring="later">Ahora no</button></div>`;
      root.hidden = false;
      if (heard !== war) sound.ring();
      heard = war;
    },
  };
}
