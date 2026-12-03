// Ember Coast GP — entry point. The game loop, the state machine and the shot
// mode for screenshots. Keyboard: Arrows/WASD drive, SPACE nitrous, C camera,
// R respawn. Mouse: pick a car on the title screen.
// The scene is 3D (three.js, render.js); the interface is DOM (ui.js).

import { makeRace, startCountdown, stepRace, respawnPlayer } from './race.js';
import { makeRenderer } from './render.js';
import { makeUI } from './ui.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { applyShot } from './shots.js';
import { CAR_SPECS } from './cars.js';

const canvas = document.getElementById('game');
const uiRoot = document.getElementById('ui');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const input = makeInput();
const audio = makeAudio();
const renderer = makeRenderer(canvas);
const ui = makeUI(uiRoot, renderer);
let race = makeRace('kestrel');

// Shot mode: the race is frozen at one moment of a deterministic bot race.
// The clock is the virtual one, so nothing can move between setup and capture.
let frozenNow = 0;
let shotReady = false;
if (shot) {
  const staged = applyShot(race, shot, 0);
  race = staged.race;
  frozenNow = staged.shotNowMs;
}

let lastMs = performance.now();

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  renderer.resize(w, h);
}
window.addEventListener('resize', resize);
resize();

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

ui.onSelect((specId) => {
  const spec = CAR_SPECS.find((c) => c.id === specId);
  if (!spec) return;
  audio.unlock();
  race.selectedSpec = spec;
  race.player.spec = spec;
  race.phase = 'select';
});

function frame(nowMs) {
  const dt = Math.min((nowMs - lastMs) / 1000, 1 / 30);
  lastMs = nowMs;

  if (!shot) {
    // Title screen: pick a car by clicking its card, Enter to race.
    if (race.phase === 'title' || race.phase === 'select') {
      if (input.enterPressed) {
        input.enterPressed = false;
        audio.unlock();
        race.player.spec = race.selectedSpec;
        startCountdown(race, nowMs);
        announce('Race started. Three laps around Ember Coast Circuit.');
      }
    }
    if (race.phase === 'racing') {
      if (input.respawnPressed) {
        input.respawnPressed = false;
        respawnPlayer(race, nowMs);
        announce('Respawned on the track — 3 second penalty.');
      }
      if (input.camToggle) {
        input.camToggle = false;
        race.camMode = race.camMode === 'chase' ? 'wide' : 'chase';
      }
      stepRace(race, input, dt, nowMs);
      audio.update(race.player.speed, race.player.drifting, true);
      if (race.player.finished && race.phase === 'finished') {
        audio.chime();
        announce(`Finished ${race.player.position === 1 ? 'first' : `in position ${race.player.position}`}. Press R to race again.`);
      }
    }
    if ((race.phase === 'finished' && input.restartPressed) || (race.phase === 'finished' && input.enterPressed)) {
      input.restartPressed = false;
      input.enterPressed = false;
      race.player.spec = race.selectedSpec;
      startCountdown(race, nowMs);
    }
    renderer.render(race, window.innerWidth, window.innerHeight, nowMs);
    ui.update(race, window.innerWidth, window.innerHeight, nowMs);
  } else {
    // Shot mode: the state is frozen; just render it until the capture.
    // snap = true puts the camera straight on its chase position — the
    // frozen clock makes the smooth lerp frame-count dependent.
    renderer.render(race, window.innerWidth, window.innerHeight, frozenNow, true);
    ui.update(race, window.innerWidth, window.innerHeight, frozenNow);
    if (!shotReady) {
      shotReady = true;
      window.__shotReady = true;
    }
  }
  requestAnimationFrame(frame);
}

announce('Ember Coast GP. Choose a car and press Enter to race.');
requestAnimationFrame(frame);
