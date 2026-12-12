// Tiny synthesized sound kit shared by every game: no audio files to load or
// license. Browsers only allow audio after a user gesture, so the context is
// created lazily on the first sound (which always follows a click or tap).

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}
export function soundEnabled() {
  return enabled;
}

function audio(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from any pointer/key handler so later sounds are allowed to play. */
export function unlockAudio() {
  audio();
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise && noise.sampleRate === c.sampleRate) return noise;
  const len = Math.floor(c.sampleRate * 0.25);
  noise = c.createBuffer(1, len, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

/** A short percussive knock: filtered noise plus a low body tone. */
export function knock(o: { freq?: number; q?: number; gain?: number; decay?: number; body?: number; delay?: number } = {}) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + (o.delay ?? 0);
  const decay = o.decay ?? 0.06;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const bp = c.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = o.freq ?? 1100;
  bp.Q.value = o.q ?? 4;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain ?? 0.7, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t);
  src.stop(t + decay + 0.02);
  if (o.body) {
    const osc = c.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(o.body, t);
    osc.frequency.exponentialRampToValueAtTime(o.body * 0.6, t + decay * 1.5);
    const og = c.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime((o.gain ?? 0.7) * 0.5, t + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, t + decay * 1.6);
    osc.connect(og).connect(c.destination);
    osc.start(t);
    osc.stop(t + decay * 1.6 + 0.02);
  }
}

/** A clean tone with a soft attack, for chimes and alerts. */
export function tone(o: { freq: number; type?: OscillatorType; gain?: number; attack?: number; decay?: number; delay?: number }) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + (o.delay ?? 0);
  const osc = c.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.value = o.freq;
  const g = c.createGain();
  const attack = o.attack ?? 0.008;
  const decay = o.decay ?? 0.35;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain ?? 0.18, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + attack + decay + 0.02);
}

/** A rising or falling run of tones. */
export function chord(freqs: number[], o: { gap?: number; type?: OscillatorType; gain?: number; decay?: number } = {}) {
  freqs.forEach((f, i) => tone({ freq: f, type: o.type ?? "triangle", gain: o.gain ?? 0.14, decay: o.decay ?? 0.5, delay: i * (o.gap ?? 0.09) }));
}

/** The shared audio context (null while sound is off or unavailable). */
export function audioContext(): AudioContext | null {
  return audio();
}
