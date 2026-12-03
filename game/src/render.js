// 3D chase-cam renderer (three.js, vendored under game/vendor/). The race
// simulation still lives in 2D world space (x, y, heading) in track.js /
// cars.js / race.js; this module maps it onto the ground plane (x, 0, y) and
// draws the night circuit: neon-edged asphalt, a lit city, the lake and the
// Gull Tunnel, rain when the weather turns. The HUD is DOM (ui.js) — this
// file only draws the 3D scene.

import * as THREE from 'three';
import { TRACK, pointAt } from './track.js';
import { buildCarMesh } from './carmodels.js';
import { CAR_SPECS } from './cars.js';

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A flat quad on the ground (y up), centred at (x, z), rotated by angle
 * around Y, sized (len along the direction, wid across it). Appends its two
 * triangles to the position/color arrays. */
function groundQuad(pos, col, x, z, angle, len, wid, y, r, g, b) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const hl = len / 2;
  const hw = wid / 2;
  // Local corners: (+len/2, +wid/2), (+len/2, -wid/2), (-len/2, -wid/2), (-len/2, +wid/2)
  // in (along, across); world: along -> (cos, sin) in (x, z), across -> (-sin, cos).
  const corners = [
    [hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw],
  ].map(([a, d]) => [x + a * c - d * s, z + a * s + d * c]);
  const idx = [0, 1, 2, 0, 2, 3];
  for (const i of idx) {
    pos.push(corners[i][0], y, corners[i][1]);
    col.push(r, g, b);
  }
}

/** Build the merged vertex-coloured ground detail: centre dashes, kerbs, bridge
 * planks, the checkered start band, neon edge strips and city lights. One mesh,
 * one draw call. */
