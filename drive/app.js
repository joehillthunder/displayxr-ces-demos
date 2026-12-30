// A car's own displays in 3D: the driving view, a city map, arrows on the road ahead, and the car itself.
import * as THREE from 'three';
import { loadCar } from '../car.js';
import { boot, goTo, warm, $ } from '../common.js';

const V_H = 0.25, BG = 0x74797f;
const shell = await boot({ V_H, clearColor: '#74797f', margin: 0.86, pitchLimit: [4, 80] });
const { viewer, canvas } = shell, { scene, content, renderer } = viewer;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const V = (...a) => new THREE.Vector3(...a), std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o }), glow = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o }), M = new THREE.Matrix4(), Q0 = new THREE.Quaternion(), clamp = THREE.MathUtils.clamp, sm = THREE.MathUtils.smoothstep;
const RED = 0xe5122a, ICE = 0xf4f7fa;

const room = new THREE.Scene(); room.add(new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), glow(0x6f757b, { side: THREE.BackSide })));
for (const [x, y, z, w, h, k] of [[0, 5.6, 0, 7, 1.1, 8], [-5, 2, 1, 1, 6, 5], [5, 1.5, -1, 1, 6, 5], [0, 1.6, 5.5, 6, 0.5, 5]]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(new THREE.Color(k, k, k * 1.03), { side: THREE.DoubleSide })); l.position.set(x, y, z); l.lookAt(0, 0, 0); room.add(l); }
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.02).texture;
const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -0.24, right: 0.24, top: 0.24, bottom: -0.24, near: 0.05, far: 1.6 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 5; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.0008; sun.position.set(-0.3, 0.6, 0.3); scene.add(sun, sun.target);
viewer.fitTo([0, 0, 0], [1.1, 0.66, 0.9]);

const G = Object.fromEntries(['drive', 'map', 'ar', 'car'].map((k) => [k, new THREE.Group()])); content.add(G.map, G.car); scene.add(G.drive, G.ar);

const car = await loadCar(), mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };

