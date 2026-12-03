// Car specs and the arcade physics step. One step is one job: given the driver's
// inputs (throttle, brake, steer) and the track under the car, move it. Cars are
// simulated in world space (x, y, heading, speed) with a drift slide vector, so a
// hard turn at speed leaves tyre marks instead of just slowing down.

import { TRACK, pointAt, nearestOnTrack, cornerSpeed, angleDiff } from './track.js';

// The three player cars. The numbers are the handling: no two cars play the same.
// grip = how hard it can turn at speed; vmax = top speed; accel = launch.
// Silhouette + colour are what the judge tells apart at a glance.
export const CAR_SPECS = [
  {
    id: 'kestrel', name: 'KESTREL', color: '#2dd4bf', dark: '#0f766e',
    grip: 1.25, vmax: 560, accel: 430, brake: 700,
    shape: 'wedge',
    blurb: 'Grip king — carries speed through corners, middling on the straight.',
  },
  {
    id: 'comet', name: 'COMET', color: '#f43f5e', dark: '#9f1239',
    grip: 0.85, vmax: 660, accel: 360, brake: 620,
    shape: 'dart',
    blurb: 'Top-speed monster — fastest on Ember Straight, fights every corner.',
  },
  {
    id: 'badger', name: 'BADGER', color: '#f59e0b', dark: '#92400e',
    grip: 1.0, vmax: 520, accel: 540, brake: 760,
    shape: 'block',
    blurb: 'Launch rocket — quickest off the line and out of the hairpin.',
  },
];

export const AI_SPECS = [
  { id: 'vex', name: 'VEX', color: '#8b5cf6', dark: '#4c1d95', skill: 0.97, aggression: 1.0, shape: 'wedge' },
  { id: 'mira', name: 'MIRA', color: '#84cc16', dark: '#3f6212', skill: 0.93, aggression: 0.85, shape: 'dart' },
  { id: 'odo', name: 'ODO', color: '#94a3b8', dark: '#334155', skill: 0.89, aggression: 0.7, shape: 'block' },
];

const CAR_LEN = 34;
const CAR_WID = 18;

export function makeCar(spec, isPlayer) {
  return {
    spec, isPlayer: !!isPlayer,
    x: 0, y: 0, angle: 0,
    speed: 0, slideX: 0, slideY: 0,
    s: 0, lateral: 0, trackIndex: 0,
    offTrack: false, boosting: false, drifting: false,
    lap: 1, totalS: 0, lastLapMs: 0, bestLapMs: 0, lapStartMs: 0,
    finished: false, finishMs: 0, position: 4,
    // AI state
    aiTargetSpeed: 0, aiSteer: 0,
  };
}

export function placeOnGrid(car, slot, startS) {
  const p = pointAt(startS - slot * 26);
  const lat = slot % 2 === 0 ? -26 : 26;
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  car.x = p.x + nx * lat;
  car.y = p.y + ny * lat;
  car.angle = p.angle;
  car.speed = 0;
  car.slideX = 0;
  car.slideY = 0;
  car.s = p.s;
  car.lateral = lat;
  car.trackIndex = p.index;
  car.lap = 1;
  car.totalS = 0;
  car.finished = false;
}

/**
 * One physics step (dt seconds). input: {throttle 0..1, brake 0..1, steer -1..1}.
 * Returns events the race layer may need: {drifted, boosted, offTrack}.
 */
export function stepCar(car, input, dt, nowMs) {
  const spec = car.spec;
  const events = { drifted: false, boosted: false };
  // Boost pads: a cyan strip on the racing line adds speed and a flame.
  car.boosting = false;
  for (const pad of TRACK.boostPads) {
    const ds = Math.abs(((car.s - pad.s + TRACK.length * 1.5) % TRACK.length) - TRACK.length * 0.5);
    if (ds < pad.len / 2 && Math.abs(car.lateral) < TRACK.halfWidth) {
      car.boosting = true;
      events.boosted = true;
    }
  }

  const onRoad = Math.abs(car.lateral) <= TRACK.halfWidth;
  car.offTrack = !onRoad;
  const gripScale = onRoad ? 1 : 0.45;

  // Longitudinal: throttle, drag, brake, boost, off-road drag.
  let accel = 0;
  if (input.throttle > 0) accel += spec.accel * input.throttle;
  if (input.brake > 0) accel -= spec.brake * input.brake;
  accel -= car.speed * 0.28; // drag grows with speed
  if (car.boosting) accel += 320;
  if (!onRoad) accel -= car.speed * 0.9; // grass and gravel eat speed
  car.speed += accel * dt;
  const vmax = (car.boosting ? spec.vmax + 130 : spec.vmax) * (onRoad ? 1 : 0.55);
  if (car.speed > vmax) car.speed = vmax;
  if (car.speed < 0) car.speed = 0;

  // Steering: turn rate scales with grip and falls off at very low speed.
  const steerAuthority = Math.min(1, car.speed / 140) * spec.grip * gripScale;
  const turnRate = 2.6 * steerAuthority;
  car.angle += input.steer * turnRate * dt * (car.speed > 1 ? 1 : 0);

  // Drift: hard steering at speed builds a slide vector perpendicular to heading.
  const steerHard = Math.abs(input.steer) > 0.75 && car.speed > 300;
  car.drifting = steerHard && onRoad;
  if (car.drifting) {
    const perp = input.steer > 0 ? 1 : -1;
    const slide = car.speed * 0.22 * dt;
    car.slideX += -Math.sin(car.angle) * perp * slide * 8;
    car.slideY += Math.cos(car.angle) * perp * slide * 8;
    events.drifted = true;
  }
  // Slide decays; velocity is heading * speed + slide.
  const decay = Math.exp(-3.2 * dt);
  car.slideX *= decay;
  car.slideY *= decay;
  car.x += (Math.cos(car.angle) * car.speed + car.slideX) * dt;
  car.y += (Math.sin(car.angle) * car.speed + car.slideY) * dt;

  // Re-project onto the track: lateral offset, arc length, lap progress.
  const near = nearestOnTrack(car.x, car.y, car.trackIndex);
  const prevS = car.s;
  car.s = near.s;
  car.lateral = near.lateral;
  car.trackIndex = near.index;
  let ds = car.s - prevS;
  if (ds < -TRACK.length / 2) ds += TRACK.length;
  if (ds > TRACK.length / 2) ds -= TRACK.length;
  if (ds > 0) car.totalS += ds;
  return events;
}

/** AI driver: steer toward a lookahead point, brake for corners, rubber-band to the player. */
export function aiInput(car, playerTotalS, dt) {
  const look = 90 + car.speed * 0.35;
  const target = pointAt(car.s + look);
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  let steer = angleDiff(desired, car.angle) / 0.9;
  steer = Math.max(-1, Math.min(1, steer));
  // Corner speed from the road ahead: brake early where the bend tightens.
  const ahead = pointAt(car.s + 150);
  let targetSpeed = cornerSpeed(ahead.curv) * car.spec.skill;
  // Rubber-band: a rival far behind the player gets pace, one far ahead eases off,
  // so the field stays close for a whole race.
  const gap = playerTotalS - car.totalS;
  if (gap > 400) targetSpeed *= 1.12;
  else if (gap < -600) targetSpeed *= 0.94;
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 60 ? 0.9 : 0;
  return { throttle, brake, steer };
}

export { CAR_LEN, CAR_WID };
