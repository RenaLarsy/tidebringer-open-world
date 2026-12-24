// audio.js — WebAudio only, no files: surf noise, gull-ish chirps, quest chimes,
// the storm bell and the Great Tide Bell. Starts on first input (browser rule).

let ctx = null, master = null, surfGain = null;

export function startAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  // looping filtered noise = surf; its gain follows how close the sea is
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 520;
  surfGain = ctx.createGain(); surfGain.gain.value = 0.05;
  src.connect(filt).connect(surfGain).connect(master); src.start();
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.025;
  lfo.connect(lfoGain).connect(surfGain.gain); lfo.start();
}

export function setSurfLevel(v) {
  if (surfGain) surfGain.gain.setTargetAtTime(0.02 + v * 0.09, ctx.currentTime, 0.4);
}

function tone(freq, t0, dur, type = 'sine', vol = 0.16) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
}

export function chime() { if (!ctx) return; const t = ctx.currentTime; tone(880, t, 0.5); tone(1318, t + 0.09, 0.7); }
export function pearlSound() { if (!ctx) return; tone(1568, ctx.currentTime, 0.35, 'sine', 0.1); }
export function questSound() {
  if (!ctx) return; const t = ctx.currentTime;
  [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.11, 0.8, 'triangle', 0.14));
}
export function stormBell() { if (!ctx) return; const t = ctx.currentTime; tone(392, t, 1.6, 'triangle', 0.2); tone(392, t + 0.7, 1.6, 'triangle', 0.16); }
export function greatBell() {
  if (!ctx) return; const t = ctx.currentTime;
  [196, 294, 392, 587].forEach((f, i) => tone(f, t + i * 0.35, 3.2, 'sine', 0.2 - i * 0.03));
}
export function splash() { if (!ctx) return; tone(300 + Math.random() * 160, ctx.currentTime, 0.18, 'sine', 0.05); }
