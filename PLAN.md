# Ember Coast GP — build plan (racing-game bounty, closes Dec 4 03:00 WIB, next cutoff Dec 3 15:00 WIB)

## Game
Top-down 2D canvas racer, original everything. Circuit "Ember Coast Circuit": closed
Catmull-Rom loop, sectors with names the HUD shows — Ember Straight, Thorn Hairpin,
S-Curves, Gull Tunnel, Salt Bridge. 3 laps, 4 cars (player + 3 AI rivals with
rubber-banding so the field stays close). Lap counter, speed readout (km/h), minimap,
boost pads, drift with tyre marks + smoke, off-track slowdown, start lights, finish
line + results screen with lap times and best lap.

## Cars (genuinely different handling)
- Kestrel (teal wedge): grip — best cornering, medium top speed/accel.
- Comet (crimson dart): top speed — highest vmax, weakest grip, slow accel.
- Badger (amber blocky): acceleration — fastest off the line, lowest vmax.
AI rivals: Vex, Mira, Odo — different skill/aggression + rubber-band target gaps.

## Files (one job each)
- game/index.html — canvas + status line, loads src/main.js as module.
- game/src/main.js — game loop, state machine (title/select/countdown/race/results), shot mode.
- game/src/track.js — circuit spline, sampling, sector lookup, kerbs/boost pads, minimap.
- game/src/cars.js — car specs + physics step (2D x/y/angle/velocity, off-track, drift).
- game/src/race.js — laps, positions, AI rubber-banding, boost, lap times, results.
- game/src/render.js — canvas drawing: track, cars, particles, HUD, menus.
- game/src/input.js — keyboard (arrows/WASD) + mouse for menus.
- game/src/audio.js — WebAudio synth engine hum + skid (no assets, mute-safe).
- game/src/shots.js — deterministic screenshot states (?shot=start|race|straight|finish).
- main.ts — hand-in (own write, kit shape): copy game/ + screenshots/, buildDossier.
- serve.ts — static server for local play (kit shape, own write).

## Screenshots (1280x720 JPEG, ≤256 KiB each, headless Chrome, fixed seed)
1. 1-start.jpg — cover: start grid, lights red, track + HUD visible.
2. 2-drift.jpg — hairpin drift, tyre marks + smoke, lap 2, speed readout.
3. 3-boost.jpg — long straight on boost pads, minimap + positions.
4. 4-finish.jpg — results screen after finish, lap times + best lap.

## Verify before handover
- Game plays in headless Chrome (no console errors), all 4 shots read by me.
- main.ts runs twice → byte-identical out/ (diff -r).
- Gate limits: no network refs, no eval/new Function, no service worker/cookie.
- Repo: main.ts ≥2 write messages, .makefun/owner.json in first commit, README from
  kit template with 3 live badges, gh repo create + push, remote HEAD == commit.
- Do NOT bundle/check/submit (parent does). Handover: commit sha + per-shot description.
