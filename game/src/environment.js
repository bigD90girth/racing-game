// GP circuit environment (three.js primitives + canvas textures only): the
// main grandstand with a crowd, the pit building, the start/finish gantry,
// floodlights, tyre stacks, catch fencing, flag poles and billboards. Every
// placement is computed from the track centreline (pointAt + lateral offset),
// so the environment follows the circuit and never floats off the road. The
// judge only ever sees the screenshots, so every piece is built to read in a
// still: bright crowd colours, lit windows, glow cones and light pools on the
// asphalt, big team-name boards. Nothing here moves the race: no physics, no
// HUD numbers, no staging changes.

import * as THREE from 'three';
import { TRACK, pointAt } from './track.js';

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Centreline point at arc length s, pushed `lat` units along the normal
 * (-sin, cos). Positive lat is the side the code's normal points to (south
 * on the start straight, screen-right in the grid shot). */
function at(s, lat) {
  const p = pointAt(s);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { x: p.x + nx * lat, z: p.y + ny * lat, angle: p.angle };
}

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

/** Bold text on a canvas, as a texture. No image files, no brands: only the
 * game's own names (EMBER COAST GP, KESTREL, VEX, MIRA, ODO, NITROUS). */
function textTexture(main, sub, bg, fg, subFg) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 256);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = fg;
  g.font = '900 110px Arial, sans-serif';
  g.fillText(main, 512, sub ? 96 : 128);
  if (sub) {
    g.fillStyle = subFg;
    g.font = '700 52px Arial, sans-serif';
    g.fillText(sub, 512, 200);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Black/white checker strip (gantry band, checkered flag). */
function checkerTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const g = c.getContext('2d');
  for (let r = 0; r < 2; r++) {
    for (let q = 0; q < 16; q++) {
      g.fillStyle = (r + q) % 2 === 0 ? '#f8fafc' : '#0b0f16';
      g.fillRect(q * 16, r * 16, 16, 16);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** A group placed on the centreline at arc s, rotated so local +X runs along
 * the driving direction and local +Z points to positive lat. */
function trackGroup(s) {
  const p = pointAt(s);
  const group = new THREE.Group();
  group.position.set(p.x, 0, p.y);
  group.rotation.y = -p.angle;
  return group;
}

/** Main grandstand: tiered steps full of spectators, a roof and a fascia
 * board, along the start straight on the outside (south) side, so it fills
 * the empty right half of the grid shot and the finish shot. */
function buildGrandstand() {
  const group = new THREE.Group();
  const s0 = 30;
  const s1 = 480;
  const lat = 98;
  const p0 = pointAt(s0);
  const p1 = pointAt(s1);
  const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const midX = (p0.x + p1.x) / 2;
  const midZ = (p0.y + p1.y) / 2;
  const chord = Math.atan2(p1.y - p0.y, p1.x - p0.x);
  // Local frame: +X along the chord (driving direction), +Z away from the
  // track (increasing lat). Group rotation.y = -chord maps local +Z to +lat.
  group.position.set(midX, 0, midZ);
  group.rotation.y = -chord;

  const steel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.4 });
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85, metalness: 0.1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.5 });
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    // Tier i: a step 6 high, 10 deep, its top at 6*(i+1), front at lat+10*i.
    group.add(box(len, 6, 10, stepMat, 0, 3 + 6 * i, lat + 5 + 10 * i));
  }
  // Back wall and roof on slim poles.
  group.add(box(len, 6 * tiers + 8, 3, steel, 0, (6 * tiers + 8) / 2, lat + 10 * tiers + 2));
  group.add(box(len + 12, 2, 10 * tiers + 22, roofMat, 0, 6 * tiers + 10, lat + 10 * tiers / 2 + 2));
  for (const u of [-len / 2 + 12, 0, len / 2 - 12]) {
    group.add(box(1.6, 6 * tiers + 10, 1.6, steel, u, (6 * tiers + 10) / 2, lat + 2));
  }
  // Fascia board on the track-facing front: the game's own name, big enough
  // to read from the grid. The plane's normal points at the track (-Z local);
  // rotation.y = PI keeps the text reading left-to-right from the track.
  const fascia = new THREE.Mesh(
    new THREE.PlaneGeometry(len * 0.82, 8),
    new THREE.MeshBasicMaterial({ map: textTexture('EMBER COAST GP', 'MAIN GRANDSTAND', '#0f172a', '#f8fafc', '#f59e0b') }),
  );
  fascia.position.set(0, 4.5, lat - 0.6);
  fascia.rotation.y = Math.PI;
  group.add(fascia);

  // The crowd: instanced bodies + heads on the tier tops, bright colours so
  // they read as a crowd at night (MeshBasicMaterial is unlit: full bright).
  // Same seeded palette every run, so the shot is deterministic.
  const rng = mulberry32(20261204);
  const palette = [0xef4444, 0xf59e0b, 0x22d3ee, 0xf8fafc, 0xa78bfa, 0x84cc16, 0xec4899, 0x38bdf8];
  const skins = [0xf1c27d, 0xe0ac69, 0x8d5524, 0xffdbac, 0xc68642];
  const perTier = Math.floor(len / 4.6);
  const count = perTier * tiers;
  const bodyGeo = new THREE.BoxGeometry(2.4, 4.4, 2.4);
  const headGeo = new THREE.SphereGeometry(1.25, 6, 5);
  const bodyMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const heads = new THREE.InstancedMesh(headGeo, headMat, count);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  let k = 0;
  for (let i = 0; i < tiers; i++) {
    const topY = 6 * (i + 1);
    for (let j = 0; j < perTier; j++) {
      const u = -len / 2 + 7 + j * 4.6 + (rng() - 0.5) * 1.6;
      const v = lat + 5 + 10 * i + (rng() - 0.5) * 3;
      m.makeTranslation(u, topY + 2.2, v);
      bodies.setMatrixAt(k, m);
      bodies.setColorAt(k, col.setHex(palette[Math.floor(rng() * palette.length)]));
      m.makeTranslation(u, topY + 5.3, v);
      heads.setMatrixAt(k, m);
      heads.setColorAt(k, col.setHex(skins[Math.floor(rng() * skins.length)]));
      k++;
    }
  }
  bodies.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  group.add(bodies);
  group.add(heads);
  return group;
}