function buildGroundDetail() {
  const pos = [];
  const col = [];
  const dash = [0.85, 0.87, 0.9];
  const kerbRed = [0.86, 0.15, 0.15];
  const kerbWhite = [0.97, 0.98, 0.99];
  const plank = [0.35, 0.22, 0.08];
  const neonL = [0.13, 0.83, 0.93];
  const neonR = [0.96, 0.62, 0.04];
  const checkW = [0.97, 0.98, 0.99];
  const checkB = [0.07, 0.09, 0.13];
  for (let i = 0; i < TRACK.samples.length; i++) {
    const p = TRACK.samples[i];
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    // Centre dashes, every 6th sample.
    if (i % 6 === 0) groundQuad(pos, col, p.x, p.y, p.angle, 16, 2.5, 0.12, ...dash);
    // Neon edges: wide strips just inside each side of the road, so they read
    // as continuous lines from the chase cam.
    groundQuad(pos, col, p.x + nx * (TRACK.halfWidth - 3), p.y + ny * (TRACK.halfWidth - 3), p.angle, 8, 5, 0.13, ...neonL);
    groundQuad(pos, col, p.x - nx * (TRACK.halfWidth - 3), p.y - ny * (TRACK.halfWidth - 3), p.angle, 8, 5, 0.13, ...neonR);
    // Kerbs on the corners: alternating red/white blocks on the outer edge.
    if (Math.abs(p.curv) >= 0.055 && i % 2 === 0) {
      const side = p.curv > 0 ? 1 : -1;
      groundQuad(pos, col, p.x + nx * side * (TRACK.halfWidth + 6), p.y + ny * side * (TRACK.halfWidth + 6), p.angle, 12, 10, 0.12, ...(Math.floor(i / 2) % 2 === 0 ? kerbRed : kerbWhite));
    }
  }
  // Bridge planks across the north lake stretch.
  for (let s = TRACK.bridgeFrom; s < TRACK.bridgeTo; s += 46) {
    const p = pointAt(s);
    groundQuad(pos, col, p.x, p.y, p.angle + Math.PI / 2, TRACK.halfWidth * 2, 4, 0.14, ...plank);
  }
  // Start / finish: a checkered band across the road.
  const sp = pointAt(0);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      const across = -TRACK.halfWidth + (c + 0.5) * (TRACK.halfWidth * 2 / 8);
      const along = r * 9 - 4.5;
      const nx = -Math.sin(sp.angle);
      const ny = Math.cos(sp.angle);
      const cx = sp.x + nx * across + Math.cos(sp.angle) * along;
      const cy = sp.y + ny * across + Math.sin(sp.angle) * along;
      groundQuad(pos, col, cx, cy, sp.angle, 9, TRACK.halfWidth * 2 / 8, 0.15, ...((r + c) % 2 === 0 ? checkW : checkB));
    }
  }
  // City lights: tiny glowing quads scattered on the rooftops.
  const rng = mulberry32(777);
  const litCols = [[0.96, 0.62, 0.04], [0.13, 0.83, 0.93], [0.97, 0.98, 0.99]];
  for (let i = 0; i < 150; i++) {
    const x = TRACK.minX + rng() * (TRACK.maxX - TRACK.minX);
    const z = TRACK.minY + rng() * (TRACK.maxY - TRACK.minY);
    groundQuad(pos, col, x, z, rng() * Math.PI, 3, 3, 0.2, ...litCols[Math.floor(rng() * 3)]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/** The asphalt ribbon: a triangle strip from the centreline samples. */
function buildRibbon() {
  const pos = [];
  const idx = [];
  const n = TRACK.samples.length;
  for (let i = 0; i <= n; i++) {
    const p = TRACK.samples[i % n];
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    pos.push(p.x + nx * TRACK.halfWidth, 0.1, p.y + ny * TRACK.halfWidth);
    pos.push(p.x - nx * TRACK.halfWidth, 0.1, p.y - ny * TRACK.halfWidth);
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.95, metalness: 0.05 });
  return new THREE.Mesh(geo, mat);
}

/** Seeded city blocks: dark rooftops the track winds between. */
function buildCity() {
  const rng = mulberry32(777);
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x232d3d, roughness: 0.9, metalness: 0.1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2a3446, roughness: 0.85, metalness: 0.1 });
  for (let i = 0; i < 46; i++) {
    const bw = 60 + rng() * 130;
    const bh = 50 + rng() * 110;
    const bx = TRACK.minX + rng() * (TRACK.maxX - TRACK.minX - bw);
    const by = TRACK.minY + rng() * (TRACK.maxY - TRACK.minY - bh);
    // Keep the start straight clear: no block may sit in the camera's line
    // of sight down the grid, or the countdown shot is a black wall.
    const cx = bx + bw / 2;
    const cz = by + bh / 2;
    let clear = true;
    for (let s = -100; s <= 300; s += 20) {
      const p = pointAt(s);
      if (Math.hypot(p.x - cx, p.y - cz) < 180) { clear = false; break; }
    }
    if (!clear) continue;
    const h = 14 + rng() * 42;
    const block = new THREE.Mesh(new THREE.BoxGeometry(bw, h, bh), mat);
    block.position.set(bx + bw / 2, h / 2 - 0.5, by + bh / 2);
    group.add(block);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.9, 1.5, bh * 0.9), roofMat);
    roof.position.set(bx + bw / 2, h + 0.2, by + bh / 2);
    group.add(roof);
  }
  return group;
}

/** The Gull Tunnel: a rock arch over the road where it climbs the west side. */
function buildTunnel() {
  const p = pointAt(TRACK.tunnelS);
  const group = new THREE.Group();
  const rock = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 1, metalness: 0 });
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(TRACK.halfWidth + 30, TRACK.halfWidth + 30, 34, 20, 1, true, 0, Math.PI), rock);
  arch.rotation.z = Math.PI / 2; // cylinder axis along the road
  arch.rotation.y = -p.angle; // align the arch with the road direction
  arch.position.set(p.x, 0, p.y);
  group.add(arch);
  return group;
}

