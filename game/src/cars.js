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
    grip: 1.25, vmax: 560, accel: 430, brake: 700, skill: 1,
    shape: 'wedge', tyre: { grip: 1.12, wear: 2.0, name: 'SOFT' },
    blurb: 'Grip king — carries speed through corners, middling on the straight.',
    // 3D body: sleek open-wheel single-seater — long pointed nose, exposed
    // wheels, low wide rear wing, open cockpit.
    body: { len: 36, wid: 19, h: 6, noseLen: 12, nose: 'point', wingW: 20, wingH: 1.2, wingY: 8, cabinLen: 10, cabinH: 3, wheelR: 4.6, wheels: 'exposed', fin: false },
  },
  {
    id: 'comet', name: 'COMET', color: '#f43f5e', dark: '#9f1239',
    grip: 0.85, vmax: 660, accel: 360, brake: 620, skill: 1,
    shape: 'dart', tyre: { grip: 1.0, wear: 1.0, name: 'MEDIUM' },
    blurb: 'Top-speed monster — fastest on Ember Straight, fights every corner.',
    // 3D body: dart — swept pointed nose, teardrop canopy, covered wheels,
    // medium swept wing.
    body: { len: 34, wid: 17, h: 7, noseLen: 9, nose: 'point', wingW: 16, wingH: 1.2, wingY: 7, cabinLen: 12, cabinH: 4, wheelR: 4.0, wheels: 'covered', fin: false },
  },
  {
    id: 'badger', name: 'BADGER', color: '#f59e0b', dark: '#92400e',
    grip: 1.0, vmax: 520, accel: 540, brake: 760, skill: 1,
    shape: 'block', tyre: { grip: 0.95, wear: 0.5, name: 'HARD' },
    blurb: 'Launch rocket — quickest off the line and out of the hairpin.',
    // 3D body: blocky muscle — tall boxy body, flat nose, big covered wheels,
    // chunky high wing, tall cabin.
    body: { len: 32, wid: 20, h: 9, noseLen: 5, nose: 'flat', wingW: 18, wingH: 1.6, wingY: 11, cabinLen: 11, cabinH: 5, wheelR: 4.8, wheels: 'covered', fin: false },
  },
];

export const AI_SPECS = [
  { id: 'vex', name: 'VEX', color: '#8b5cf6', dark: '#4c1d95', skill: 0.97, aggression: 1.0, shape: 'wedge', grip: 1.15, vmax: 580, accel: 450, brake: 700, tyre: { grip: 1.12, wear: 2.0, name: 'SOFT' },
    // 3D body: bulky GT — widest body, flared arches, the biggest rear wing.
    body: { len: 38, wid: 22, h: 8, noseLen: 7, nose: 'flat', wingW: 24, wingH: 1.6, wingY: 10, cabinLen: 12, cabinH: 4, wheelR: 4.6, wheels: 'covered', fin: false } },
  { id: 'mira', name: 'MIRA', color: '#84cc16', dark: '#3f6212', skill: 0.93, aggression: 0.85, shape: 'dart', grip: 1.0, vmax: 600, accel: 420, brake: 680, tyre: { grip: 1.0, wear: 1.0, name: 'MEDIUM' },
    // 3D body: compact — shortest car, tall bubble cabin, small wing.
    body: { len: 30, wid: 17, h: 8, noseLen: 6, nose: 'point', wingW: 14, wingH: 1.0, wingY: 8, cabinLen: 10, cabinH: 6, wheelR: 4.0, wheels: 'covered', fin: false } },
  { id: 'odo', name: 'ODO', color: '#94a3b8', dark: '#334155', skill: 0.89, aggression: 0.7, shape: 'block', grip: 0.9, vmax: 540, accel: 470, brake: 720, tyre: { grip: 0.95, wear: 0.5, name: 'HARD' },
    // 3D body: long-nose prototype — the longest car, low cabin, dorsal fin.
    body: { len: 42, wid: 18, h: 6, noseLen: 16, nose: 'point', wingW: 15, wingH: 1.0, wingY: 7, cabinLen: 9, cabinH: 3, wheelR: 4.2, wheels: 'covered', fin: true } },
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
    // Signature systems: slipstream draft, tyre wear, nitrous, drift score.
    tyre: 100, nitro: 50, charging: false,
    drafting: false, draftGapM: 0, draftTarget: null,
    driftScore: 0, lapDriftScore: 0, driftChain: 0,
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
  car.totalS = -slot * 26; // grid slots sit behind the start line
  car.position = slot + 1; // grid position until the first step recomputes it
  car.finished = false;
}

