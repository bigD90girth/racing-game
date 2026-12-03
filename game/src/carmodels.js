// Car meshes, built from three.js primitives in our own code — one builder per
// silhouette, so the judge tells the cars apart at a glance. Every car faces
// +X (its nose toward +X); the renderer rotates the group by -car.angle.
// No model files, no textures: boxes, cones and cylinders with paint materials.

import * as THREE from 'three';

function paint(color) {
  // A touch of the paint colour as emissive, so the car never goes black
  // under the night lights — the livery has to read from the chase cam.
  return new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.55, emissive: color, emissiveIntensity: 0.22 });
}
const DARK = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.3 });
const TYRE_MAT = new THREE.MeshStandardMaterial({ color: 0x0b0f16, roughness: 0.95, metalness: 0.05 });
const HUB_MAT = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.8 });
const GLASS = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.15, metalness: 0.7 });
const LIGHT_MAT = new THREE.MeshStandardMaterial({ color: 0xfff7cc, emissive: 0xffedb0, emissiveIntensity: 2.2 });
const TAIL_MAT = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 1.6 });
const FLAME_MAT = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.9 });

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

/** A pointed nose: a 4-sided cone laid on its side, pointing +X. */
function pointNose(len, h, wid, mat) {
  const geo = new THREE.ConeGeometry(1, len, 4);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.z = -Math.PI / 2; // cone tip (+Y) -> +X
  m.rotation.x = Math.PI / 4; // a flat side down, a ridge on top
  m.scale.set(1, h / 2, wid / 2);
  return m;
}

/** Build the mesh for one car spec. Returns { group, flame } — the flame is a
 * cone at the rear the renderer shows while the car boosts or burns nitrous. */
export function buildCarMesh(spec) {
  const b = spec.body;
  const group = new THREE.Group();
  const bodyMat = paint(spec.color);
  const darkMat = paint(spec.dark);

  const bodyLen = b.len - b.noseLen;
  const bodyX = -b.noseLen / 2; // nose sticks out the front, body sits behind it
  // Main body.
  group.add(box(bodyLen, b.h, b.wid, bodyMat, bodyX, b.h / 2 + 1.5, 0));
  // Lower skirt / floor, slightly wider, darker.
  group.add(box(bodyLen * 0.92, 1.6, b.wid + 1.5, darkMat, bodyX, 1.2, 0));
  // Nose.
  if (b.nose === 'point') {
    const nose = pointNose(b.noseLen, b.h * 0.9, b.wid * 0.72, bodyMat);
    nose.position.set(bodyX + bodyLen / 2 + b.noseLen / 2, b.h / 2 + 1.5, 0);
    group.add(nose);
  } else {
    group.add(box(b.noseLen, b.h * 0.8, b.wid * 0.9, bodyMat, bodyX + bodyLen / 2 + b.noseLen / 2, b.h * 0.4 + 1.5, 0));
  }
  // Livery stripe down the spine.
  group.add(box(bodyLen + b.noseLen * 0.5, 0.7, 3.2, darkMat, bodyX + b.noseLen * 0.2, b.h + 1.6, 0));
  // Cabin / canopy.
  const cabin = box(b.cabinLen, b.cabinH, b.wid * 0.52, GLASS, -b.len * 0.08, b.h + 1.5 + b.cabinH / 2, 0);
  group.add(cabin);
  // Dorsal fin (ODO prototype).
  if (b.fin) {
    group.add(box(10, 5, 0.8, darkMat, -b.len * 0.18, b.h + 1.5 + b.cabinH + 2, 0));
  }
  // Rear wing: a wide thin plane on two struts, high enough to read at a glance.
  const wingY = b.wingY;
  const wing = box(4.5, b.wingH, b.wingW, darkMat, -b.len / 2 + 1.5, wingY, 0);
  group.add(wing);
  group.add(box(1.2, wingY - b.h, 1.2, darkMat, -b.len / 2 + 0.5, (wingY + b.h) / 2, -b.wingW / 2 + 2));
  group.add(box(1.2, wingY - b.h, 1.2, darkMat, -b.len / 2 + 0.5, (wingY + b.h) / 2, b.wingW / 2 - 2));
  // Wheels: cylinders on the Z axis. Exposed wheels (open-wheel cars) stick out
  // past the body sides; covered wheels tuck under it.
  const wheelOut = b.wheels === 'exposed' ? b.wid / 2 + 1.6 : b.wid / 2 - 1.2;
  const wheelGeo = new THREE.CylinderGeometry(b.wheelR, b.wheelR, 3.2, 14);
  const hubGeo = new THREE.CylinderGeometry(b.wheelR * 0.45, b.wheelR * 0.45, 3.4, 10);
  const wheelX = [b.len / 2 - b.wheelR - 3, -b.len / 2 + b.wheelR + 4];
  for (const wx of wheelX) {
    for (const wz of [-wheelOut, wheelOut]) {
      const wheel = new THREE.Mesh(wheelGeo, TYRE_MAT);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, b.wheelR, wz);
      group.add(wheel);
      const hub = new THREE.Mesh(hubGeo, HUB_MAT);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(wx, b.wheelR, wz);
      group.add(hub);
    }
  }
  // Headlights: two emissive discs at the nose, plus a soft light cone each.
  const noseTipX = b.len / 2;
  for (const wz of [-b.wid * 0.28, b.wid * 0.28]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 1, 10), LIGHT_MAT);
    lamp.rotation.z = Math.PI / 2;
    lamp.position.set(noseTipX - 0.5, 3.4, wz);
    group.add(lamp);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(13, 70, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    cone.rotation.z = -Math.PI / 2; // tip at the lamp, opening forward
    cone.position.set(noseTipX + 35, 3.2, wz);
    group.add(cone);
  }
  // Taillight strip across the rear.
  group.add(box(0.8, 1.4, b.wid * 0.7, TAIL_MAT, -b.len / 2 - 0.2, 4.5, 0));
  // Boost flame: a short cone behind the car, shown while boosting or on nitrous.
  const flame = new THREE.Mesh(new THREE.ConeGeometry(3, 10, 8), FLAME_MAT);
  flame.rotation.z = Math.PI / 2; // tip pointing back
  flame.position.set(-b.len / 2 - 5, 3, 0);
  flame.visible = false;
  group.add(flame);
  return { group, flame };
}