/** Rain: points falling in a box around the camera, recycled as they land. */
function makeRain(scene) {
  const N = 1200;
  const pos = new Float32Array(N * 3);
  const speeds = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 500;
    pos[i * 3 + 1] = Math.random() * 160;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 500;
    speeds[i] = 260 + Math.random() * 120;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0x94c5ff, size: 2.2, transparent: true, opacity: 0.55 });
  const points = new THREE.Points(geo, mat);
  points.visible = false;
  points.frustumCulled = false;
  scene.add(points);
  return {
    points,
    update(camX, camZ, dt) {
      const arr = geo.attributes.position.array;
      for (let i = 0; i < N; i++) {
        arr[i * 3 + 1] -= speeds[i] * dt;
        arr[i * 3] -= 40 * dt; // slant with the wind
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3] = camX + (Math.random() - 0.5) * 500;
          arr[i * 3 + 1] = 140 + Math.random() * 20;
          arr[i * 3 + 2] = camZ + (Math.random() - 0.5) * 500;
        }
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

/** Tyre marks: dark quads rebuilt from the race's mark list each frame. */
function makeMarks(scene) {
  const MAX = 250;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 6 * 3), 3));
  const mat = new THREE.MeshBasicMaterial({ color: 0x050507, transparent: true, opacity: 0.55, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    update(marks) {
      const arr = geo.attributes.position.array;
      const take = marks.slice(-MAX);
      let v = 0;
      for (const m of take) {
        const c = Math.cos(m.angle);
        const s = Math.sin(m.angle);
        const corners = [[-16, -3], [16, -3], [16, 3], [-16, 3]].map(([a, d]) => [m.x + a * c - d * s, m.y + a * s + d * c]);
        for (const i of [0, 1, 2, 0, 2, 3]) {
          arr[v++] = corners[i][0];
          arr[v++] = 0.16;
          arr[v++] = corners[i][1];
        }
      }
      geo.setDrawRange(0, take.length * 6);
      geo.attributes.position.needsUpdate = true;
    },
  };
}