// ---- 1. driving view: the car from behind, the lanes and what the sensors see
const K = 0.0185, LANE = 3.6, road = new THREE.Group(); road.scale.setScalar(K); road.position.set(0, -0.045, -0.02); road.rotation.x = 0.24; G.drive.add(road);
const fadeZ = (m, a, b) => { m.transparent = true; const old = m.onBeforeCompile; m.onBeforeCompile = (s) => { old?.call(m, s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 fp = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nfp = instanceMatrix * fp;\n#endif\nvFar = (modelMatrix * fp).z;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.a *= smoothstep(${b.toFixed(3)}, ${a.toFixed(3)}, vFar);`); }; return m; };
{ const t = new THREE.Mesh(new THREE.BoxGeometry(LANE * 3 + 1, 0.25, 90, 8, 1, 120), fadeZ(std(0x5b6066, { roughness: 0.85 }), -0.6, -1.25)); t.position.set(0, -0.13, -40); t.receiveShadow = true; road.add(t); }
for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 90, 1, 1, 120), fadeZ(glow(0xd5dade), -0.6, -1.25)); e.position.set(s * LANE * 1.5, 0.02, -40); road.add(e); }
const DASH = 30, dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.04, 2.6), fadeZ(glow(0xd5dade), -0.6, -1.25), DASH); dashes.frustumCulled = false; road.add(dashes);
const blobG = new THREE.PlaneGeometry(2.7, 5.7).rotateX(-Math.PI / 2).translate(0, 0.02, 0), blobM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: '#include <common>\nvarying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * dxrView(modelMatrix * vec4(position, 1.), viewMatrix); }', fragmentShader: 'varying vec2 v; void main(){ gl_FragColor = vec4(.1, .11, .12, .55 * smoothstep(1., .45, length(v * v))); }' });
const ego = car.light(0x9aa1a8); ego.add(new THREE.Mesh(blobG, blobM)); ego.rotation.order = 'YXZ'; road.add(ego);
const others = [[-1, -9, 3.4], [1, -20, -1.4], [0, -27, 0.25], [-1, -44, 2.2], [1, -52, -2.6]].map(([l, z, v], n) => { const m = car.light([0xdfe2e4, 0x2f5f96, 0xc9cdd1, 0x7d8890, 0xa9784a][n], (x) => fadeZ(x, -0.65, -1.15)); m.position.set(l * LANE, 0, z); m.userData = { v, l }; road.add(m); const r = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.95, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2).scale(1, 1, 1.6), glow(ICE, { transparent: true, opacity: 0.7 })); r.position.y = 0.05; m.add(r, new THREE.Mesh(blobG, blobM)); m.userData.ring = r; return m; });
const RN = 60, ribbon = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color(RED) } },
  vertexShader: '#include <common>\nvarying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * dxrView(modelMatrix * vec4(position, 1.), viewMatrix); }',
  fragmentShader: 'varying vec2 v; uniform float uT; uniform vec3 uC; void main(){ float e = smoothstep(.5, .43, abs(v.x - .5)), p = .72 + .28 * smoothstep(.55, 1., fract(v.y * 6. - uT)); gl_FragColor = vec4(uC, e * p * smoothstep(1., .55, v.y) * .92);\n#include <colorspace_fragment>\n}' }));
{ const u = [], ix = []; for (let i = 0; i <= RN; i++) { u.push(0, i / RN, 1, i / RN); if (i < RN) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } ribbon.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RN + 1) * 6), 3)); ribbon.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); ribbon.geometry.setIndex(ix); ribbon.frustumCulled = false; road.add(ribbon); }
const drv = { lane: 0, from: 0, t: 1, speed: 67, dist: 0, gap: 27 };
const laneX = (k) => THREE.MathUtils.lerp(drv.from, drv.lane, k * k * (3 - 2 * k)) * LANE;
const clear = (l) => others.every((o) => o.userData.l !== l || o.position.z < -15 || o.position.z > 11);
function changeLane() { if (drv.t < 1) return false; const opts = (drv.lane === 0 ? [-1, 1] : [0]).filter(clear); if (!opts.length) return false; drv.from = drv.lane; drv.lane = opts[Math.floor(Math.random() * opts.length)]; drv.t = 0; return true; }
function tickDrive(dt, s) {
  drv.dist = (drv.dist + dt * 22) % 9; for (let i = 0; i < DASH; i++) dashes.setMatrixAt(i, M.makeTranslation((i % 2 ? 0.5 : -0.5) * LANE, 0.02, -2 - Math.floor(i / 2) * 6 + (drv.dist % 6))); dashes.instanceMatrix.needsUpdate = true;
  drv.t = Math.min(1, drv.t + dt / 3.2); const x = laneX(drv.t), yaw = -(laneX(Math.min(1, drv.t + 0.04)) - x) * 0.32; ego.position.x = x; ego.rotation.y = yaw; ego.rotation.z = yaw * 0.25; ego.position.y = 0.012 * Math.sin(s * 9);
  drv.gap = 99;
  for (const o of others) { const u = o.userData; let lead = -99; for (const q of [...others, ego]) if (q !== o && Math.abs(q.position.x - o.position.x) < 2 && q.position.z < o.position.z && q.position.z > lead) lead = q.position.z; let v = u.v; if (o.position.z - lead < 9) v = Math.max(v, 0) * 0.0 + Math.min(v, -0.2) * -1; // hold back behind whoever is in front
    o.position.z -= v * dt; if (o.position.z < -62) { o.position.z = 14; } else if (o.position.z > 15) o.position.z = -60; const mine = Math.abs(o.position.x - x) < 1.9 && o.position.z < -3; if (mine) drv.gap = Math.min(drv.gap, -o.position.z - 4.7); u.ring.material.color.setHex(mine && -o.position.z < 34 ? RED : ICE); }
  const p = ribbon.geometry.attributes.position, end = Math.min(40, Math.max(8, drv.gap + 1)); for (let i = 0; i <= RN; i++) { const f = i / RN, z = -2.6 - f * end, cx = laneX(clamp(drv.t + (-z / 22) / 3.2, 0, 1)); p.setXYZ(i * 2, cx - 0.75, 0.06, z); p.setXYZ(i * 2 + 1, cx + 0.75, 0.06, z); } p.needsUpdate = true; ribbon.material.uniforms.uT.value = s * 1.2;
  drv.speed = 67 + Math.sin(s * 0.4) * 0.9;
}

