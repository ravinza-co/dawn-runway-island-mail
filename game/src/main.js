// Dawn Runway — Island Mail Pilot: main loop and input.
// Keyboard: W/S or ↑/↓ pitch, A/D or ←/→ bank, Shift/Ctrl throttle,
// G gear, F flaps, Space brake, R restart. Mouse: move to steer.
// Best score persists in localStorage. Fully offline, no assets.
import {
  createFlight, stepFlight, toggleGear, cycleFlaps,
} from './flight-model.js';
import { paintWorld } from './island-paint.js';
import { paintHud, paintLandingCard, paintTitle } from './cockpit-hud.js';
import { stageShot } from './shots.js';
import { startSound, updateSound, sound } from './sound.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const staged = params.has('shot') ? stageShot(params.get('shot')) : null;

let state = staged ? staged.state : createFlight((Date.now() % 2147483647) || 7);
const frozen = staged ? staged.frozen : null;

let bestScore = 0;
if (!staged) {
  try {
    bestScore = Number(localStorage.getItem('dawn-runway-best') || 0) || 0;
  } catch { /* private mode: play without saving */ }
}

const keys = new Set();
let mouseSteer = null;   // {pitch, bank} while the pointer steers
let stallBeepAt = 0;

function readInput(dt) {
  let pitch = 0;
  let bank = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) pitch += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) pitch -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) bank -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) bank += 1;
  if (pitch === 0 && bank === 0 && mouseSteer) {
    pitch = mouseSteer.pitch;
    bank = mouseSteer.bank;
  }
  let throttleDelta = 0;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 0.85;
  if (keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 0.85;
  void dt;
  return {
    pitch, bank, throttleDelta,
    brake: keys.has('Space'),
  };
}

function saveBest() {
  if (staged || state.score <= bestScore) return;
  bestScore = state.score;
  try {
    localStorage.setItem('dawn-runway-best', String(bestScore));
  } catch { /* ignore */ }
}

function handleEvents(events) {
  for (const event of events) {
    if (event.type === 'ring') sound.ring();
    if (event.type === 'landed') { sound.landed(); saveBest(); }
    if (event.type === 'crashed') sound.crashed();
  }
}

function draw(t) {
  paintWorld(ctx, state, t);
  paintHud(ctx, state, bestScore);
  paintTitle(ctx, state);
  paintLandingCard(ctx, state);
}

if (frozen) {
  // Staged screenshot: one deterministic frame, no input, no sound.
  draw(42);
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const events = stepFlight(state, readInput(dt), dt);
    handleEvents(events);
    if (state.stall && now - stallBeepAt > 700) {
      sound.stall();
      stallBeepAt = now;
    }
    updateSound(state);
    draw(now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', (event) => {
  if (frozen) return;
  startSound();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']
    .includes(event.code)) event.preventDefault();
  if (event.repeat) return;
  keys.add(event.code);
  if (event.code === 'KeyG' && toggleGear(state)) sound.gear();
  if (event.code === 'KeyF') cycleFlaps(state);
  if (event.code === 'KeyR') {
    state = createFlight((Date.now() % 2147483647) || 7);
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));

canvas.addEventListener('pointermove', (event) => {
  if (frozen) return;
  const rect = canvas.getBoundingClientRect();
  const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  mouseSteer = {
    bank: Math.max(-1, Math.min(1, nx * 1.5)),
    pitch: Math.max(-1, Math.min(1, -ny * 1.3)),
  };
});
canvas.addEventListener('pointerdown', () => {
  if (!frozen) startSound();
});
canvas.addEventListener('pointerleave', () => { mouseSteer = null; });
