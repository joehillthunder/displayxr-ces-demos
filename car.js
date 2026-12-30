// The concept car (credits in assets/models/CREDITS.txt): a full version whose doors open, and a light one for traffic.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LEN = 4.7, HIDE = /^(License Plate|InteriorSteeringEmblem)$/, FAR_HIDE = /^(Interior|Engine|Axles|BodyWindshieldWipers|WheelFront.Brake|WheelRear.Brake|BodyHoodInterior|BodyHoodUnder)/;
export async function loadCar(base = '../') {
  const { scene } = await new GLTFLoader().loadAsync(`${base}assets/models/car-concept.glb`), drop = [];
  scene.traverse((o) => { if (HIDE.test(o.name) || HIDE.test(o.name.replace(/_/g, ' '))) drop.push(o); }); drop.forEach((o) => o.removeFromParent());
  for (const k of ['L', 'R']) scene.getObjectByName('WheelFront' + k).quaternion.copy(scene.getObjectByName('WheelRear' + k).quaternion); // wheels straight ahead
  // materials: quick glass, and nothing darker than the display can show without ghosting
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x1d2830, roughness: 0.04, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }), done = new Set();
  let paint = null, lower = null, accent = null;
  scene.traverse((o) => { if (!o.isMesh) return; if (o.material.name === 'Glass') { o.material = glass; o.castShadow = false; o.renderOrder = 2; return; } o.castShadow = o.receiveShadow = true; const m = o.material; if (done.has(m)) return; done.add(m);
    if (m.name === 'Tireside') { m.map = m.normalMap = null; m.color.setHex(0x1d1f22); m.roughness = 0.8; } // drops the lettering
    const c = m.color; if (!m.map) c.setRGB(Math.max(c.r, 0.02), Math.max(c.g, 0.021), Math.max(c.b, 0.023));
    if (m.name.startsWith('Paint 1')) paint = m; if (m.name.startsWith('Paint 2')) lower = m; if (m.name.startsWith('Interior 3')) accent = m; });
  accent?.color.setHex(0xa9a49c); lower?.color.setHex(0x4a4f55);
  // one unit per metre, wheels on y = 0, nose towards -z
  const inner = new THREE.Group(); inner.add(scene); scene.rotation.y += Math.PI; inner.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(inner, true), s = LEN / (b.max.z - b.min.z); scene.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); inner.scale.setScalar(s);
  const hero = new THREE.Group(); hero.add(inner); hero.updateMatrixWorld(true);
  const doors = ['L', 'R'].map((k) => { const o = scene.getObjectByName(`BodyDoor${k}Color1`); return { o, q: o.quaternion.clone(), s: k === 'L' ? 1 : -1 }; }), axis = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion();
  { // the hinge axis is whichever local axis points up
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(doors[0].o.getWorldQuaternion(new THREE.Quaternion()).invert()); axis.set(Math.round(up.x), Math.round(up.y), Math.round(up.z)).normalize(); }
  const openDoors = (k) => doors.forEach((d) => d.o.quaternion.copy(d.q).multiply(q.setFromAxisAngle(axis, d.s * k * 1.05)));

  // light version: outside only, one mesh per material
  const by = new Map(); scene.traverse((o) => { if (!o.isMesh) return; for (let p = o; p && p !== scene; p = p.parent) if (FAR_HIDE.test(p.name) && p === o) return;
    const g0 = o.geometry, g = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv', 'uv1']) { const a = g0.attributes[n]; if (a) { const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c); g.setAttribute(n, new THREE.BufferAttribute(f, a.itemSize)); } else g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(g0.attributes.position.count * 2), 2)); }
    g.setIndex(Array.from(g0.index.array)); g.applyMatrix4(o.matrixWorld); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g); });
  const parts = [...by].map(([m, gs]) => ({ m, g: mergeGeometries(gs) })), dark = new THREE.MeshPhysicalMaterial({ color: 0x20272d, roughness: 0.08 });
  /** A light copy. `tweak` may change each material (they are copies). */
  function light(color, tweak = (m) => m) { const g = new THREE.Group(); for (const p of parts) { const m = (p.m === glass ? dark : p.m).clone(); if (p.m === paint) m.color.setHex(color); const o = new THREE.Mesh(p.g, tweak(m)); o.castShadow = o.receiveShadow = true; g.add(o); } return g; }
  return { hero, light, openDoors, paint, tris: parts.reduce((a, p) => a + p.g.index.count / 3, 0) };
}