// ---- 2. the city map with a lit route
const CELL = 0.105, NX = 9, NZ = 7, X = (i) => (i - NX / 2) * CELL, Z = (j) => (j - NZ / 2) * CELL, city = new THREE.Group(); city.position.y = -0.06; G.map.add(city);
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
{ const base = mesh(new THREE.BoxGeometry(NX * CELL + 0.05, 0.02, NZ * CELL + 0.05, 90, 1, 70), std(0x8b9197, { roughness: 0.8 })); base.position.y = -0.011; city.add(base);
  const B = []; for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) { const park = (i === 6 && j === 2) || (i === 2 && j === 5); if (park) { const g = mesh(new THREE.BoxGeometry(CELL * 0.76, 0.004, CELL * 0.76), std(0x7f9a80)); g.position.set(X(i + 0.5), 0.002, Z(j + 0.5)); city.add(g); for (let k = 0; k < 9; k++) { const t = mesh(new THREE.IcosahedronGeometry(0.0075, 2), std(0x6f8f72)); t.position.set(X(i + 0.5) + (rnd() - 0.5) * 0.06, 0.01, Z(j + 0.5) + (rnd() - 0.5) * 0.06); city.add(t); } continue; }
    const c = Math.exp(-((i - 5.6) ** 2 + (j - 2.4) ** 2) / 7); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const w = CELL * (0.25 + rnd() * 0.06), d = CELL * (0.25 + rnd() * 0.06), h = 0.01 + rnd() * 0.016 + c * (0.015 + rnd() * 0.075); B.push([X(i + 0.5) + a * CELL * 0.165, h / 2, Z(j + 0.5) + b * CELL * 0.165, w, h, d]); if (h > 0.055) B.push([X(i + 0.5) + a * CELL * 0.165, h + 0.008, Z(j + 0.5) + b * CELL * 0.165, w * 0.6, 0.016, d * 0.6]); } }
  const box = new THREE.BoxGeometry(1, 1, 1), mat = std(0xc9ced3, { roughness: 0.55 }); mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB, vS, vN2;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vB = (position + .5) * vS; vN2 = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB, vS, vN2;').replace('#include <map_fragment>', '#include <map_fragment>\nif (abs(vN2.y) < .5) { float u = abs(vN2.x) > .5 ? vB.z : vB.x; vec2 g = vec2(u / .0045, vB.y / .0055), f = fract(g), w = fwidth(g); vec2 a = smoothstep(vec2(.2) - w, vec2(.2) + w, f) * (1. - smoothstep(vec2(.8) - w, vec2(.8) + w, f)); float k = a.x * a.y * (1. - smoothstep(.35, .9, max(w.x, w.y))); diffuseColor.rgb *= mix(1., .55, k); }'); };
  const im = new THREE.InstancedMesh(box, mat, B.length); im.castShadow = im.receiveShadow = true; B.forEach(([x, y, z, w, h, d], i) => im.setMatrixAt(i, M.compose(V(x, y, z), Q0, V(w, h, d)))); city.add(im); }
const PTS = [[1, 7], [1, 4], [4, 4], [4, 3], [7, 3], [7, 1], [9, 1]].map(([i, j]) => V(X(i), 0.006, Z(j)));
class Route extends THREE.CurvePath {} const route = new Route(); { let a = PTS[0]; for (let i = 1; i < PTS.length; i++) { const p = PTS[i], n = PTS[i + 1]; if (!n) { route.add(new THREE.LineCurve3(a, p)); break; } const d1 = p.clone().sub(PTS[i - 1]).normalize().multiplyScalar(0.02), d2 = n.clone().sub(p).normalize().multiplyScalar(0.02), s = p.clone().sub(d1), e = p.clone().add(d2); route.add(new THREE.LineCurve3(a, s)); route.add(new THREE.QuadraticBezierCurve3(s, p, e)); a = e; } }
const RL = route.getLength(), MI = 3.4, SEG = 400, rGeo = new THREE.TubeGeometry(route, SEG, 0.0042, 12); const done = new THREE.Mesh(rGeo, std(0xaeb4ba)), todo = new THREE.Mesh(rGeo.clone(), std(RED, { emissive: RED, emissiveIntensity: 0.55 })); const through = new THREE.Mesh(todo.geometry, new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.4, depthTest: false, depthWrite: false })); through.renderOrder = 5; city.add(done, todo, through); // still faintly visible behind buildings
const mark = new THREE.Group(); { const c = car.light(0xf2f4f5); c.scale.setScalar(0.0085); mark.add(c); const r = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0014, 12, 72).rotateX(Math.PI / 2), glow(0xffffff)); r.position.y = 0.004; mark.add(r); mark.userData.ring = r; city.add(mark); }
{ const pin = new THREE.Group(), h = mesh(new THREE.SphereGeometry(0.011, 32, 24), std(0xffffff, { roughness: 0.3 })), c = mesh(new THREE.ConeGeometry(0.0085, 0.026, 32).rotateX(Math.PI), std(0xffffff, { roughness: 0.3 })); h.position.y = 0.036; c.position.y = 0.017; pin.add(h, c); pin.position.copy(PTS.at(-1)); pin.position.x -= 0.012; city.add(pin); G.map.userData.pin = pin; }
let trip = 0.1; const TURNS = PTS.slice(1, -1).map((p, i) => { let best = 0, bd = 9; for (let k = 0; k <= 600; k++) { const d = route.getPointAt(k / 600).distanceTo(p); if (d < bd) { bd = d; best = k / 600; } } const a = p.clone().sub(PTS[i]), b = PTS[i + 2].clone().sub(p); return { u: best, right: a.x * b.z - a.z * b.x > 0 }; });
function placeTrip() { const p = route.getPointAt(trip), d = route.getTangentAt(trip); mark.position.copy(p); mark.rotation.y = Math.atan2(-d.x, -d.z); const n = Math.floor(trip * SEG) * 72; done.geometry.setDrawRange(0, n); todo.geometry.setDrawRange(n, SEG * 72 - n); }