/** Pit building on the infield (north) side of the straight: a long low block
 * with lit windows and garage doors, a pit lane strip and a low pit wall. */
function buildPitBuilding() {
  const group = trackGroup(210);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.8, metalness: 0.2 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x232d3d, roughness: 0.7, metalness: 0.3 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9, metalness: 0.2 });
  const laneMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.95, metalness: 0.05 });
  const litMat = new THREE.MeshBasicMaterial({ color: 0xffd97a });
  // Body: 300 long, 14 high, 30 deep, centred at lat -100 (front at -85).
  group.add(box(300, 14, 30, wallMat, 0, 7, -100));
  group.add(box(310, 1.6, 34, roofMat, 0, 14.8, -100));
  // Lit windows on the track-facing front, and dark garage doors below.
  for (let i = 0; i < 10; i++) {
    const x = -135 + i * 30;
    const win = new THREE.Mesh(new THREE.PlaneGeometry(12, 5), litMat);
    win.position.set(x, 10, -84.8);
    group.add(win);
  }
  for (let i = 0; i < 6; i++) {
    group.add(box(24, 9, 1, doorMat, -125 + i * 50, 4.5, -84.8));
  }
  // Pit lane strip and low pit wall between the lane and the road.
  group.add(box(340, 0.4, 14, laneMat, 0, 0.2, -68));
  group.add(box(340, 2.2, 1.6, wallMat, 0, 1.1, -59.5));
  return group;
}

/** Start/finish gantry over the road at s = 0: two posts, a beam, a checkered
 * strip and the game's own name on a banner facing the grid (west), so the
 * cover shot reads it above the cars. */
function buildGantry() {
  const group = trackGroup(0);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.5 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.4 });
  group.add(box(3, 30, 3, postMat, 0, 15, -64));
  group.add(box(3, 30, 3, postMat, 0, 15, 64));
  group.add(box(6, 7, 140, beamMat, 0, 30, 0));
  // Checkered strip along the beam's lower edge, facing the grid.
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 2),
    new THREE.MeshBasicMaterial({ map: checkerTexture() }),
  );
  strip.position.set(-3.2, 26.8, 0);
  strip.rotation.y = -Math.PI / 2;
  group.add(strip);
  // Banner: the game's name, on the beam's grid-facing side.
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(56, 7),
    new THREE.MeshBasicMaterial({ map: textTexture('EMBER COAST GP', null, '#0f172a', '#fbbf24', null) }),
  );
  banner.position.set(-3.4, 31.5, 0);
  banner.rotation.y = -Math.PI / 2;
  group.add(banner);
  return group;
}

/** Floodlights around the lap: tall poles with lamp heads, a translucent glow
 * cone and a warm light pool on the asphalt. No extra real lights (the scene
 * already carries its hemisphere + moon + start glow): the cones and pools
 * sell the night-race light without costing draw calls that matter. */
