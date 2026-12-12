// Tiny synthesized sound effects: no audio files, everything is oscillators.

let context = null;
let muted = false;

function ensureContext() {
  if (!context) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    context = new AudioCtor();
  }
  if (context.state === 'suspended') context.resume();
  return context;
}

function tone(freq, seconds, type, volume, slideTo) {
  if (muted) return;
  const ctx = ensureContext();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const now = ctx.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + seconds + 0.02);
}

export const sounds = {
  step() { tone(190 + Math.random() * 40, 0.05, 'triangle', 0.035); },
  bump() { tone(96, 0.09, 'square', 0.05, 64); },
  shard() { tone(880, 0.16, 'sine', 0.12); setTimeout(() => tone(1318, 0.22, 'sine', 0.12), 70); },
  ember() { tone(220, 0.28, 'sawtooth', 0.09, 82); },
  gateWakes() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sine', 0.11), i * 95)); },
  win() { [659, 784, 988, 1318, 1568].forEach((f, i) => setTimeout(() => tone(f, 0.42, 'triangle', 0.13), i * 120)); },
  click() { tone(660, 0.06, 'sine', 0.07); },
};

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }
