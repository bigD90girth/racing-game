// Ember Coast GP — entry point. The game loop, the state machine and the shot mode
// for screenshots. Keyboard: Arrows/WASD drive, Enter starts, R races again.
// Mouse: pick a car on the title screen.

import { makeRace, startCountdown, stepRace } from './race.js';
import { render } from './render.js';
import { makeInput, takeClick } from './input.js';
import { makeAudio } from './audio.js';
import { applyShot } from './shots.js';
import { CAR_SPECS } from './cars.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const input = makeInput();
const audio = makeAudio();
const race = makeRace('kestrel');

let lastMs = performance.now();
let shotApplied = false;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function carCardAt(x, y) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const cw = 250;
  const ch = 150;
  const gap = 24;
  const total = cw * 3 + gap * 2;
  const x0 = (w - total) / 2;
  const y0 = 210;
  for (let i = 0; i < 3; i++) {
    const cx = x0 + i * (cw + gap);
    if (x >= cx && x <= cx + cw && y >= y0 && y <= y0 + ch) return CAR_SPECS[i];
  }
  return null;
}

function frame(nowMs) {
  const dt = Math.min((nowMs - lastMs) / 1000, 1 / 30);
  lastMs = nowMs;

  if (shot && !shotApplied) {
    shotApplied = true;
    applyShot(race, shot, nowMs);
    window.__shotReady = true;
  }

  if (!shot) {
    // Title screen: pick a car with the mouse, Enter to race.
    if (race.phase === 'title' || race.phase === 'select') {
      const click = takeClick(input, canvas);
      if (click) {
        audio.unlock();
        const spec = carCardAt(click.x, click.y);
        if (spec) {
          race.selectedSpec = spec;
          race.player.spec = spec;
          race.phase = 'select';
        }
      }
      if (input.enterPressed) {
        input.enterPressed = false;
        audio.unlock();
        race.player.spec = race.selectedSpec;
        startCountdown(race, nowMs);
        announce('Race started. Three laps around Ember Coast Circuit.');
      }
    }
    if (race.phase === 'racing') {
      stepRace(race, input, dt, nowMs);
      audio.update(race.player.speed, race.player.drifting, true);
      if (race.player.finished && race.phase === 'finished') {
        audio.chime();
        announce(`Finished ${race.player.position === 1 ? 'first' : `in position ${race.player.position}`}. Press R to race again.`);
      }
    }
    if (race.phase === 'finished' && input.restartPressed) {
      input.restartPressed = false;
      race.player.spec = race.selectedSpec;
      startCountdown(race, nowMs);
    }
    if (input.enterPressed && race.phase === 'finished') {
      input.enterPressed = false;
      race.player.spec = race.selectedSpec;
      startCountdown(race, nowMs);
    }
  } else {
    // Shot mode: the state is fixed; just keep the frame alive for the capture.
    if (race.phase === 'racing') stepRace(race, { throttle: 0, brake: 0, steer: 0 }, 0, nowMs);
  }

  render(ctx, race, window.innerWidth, window.innerHeight, nowMs);
  requestAnimationFrame(frame);
}

announce('Ember Coast GP. Choose a car and press Enter to race.');
requestAnimationFrame(frame);
