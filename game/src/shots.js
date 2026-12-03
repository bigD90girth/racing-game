// Deterministic screenshot states: ?shot=start|drift|straight|finish renders one
// fixed moment of a race, so the screenshots are repeatable and each shows a
// different sector, lap and race situation. Nothing here is random.

import { TRACK, pointAt } from './track.js';
import { placeOnGrid, stepCar } from './cars.js';
import { startCountdown, finishRace, TOTAL_LAPS } from './race.js';

function setLap(car, lap, totalS, lapStartMs, bestLapMs) {
  car.lap = lap;
  car.totalS = totalS;
  car.lapStartMs = lapStartMs;
  car.bestLapMs = bestLapMs;
}

function placeRival(car, s, lateral, speed) {
  const p = pointAt(s);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  car.x = p.x + nx * lateral;
  car.y = p.y + ny * lateral;
  car.angle = p.angle;
  car.speed = speed;
  car.s = p.s;
  car.lateral = lateral;
  car.trackIndex = p.index;
  car.totalS = s;
}

/** Put the race into a fixed state for the named shot. nowMs is the clock at setup. */
export function applyShot(race, name, nowMs) {
  const L = TRACK.length;
  const cars = race.cars;
  if (name === 'start') {
    startCountdown(race, nowMs - 500); // first red light on, grid set
    return;
  }
  if (name === 'drift') {
    race.phase = 'racing';
    race.raceStartMs = nowMs - 98000;
    race.weather = 'DRY';
    race.weatherGrip = 1;
    race.rainAtMs = nowMs + 38000; // RAIN IN 38s on the HUD
    const p = race.player;
    // Powerslide on Ember Straight: kick the tail out, then hold the slide.
    placeOnGrid(p, 0, 0.05 * L);
    p.speed = 350;
    setLap(p, 2, 1.05 * L, nowMs - 9000, 14400);
    let t = nowMs - 1400;
    for (let i = 0; i < 42; i++) {
      const steer = i < 6 ? 1 : -0.3;
      const ev = stepCar(p, { throttle: 0.7, brake: 0, steer }, 1 / 30, t);
      if (ev.drifted) {
        race.marks.push({ x: p.x - Math.cos(p.angle) * 14, y: p.y - Math.sin(p.angle) * 14, angle: p.angle, life: 1 });
      }
      t += 1000 / 30;
    }
    p.speed = 380;
    // Worn tyres, half a nitrous meter, a banked drift score, and a rival 15 m ahead.
    p.tyre = 64;
    p.nitro = 58;
    p.driftScore = 1240;
    p.lapDriftScore = 1240;
    race.scorePopups.push({ x: p.x, y: p.y - 90, text: 'DRIFT +240', bornMs: nowMs });
    // Rivals relative to the player's FINAL position after the drift sim.
    const rl = Math.max(-40, Math.min(40, p.lateral + 10));
    placeRival(cars[1], p.s + 60, rl, 360);
    placeRival(cars[2], p.s - 40, -20, 400);
    placeRival(cars[3], p.s - 160, 24, 350);
    cars[1].lap = 2; cars[2].lap = 2; cars[3].lap = 2;
    cars[1].totalS = p.totalS + 60; cars[2].totalS = p.totalS - 40; cars[3].totalS = p.totalS - 160;
    return;
  }
  if (name === 'straight') {
    race.phase = 'racing';
    race.raceStartMs = nowMs - 86000;
    race.weather = 'DRY';
    race.weatherGrip = 1;
    race.rainAtMs = nowMs + 22000; // RAIN IN 22s on the HUD
    race.shotNitro = true; // hold the nitrous through the shot
    const p = race.player;
    placeRival(p, 0.10 * L, 0, 640);
    setLap(p, 2, 1.10 * L, nowMs - 8000, 14100);
    p.tyre = 88;
    p.nitro = 64;
    p.driftScore = 860;
    placeRival(cars[1], 0.10 * L + 120, -22, 620);
    placeRival(cars[2], 0.10 * L - 90, 20, 650);
    placeRival(cars[3], 0.10 * L - 260, -18, 610);
    cars[1].lap = 2; cars[2].lap = 2; cars[3].lap = 2;
    cars[1].totalS = 1.10 * L + 120; cars[2].totalS = 1.10 * L - 90; cars[3].totalS = 1.10 * L - 260;
    return;
  }
  if (name === 'finish') {
    race.phase = 'racing';
    race.raceStartMs = nowMs - 49800;
    race.weather = 'RAIN';
    race.weatherGrip = 0.85;
    race.rainAtMs = nowMs - 60000;
    const p = race.player;
    placeRival(p, 0.02 * L, 0, 120);
    p.finished = true;
    p.finishMs = nowMs - 2000;
    p.bestLapMs = 14400;
    p.lap = TOTAL_LAPS + 1;
    p.totalS = 3 * L + 0.02 * L;
    p.position = 1;
    p.tyre = 71;
    p.nitro = 34;
    p.driftScore = 1840;
    placeRival(cars[1], 0.995 * L, -20, 100);
    cars[1].finished = true;
    cars[1].finishMs = nowMs + 3800;
    cars[1].bestLapMs = 14800;
    cars[1].totalS = 2.995 * L;
    cars[1].position = 2;
    cars[1].driftScore = 920;
    placeRival(cars[2], 0.97 * L, 22, 90);
    cars[2].finished = true;
    cars[2].finishMs = nowMs + 9100;
    cars[2].bestLapMs = 15200;
    cars[2].totalS = 2.97 * L;
    cars[2].position = 3;
    cars[2].driftScore = 640;
    placeRival(cars[3], 0.94 * L, -24, 80);
    cars[3].finished = true;
    cars[3].finishMs = nowMs + 14200;
    cars[3].bestLapMs = 16100;
    cars[3].totalS = 2.94 * L;
    cars[3].position = 4;
    cars[3].driftScore = 410;
    finishRace(race, nowMs);
    return;
  }
  // Unknown shot: the start grid.
  startCountdown(race, nowMs - 500);
}

export const SHOT_NAMES = ['start', 'drift', 'straight', 'finish'];
