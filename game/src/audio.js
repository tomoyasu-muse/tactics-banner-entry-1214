// Synthesized WebAudio sound: UI blips, weapon swings, fireball, heal
// chimes, fanfares, and a soft wind bed. No audio assets, no network.
let ctx = null;
let muted = false;
let windNodes = null;

export function setMuted(value) {
  muted = value;
  if (windNodes) windNodes.gain.gain.value = muted ? 0 : 0.035;
}
export function isMuted() { return muted; }

function ensureCtx() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  startWind();
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, vol = 0.2, filterFreq = 1200, delay = 0, slideTo = null) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, t0);
  if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(t0);
}

function startWind() {
  if (!ctx || windNodes) return;
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { last = last * 0.98 + (Math.random() * 2 - 1) * 0.02; data[i] = last * 8; }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const gain = ctx.createGain();
  gain.gain.value = muted ? 0 : 0.035;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.015;
  lfo.connect(lfoGain).connect(gain.gain);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start();
  lfo.start();
  windNodes = { gain };
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.1); },
  move() { noise(0.09, 0.05, 500); tone(180, 0.06, 'sine', 0.04); },
  confirm() { tone(523, 0.09, 'triangle', 0.12); tone(784, 0.12, 'triangle', 0.12, null, 0.07); },
  cancel() { tone(330, 0.09, 'triangle', 0.09, 220); },
  sword() { noise(0.16, 0.22, 2600, 0, 700); tone(140, 0.12, 'square', 0.05, 70); },
  bow() { noise(0.12, 0.14, 1800, 0, 500); tone(880, 0.1, 'sine', 0.06, 440); },
  magic() { tone(392, 0.22, 'sine', 0.12, 784); tone(587, 0.2, 'sine', 0.08, 1175, 0.05); },
  fireball() { noise(0.5, 0.3, 900, 0, 160); tone(90, 0.45, 'sine', 0.28, 40, 0.08); },
  heal() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'sine', 0.1, null, i * 0.09)); },
  shield() { tone(262, 0.25, 'triangle', 0.14); tone(392, 0.3, 'triangle', 0.12, null, 0.08); },
  hurt() { tone(160, 0.14, 'square', 0.1, 90); noise(0.1, 0.12, 700); },
  crit() { noise(0.2, 0.3, 3200, 0, 900); tone(1047, 0.18, 'square', 0.08, 1568); },
  miss() { noise(0.14, 0.1, 1400, 0, 2400); },
  death() { tone(330, 0.5, 'sawtooth', 0.08, 65); },
  stun() { tone(1175, 0.3, 'sine', 0.1, 587); },
  dash() { noise(0.18, 0.16, 900, 0, 2600); },
  erupt() { noise(0.7, 0.36, 500, 0, 90); tone(65, 0.6, 'sine', 0.32, 32); },
  turn() { tone(440, 0.1, 'triangle', 0.08); },
  victory() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.32, 'triangle', 0.14, null, i * 0.14)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.42, 'triangle', 0.13, null, i * 0.2)); },
};
