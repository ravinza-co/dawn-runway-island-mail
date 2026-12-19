// Dawn Runway — pure flight model (no DOM, fully unit-tested).
// A small mail plane at dawn: throttle, pitch and bank drive speed,
// climb and turn; stall, wind gusts, fuel burn, gear and flaps all
// bite. Thread 8 rings, then land on runway 09 for a graded score.
import { RINGS, RUNWAY, ringsDone } from './rings-course.js';

export const ROTATE_KT = 55;      // pull back at or above this speed
export const RING_POINTS = 250;
const KT_TO_MS = 0.514444;

export function wrapHeading(deg) {
  return ((deg % 360) + 360) % 360;
}

// Deterministic seeded wind: same seed + time always gives the same
// gust, so replays and tests agree. Wind blows FROM windFromDeg.
export function windAt(seed, t) {
  const phase = (seed % 997) * 0.37;
  const gust = Math.sin(t * 0.55 + phase) + 0.6 * Math.sin(t * 1.7 + phase * 2.1);
  return {
    fromDeg: wrapHeading(238 + 22 * Math.sin(t * 0.11 + phase)),
    kt: Math.max(0, 7 + 4.5 * gust),
  };
}

// Island terrain height in feet. Sea is 0; the island dome rises to
// the north hills; the runway strip is graded flat at 35 ft.
export function terrainHeightFt(x, y) {
  const d = (x / 2650) ** 2 + (y / 1780) ** 2;
  let h = d >= 1 ? 0 : 500 * (1 - d) ** 1.8 + 18;
  // The airfield plain: a wide graded corridor around the runway and
  // its approach path, so no cliff rises beside the strip.
  const nearRunway = Math.abs(y - RUNWAY.centreY) < 540 && Math.abs(x) < 1750;
  if (nearRunway) {
    const blend = Math.min(1, Math.max(0,
      (540 - Math.abs(y - RUNWAY.centreY)) / 360));
    h = h * (1 - blend) + RUNWAY.elevationFt * blend;
  }
  return h;
}

export function isOnRunway(x, y) {
  return Math.abs(x) <= RUNWAY.halfLength
    && Math.abs(y - RUNWAY.centreY) <= RUNWAY.halfWidth;
}

export function stallSpeedKt(state) {
  return 52 - state.flaps * 4;    // flaps buy a slower stall
}

// Landing grade from touchdown quality: sink rate, speed, centreline
// offset and heading alignment each cost points from a perfect 100.
export function gradeLanding({ sinkFpm, speedKt, centrelineM, headingDeg }) {
  const alignErr = Math.min(
    Math.abs(wrapHeading(headingDeg) - 90),
    Math.abs(wrapHeading(headingDeg) - 270));
  let points = 100;
  points -= Math.max(0, (Math.abs(sinkFpm) - 180) / 14);
  points -= Math.max(0, (speedKt - 62) * 0.8);
  points -= Math.abs(centrelineM) * 1.0;
  points -= alignErr * 1.0;
  points = Math.max(0, Math.round(points));
  const grade = points >= 85 ? 'A' : points >= 65 ? 'B' : points >= 40 ? 'C' : 'D';
  return { points, grade, bonus: points * 10 };
}

export function createFlight(seed = 20261219) {
  return {
    seed,
    phase: 'ground',              // ground | flying | landed | crashed
    x: -520, y: RUNWAY.centreY,   // lined up on runway 09
    altFt: RUNWAY.elevationFt,
    headingDeg: RUNWAY.headingDeg,
    speedKt: 0,
    pitchDeg: 0,
    bankDeg: 0,
    vsFpm: 0,
    throttle: 0,
    fuelPct: 100,
    gearDown: true,
    flaps: 1,                     // 0 up, 1 takeoff, 2 landing
    score: 0,
    ringsPassed: RINGS.map(() => false),
    timerS: 0,
    timeS: 0,
    stall: false,
    wind: windAt(seed, 0),
    message: 'Throttle up (Shift) — rotate at 55 kt',
    lastRingAt: -99,
    touchdown: null,
    tookOff: false,
  };
}

function checkRings(state, events) {
  for (const ring of RINGS) {
    if (state.ringsPassed[ring.n - 1]) continue;
    const flat = Math.hypot(state.x - ring.x, state.y - ring.y);
    const high = Math.abs(state.altFt - ring.altFt);
    if (flat <= ring.radiusM && high <= 150) {
      state.ringsPassed[ring.n - 1] = true;
      state.score += RING_POINTS;
      state.lastRingAt = state.timeS;
      const done = ringsDone(state);
      state.message = done >= 8
        ? 'All 8 rings threaded — land on runway 09!'
        : `Ring ${ring.n} threaded! +${RING_POINTS} — ${done}/8`;
      events.push({ type: 'ring', n: ring.n, done });
    }
  }
}

