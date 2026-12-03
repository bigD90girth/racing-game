// Race state: laps, positions, timing, the start lights and the results table.
// The race owns the cars; the renderer only draws what this module reports.

import { TRACK, pointAt } from './track.js';
import { makeCar, placeOnGrid, stepCar, aiInput, CAR_SPECS, AI_SPECS } from './cars.js';

export const TOTAL_LAPS = 3;
export const COUNTDOWN_MS = 3000;

export function makeRace(carSpecId) {
  const spec = CAR_SPECS.find((c) => c.id === carSpecId) || CAR_SPECS[0];
  const player = makeCar(spec, true);
  const rivals = AI_SPECS.map((s) => makeCar(s, false));
  const cars = [player, ...rivals];
  return {
    cars, player,
    phase: 'title', // title | select | countdown | racing | finished
    selectedSpec: spec,
    countdownStartMs: 0,
    raceStartMs: 0,
    elapsedMs: 0,
    results: null,
    // Tyre marks and particles the renderer draws; the race owns their lifetime.
    marks: [],
    particles: [],
    lastMarkMs: 0,
  };
}

export function startCountdown(race, nowMs) {
  race.phase = 'countdown';
  race.countdownStartMs = nowMs;
  const grid = [race.player, ...race.cars.slice(1)];
  grid.forEach((car, i) => placeOnGrid(car, i, 0));
  race.player.lapStartMs = nowMs + COUNTDOWN_MS;
  race.cars.forEach((c) => { c.lapStartMs = nowMs + COUNTDOWN_MS; c.lap = 1; });
  race.marks = [];
  race.particles = [];
  race.results = null;
}

export function beginRace(race, nowMs) {
  race.phase = 'racing';
  race.raceStartMs = nowMs;
}

export function finishRace(race, nowMs) {
  race.phase = 'finished';
  const rows = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalS - a.totalS;
  });
  race.results = rows.map((car, i) => ({
    position: i + 1,
    name: car.spec.name,
    color: car.spec.color,
    isPlayer: car.isPlayer,
    totalMs: car.finished ? car.finishMs - race.raceStartMs : null,
    bestLapMs: car.bestLapMs || null,
  }));
}

function lapTimeMs(ms) {
  const total = Math.max(0, Math.round(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const tenths = Math.floor((total % 1000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
}

export { lapTimeMs };

function spawnParticles(race, car, kind) {
  for (let i = 0; i < (kind === 'boost' ? 6 : 3); i++) {
    race.particles.push({
      x: car.x - Math.cos(car.angle) * 18 + (Math.random() - 0.5) * 10,
      y: car.y - Math.sin(car.angle) * 18 + (Math.random() - 0.5) * 10,
      vx: -Math.cos(car.angle) * 60 + (Math.random() - 0.5) * 60,
      vy: -Math.sin(car.angle) * 60 + (Math.random() - 0.5) * 60,
      life: kind === 'boost' ? 0.45 : 0.9,
      maxLife: kind === 'boost' ? 0.45 : 0.9,
      size: kind === 'boost' ? 5 : 9,
      kind,
    });
  }
  if (race.particles.length > 400) race.particles.splice(0, race.particles.length - 400);
}

/** Advance the race one frame. input is the player's {throttle, brake, steer}. */
export function stepRace(race, input, dt, nowMs) {
  if (race.phase === 'countdown') {
    if (nowMs - race.countdownStartMs >= COUNTDOWN_MS) beginRace(race, nowMs);
    return;
  }
  if (race.phase !== 'racing') return;
  race.elapsedMs = nowMs - race.raceStartMs;

  for (const car of race.cars) {
    const drive = car.isPlayer ? input : aiInput(car, race.player.totalS, dt);
    const ev = stepCar(car, drive, dt, nowMs);
    // Tyre marks: the rear wheels leave a dark trace while drifting.
    if (ev.drifted && nowMs - race.lastMarkMs > 34) {
      race.lastMarkMs = nowMs;
      const bx = car.x - Math.cos(car.angle) * 14;
      const by = car.y - Math.sin(car.angle) * 14;
      race.marks.push({ x: bx, y: by, angle: car.angle, life: 1 });
      if (race.marks.length > 500) race.marks.splice(0, race.marks.length - 500);
      spawnParticles(race, car, 'smoke');
    }
    if (ev.boosted) spawnParticles(race, car, 'boost');
    if (car.offTrack && Math.random() < 0.25) spawnParticles(race, car, 'dust');
    // Lap crossing: the car wrapped past the start line in the driving direction.
    const lapsDone = Math.floor(car.totalS / TRACK.length);
    if (lapsDone >= car.lap) {
      const lapMs = nowMs - car.lapStartMs;
      car.lastLapMs = lapMs;
      if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lapStartMs = nowMs;
      car.lap = lapsDone + 1;
      if (car.lap > TOTAL_LAPS && !car.finished) {
        car.finished = true;
        car.finishMs = nowMs;
      }
    }
  }
  // Positions by total progress; a finished car holds its finish order.
  const ordered = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalS - a.totalS;
  });
  ordered.forEach((car, i) => { car.position = i + 1; });

  // Particles age.
  for (const p of race.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  race.particles = race.particles.filter((p) => p.life > 0);
  for (const m of race.marks) m.life -= dt * 0.02;
  race.marks = race.marks.filter((m) => m.life > 0);

  if (race.player.finished) {
    // Let the field settle for a beat, then show results.
    const allDone = race.cars.every((c) => c.finished);
    const sinceFinish = nowMs - race.player.finishMs;
    if (allDone || sinceFinish > 4000) finishRace(race, nowMs);
  }
}

/** Countdown light state: 0..2 red lights on, 3 = GO. */
export function countdownLights(race, nowMs) {
  const t = nowMs - race.countdownStartMs;
  if (t < 0) return 0;
  if (t < 1000) return 1;
  if (t < 2000) return 2;
  if (t < 3000) return 3;
  return 4;
}

export function startLinePoint() {
  return pointAt(0);
}
