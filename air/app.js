// Airline cabin: the airplane, a cutaway cabin where any seat can be picked, legroom side by side, and the window seat.
// Seat pitch and widest seat width are the airline's published 737 MAX 8 figures; which rows are which is an example.
import * as THREE from 'three';
import { makeJet } from '../jet.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boot, goTo, warm, $ } from '../common.js';

const V_H = 0.25, BG = '#5c7fc4', IN = 0.0254, EXTRA = 34 * IN, STD = 31.5 * IN;
const shell = await boot({ V_H, clearColor: BG, margin: 0.86, pitchLimit: [-10, 75] });
const { viewer, canvas } = shell, { scene, content, renderer } = viewer;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
scene.fog = new THREE.Fog(BG, 0.05, 0.3);

const sky = new THREE.Scene(); sky.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), [0x9fbbe8, 0x9fbbe8, 0xdfeaff, 0x5f7fb8, 0x9fbbe8, 0x9fbbe8].map((color) => new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }))));
const lamp = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.6, 7.8), side: THREE.DoubleSide })); lamp.position.set(-3, 4, 2); lamp.lookAt(0, 0, 0); sky.add(lamp);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(sky, 0.03).texture; scene.environmentIntensity = 0.9;
const sun = new THREE.DirectionalLight(0xfff1dc, 1.9); sun.position.set(-0.25, 0.5, 0.4); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -0.25, right: 0.25, top: 0.2, bottom: -0.2, near: 0.1, far: 1.2 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 4; sun.shadow.bias = -0.0006; scene.add(sun);

const [rowModel, lite] = await Promise.all([new GLTFLoader().loadAsync('../assets/models/hd-row.glb'), fetch('../assets/models/hd-row-lite.bin').then((r) => r.arrayBuffer())]), seat = rowModel.scene;
const { jet: plane, fans, left: leftWing } = makeJet(); plane.scale.setScalar(1 / 39.5);
const V = (...a) => new THREE.Vector3(...a), mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
const views = { plane: new THREE.Group(), cabin: new THREE.Group(), legroom: new THREE.Group(), seat: new THREE.Group() };
content.add(views.plane, views.cabin, views.legroom); scene.add(views.seat); // the window seat is fixed to the glass
viewer.fitTo([0, 0, 0], [1.1, 0.66, 0.8]);

// ---- clouds: soft cards, fixed to the glass
const cc = document.createElement('canvas'); cc.width = cc.height = 256; { const g = cc.getContext('2d'); let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) { const x = 60 + r() * 136, y = 105 + r() * 60 - Math.sin(((x - 60) / 136) * Math.PI) * 34, R = 22 + r() * 34, q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, 'rgba(255,255,255,.2)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); } }
const puff = new THREE.CanvasTexture(cc); puff.colorSpace = THREE.SRGBColorSpace;
const CL = Array.from({ length: 34 }, (_, i) => ({ x: Math.random() * 2 - 1, y: -0.13 + Math.random() * 0.1, z: -0.34 - (i / 34) * 0.7, s: 0.14 + Math.random() * 0.2 })).reverse();
const clouds = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.7), new THREE.MeshBasicMaterial({ map: puff, color: 0xd3e0f6, transparent: true, depthWrite: false, fog: false, opacity: 0.6 }), CL.length); clouds.frustumCulled = false; clouds.renderOrder = -1; scene.add(clouds);
const M = new THREE.Matrix4(), Q0 = new THREE.Quaternion();
function drift(s, speed) { CL.forEach((c, i) => { const k = 1 - c.z * 1.4, span = 0.42 * k; const x = ((((c.x * span + s * speed) % (2 * span)) + 3 * span) % (2 * span)) - span; clouds.setMatrixAt(i, M.compose(V(x, c.y * k, c.z), Q0, V(c.s * k, c.s * k, 1))); }); clouds.instanceMatrix.needsUpdate = true; }
drift(0, 0);

// ---- 1. the airplane
views.plane.add(plane);

// ---- the seat row, from the generated model, sized to three published 17.8 in seats plus armrests
let seatGeo, seatMat; seat.traverse((o) => { if (o.isMesh) { seatGeo = o.geometry.clone().applyMatrix4(o.matrixWorld).rotateY(-Math.PI / 2); seatMat = o.material; } });
// Calm the generated leather: shallower creases and an even blue, keeping seams and shading.
seatMat.normalScale.setScalar(0.4); seatMat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nfloat hide = smoothstep(.04, .12, diffuseColor.b - diffuseColor.r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.028, .17, .56) * (.75 + .9 * dot(diffuseColor.rgb, vec3(.2, .6, .2))), hide * .82);'); };
{ const b = new THREE.Box3().setFromBufferAttribute(seatGeo.attributes.position), W3 = 59 * IN, s = W3 / (b.max.x - b.min.x); seatGeo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2).scale(s, s, s); }
// Same row with a quarter of the triangles, for the full cabin.
const liteGeo = seatGeo.clone(); liteGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(lite), 1));
const AISLE = 0.5, W3 = 59 * IN, SX = AISLE / 2 + W3 / 2;

