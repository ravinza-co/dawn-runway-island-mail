// Dawn Runway flight-model tests: node --test test/flight.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createFlight, stepFlight, wrapHeading, windAt, terrainHeightFt,
  isOnRunway, stallSpeedKt, gradeLanding, toggleGear, cycleFlaps,
  ROTATE_KT, RING_POINTS,
} from '../game/src/flight-model.js';
import { RINGS, RUNWAY, nextRing, bearingTo } from '../game/src/rings-course.js';

const idle = { pitch: 0, bank: 0, throttleDelta: 0, brake: false };

function airborne(overrides = {}) {
  const state = createFlight(42);
  Object.assign(state, {
    phase: 'flying', tookOff: true, x: 0, y: 0, altFt: 1200,
    headingDeg: 90, speedKt: 95, throttle: 0.7, gearDown: false, flaps: 0,
  }, overrides);
  return state;
}

test('takeoff: full throttle roll reaches rotate speed and lifts off', () => {
  const state = createFlight(7);
  let tookOff = false;
  for (let i = 0; i < 60 * 30 && !tookOff; i += 1) {
    const pitch = state.speedKt >= ROTATE_KT ? 1 : 0;
    const events = stepFlight(state,
      { pitch, bank: 0, throttleDelta: 2, brake: false }, 1 / 60);
    if (events.some((e) => e.type === 'takeoff')) tookOff = true;
  }
  assert.equal(tookOff, true);
  assert.equal(state.phase, 'flying');
  assert.ok(state.speedKt >= ROTATE_KT);
});

test('no rotation below rotate speed even pulling hard', () => {
  const state = createFlight(7);
  state.speedKt = ROTATE_KT - 12;
  stepFlight(state, { pitch: 1, bank: 0, throttleDelta: 0, brake: false }, 1 / 60);
  assert.equal(state.phase, 'ground');
});

test('ring pass detection scores points and advances the course', () => {
  const ring = RINGS[0];
  const state = airborne({ x: ring.x - 60, y: ring.y, altFt: ring.altFt });
  const events = stepFlight(state, idle, 1 / 60);
  assert.equal(state.ringsPassed[0], true);
  assert.equal(state.score, RING_POINTS);
  assert.ok(events.some((e) => e.type === 'ring' && e.n === 1));
  assert.equal(nextRing(state).n, 2);
});

test('flying far above a ring does not count it', () => {
  const ring = RINGS[0];
  const state = airborne({ x: ring.x, y: ring.y, altFt: ring.altFt + 700 });
  stepFlight(state, idle, 1 / 60);
  assert.equal(state.ringsPassed[0], false);
  assert.equal(state.score, 0);
});

test('stall: slow flight stalls, sinks and drops the nose', () => {
  const state = airborne({ speedKt: 40, pitchDeg: 12, throttle: 0.2 });
  for (let i = 0; i < 90; i += 1) {
    stepFlight(state, { pitch: 1, bank: 0, throttleDelta: 0, brake: false }, 1 / 60);
  }
  assert.equal(state.stall, true);
  assert.ok(state.vsFpm < -300, `vs ${state.vsFpm}`);
  assert.ok(state.speedKt < stallSpeedKt(state) + 6);
});

test('flaps lower the stall speed', () => {
  const clean = airborne({ flaps: 0 });
  const flapped = airborne({ flaps: 2 });
  assert.ok(stallSpeedKt(flapped) < stallSpeedKt(clean));
  assert.equal(stallSpeedKt(clean) - stallSpeedKt(flapped), 8);
});

test('landing grade bands: greaser A, firm B/C, sloppy D', () => {
  const greaser = gradeLanding(
    { sinkFpm: -150, speedKt: 62, centrelineM: 2, headingDeg: 91 });
  assert.equal(greaser.grade, 'A');
  const firm = gradeLanding(
    { sinkFpm: -420, speedKt: 74, centrelineM: 9, headingDeg: 97 });
  assert.ok(['B', 'C'].includes(firm.grade), firm.grade);
  const sloppy = gradeLanding(
    { sinkFpm: -640, speedKt: 98, centrelineM: 21, headingDeg: 112 });
  assert.equal(sloppy.grade, 'D');
  assert.ok(greaser.bonus > firm.bonus && firm.bonus > sloppy.bonus);
});

test('gentle runway touchdown lands and banks the bonus', () => {
  const state = airborne({
    x: -100, y: RUNWAY.centreY + 3, altFt: RUNWAY.elevationFt + 4,
    speedKt: 66, gearDown: true, flaps: 2, throttle: 0.25, pitchDeg: -2,
  });
  state.vsFpm = -320;
  let landed = false;
  for (let i = 0; i < 240 && state.phase === 'flying'; i += 1) {
    const events = stepFlight(state,
      { pitch: -0.25, bank: 0, throttleDelta: -0.4, brake: false }, 1 / 60);
    if (events.some((e) => e.type === 'landed')) landed = true;
  }
  assert.equal(landed, true);
  assert.equal(state.phase, 'landed');
  assert.ok(state.score > 0);
  assert.ok(['A', 'B', 'C'].includes(state.touchdown.grade));
});