/** Smoke / boost / dust particles: one Points cloud, recycled by life. */
function makeParticles(scene) {
  const MAX = 400;
  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 7, vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  const smoke = [0.88, 0.91, 0.94];
  const boost = [0.98, 0.57, 0.24];
  const dust = [0.76, 0.63, 0.35];
  return {
    update(particles) {
      const take = particles.slice(-MAX);
      for (let i = 0; i < MAX; i++) {
        const p = take[i];
        if (!p) { pos[i * 3 + 1] = -100; continue; }
        const a = Math.max(0, p.life / p.maxLife);
        const c = p.kind === 'boost' ? boost : p.kind === 'dust' ? dust : smoke;
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = 2 + (1 - a) * 8;
        pos[i * 3 + 2] = p.y;
        col[i * 3] = c[0] * a;
        col[i * 3 + 1] = c[1] * a;
        col[i * 3 + 2] = c[2] * a;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
  };
}

/** Chase-cam renderer. Returns { render, resize, project, camera }. */
export function makeRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1526);
  scene.fog = new THREE.Fog(0x0d1526, 400, 2200);

  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 1, 4000);

  // Night light: a cool moon + a warm horizon glow, no hard shadows (fast).
  // The asphalt is light enough and the lamps bright enough that the road,
  // the cars and the city read as a night scene, not a black void.
  scene.add(new THREE.HemisphereLight(0x3a5a80, 0x10151f, 2.0));
  const moon = new THREE.DirectionalLight(0xbfd9ff, 2.5);
  moon.position.set(400, 600, 300);
  scene.add(moon);
  const startGlow = new THREE.PointLight(0xf59e0b, 50000, 600, 1.8);
  const sp = pointAt(0);
  startGlow.position.set(sp.x, 60, sp.y);
  scene.add(startGlow);
  // The player's headlights: a spotlight that lights the road ahead, so the
  // chase view is never a dark tunnel. Decay 2 (physical falloff): the pool
  // is bright near the car and fades with distance, so a rival ahead is lit,
  // not blown out white.
  const headlight = new THREE.SpotLight(0xfff2cc, 15000, 500, 0.5, 0.6, 2);
  scene.add(headlight);
  scene.add(headlight.target);

  // Ground: a dark plain the circuit sits on, plus the north lake and the sea.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(4200, 3200),
    new THREE.MeshStandardMaterial({ color: 0x151b26, roughness: 1, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(1180, -0.6, 840);
  scene.add(ground);
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0b1e33, roughness: 0.25, metalness: 0.55 });
  const lake = new THREE.Mesh(new THREE.CircleGeometry(620, 40), waterMat);
  lake.rotation.x = -Math.PI / 2;
  lake.scale.set(1, 0.35, 1);
  lake.position.set(1050, -1.2, 120);
  scene.add(lake);
  const sea = new THREE.Mesh(new THREE.CircleGeometry(420, 40), waterMat);
  sea.rotation.x = -Math.PI / 2;
  sea.scale.set(1, 0.55, 1);
  sea.position.set(2100, -1.2, 1560);
  scene.add(sea);

  scene.add(buildRibbon());
  scene.add(buildGroundDetail());
  scene.add(buildCity());
  scene.add(buildTunnel());

  // Nitrous pads: pulsing cyan chevrons on the racing line.
  const padMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
  const padGroup = new THREE.Group();
  for (const pad of TRACK.boostPads) {
    for (let k = -1; k <= 1; k++) {
      const p = pointAt(pad.s + k * 42);
      const chev = new THREE.Mesh(new THREE.PlaneGeometry(26, 22), padMat);
      chev.rotation.x = -Math.PI / 2;
      chev.rotation.z = -p.angle + Math.PI / 2;
      chev.position.set(p.x, 0.2, p.y);
      padGroup.add(chev);
    }
  }
  scene.add(padGroup);

  const rain = makeRain(scene);
  const marks = makeMarks(scene);
  const particles = makeParticles(scene);

  // One mesh per car, plus a white chevron floating over the player's car.
  const carMeshes = new Map();
  const marker = new THREE.Mesh(
    new THREE.ConeGeometry(2.5, 5, 4),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
  );
  marker.rotation.x = Math.PI; // tip pointing down at the player's car
  scene.add(marker);

  // Title scene: the three player cars parked on the grid, orbited by the camera.
  const titleCars = CAR_SPECS.map((spec) => {
    const { group } = buildCarMesh(spec);
    group.visible = false;
    scene.add(group);
    return { spec, group };
  });

  let lastMs = 0;
  const camPos = new THREE.Vector3(0, 40, -80);
  const camTarget = new THREE.Vector3();

  function placeCarMesh(car, nowMs) {
    let entry = carMeshes.get(car);
    if (!entry) {
      entry = buildCarMesh(car.spec);
      scene.add(entry.group);
      carMeshes.set(car, entry);
    }
    const { group, flame } = entry;
    group.visible = true;
    group.position.set(car.x, 0, car.y);
    group.rotation.y = -car.angle;
    // The slide banks the car a touch: the nose points along the heading while
    // the car travels along heading + slide, so the drift reads on its own.
    const slideMag = Math.hypot(car.slideX, car.slideY);
    if (slideMag > 5) {
      const cross = Math.cos(car.angle) * car.slideY - Math.sin(car.angle) * car.slideX;
      group.rotation.z = Math.max(-0.06, Math.min(0.06, -cross * 0.0004));
    } else {
      group.rotation.z = 0;
    }
    flame.visible = car.boosting || car.charging;
    if (flame.visible) {
      const f = 0.8 + 0.35 * Math.sin(nowMs / 28 + car.position * 2);
      flame.scale.set(f, f, f);
    }
  }

  // snap = true jumps the camera straight to its chase position (screenshots:
  // the frozen clock makes the lerp frame-count dependent, so a shot would
  // catch the camera mid-flight). Live play uses the smooth lerp.
  function chaseCamera(race, dt, nowMs, snap) {
    const p = race.player;
    const fx = Math.cos(p.angle);
    const fz = Math.sin(p.angle);
    // A touch to the side, so the chase view is a three-quarter rear shot
    // and the car's flank — not just its rear plate — reads.
    const px = -fz;
    const pz = fx;
    const lerp = (cur, target, rate) => snap ? target : cur + (target - cur) * Math.min(1, rate * dt);
    if (race.phase === 'countdown') {
      // Grid establishing shot: back and to the side, down the straight.
      camPos.set(p.x - fx * 80 + px * 20, 26, p.y - fz * 80 + pz * 20);
      camTarget.set(p.x + fx * 160, 2, p.y + fz * 160);
    } else if (race.phase === 'finished') {
      // Results: a high wide shot of the track in the rain, so no single
      // car fills the frame behind the results table.
      camPos.x = lerp(camPos.x, p.x - fx * 110 + px * 20, 5);
      camPos.y = lerp(camPos.y, 65, 5);
      camPos.z = lerp(camPos.z, p.y - fz * 110 + pz * 20, 5);
      camTarget.set(p.x + fx * 60, 2, p.y + fz * 60);
    } else if (race.camMode === 'wide') {
      camPos.x = lerp(camPos.x, p.x - fx * 80 + px * 16, 5);
      camPos.y = lerp(camPos.y, 38, 5);
      camPos.z = lerp(camPos.z, p.y - fz * 80 + pz * 16, 5);
      camTarget.set(p.x + fx * 60, 2, p.y + fz * 60);
    } else {
      // Close chase: tight behind the car, high enough to see the rival
      // ahead over the player's roof, so it fills the lower frame and the
      // road ahead stays visible above it. While drifting the camera pulls
      // back and up: the field rubber-bands, so a rival is always metres
      // behind in the hairpin, and at chase distance it fills the frame as
      // a flat slab — the wider shot shows the slide, the corner and the
      // rival behind as a car, not a wall.
      const dist = p.drifting ? 65 : 44;
      const height = p.drifting ? 30 : 21;
      const lat = p.drifting ? 16 : 12;
      camPos.x = lerp(camPos.x, p.x - fx * dist + px * lat, 8);
      camPos.y = lerp(camPos.y, height, 8);
      camPos.z = lerp(camPos.z, p.y - fz * dist + pz * lat, 8);
      camTarget.set(p.x + fx * (p.drifting ? 70 : 55), 4, p.y + fz * (p.drifting ? 70 : 55));
    }
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    void nowMs;
  }

  function titleCamera(nowMs) {
    const cx = 430;
    const cz = 1420;
    const a = nowMs / 6000;
    camPos.set(cx + Math.cos(a) * 95, 34, cz + Math.sin(a) * 95);
    camTarget.set(cx, 6, cz);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
  }

  function render(race, w, h, nowMs, snap) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000 || 0.016));
    lastMs = nowMs;
    const inTitle = race.phase === 'title' || race.phase === 'select';
    // The headlights follow the player car and light the road ahead.
    const hp = race.player;
    const hfx = Math.cos(hp.angle);
    const hfz = Math.sin(hp.angle);
    headlight.position.set(hp.x, 8, hp.y);
    headlight.target.position.set(hp.x + hfx * 140, 0, hp.y + hfz * 140);
    // Title: show the three display cars, hide the race cars.
    for (const tc of titleCars) {
      tc.group.visible = inTitle;
      if (inTitle) {
        const slot = CAR_SPECS.indexOf(tc.spec);
        const p = pointAt(-30);
        const lat = (slot - 1) * 42;
        const nx = -Math.sin(p.angle);
        const ny = Math.cos(p.angle);
        tc.group.position.set(p.x + nx * lat, 0, p.y + ny * lat);
        tc.group.rotation.y = -p.angle;
      }
    }
    for (const car of race.cars) {
      const entry = carMeshes.get(car);
      if (entry) entry.group.visible = !inTitle;
    }
    if (inTitle) {
      titleCamera(nowMs);
    } else {
      for (const car of race.cars) placeCarMesh(car, nowMs);
      chaseCamera(race, dt, nowMs, !!snap);
      // Player marker: a small white chevron bobbing over the player's car
      // while racing (hidden on the grid, where it would sit under the
      // countdown lights).
      marker.visible = race.phase === 'racing';
      marker.position.set(race.player.x, 12 + Math.sin(nowMs / 240) * 1, race.player.y);
      marker.rotation.y = nowMs / 500;
    }
    if (inTitle) marker.visible = false;

    padMat.opacity = 0.55 + 0.35 * Math.sin(nowMs / 180);
    rain.points.visible = race.weather === 'RAIN';
    if (rain.points.visible) rain.update(camera.position.x, camera.position.z, dt);
    marks.update(race.marks);
    particles.update(race.particles);
    renderer.render(scene, camera);
    void w; void h;
  }

  function resize(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2, behind: v.z > 1 };
  }

  return { render, resize, project, camera };
}