function touchDown(state, events) {
  const groundFt = terrainHeightFt(state.x, state.y);
  const sinkFpm = state.vsFpm;
  const centrelineM = state.y - RUNWAY.centreY;
  const aligned = Math.min(
    Math.abs(wrapHeading(state.headingDeg) - 90),
    Math.abs(wrapHeading(state.headingDeg) - 270)) <= 25;
  const gentle = sinkFpm > -650 && Math.abs(state.bankDeg) <= 20;
  if (isOnRunway(state.x, state.y) && state.gearDown && aligned
      && gentle && state.speedKt <= 105) {
    const graded = gradeLanding({
      sinkFpm, speedKt: state.speedKt, centrelineM,
      headingDeg: state.headingDeg,
    });
    state.phase = 'landed';
    state.altFt = RUNWAY.elevationFt;
    state.vsFpm = 0;
    state.pitchDeg = 0;
    state.touchdown = { sinkFpm, speedKt: state.speedKt, centrelineM, ...graded };
    state.score += graded.bonus;
    state.message = `Touchdown! Landing grade ${graded.grade} (+${graded.bonus})`;
    events.push({ type: 'landed', ...graded });
    return;
  }
  state.phase = 'crashed';
  state.altFt = groundFt;
  state.message = groundFt <= 2
    ? 'Ditched in the sea! Press R to fly again'
    : !state.gearDown
      ? 'Belly landing — gear was UP! Press R to fly again'
      : 'Hard impact! Press R to fly again';
  events.push({ type: 'crashed', sinkFpm });
}

// Advance the flight. input: {pitch -1..1 (up positive), bank -1..1
// (right positive), throttleDelta per second, brake boolean}.
// Returns the events that happened this step (ring/landed/crashed).
export function stepFlight(state, input, dt) {
  const events = [];
  if (state.phase === 'crashed') return events;
  state.timeS += dt;
  state.wind = windAt(state.seed, state.timeS);
  if (state.throttle > 0.02 || state.phase === 'flying') state.timerS += dt;

  state.throttle = Math.min(1, Math.max(0,
    state.throttle + (input.throttleDelta || 0) * dt));
  if (state.fuelPct <= 0) state.throttle = 0;
  state.fuelPct = Math.max(0,
    state.fuelPct - dt * (0.10 + state.throttle * 0.38));

  const pitchTarget = (input.pitch || 0) * 14;
  const bankTarget = (input.bank || 0) * 46;
  const ease = Math.min(1, dt * 2.6);
  state.pitchDeg += (pitchTarget - state.pitchDeg) * ease;
  state.bankDeg += (bankTarget - state.bankDeg) * Math.min(1, dt * 2.2);

  if (state.phase === 'ground' || state.phase === 'landed') {
    const brake = input.brake ? 26 : 0;
    state.speedKt = Math.max(0, state.speedKt
      + (state.throttle * 17 - state.speedKt * 0.045 - brake) * dt);
    if (state.speedKt > 4 && state.speedKt < 30) {
      state.headingDeg = wrapHeading(
        state.headingDeg + (input.bank || 0) * 14 * dt);
    }
    state.altFt = terrainHeightFt(state.x, state.y);
    state.vsFpm = 0;
    if (state.phase === 'ground' && state.speedKt >= ROTATE_KT
        && (input.pitch || 0) > 0.3) {
      state.phase = 'flying';
      state.tookOff = true;
      state.vsFpm = 650;
      state.message = 'Airborne! Thread ring 1 over the east shore';
      events.push({ type: 'takeoff' });
    }
  } else if (state.phase === 'flying') {
    const drag = (state.gearDown ? 1.3 : 0) + state.flaps * 0.9;
    state.speedKt = Math.min(168, Math.max(0, state.speedKt
      + (state.throttle * 15 - 6.5 - state.pitchDeg * 0.62 - drag
        - (state.speedKt - 92) * 0.035) * dt));
    state.stall = state.speedKt < stallSpeedKt(state);
    let vsTarget = state.pitchDeg * state.speedKt * 1.15;
    if (state.stall) {
      vsTarget -= 1150;
      state.pitchDeg -= 9 * dt;   // nose drops in the stall
      state.message = 'STALL! Nose down, throttle up';
    }
    state.vsFpm += (vsTarget - state.vsFpm) * Math.min(1, dt * 1.8);
    state.altFt += state.vsFpm / 60 * dt;
    const turnRate = state.bankDeg * 0.52 * (92 / Math.max(52, state.speedKt));
    state.headingDeg = wrapHeading(state.headingDeg + turnRate * dt);
    checkRings(state, events);
    if (state.altFt <= terrainHeightFt(state.x, state.y) + 2
        && state.vsFpm < 0) {
      touchDown(state, events);
    }
  }

  // Move over the ground: airspeed along heading plus the wind push.
  const headRad = state.headingDeg * Math.PI / 180;
  const windRad = (state.wind.fromDeg + 180) * Math.PI / 180;
  const airMs = state.speedKt * KT_TO_MS;
  const windMs = state.phase === 'flying' ? state.wind.kt * KT_TO_MS : 0;
  state.x += (Math.sin(headRad) * airMs + Math.sin(windRad) * windMs) * dt;
  state.y += (Math.cos(headRad) * airMs + Math.cos(windRad) * windMs) * dt;
  return events;
}

export function toggleGear(state) {
  if (state.phase === 'ground' || state.phase === 'landed') return false;
  state.gearDown = !state.gearDown;
  state.message = state.gearDown ? 'Gear DOWN — three greens' : 'Gear UP';
  return true;
}

export function cycleFlaps(state) {
  state.flaps = (state.flaps + 1) % 3;
  state.message = ['Flaps UP', 'Flaps TAKEOFF', 'Flaps LANDING'][state.flaps];
  return state.flaps;
}
