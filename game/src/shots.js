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
    const p = race.player;
    placeOnGrid(p, 0, 0.645 * L);
    p.speed = 390;
    setLap(p, 2, 1.645 * L, nowMs - 42000, 71200);
    // Drive the hairpin for ~1.4 s so the drift lays real tyre marks + smoke.
    let t = nowMs - 1400;
    for (let i = 0; i < 42; i++) {
      const ev = stepCar(p, { throttle: 0.55, brake: 0, steer: 1 }, 1 / 30, t);
      if (ev.drifted) {
        race.marks.push({ x: p.x - Math.cos(p.angle) * 14, y: p.y - Math.sin(p.angle) * 14, angle: p.angle, life: 1 });
      }
      t += 1000 / 30;
    }
    p.speed = 380;
    placeRival(cars[1], 0.645 * L + 60, 18, 360);
    placeRival(cars[2], 0.645 * L - 40, -20, 400);
    placeRival(cars[3], 0.645 * L - 160, 24, 350);
    cars[1].lap = 2; cars[2].lap = 2; cars[3].lap = 2;
    cars[1].totalS = 1.645 * L + 60; cars[2].totalS = 1.645 * L - 40; cars[3].totalS = 1.645 * L - 160;
    return;
  }
  if (name === 'straight') {
    race.phase = 'racing';
    race.raceStartMs = nowMs - 86000;
    const p = race.player;
    placeRival(p, 0.10 * L, 0, 640);
    setLap(p, 2, 1.10 * L, nowMs - 38000, 68900);
    placeRival(cars[1], 0.10 * L + 120, -22, 620);
    placeRival(cars[2], 0.10 * L - 90, 20, 650);
    placeRival(cars[3], 0.10 * L - 260, -18, 610);
    cars[1].lap = 2; cars[2].lap = 2; cars[3].lap = 2;
    cars[1].totalS = 1.10 * L + 120; cars[2].totalS = 1.10 * L - 90; cars[3].totalS = 1.10 * L - 260;
    return;
  }
  if (name === 'finish') {
    race.phase = 'racing';
    race.raceStartMs = nowMs - 214000;
    const p = race.player;
    placeRival(p, 0.02 * L, 0, 120);
    p.finished = true;
    p.finishMs = nowMs - 2000;
    p.bestLapMs = 68400;
    p.lap = TOTAL_LAPS + 1;
    placeRival(cars[1], 0.995 * L, -20, 100);
    cars[1].finished = true;
    cars[1].finishMs = nowMs + 3800;
    cars[1].bestLapMs = 69100;
    placeRival(cars[2], 0.97 * L, 22, 90);
    cars[2].finished = true;
    cars[2].finishMs = nowMs + 9100;
    cars[2].bestLapMs = 70300;
    placeRival(cars[3], 0.94 * L, -24, 80);
    cars[3].finished = true;
    cars[3].finishMs = nowMs + 14200;
    cars[3].bestLapMs = 71800;
    finishRace(race, nowMs);
    return;
  }
  // Unknown shot: the start grid.
  startCountdown(race, nowMs - 500);
}

export const SHOT_NAMES = ['start', 'drift', 'straight', 'finish'];