// ---- 2. the cabin
const TYPES = { extra: { name: 'Extra Legroom', pitch: '34 in', color: 0xffc72c }, preferred: { name: 'Preferred', pitch: '31–32 in', color: 0x8fd0ff }, standard: { name: 'Standard', pitch: '31–32 in', color: 0xdfe8fa } };
const typeOf = (r) => (r <= 5 || r === 14 || r === 15 ? 'extra' : r <= 12 ? 'preferred' : 'standard');
const cabin = new THREE.Group(), rows = []; let z = 0;
for (let r = 1; r <= 30; r++) { z += typeOf(r) === 'extra' ? EXTRA : STD; rows.push({ r, z, type: typeOf(r) }); }
const LEN = z + 1.2, seats = new THREE.InstancedMesh(liteGeo, seatMat, 60); seats.castShadow = seats.receiveShadow = true; seats.frustumCulled = false;
rows.forEach((w, i) => [-SX, SX].forEach((x, k) => seats.setMatrixAt(i * 2 + k, M.makeTranslation(x, 0, w.z)))); cabin.add(seats);
{ const half = SX + W3 / 2 + 0.05, add = (g, m, x, y, zz) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, zz); o.receiveShadow = true; cabin.add(o); return o; };
  add(new THREE.BoxGeometry(half * 2, 0.08, LEN, 6, 1, 60), mat(0x4d66a0, { roughness: 0.9 }), 0, -0.045, LEN / 2);
  add(new THREE.BoxGeometry(AISLE * 0.9, 0.012, LEN, 1, 1, 60), mat(0x3a5391, { roughness: 0.95 }), 0, 0.002, LEN / 2);
  for (const k in TYPES) { const list = rows.filter((w) => w.type === k), g = list.map((w) => new THREE.BoxGeometry(AISLE * 0.12, 0.014, 0.5).translate(-AISLE * 0.36, 0.01, w.z)).concat(list.map((w) => new THREE.BoxGeometry(AISLE * 0.12, 0.014, 0.5).translate(AISLE * 0.36, 0.01, w.z))); cabin.add(new THREE.Mesh(mergeGeometries(g), mat(TYPES[k].color, { emissive: TYPES[k].color, emissiveIntensity: 0.25 }))); }
  // Side walls with window openings, cut away above head height; the near one stops below the seats' arms.
  const n = Math.round(LEN / 0.54), p = LEN / n, panel = new THREE.Shape([[0, 0], [p, 0], [p, 1.42], [0, 1.42]].map((q) => new THREE.Vector2(...q))), hole = new THREE.Path(); hole.absellipse(p / 2, 0.98, 0.115, 0.165, 0, Math.PI * 2); panel.holes.push(hole);
  const one = new THREE.ExtrudeGeometry(panel, { depth: 0.06, bevelEnabled: false, curveSegments: 28 }), rim = new THREE.TorusGeometry(1, 0.13, 10, 40).scale(0.125, 0.175, 0.1);
  add(mergeGeometries(Array.from({ length: n }, (_, i) => one.clone().rotateY(-Math.PI / 2).translate(half + 0.06, 0, i * p))), mat(0xb9c8e6, { roughness: 0.8 }), 0, 0, 0);
  add(mergeGeometries(Array.from({ length: n }, (_, i) => rim.clone().rotateY(-Math.PI / 2).translate(half, 0.98, (i + 0.5) * p))), mat(0xd5dff2, { roughness: 0.6 }), 0, 0, 0);
  add(new THREE.BoxGeometry(0.06, 0.42, LEN, 1, 1, 60), mat(0xb9c8e6, { roughness: 0.8 }), -half - 0.03, 0.2, LEN / 2);
}
cabin.position.z = 0; views.cabin.add(cabin); const CS = 1 / 5.2; views.cabin.scale.setScalar(CS);
const letters = ['A', 'B', 'C', 'D', 'E', 'F'], seatX = (c) => (c < 3 ? -SX - W3 / 3 + (c * W3) / 3 : SX - W3 / 3 + ((c - 3) * W3) / 3);
const pick = new THREE.Group(), glow = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.32), new THREE.MeshStandardMaterial({ color: 0xffc72c, emissive: 0xffa800, emissiveIntensity: 0.7 })), pin = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 24).rotateX(Math.PI), glow.material); glow.position.y = 0.47; pin.position.y = 1.28; pick.add(glow, pin); cabin.add(pick);
let chosen = { r: 4, c: 0 };
function choose(r, c) { chosen = { r, c }; pick.position.set(seatX(c), 0, rows[r - 1].z); facts(); }
const hits = new THREE.InstancedMesh(new THREE.BoxGeometry(W3 / 3, 1.0, 0.6), new THREE.MeshBasicMaterial(), 180); hits.visible = false; hits.frustumCulled = false;
rows.forEach((w, i) => { for (let c = 0; c < 6; c++) hits.setMatrixAt(i * 6 + c, M.makeTranslation(seatX(c), 0.5, w.z)); }); hits.computeBoundingSphere(); cabin.add(hits);