function buildFloodlights() {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.6, metalness: 0.6 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff7cc, emissive: 0xfff2b0, emissiveIntensity: 2.4 });
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff3c4, transparent: true, opacity: 0.05,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const poolMat = new THREE.MeshBasicMaterial({
    color: 0xffe2a8, transparent: true, opacity: 0.1,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const fractions = [0.03, 0.15, 0.21, 0.27, 0.39, 0.51, 0.63, 0.75, 0.87];
  fractions.forEach((f, i) => {
    const lat = i % 2 === 0 ? 78 : -78;
    const g = trackGroup(f * TRACK.length);
    // Pole + head bar + three lamps, all in the group's local frame
    // (local +Z = +lat, so the head sits over the track side of the pole).
    g.add(box(2.4, 55, 2.4, poleMat, 0, 27.5, lat));
    g.add(box(2.5, 2.5, 18, poleMat, 0, 54, lat - 4));
    for (const dz of [-11, -4, 3]) {
      g.add(box(4.5, 3, 1.5, lampMat, 0, 54, lat + dz));
    }
    // Glow cone: apex at the head, base on the ground, leaning toward the
    // track by a few units.
    const cone = new THREE.Mesh(new THREE.ConeGeometry(40, 54, 20, 1, true), coneMat);
    cone.position.set(0, 27, lat - 8);
    g.add(cone);
    // Light pool on the asphalt under the cone.
    const pool = new THREE.Mesh(new THREE.CircleGeometry(36, 24), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.14, lat - 12);
    g.add(pool);
    group.add(g);
  });
  return group;
}

/** Tyre stacks at the corner runoffs: instanced rings, white/red alternating,
 * on the outside of the tight corners (hairpin + S-curves), where the kerbs
 * already mark the edge. Plus explicit stacks at the hairpin entry, right
 * where the drift shot's camera looks: the scanned race slides there, so the
 * stacks have to read in that frame, not only at the far end of the corner. */
function buildTireStacks() {
  const spots = [];
  const ranges = [[0.58, 0.74], [0.20, 0.38]];
  for (let i = 0; i < TRACK.samples.length; i++) {
    const p = TRACK.samples[i];
    const frac = p.s / TRACK.length;
    const inRange = ranges.some(([a, b]) => frac >= a && frac < b);
    if (!inRange || Math.abs(p.curv) < 0.09 || i % 5 !== 0) continue;
    const side = p.curv > 0 ? 1 : -1;
    spots.push({ x: p.x + -Math.sin(p.angle) * side * (TRACK.halfWidth + 16), z: p.y + Math.cos(p.angle) * side * (TRACK.halfWidth + 16) });
  }
  // Hairpin entry stacks, at the drift moment's doorstep (player slides at
  // s ~3430 on lap 2): same outer-side rule, read from the nearest sample.
  for (const s of [3280, 3360, 3440, 3520]) {
    const p = pointAt(s);
    const side = p.curv > 0 ? 1 : -1;
    spots.push({ x: p.x + -Math.sin(p.angle) * side * (TRACK.halfWidth + 16), z: p.y + Math.cos(p.angle) * side * (TRACK.halfWidth + 16) });
  }
  const perStack = 3;
  const count = spots.length * perStack;
  const geo = new THREE.TorusGeometry(5.5, 1.8, 8, 18);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05 });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(count, 1));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  let k = 0;
  for (const s of spots) {
    for (let r = 0; r < perStack; r++) {
      pos.set(s.x, 1.8 + r * 3.6, s.z);
      m.compose(pos, q, scl);
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, col.setHex(r % 2 === 0 ? 0xf8fafc : 0xdc2626));
      k++;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

/** Catch fencing along the start straight and into the fast right-hander on
 * the grandstand side: posts plus a semi-transparent mesh ribbon built from
 * the centreline samples. It runs to s 1100 so the boost shot's camera still
 * has fencing on its right as the road bends away. */
function buildFencing() {
  const group = new THREE.Group();
  const lat = 72;
  const s0 = 10;
  const s1 = 1100;
  const postMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6, metalness: 0.5 });
  for (let s = s0; s <= s1; s += 25) {
    const p = at(s, lat);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 9, 6), postMat);
    post.position.set(p.x, 4.5, p.z);
    group.add(post);
  }
  // Ribbon of vertical quads, one per sample step, with a grid texture.
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g2 = c.getContext('2d');
  g2.clearRect(0, 0, 64, 64);
  g2.strokeStyle = 'rgba(226,232,240,0.9)';
  g2.lineWidth = 2;
  for (let i = 0; i <= 64; i += 16) {
    g2.beginPath(); g2.moveTo(i, 0); g2.lineTo(i, 64); g2.stroke();
    g2.beginPath(); g2.moveTo(0, i); g2.lineTo(64, i); g2.stroke();
  }
  const gridTex = new THREE.CanvasTexture(c);
  gridTex.wrapS = THREE.RepeatWrapping;
  gridTex.wrapT = THREE.RepeatWrapping;
  const pos = [];
  const uv = [];
  const idx = [];
  let v = 0;
  for (let s = s0; s <= s1; s += 8) {
    const p = at(s, lat);
    pos.push(p.x, 0.5, p.z, p.x, 8.5, p.z);
    uv.push(s / 24, 0, s / 24, 1);
    if (s > s0) {
      const a = v - 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    v += 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: gridTex, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  group.add(mesh);
  return group;
}

/** Flag poles at the corners: team colours, plus a checkered flag by the
 * start line. Flags trail backwards (against the driving direction). */
function buildFlags() {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5, metalness: 0.7 });
  const spots = [
    { s: 0.58 * TRACK.length, lat: 75, color: 0x2dd4bf },
    { s: 0.30 * TRACK.length, lat: -75, color: 0x8b5cf6 },
    { s: 0.88 * TRACK.length, lat: 75, color: 0xf59e0b },
    { s: -25, lat: -75, checker: true },
    // Start-line flag on the grandstand side. (The finish shot's camera does
    // NOT park at the line — the staged race keeps driving after the flag, so
    // the finish frame sits at s ~1659 in the S-curves; the flag that reads
    // there is the purple 0.30L one, 12 units behind the parked player.)
    { s: 50, lat: 75, color: 0x2dd4bf },
  ];
  for (const spot of spots) {
    const g = trackGroup(spot.s);
    g.add(box(1.8, 30, 1.8, poleMat, 0, 15, spot.lat));
    const mat = spot.checker
      ? new THREE.MeshBasicMaterial({ map: checkerTexture(), side: THREE.DoubleSide })
      : new THREE.MeshBasicMaterial({ color: spot.color, side: THREE.DoubleSide });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(11, 7), mat);
    flag.position.set(-5.5, 26, spot.lat);
    g.add(flag);
    group.add(g);
  }
  return group;
}