test('crash detection: gear-up runway arrival and sea ditching', () => {
  const belly = airborne({
    x: 0, y: RUNWAY.centreY, altFt: RUNWAY.elevationFt + 3,
    speedKt: 70, gearDown: false, pitchDeg: -3,
  });
  belly.vsFpm = -420;
  for (let i = 0; i < 240 && belly.phase === 'flying'; i += 1) {
    stepFlight(belly, { pitch: -0.3, bank: 0, throttleDelta: 0, brake: false }, 1 / 60);
  }
  assert.equal(belly.phase, 'crashed');

  const sea = airborne({ x: 4200, y: 0, altFt: 60, speedKt: 80, pitchDeg: -6 });
  sea.vsFpm = -800;
  for (let i = 0; i < 600 && sea.phase === 'flying'; i += 1) {
    stepFlight(sea, { pitch: -0.5, bank: 0, throttleDelta: 0, brake: false }, 1 / 60);
  }
  assert.equal(sea.phase, 'crashed');
  assert.match(sea.message, /sea/);
});

test('fuel burns faster at full throttle and empty tank kills power', () => {
  const cruise = airborne({ throttle: 0.5, fuelPct: 50 });
  const full = airborne({ throttle: 1, fuelPct: 50 });
  for (let i = 0; i < 600; i += 1) {
    stepFlight(cruise, idle, 1 / 60);
    stepFlight(full, idle, 1 / 60);
  }
  assert.ok(full.fuelPct < cruise.fuelPct);
  const dry = airborne({ throttle: 0.9, fuelPct: 0.001 });
  for (let i = 0; i < 120; i += 1) stepFlight(dry, idle, 1 / 60);
  assert.equal(dry.fuelPct, 0);
  assert.equal(dry.throttle, 0);
});

test('heading wraps through north and bearing points at the ring', () => {
  assert.equal(wrapHeading(370), 10);
  assert.equal(wrapHeading(-15), 345);
  const state = airborne({ headingDeg: 355, bankDeg: 40 });
  for (let i = 0; i < 180; i += 1) {
    stepFlight(state, { pitch: 0, bank: 1, throttleDelta: 0, brake: false }, 1 / 60);
  }
  assert.ok(state.headingDeg >= 0 && state.headingDeg < 360);
  assert.ok(state.headingDeg > 355 || state.headingDeg < 90);
  const east = bearingTo({ x: 0, y: 0 }, { x: 1000, y: 0 });
  assert.ok(Math.abs(east - 90) < 0.001);
});

test('seeded wind is deterministic and gusts over time', () => {
  const a = windAt(20261219, 37.5);
  const b = windAt(20261219, 37.5);
  assert.deepEqual(a, b);
  const speeds = new Set();
  for (let t = 0; t < 60; t += 3) speeds.add(Math.round(windAt(20261219, t).kt * 10));
  assert.ok(speeds.size > 4, 'wind should gust');
  assert.ok(windAt(1, 0).fromDeg >= 0 && windAt(1, 0).fromDeg < 360);
});

test('terrain: sea is zero, hills rise, runway strip is flat', () => {
  assert.equal(terrainHeightFt(4200, 0), 0);
  assert.ok(terrainHeightFt(0, 900) > 250);
  assert.ok(Math.abs(terrainHeightFt(0, RUNWAY.centreY) - RUNWAY.elevationFt) < 2);
  assert.equal(isOnRunway(0, RUNWAY.centreY), true);
  assert.equal(isOnRunway(0, RUNWAY.centreY + 80), false);
});

test('gear and flaps controls respect phase and cycle', () => {
  const ground = createFlight(3);
  assert.equal(toggleGear(ground), false);
  assert.equal(ground.gearDown, true);
  const flying = airborne();
  assert.equal(toggleGear(flying), true);
  assert.equal(flying.gearDown, true);
  assert.equal(cycleFlaps(flying), 1);
  assert.equal(cycleFlaps(flying), 2);
  assert.equal(cycleFlaps(flying), 0);
});

test('bank turns the aircraft and throttle climbs or descends', () => {
  const turning = airborne({ headingDeg: 90 });
  for (let i = 0; i < 300; i += 1) {
    stepFlight(turning, { pitch: 0, bank: -1, throttleDelta: 0, brake: false }, 1 / 60);
  }
  const turnedLeft = ((90 - turning.headingDeg) % 360 + 360) % 360;
  assert.ok(turnedLeft > 60 && turnedLeft < 180,
    `heading ${turning.headingDeg}, turned left ${turnedLeft}`);
  const climbing = airborne({ altFt: 900 });
  for (let i = 0; i < 600; i += 1) {
    stepFlight(climbing, { pitch: 0.8, bank: 0, throttleDelta: 1, brake: false }, 1 / 60);
  }
  assert.ok(climbing.altFt > 1050, `alt ${climbing.altFt}`);
});