// ---- 3. legroom: two pairs of rows at the published spacing
{ const g = views.legroom, base = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.08, 2.1, 20, 1, 12), mat(0x4d66a0, { roughness: 0.9 })); base.position.y = -0.045; base.receiveShadow = true; g.add(base);
  const m = new THREE.InstancedMesh(seatGeo, seatMat, 4); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); let i = 0;
  for (const [x, p, color] of [[-0.95, EXTRA, 0xffc72c], [0.95, STD, 0x8fb8f5]]) {
    m.setMatrixAt(i++, M.makeTranslation(x, 0, 0.45)); m.setMatrixAt(i++, M.makeTranslation(x, 0, 0.45 - p));
    const y = 0.66, bar = new THREE.Mesh(mergeGeometries([new THREE.BoxGeometry(0.035, 0.035, p), new THREE.BoxGeometry(0.16, 0.05, 0.03).translate(0, 0, p / 2), new THREE.BoxGeometry(0.16, 0.05, 0.03).translate(0, 0, -p / 2)]), mat(color, { emissive: color, emissiveIntensity: 0.3 })); bar.position.set(x + (x < 0 ? -0.84 : 0.84), y, 0.45 - p / 2); g.add(bar);
  }
  g.scale.setScalar(1 / 4.1); g.position.y = -0.1; }

// ---- 4. the window seat: a wall just behind the glass, the wing and clouds beyond it
const WY = -0.075, wing = new THREE.Group(); { const g = views.seat; let wall = null;
  // the airplane's own left wing, seen from a seat just behind it
  const S = 0.034; for (const m of leftWing) { const c = m.clone(); c.material = m.material.clone(); c.material.fog = false; wing.add(c); } wing.scale.setScalar(S); wing.position.set(-(19 - 21.6) * S, WY, -0.03); wing.rotation.x = 0.1; g.add(wing);
  const build = () => { if (wall) { g.remove(wall); wall.traverse((o) => o.geometry?.dispose()); } wall = new THREE.Group(); const a = canvas.clientWidth / canvas.clientHeight, X = V_H * a * 0.7, Y = V_H * 0.7;
    const outer = new THREE.Shape([[-X, -Y], [X, -Y], [X, Y], [-X, Y]].map((p) => new THREE.Vector2(...p))), oval = (rx, ry) => { const h = new THREE.Path(), r = rx * 0.82; h.moveTo(-rx, -ry + r); h.lineTo(-rx, ry - r); h.absarc(-rx + r, ry - r, r, Math.PI, Math.PI / 2, true); h.lineTo(rx - r, ry); h.absarc(rx - r, ry - r, r, Math.PI / 2, 0, true); h.lineTo(rx, -ry + r); h.absarc(rx - r, -ry + r, r, 0, -Math.PI / 2, true); h.lineTo(-rx + r, -ry); h.absarc(-rx + r, -ry + r, r, -Math.PI / 2, -Math.PI, true); return h; };
    outer.holes.push(oval(0.086, 0.106)); const ring = (rx, ry, w2, d, color, zz) => { const o = new THREE.Shape(oval(rx + w2, ry + w2).getPoints(24)); o.holes.push(oval(rx, ry)); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(o, { depth: d, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.003, bevelSegments: 5, curveSegments: 40 }), mat(color, { roughness: 0.5, fog: false })); m.position.z = zz; m.castShadow = m.receiveShadow = true; wall.add(m); };
    const p = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.008, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 4, curveSegments: 40 }), mat(0xc3d0ea, { roughness: 0.75, fog: false })); p.position.z = -0.014; p.receiveShadow = true; wall.add(p);
    ring(0.083, 0.103, 0.011, 0.012, 0xd5dff2, -0.008); ring(0.076, 0.096, 0.009, 0.02, 0xaebfe0, -0.034);
    const shade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.002), mat(0xd5dff2, { fog: false })); shade.position.set(0, 0.097, -0.024); wall.add(shade); g.add(wall); };
  build(); addEventListener('resize', build); }