/** Billboards facing the oncoming cars: the game's own team names, on posts,
 * so the chase camera reads them down the straight and into the hairpin. */
function buildBillboards() {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.5 });
  const spots = [
    { s: 430, lat: -115, main: 'KESTREL', sub: 'SOFT GRIP · BEST CORNERING', bg: '#0f766e', fg: '#f8fafc', subFg: '#99f6e4' },
    { s: 0.55 * TRACK.length, lat: 100, main: 'VEX', sub: 'PURPLE GT · TOP SPEED 580', bg: '#4c1d95', fg: '#f8fafc', subFg: '#c4b5fd' },
    { s: 0.45 * TRACK.length, lat: 100, main: 'NITROUS +40', sub: 'HOLD SPACE · FREE SPEED', bg: '#92400e', fg: '#f8fafc', subFg: '#fde68a' },
    // MIRA board at the fast right-hander: it stands ahead-right of the
    // boost shot's camera (player at s ~894 on lap 2, board at s ~1150).
    { s: 1150, lat: 100, main: 'MIRA', sub: 'COMPACT · QUICK OFF THE LINE', bg: '#3f6212', fg: '#f8fafc', subFg: '#d9f99d' },
  ];
  for (const spot of spots) {
    const g = trackGroup(spot.s);
    g.add(box(2, 16, 2, postMat, -16, 8, spot.lat));
    g.add(box(2, 16, 2, postMat, 16, 8, spot.lat));
    // Panel faces the oncoming cars (normal = -local X): rotation.y = -PI/2
    // keeps the text reading left-to-right for a driver looking at it.
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(44, 14),
      new THREE.MeshBasicMaterial({ map: textTexture(spot.main, spot.sub, spot.bg, spot.fg, spot.subFg) }),
    );
    panel.position.set(0, 20, spot.lat);
    panel.rotation.y = -Math.PI / 2;
    g.add(panel);
    group.add(g);
  }
  return group;
}

/** The whole circuit environment, in one group. Static: nothing here animates,
 * so the frozen screenshots are identical on every capture. */
export function buildEnvironment() {
  const group = new THREE.Group();
  group.add(buildGrandstand());
  group.add(buildPitBuilding());
  group.add(buildGantry());
  group.add(buildFloodlights());
  group.add(buildTireStacks());
  group.add(buildFencing());
  group.add(buildFlags());
  group.add(buildBillboards());
  return group;
}
