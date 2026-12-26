// The sound of the hits, made by the browser: no recordings. It is off until
// the player asks for it.
const VOLUME = 0.32;
// How each one sounds: where the noise starts and ends (Hz), how long (s) and how loud.
const SOUNDS = {
  ground: { from: 420, to: 45, long: 1.3, loud: 1 },
  air: { from: 1500, to: 180, long: 0.7, loud: 0.5 },
  sea: { from: 260, to: 35, long: 1.7, loud: 0.9 },
  works: { from: 380, to: 40, long: 1.6, loud: 1 },
};
const icon = (on) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>${
  on ? '<path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>' : '<path d="M16 9.5l5 5M21 9.5l-5 5"/>'}</svg>`;

export function createSound(button) {
  let context = null;
  let master = null;
  let noise = null;
  let on = false;

  function paint() {
    button.innerHTML = icon(on);
    button.setAttribute('aria-pressed', on);
    button.setAttribute('aria-label', 'Sonido');
    button.title = on ? 'Quitar el sonido' : 'Poner sonido';
  }
  // Two seconds of noise, from which every sound is cut.
  function prepare() {
    context = new (window.AudioContext ?? window.webkitAudioContext)();
    master = context.createGain();
    master.gain.value = VOLUME;
    master.connect(context.createDynamicsCompressor()).connect(context.destination); // several hits at once do not distort
    noise = context.createBuffer(1, 2 * context.sampleRate, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
  }
  button.addEventListener('click', async () => {
    on = !on;
    paint();
    try {
      if (on && !context) prepare();
      await (on ? context.resume() : context?.suspend());
    } catch {
      on = false; // the browser does not let it play
      paint();
    }
  });
  paint();

  // A bell: two tones that beat against each other, twice.
  function bell(now) {
    const gain = new GainNode(context, { gain: 0 });
    gain.connect(master);
    for (const start of [0, 0.7]) {
      gain.gain.setValueAtTime(0.35, now + start);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + 0.6);
    }
    for (const frequency of [880, 1108]) {
      const tone = new OscillatorNode(context, { type: 'triangle', frequency });
      tone.connect(gain);
      tone.start(now);
      tone.stop(now + 1.4);
    }
  }

  return {
    /** The red telephone. */
    ring() {
      if (on && context.state === 'running') bell(context.currentTime);
    },
    /** The explosion of a hit on the 'ground', in the 'air', at 'sea' or on the factories ('works'). */
    hit(kind) {
      if (!on) return;
      if (context.state !== 'running') { // a phone stops it when a call comes in, for example
        context.resume().catch(() => {});
        return;
      }
      const { from, to, long, loud } = SOUNDS[kind];
      const now = context.currentTime;
      const source = new AudioBufferSourceNode(context, { buffer: noise });
      const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: from });
      const gain = new GainNode(context, { gain: 0.0001 });
      filter.frequency.exponentialRampToValueAtTime(to, now + long);
      gain.gain.exponentialRampToValueAtTime(loud, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + long);
      source.connect(filter).connect(gain).connect(master);
      source.start(now, Math.random() * 0.2, long);
    },
  };
}
