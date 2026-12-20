// Staged screenshot states (?shot=takeoff|rings|approach|landed).
// Deterministic scenes built through the real flight model state, so
// every screenshot is the game's own code mid-flight: rotating on the
// runway, banking toward a labelled ring, on final approach, and the
// graded touchdown rollout with all 8 rings threaded.
import { createFlight } from './flight-model.js';
import { RUNWAY } from './rings-course.js';

export const SHOT_NAMES = ['takeoff', 'rings', 'approach', 'landed'];

export function stageShot(name) {
  const state = createFlight(20261219);
  state.timeS = 42;

  if (name === 'takeoff') {
    // Rolling east at rotate speed, runway markings and threshold
    // ahead, dawn sun on the nose, gear down, flaps takeoff.
    Object.assign(state, {
      phase: 'ground', x: -430, y: RUNWAY.centreY,
      altFt: RUNWAY.elevationFt, headingDeg: 90, speedKt: 58,
      pitchDeg: 5, bankDeg: 0, throttle: 0.94, fuelPct: 97,
      gearDown: true, flaps: 1, score: 0, timerS: 16,
      message: '58 kt — ROTATE! Pull back (W / ↑)',
    });
    return { state, frozen: 'takeoff' };
  }

  if (name === 'rings') {
    // Banking toward ring 2, the Lighthouse Turn, with the village
    // and its lit windows below-left and ring 1 already threaded.
    Object.assign(state, {
      phase: 'flying', tookOff: true, x: 1220, y: -190,
      altFt: 790, headingDeg: 60, speedKt: 94,
      pitchDeg: 2, bankDeg: -24, vsFpm: 260, throttle: 0.68,
      fuelPct: 91, gearDown: false, flaps: 0, score: 250, timerS: 52,
      message: 'Ring 1 threaded! +250 — 1/8',
    });
    state.ringsPassed[0] = true;
    return { state, frozen: 'rings' };
  }

  if (name === 'approach') {
    // Final approach to runway 09: marked runway and PAPI lights
    // ahead, gear down, landing flaps, all 8 rings threaded.
    Object.assign(state, {
      phase: 'flying', tookOff: true, x: -1180, y: RUNWAY.centreY - 130,
      altFt: 330, headingDeg: 94, speedKt: 69,
      pitchDeg: -3, bankDeg: -11, vsFpm: -380, throttle: 0.36,
      fuelPct: 71, gearDown: true, flaps: 2, score: 2000, timerS: 238,
      message: 'Final approach — gear DOWN, three greens',
    });
    state.ringsPassed = state.ringsPassed.map(() => true);
    return { state, frozen: 'approach' };
  }

  if (name === 'landed') {
    // Touchdown rollout on the centreline with the grade-A card,
    // rings 8/8 and the final score on the panel.
    Object.assign(state, {
      phase: 'landed', tookOff: true, x: 210, y: RUNWAY.centreY + 4,
      altFt: RUNWAY.elevationFt, headingDeg: 90, speedKt: 34,
      pitchDeg: 0, bankDeg: 0, vsFpm: 0, throttle: 0.06,
      fuelPct: 68, gearDown: true, flaps: 2, score: 2940, timerS: 262,
      message: 'Touchdown! Landing grade A (+940)',
      touchdown: {
        sinkFpm: -210, speedKt: 64, centrelineM: 4,
        points: 94, grade: 'A', bonus: 940,
      },
    });
    state.ringsPassed = state.ringsPassed.map(() => true);
    return { state, frozen: 'landed' };
  }

  return { state, frozen: null };
}