// ---- views
const STEPS = [
  { id: 'plane', tab: 'The airplane', title: 'Walk around it before you board', line: 'Drag to turn it, or move your head to look along the wing.', yaw: 205, pitch: 12, zoom: 1.12, focus: [0, 0, 0], back: 0, drift: 0.02 },
  { id: 'cabin', tab: 'Choose a seat', title: 'See the cabin, not a seat map', line: 'Click any seat. Lean in to see what is around it.', yaw: 34, pitch: 36, zoom: 1.2, focus: [0, 0.08, 0.72], back: -0.015, drift: 0.004 },
  { id: 'legroom', tab: 'Legroom', title: 'Compare the space for your knees', line: 'Two pairs of rows, set at the published distances.', yaw: -52, pitch: 20, zoom: 1.02, focus: [0, 0, 0], back: 0, drift: 0.004 },
  { id: 'seat', tab: 'Window seat', title: 'The view from the window', line: 'Move your head to see more of the wing.', yaw: 0, pitch: 0, zoom: 1, focus: [0, 0, 0], back: 0, drift: 0.035 },
];
let cur = 0, back = 0, pan = 0, sky0 = 0, touched = -1e9, last = performance.now(), phase = 0, at = last;
let auto = new URLSearchParams(location.search).has('attract');
const row = (a, b, k) => `<dt>${k === undefined ? '' : `<i style="background:#${k.toString(16).padStart(6, '0')}"></i>`}${a}</dt><dd>${b}</dd>`;
function facts() {
  const s = STEPS[cur].id, w = rows[chosen.r - 1], t = TYPES[w.type], place = 'AF'.includes(letters[chosen.c]) ? 'Window' : 'CD'.includes(letters[chosen.c]) ? 'Aisle' : 'Middle';
  $('stats').innerHTML = s === 'cabin' ? row('Seat', chosen.r + letters[chosen.c]) + row(t.name, t.pitch, t.color) + row('Position', place)
    : s === 'legroom' ? row('Extra Legroom', '34 in', 0xffc72c) + row('Standard and Preferred', '31–32 in', 0x8fb8f5) + row('Widest seat', '17.8 in') : '';
}
function show(i) {
  cur = (i + STEPS.length) % STEPS.length; const s = STEPS[cur]; $('name').textContent = s.title; $('line').textContent = s.line; back = s.back; phase = 0; pan = 0; at = performance.now();
  for (const k in views) views[k].visible = k === s.id; clouds.visible = s.id === 'plane' || s.id === 'seat';
  viewer.setFocus(s.focus, { recentre: true }); goTo(viewer, s); facts();
  $('steps').replaceChildren(...STEPS.map((x, j) => { const b = document.createElement('button'); b.textContent = x.tab; b.setAttribute('aria-pressed', String(j === cur)); b.onclick = () => show(j); return b; }));
}
addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); });
for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { touched = performance.now(); auto = false; }, { passive: true });
const ray = new THREE.Raycaster(); let dx = 0, dy = 0;
canvas.addEventListener('pointerdown', (e) => { dx = e.clientX; dy = e.clientY; });
function pickAt(x, y) { const cam = viewer.monoCamera; cam.aspect = canvas.clientWidth / canvas.clientHeight; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); content.updateMatrixWorld(true);
  ray.setFromCamera(new THREE.Vector2((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2), cam); const h = ray.intersectObject(hits)[0]; if (h) choose(Math.floor(h.instanceId / 6) + 1, h.instanceId % 6); return chosen; }
canvas.addEventListener('pointerup', (e) => { if (STEPS[cur].id === 'cabin' && Math.hypot(e.clientX - dx, e.clientY - dy) < 6) pickAt(e.clientX, e.clientY); });
choose(4, 0); show(0);
viewer.onTick = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; const st = STEPS[cur], s = now / 1000;
  viewer.depthOffset += (back - viewer.depthOffset) * Math.min(1, dt * 4); renderer.shadowMap.needsUpdate = true;
  if (!REDUCED) {
    sky0 += dt * st.drift; if (clouds.visible) drift(sky0, 1);
    for (const f of fans) f.rotation.x -= dt * 9;
    plane.rotation.x = 0.05 * Math.sin(s * 0.5); plane.position.y = 0.008 * Math.sin(s * 0.8); wing.position.y = WY + 0.0012 * Math.sin(s * 2.1);
    pin.position.y = 1.28 + 0.05 * Math.sin(s * 3);
    if (now - touched > 4000) { phase += dt;
      if (st.id !== 'seat') viewer.nudgePose({ yaw: 7 * Math.cos(phase * 0.4) * dt });
      if (st.id === 'cabin') { pan = 1.35 * (1 - Math.cos(phase * 0.16)); cabin.position.z = -pan / CS; } } // glide down the aisle
  }
  if (!auto && touched > 0 && now - touched > 45000) auto = true;
  if (auto && now - at > 15000) show(cur + 1);
};
Object.assign(shell, { show, choose, pickAt, info: { rows: rows.length, seats: 180, tris: seatGeo.index.count / 3 } });
warm(viewer);
await shell.start();
