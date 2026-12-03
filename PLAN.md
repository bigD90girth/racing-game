# Ember Coast GP — build plan (racing-game bounty, closes Dec 4 03:00 WIB, round 3 cutoff Dec 3 21:00 WIB)

## Game
3D chase-cam racer (three.js, vendored as game/vendor/three.min.js), original everything.
Circuit "Ember Coast Circuit": closed Catmull-Rom loop, sectors with names the HUD
shows — Ember Straight, S-Curves, Salt Bridge, Thorn Hairpin, Gull Tunnel. 3 laps,
4 cars (player + 3 AI rivals with rubber-banding so the field stays close). Chase
camera close behind the player car; C toggles a wide view. Lap counter, speed
readout (km/h), position + rival gaps, tyre %, nitrous %, drift score, minimap,
boost pads, drift with tyre marks + smoke, off-track slowdown, start lights,
finish line + results screen with lap times and best lap. Night look: headlights,
neon track edges, fog, rain particles in the wet phase.

## Cars (genuinely different handling AND silhouettes)
- Kestrel (teal, sleek open-wheel, long pointed nose, exposed wheels, low wide wing): grip — best cornering, medium top speed/accel.
- Comet (crimson dart, teardrop canopy): top speed — highest vmax, weakest grip, slow accel.
- Badger (amber blocky, tall cabin, chunky wing): acceleration — fastest off the line, lowest vmax.
AI rivals: Vex (bulky purple GT, widest, biggest wing), Mira (compact green bubble cabin), Odo (long-nose grey prototype, dorsal fin) — different skill/aggression + rubber-band target gaps.

## Files (one job each)
- game/index.html — WebGL canvas + DOM overlay root, import map "three" -> ./vendor/three.min.js.
- game/src/main.js — game loop, state machine (title/select/countdown/race/results), shot mode.
- game/src/track.js — circuit spline, sampling, sector lookup, kerbs/boost pads, minimap.
- game/src/cars.js — car specs (+ 3D body descriptors) + physics step.
- game/src/race.js — laps, positions, AI rubber-banding, boost, lap times, results.
- game/src/render.js — three.js scene: ribbon, ground detail, city, tunnel, car meshes, rain, marks, particles, chase camera.
- game/src/carmodels.js — buildCarMesh: each car from three.js primitives in own code.
- game/src/botrace.js — one deterministic scripted race; runBotRace(name) freezes it at a shot moment.
- game/src/ui.js — DOM overlay: HUD panels, minimap, drift popups, title/countdown/results screens.
- game/src/input.js — keyboard (arrows/WASD) + mouse for menus.
- game/src/audio.js — WebAudio synth engine hum + skid (no assets, mute-safe).
- game/src/shots.js — screenshot states (?shot=start|straight|drift|finish), race order.
- game/vendor/three.min.js — vendored three.js r170 module build (*.min.js, out of the transcript count).
- main.ts — hand-in (own write, kit shape): copy game/ + screenshots/, buildDossier.
- serve.ts — static server for local play (kit shape, own write).

## Screenshots (1280x720 JPEG, ≤256 KiB each, headless Chrome, one coherent race)
1. 1-start.jpg — cover: grid countdown, first red light, HUD + threat panel.
2. 2-boost.jpg — fastest straight on lap 2, nitrous burning, drafting Vex.
3. 3-drift.jpg — Thorn Hairpin powerslide, lap 2, drift score rising.
4. 4-finish.jpg — results table in the rain, all four cars finished.
Numbers agree across shots (tyre only falls, drift only rises, rain countdown only shrinks).

## Verify before handover
- Game plays in headless Chrome (no console errors), all 4 shots read by me.
- main.ts runs twice → byte-identical out/ (diff -r).
- Gate limits: no network refs, no eval/new Function, no service worker/cookie.
- Repo: main.ts revised in ≥2 edit messages, README keeps 3 live badges, remote HEAD == commit.
- Do NOT bundle/check/submit (parent does). Handover: commit sha + per-shot description.

## Round 4 — circuit environment (2026-12-04, hand-over ~01:00 WIB)
- New file game/src/environment.js (own code, three.js primitives only):
  grandstand + instanced crowd (600 bodies, 8 shirt colours) + EMBER COAST GP
  fascia on the start straight; pit building with lit windows; start gantry
  (checkered strip + EMBER COAST GP canvas banner); 9 floodlights with glow
  cones + light pools; tyre stacks at hairpin + S-curves runoffs (plus explicit
  stacks at the hairpin entry, s 3280-3520, where the drift shot looks);
  catch fencing along the straight to s 1100; corner flags (incl. checkered
  start-line flag); billboards KESTREL / VEX / MIRA / NITROUS +40.
- Race systems, HUD numbers and the staged race untouched. Verified by
  reading all 4 shots (headless Chrome, 1280x720, __shotReady): shot 1 crowd
  + gantry + pit building read; shot 2 MIRA billboard + floodlight + fencing
  read; shot 3 tyre stacks + floodlight cone/pool read; shot 4 purple
  S-curves flag (the finish frame parks at s ~1659, not at the line — the
  player keeps driving after the flag, so the start-line furniture is out of
  that frame; the results table dominates it). Numbers hold in all 4 shots.
- Known: the big dark slab on the left of shot 2 is a pre-existing city block
  (player at s 894, pit building at s 60-360 is behind the camera), not the
  pit building. The VEX purple slab in shot 3 is the round-3 known issue
  (rival fills the bottom ~20%, panel now explains it).
