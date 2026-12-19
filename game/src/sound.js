// Dawn Runway — WebAudio sound, no audio files.
// Engine hum tracks throttle, wind noise tracks airspeed, a chime
// marks each ring, a thud and fanfare mark the landing. Audio only
// starts after the player's first key press or click.

let ctx = null;
let engineOsc = null;
let engineGain = null;
let windGain = null;

export function startSound() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  ctx = new AudioCtor();

  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 55;
  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 420;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
  engineOsc.start();

  const noiseLength = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
  const wind = ctx.createBufferSource();
  wind.buffer = buffer;
  wind.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 700;
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  wind.connect(windFilter).connect(windGain).connect(ctx.destination);
  wind.start();
}

export function updateSound(state) {
  if (!ctx) return;
  const now = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(52 + state.throttle * 88, now, 0.08);
  engineGain.gain.setTargetAtTime(
    state.phase === 'crashed' ? 0 : 0.015 + state.throttle * 0.05, now, 0.1);
  windGain.gain.setTargetAtTime(
    Math.min(0.09, Math.max(0, (state.speedKt - 35) * 0.0011)), now, 0.15);
}

function tone(freq, at, dur, gainPeak, type = 'sine') {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(gainPeak, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

export const sound = {
  ring() {
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(880, now, 0.35, 0.12);
    tone(1318, now + 0.09, 0.45, 0.12);
  },
  gear() {
    if (!ctx) return;
    tone(180, ctx.currentTime, 0.18, 0.08, 'square');
  },
  stall() {
    if (!ctx) return;
    tone(1175, ctx.currentTime, 0.16, 0.06, 'square');
  },
  landed() {
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(90, now, 0.3, 0.16, 'sine');
    [523, 659, 784, 1047].forEach((freq, i) => tone(freq, now + 0.18 + i * 0.13, 0.5, 0.1));
  },
  crashed() {
    if (!ctx) return;
    tone(65, ctx.currentTime, 0.7, 0.2, 'sawtooth');
  },
};
