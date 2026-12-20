# Dawn Runway — Island Mail Pilot

![Competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)
![Rank](https://make.fun/badge/best-flight-game-20261219-1200/ravinza-co/dawn-runway-island-mail/rank.svg)
![Reward](https://make.fun/badge/best-flight-game-20261219-1200/ravinza-co/dawn-runway-island-mail/reward.svg)

Built for the [Best Flight Game bounty on make.fun](https://make.fun/bounty/best-flight-game-20261219-1200).

A complete original flight game in the browser. At dawn you are the island
mail pilot: take off east from runway 09, thread 8 glowing target rings
around the island — east shore, lighthouse, village, north hills, pine
ridge, west coast, south shore, mail drop — then land back on the marked
runway for a graded touchdown before the fuel runs dry. Chase view over
recognisable terrain: sea, sandy shore, patchwork fields, a village with
lit windows, a sweeping lighthouse, hills, and the runway with threshold
markings, edge lights and PAPI glide lights. The aircraft stays big and
centre-frame with banking wings, a spinning prop with spinner cone, lit
nav lights and an altitude-fading contact shadow, above a lit instrument
panel. Touchdown kicks up tyre smoke on the rollout, and the landing
grade card sits clear of the aircraft so the graded arrival stays visible. The dawn world is painted live:
shaded clouds with lit tops, fading stars, a bird skein, sun glitter on
the sea, hedgerow-seamed fields, layered pines, a light pillar and
orbiting markers on the target ring, wingtip vapour trails at speed,
approach-light sequencer, aiming-point bars and rubber touchdown
streaks on the runway. Instruments go beyond the basics: vertical-speed
and stall-margin readouts under altitude and speed, plus a live
attitude ball that rolls and pitches with the aircraft.

## How to play

Open `game/index.html` in any desktop browser — fully offline, no build
step, no assets. Or serve it locally:

```sh
node serve.ts   # then open http://localhost:8095/
```

Throttle up, rotate at 55 kt, raise the gear, and follow the gold ring
label and direction arrow. Each ring threaded scores 250 points. After
ring 8, come back to runway 09 from the west, gear down, landing flaps,
and touch down gently on the centreline: sink rate, touchdown speed,
centreline offset and alignment set your landing grade (A–D) and bonus.
Hard impacts, belly landings and ditching in the sea end the flight.
Best score is kept in `localStorage`.

## Controls

| Input | Action |
|---|---|
| Shift / Ctrl | Throttle up / down |
| W / S or ↑ / ↓ | Pitch up / down |
| A / D or ← / → | Bank left / right (turn) |
| Mouse move | Steer (bank + pitch) |
| G | Landing gear up / down |
| F | Flaps cycle: up → takeoff → landing |
| Space | Wheel brake on the ground |
| R | Restart the flight |

## Systems

- Flight model (`game/src/flight-model.js`, pure and unit-tested):
  throttle/pitch/bank dynamics, rotate speed, stall with nose drop and
  warning, seeded wind gusts shown on the HUD, fuel burn, gear and flap
  drag, flap-lowered stall speed, ring pass detection and scoring,
  landing grading, crash detection (terrain, water, gear-up, hard sink).
- Ring course (`game/src/rings-course.js`): 8 labelled rings, runway and
  landmark data, bearing/distance helpers for the next-ring arrow.
- Island painting (`game/src/island-paint.js`): projected terrain mesh,
  runway markings and lights, houses, trees, lighthouse beam, glowing
  rings, dawn sky and sun, the mail plane with nav lights and shadow.
- Cockpit HUD (`game/src/cockpit-hud.js`): labelled altitude (ft), speed
  (kt), heading compass tape, score, rings x/8 with pips, throttle %,
  fuel bar, gear and flaps lamps, wind and timer, objective banner,
  quest pills, landing grade card.
- Sound (`game/src/sound.js`): WebAudio engine hum tracking throttle,
  wind noise tracking airspeed, ring chime, gear clunk, stall beep,
  landing fanfare — no audio files.
- Staged screenshots (`game/src/shots.js`): `?shot=takeoff|rings|approach|landed`
  renders deterministic mid-flight frames through the real game code.

## Tests

```sh
node --test test/flight.test.mjs
```

## Entry builder

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
```

`main.ts` (Node 22+) copies `game/` and `screenshots/` to the output
directory and writes `dossier.json` via `vendor/makefun-game.ts`,
resolving all paths relative to its own location so it runs from any
working directory.

## License

MIT — see [LICENSE](LICENSE). SPDX-License-Identifier: MIT