// ---- 3. arrows on the road ahead, at true scale from the driver's eye (1.3 m up)
const E = 0.158, ar = new THREE.Group(); ar.scale.setScalar(E); ar.position.y = 0.1161 - 1.3 * E; G.ar.add(ar);
const FAR = 62, street = new THREE.Group(); ar.add(street); const fz = (m) => fadeZ(m, -FAR * E * 0.45, -FAR * E * 0.95);
{ const g = new THREE.Mesh(new THREE.PlaneGeometry(60, 90, 60, 160).rotateX(-Math.PI / 2), fz(std(0x666b70, { roughness: 0.95 }))); g.position.z = -38; street.add(g); }
const TURN = 34; let adv = 0; // the crossing is this far ahead at the start
const block = new THREE.Group(); street.add(block);
{ const mk = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); block.add(o); return o; }, walk = fz(std(0xa3a8ad, { roughness: 0.9 })), white = fz(glow(0xdfe3e6));
  for (const s of [-1, 1]) for (const [z0, z1] of [[14, -TURN + 6], [-TURN - 6, -TURN - 60]]) { mk(new THREE.BoxGeometry(16, 0.16, z0 - z1, 16, 1, 80), walk, s * 13.6, 0.08, (z0 + z1) / 2); for (let z = z0 - 5; z > z1 + 4; z -= 9.5) { const h = 7 + rnd() * 12, m = fz(std([0x9aa3ab, 0xb0aaa1, 0x8f9aa3, 0xa8adb1][Math.floor(rnd() * 4)], { roughness: 0.7 })); mk(new THREE.BoxGeometry(8, h, 8.6, 4, 12, 12), m, s * 13.5, h / 2, z); for (let f = 0; f * 3 + 3.4 < h; f++) for (let q = -1; q <= 1; q++) mk(new THREE.BoxGeometry(0.1, 1.5, 1.5), fz(std(0x5d6871, { roughness: 0.2 })), s * 9.48, f * 3 + 2.2, z + q * 2.6); } }
  for (let z = 10; z > -TURN + 8; z -= 5) mk(new THREE.BoxGeometry(0.14, 0.02, 2.4), white, 0, 0.02, z); for (let x = -5; x <= 5; x += 1.1) mk(new THREE.BoxGeometry(0.55, 0.02, 2.6), white, x, 0.02, -TURN + 7.6); }