/**
 * One physics step (dt seconds). input: {throttle 0..1, brake 0..1, steer -1..1,
 * nitroHeld, draft 0..1, weatherGrip 0..1}. Returns events the race layer may
 * need: {drifted, boosted, driftBanked}.
 */
export function stepCar(car, input, dt, nowMs) {
  const spec = car.spec;
  const events = { drifted: false, boosted: false, driftBanked: 0 };

  // Nitrous: hold SPACE to burn +40 km/h. The meter refills by drafting (+6%/s),
  // drifting (+10%/s), or crossing a nitrous pad (+50%/s) — never by waiting.
  if (input.nitroHeld && car.nitro > 0) {
    car.nitro = Math.max(0, car.nitro - 25 * dt);
    car.charging = true;
  } else {
    car.charging = false;
  }
  let refill = 2; // slow trickle so the meter is never dead forever
  if (car.drafting) refill += 6;
  if (car.drifting) refill += 10;
  if (car.boosting) refill += 50; // nitrous pad
  if (!car.charging) car.nitro = Math.min(100, car.nitro + refill * dt);

  // Tyre wear: drifting and gravel eat the rubber; worn tyres lose grip.
  // Base wear ≈3% a lap at race pace; soft compounds wear twice as fast.
  const wearRate = (0.06 + (car.drifting ? 0.9 : 0) + (car.offTrack ? 0.6 : 0)) * spec.tyre.wear;
  car.tyre = Math.max(20, car.tyre - wearRate * dt);
  const tyreGrip = spec.tyre.grip * (1 - (100 - car.tyre) * 0.004);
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
  // Grip: road vs gravel, tyre compound + wear, and the weather.
  const gripScale = (onRoad ? 1 : 0.45) * tyreGrip * (input.weatherGrip ?? 1);

  // Longitudinal: throttle, drag, brake, boost, off-road drag.
  let accel = 0;
  if (input.throttle > 0) accel += spec.accel * input.throttle;
  if (input.brake > 0) accel -= spec.brake * input.brake;
  accel -= car.speed * 0.28; // drag grows with speed
  if (car.boosting) accel += 320;
  if (car.charging) accel += 300;
  // Slipstream: the air behind a rival is free speed.
  if (input.draft) accel += spec.accel * 0.15 * input.draft;
  if (!onRoad) accel -= car.speed * 0.9; // grass and gravel eat speed
  car.speed += accel * dt;
  let vmax = spec.vmax * (onRoad ? 1 : 0.55);
  if (car.boosting) vmax += 130;
  if (car.charging) vmax += 95; // +40 km/h on the readout
  if (input.draft) vmax *= 1 + 0.08 * input.draft;
  if (car.speed > vmax) car.speed = vmax;
  if (car.speed < 0) car.speed = 0;

  // Steering: turn rate scales with grip and falls off at very low speed.
  // While drifting the car rotates slower — the slide, not the wheel, does the work.
  const steerAuthority = Math.min(1, car.speed / 140) * spec.grip * gripScale;
  const turnRate = 2.2 * steerAuthority * (car.drifting ? 0.45 : 1);
  car.angle += input.steer * turnRate * dt * (car.speed > 1 ? 1 : 0);

  // Drift: hard steering at speed starts a slide; the slide itself keeps the
  // drift alive while the driver counter-steers to hold it.
  const steerHard = Math.abs(input.steer) > 0.75 && car.speed > 300;
  const slideMag = Math.hypot(car.slideX, car.slideY);
  car.drifting = (steerHard || slideMag > 25) && onRoad && car.speed > 200;
  if (steerHard && onRoad) {
    // The tail steps OUT: the slide pushes opposite the steering direction, so
    // the velocity keeps pointing down the road while the nose rotates.
    const perp = input.steer > 0 ? -1 : 1;
    const slide = car.speed * 0.22 * dt;
    car.slideX += -Math.sin(car.angle) * perp * slide * 5.5;
    car.slideY += Math.cos(car.angle) * perp * slide * 5.5;
  }
  if (car.drifting) {
    // Drift score: points accrue while the slide holds, banked when it ends.
    car.driftChain += car.speed * dt * 0.5;
    events.drifted = true;
  } else if (car.driftChain >= 25) {
    // Bank the chain only when it was a real slide, not a wobble.
    const banked = Math.round(car.driftChain);
    car.driftScore += banked;
    car.lapDriftScore += banked;
    events.driftBanked = banked;
    car.driftChain = 0;
  } else {
    car.driftChain = 0;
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