// lane position: we drive on the right, 1.8 m from the middle
street.position.x = -1.8;
const AP = [V(1.8, 0, 6), V(1.8, 0, -TURN + 5)], arc = new THREE.CurvePath(); arc.add(new THREE.LineCurve3(...AP)); arc.add(new THREE.QuadraticBezierCurve3(V(1.8, 0, -TURN + 5), V(1.8, 0, -TURN + 1.8), V(5, 0, -TURN + 1.8))); arc.add(new THREE.LineCurve3(V(5, 0, -TURN + 1.8), V(24, 0, -TURN + 1.8))); const AL = arc.getLength();
const chevS = new THREE.Shape([[-0.85, -0.45], [0, 0.4], [0.85, -0.45], [0.85, 0.15], [0, 1.0], [-0.85, 0.15]].map((p) => new THREE.Vector2(...p))), CH = 11, chev = new THREE.InstancedMesh(new THREE.ExtrudeGeometry(chevS, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }).translate(0, -0.27, 0), std(RED, { emissive: RED, emissiveIntensity: 0.6, roughness: 0.35 }), CH), QA = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, 0, 0)), QR = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)), QT = new THREE.Quaternion(); chev.frustumCulled = false; block.add(chev);
const lead = car.light(0xdfe2e4, fz); lead.traverse((o) => { o.castShadow = false; }); street.add(lead); const bracket = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.045, 12, 48, Math.PI * 0.9).rotateZ(Math.PI * 1.05).rotateX(-Math.PI / 2), glow(ICE)); bracket.position.set(0, 0.08, 2.9); lead.add(bracket);
{ const s = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 5.2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: '#include <common>\nvarying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * dxrView(modelMatrix * vec4(position, 1.), viewMatrix); }', fragmentShader: 'varying vec2 v; void main(){ gl_FragColor = vec4(.12, .13, .14, .5 * smoothstep(1., .5, length(v * v))); }' })); s.position.y = 0.03; lead.add(s); }
function tickAR(dt, s) {
  adv += dt * 6.2 * sm(TURN - 9 - adv, -1, 9); if (adv > TURN - 9.6) { arHold += dt; if (arHold > 1.6) { adv = 0; arHold = 0; } } block.position.z = adv;
  for (let i = 0; i < CH; i++) { const u = (adv + 12.5 + i * 3.2 + ((s * 2.2) % 3.2)) / AL, f = clamp((i + ((s * 2.2) % 3.2) / 3.2) / 1.2, 0, 1) * clamp((CH - i - ((s * 2.2) % 3.2) / 3.2) / 1.5, 0, 1); if (u >= 0.999) { chev.setMatrixAt(i, M.makeScale(0, 0, 0)); continue; } const p = arc.getPointAt(u), d = arc.getTangentAt(u); p.y = 0.55 + 0.35 * clamp(d.x, 0, 1); chev.setMatrixAt(i, M.compose(p, QT.copy(QA).slerp(QR, clamp(Math.atan2(d.x, -d.z) / (Math.PI / 2), 0, 1)), V(1, 1, 1).multiplyScalar(Math.max(0.001, f)))); } chev.instanceMatrix.needsUpdate = true;
  lead.position.set(1.8, 0, -17 - adv * 0.9);
}
let arHold = 0;

// ---- 4. the car
{ const c = car.hero; c.scale.setScalar(0.98 / 4.7); c.position.y = -0.12; G.car.add(c); const f = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.02, 160), std(0x8a8f95, { roughness: 0.32 })); f.position.y = -0.13; f.receiveShadow = true; const r = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.004, 12, 200).rotateX(Math.PI / 2), glow(RED)); r.position.y = -0.121; G.car.add(f, r); }
const PAINT = { Silver: 0x9aa1a8, Red: 0xa50d1c, Blue: 0x1c4a86, White: 0xdfe2e4 }; let paint = 'Silver', doors = false, swing = 0;
function setPaint(k) { paint = k; car.paint.color.setHex(PAINT[k]); } setPaint('Silver');

// ---- screens
const STEPS = [
  { id: 'drive', tab: 'Drive', title: 'See what the car sees', line: 'The red path shows where the car is about to go.', yaw: 0, pitch: 10, zoom: 1, focus: [0, 0, 0], back: 0 },
  { id: 'map', tab: 'Navigate', title: 'The city at a glance', line: 'Drag to look around the next turn.', yaw: 20, pitch: 50, zoom: 1.0, focus: [0, 0, 0], back: 0 },
  { id: 'ar', tab: 'Road view', title: 'Turn here', line: 'Arrows sit on the road at the real distance.', yaw: 0, pitch: 10, zoom: 1, focus: [0, 0, 0], back: 0 },
  { id: 'car', tab: 'Your car', title: 'Walk around it', line: 'Pick a color, open the doors and look inside.', yaw: 38, pitch: 14, zoom: 1.1, focus: [0, 0, 0], back: 0 },
];
let cur = 0, back = 0, touched = -1e9, last = performance.now(), at = last, phase = 0, auto = new URLSearchParams(location.search).has('attract'), beat = 0, nextLane = 6;
const row = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`, ft = (m) => { const f = m * 3.281; return f > 1000 ? (f / 5280).toFixed(1) + ' mi' : Math.max(0, Math.round(f / 50) * 50) + ' ft'; };
function facts() {
  const s = STEPS[cur].id; let h = '', big = '';
  if (s === 'drive') { big = `${Math.round(drv.speed)}<small>mph</small>`; h = row('Limit', '70 mph') + row('Car ahead', drv.gap < 60 ? ft(drv.gap) : 'Clear') + row('Charge', '82%'); }
  if (s === 'map') { const t = TURNS.find((q) => q.u > trip + 0.012), left = MI * (1 - trip); h = row(t ? (t.right ? 'Right turn in' : 'Left turn in') : 'Arriving in', ft((t ? t.u - trip : 1 - trip) * MI * 1609)) + row('Distance left', left.toFixed(1) + ' mi') + row('Arrival', `${Math.max(1, Math.round(left * 3.2))} min`); }
  if (s === 'ar') { big = `${Math.round(14 * clamp((TURN - 9 - adv) / 9, 0.15, 1))}<small>mph</small>`; h = row('Right turn in', Math.max(10, Math.round(((TURN - adv) * 3.281) / 10) * 10) + ' ft'); }
  if (s === 'car') h = row('Charge', '82%') + row('Range', '268 mi') + row('Tires', '42 psi');
  $('stats').innerHTML = h; $('big').innerHTML = big;
}
function buttons() {
  const s = STEPS[cur].id, mk = (t, f, on) => { const b = document.createElement('button'); b.textContent = t; if (on !== undefined) b.setAttribute('aria-pressed', String(on)); b.onclick = () => { f(); buttons(); }; return b; };
  $('tools').replaceChildren(...(s === 'drive' ? [mk('Change lane', changeLane)] : s === 'car' ? [...Object.keys(PAINT).map((k) => mk(k, () => setPaint(k), paint === k)), mk(doors ? 'Close doors' : 'Open doors', () => { doors = !doors; })] : []));
}
function show(i) {
  cur = (i + STEPS.length) % STEPS.length; const s = STEPS[cur]; $('name').textContent = s.title; $('line').textContent = s.line; back = s.back; phase = 0; at = performance.now(); document.body.dataset.view = s.id;
  for (const k in G) G[k].visible = k === s.id; if (s.id === 'ar') { adv = 0; arHold = 0; } sun.castShadow = s.id === 'map' || s.id === 'car'; { const c = sun.shadow.camera, w = s.id === 'map' ? 0.62 : s.id === 'drive' ? 0.5 : 0.62; c.left = c.bottom = -w; c.right = c.top = w; c.far = 2.4; c.updateProjectionMatrix(); sun.target.position.z = s.id === 'drive' ? -0.35 : 0; sun.position.set(-0.36, 0.8, 0.36 + sun.target.position.z); }
  viewer.setFocus(s.focus, { recentre: true }); goTo(viewer, s); facts(); buttons();
  $('steps').replaceChildren(...STEPS.map((x, j) => { const b = document.createElement('button'); b.textContent = x.tab; b.setAttribute('aria-pressed', String(j === cur)); b.onclick = () => show(j); return b; }));
}
addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); });
for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { touched = performance.now(); auto = false; }, { passive: true });
placeTrip(); show(0);
viewer.onTick = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000), s = now / 1000, st = STEPS[cur].id; last = now;
  viewer.depthOffset += (back - viewer.depthOffset) * Math.min(1, dt * 4); renderer.shadowMap.needsUpdate = true;
  if (st === 'drive') { tickDrive(dt, s); if ((nextLane -= dt) < 0) nextLane = changeLane() ? 9 : 1; }
  if (st === 'map') { trip += REDUCED ? 0 : dt * 0.011; if (trip > 0.985) trip = 0.02; placeTrip(); mark.userData.ring.scale.setScalar(1 + 0.08 * Math.sin(s * 3)); }
  if (st === 'ar') tickAR(dt, s);
  if (st === 'car' && Math.abs((doors ? 1 : 0) - swing) > 0.001) { swing += ((doors ? 1 : 0) - swing) * Math.min(1, dt * 3.5); car.openDoors(swing); }
  if ((beat += dt) > 0.25) { beat = 0; facts(); }
  if (!REDUCED && now - touched > 4000 && (st === 'map' || st === 'car')) { phase += dt; viewer.nudgePose({ yaw: (st === 'car' ? 9 : 5 * Math.cos(phase * 0.35)) * dt }); }
  if (!auto && touched > 0 && now - touched > 60000) auto = true;
  if (auto && now - at > 16000) show(cur + 1);
};
Object.assign(shell, { show, setPaint, changeLane, drv, others, TURNS, info: { turns: TURNS } });
warm(viewer);
await shell.start();
