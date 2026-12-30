// Half court to regulation size, in feet. Every shot is simulated live; no game data, teams or real players.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boot, goTo, $ } from '../common.js';
import { loadShot, makeFigure, makeSkeleton, held } from './mocap.js';
import { makeBall, makeHoop, makeNet, launch, step, shot, RIM_Y, BALL } from './hoop.js';

const V_H = 0.25, BG = '#2a4a86';
const shell = await boot({ V_H, clearColor: BG, margin: 0.92, pitchLimit: [-20, 80] });
const { viewer, canvas } = shell, { scene, content, renderer } = viewer;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Haze hides what would be too deep to look at comfortably.
scene.fog = new THREE.Fog(BG, 0.05, 0.3);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;

const env = new THREE.Scene(); env.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: 0x4a5f8c, side: THREE.BackSide })));
for (let i = -2; i <= 2; i++) for (const z of [-2, 0, 2]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 13.4, 12.4) })); l.position.set(i * 1.8, 4.8, z); env.add(l); }
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, 0.01).texture; scene.environmentIntensity = 0.75;
const sun = new THREE.DirectionalLight(0xfff4e4, 2.1); sun.position.set(-14, 46, 26); sun.target.position.set(0, 0, 16); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 110 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 3; sun.shadow.bias = -0.0004; content.add(sun, sun.target);

// ---- floor: 50 ft wide, baseline 5.25 ft behind the rim's centre, half-court line 47 ft from the baseline
const W = 58, L = 53, Z0 = -9, px = 40, c = document.createElement('canvas'); c.width = W * px; c.height = L * px; const g = c.getContext('2d');
const X = (x) => (x + W / 2) * px, Z = (z) => (z - Z0) * px;
g.fillStyle = '#23447f'; g.fillRect(0, 0, c.width, c.height);
g.save(); g.beginPath(); g.rect(X(-25), Z(-5.25), 50 * px, 47 * px); g.clip();
for (let x = -25, i = 0; x < 25; x += 0.25, i++) for (let z = -8 - ((i * 37) % 11) * 0.6; z < 43; z += 7) { const k = (Math.sin(i * 12.9 + z * 3.7) * 43758.5) % 1; g.fillStyle = `hsl(${31 + k * 3} ${52 + k * 6}% ${63 + k * 5}%)`; g.fillRect(X(x), Z(z), 0.25 * px + 1, 7 * px); g.fillStyle = 'rgba(90,50,15,.16)'; g.fillRect(X(x), Z(z), 1, 7 * px); }
g.fillStyle = 'rgba(29,66,138,.92)'; g.fillRect(X(-8), Z(-5.25), 16 * px, 19 * px);
g.fillStyle = 'rgba(200,16,46,.85)'; g.beginPath(); g.arc(X(0), Z(41.75), 6 * px, Math.PI, 0); g.fill(); g.restore();
g.strokeStyle = '#fff'; g.lineWidth = px / 6; g.strokeRect(X(-25), Z(-5.25), 50 * px, 47 * px); g.strokeRect(X(-8), Z(-5.25), 16 * px, 19 * px);
const arc = (x, z, r, a, b) => { g.beginPath(); g.arc(X(x), Z(z), r * px, a, b); g.stroke(); };
arc(0, 13.75, 6, 0, Math.PI * 2); arc(0, 0, 4, 0, Math.PI); arc(0, 41.75, 6, Math.PI, 0); arc(0, 41.75, 2, Math.PI, 0);
const meet = Math.sqrt(23.75 ** 2 - 22 ** 2), th = Math.atan2(meet, 22); arc(0, 0, 23.75, th, Math.PI - th);
for (const s of [-22, 22]) { g.beginPath(); g.moveTo(X(s), Z(-5.25)); g.lineTo(X(s), Z(meet)); g.stroke(); }
const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L, 90, 90).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 0.52 })); floor.position.set(0, 0, Z0 + L / 2); floor.receiveShadow = true;
const slab = new THREE.Mesh(new THREE.BoxGeometry(W, 1.6, L, 40, 1, 40), new THREE.MeshStandardMaterial({ color: 0x1b356a, roughness: 0.6 })); slab.position.set(0, -1.15, Z0 + L / 2);
const hoop = makeHoop(); content.add(floor, slab, hoop);
const net = makeNet(); content.add(net.mesh);

// ---- crowd: seated and standing people on raked rows. Kept close to the haze colour, because
// strong contrast this deep is what shows up as ghosting.
const near = { value: 0.0 }, clock = { value: 0 }, seats = [];
for (let r = 0; r < 9; r++) { const y = 0.6 + r * 1.75, o = r * 2.7;
  for (let x = -31 - o; x <= 31 + o; x += 1.85) seats.push([x, y, Z0 - 5 - o, 0]);
  for (let z = Z0 - 3 - o; z < 42; z += 1.85) seats.push([-33 - o, y, z, Math.PI / 2], [33 + o, y, z, -Math.PI / 2]); }
const part = (g, x, y, z, rx = 0, rz = 0) => g.rotateX(rx).rotateZ(rz).translate(x, y, z);
const body = (up) => mergeGeometries([part(new THREE.CapsuleGeometry(0.42, 0.95, 6, 16).scale(1.18, 1, 0.72), 0, 1.15, 0), part(new THREE.CapsuleGeometry(0.2, 1.1, 4, 10), 0.25, 0.4, 0.55, Math.PI / 2), part(new THREE.CapsuleGeometry(0.2, 1.1, 4, 10), -0.25, 0.4, 0.55, Math.PI / 2),
  ...(up ? [part(new THREE.CapsuleGeometry(0.13, 1.25, 4, 10), 0.78, 2.35, 0, 0, -0.32), part(new THREE.CapsuleGeometry(0.13, 1.25, 4, 10), -0.78, 2.35, 0, 0, 0.32)] : [part(new THREE.CapsuleGeometry(0.13, 0.95, 4, 10), 0.6, 1.05, 0.2, -0.5, 0.12), part(new THREE.CapsuleGeometry(0.13, 0.95, 4, 10), -0.6, 1.05, 0.2, -0.5, -0.12)])]);
const head = mergeGeometries([part(new THREE.SphereGeometry(0.36, 20, 16).scale(0.86, 1.1, 0.95), 0, 2.32, 0.03), part(new THREE.CylinderGeometry(0.14, 0.17, 0.3, 12), 0, 1.92, 0)]);
const crowdMat = () => { const m = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.7 }); m.onBeforeCompile = (s) => { s.uniforms.uNear = near; s.uniforms.uT = clock;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vZ; uniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat id = instanceMatrix[3].x * 7.1 + instanceMatrix[3].z * 3.3; transformed.y += .16 * max(0., sin(uT * (2. + fract(id)) + id));').replace('#include <project_vertex>', '#include <project_vertex>\nvZ = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).z;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vZ; uniform float uNear;').replace('#include <opaque_fragment>', 'if (vZ > uNear) discard;\n#include <opaque_fragment>'); }; return m; };
const M = new THREE.Matrix4(), SH = [0x35548f, 0x3f5f9b, 0x5a4f80, 0x5670a5, 0x31508c, 0x6a78a0].map((h) => new THREE.Color(h)), SK = [0x8d8096, 0x6f6780, 0x5a5570, 0x7d7389].map((h) => new THREE.Color(h));
const crowd = new THREE.Group(); content.add(crowd);
for (const up of [false, true]) { const who = seats.filter((_, i) => ((i * 13 + (i >> 4)) % 6 === 0) === up); for (const [g, pal] of [[body(up), SH], [head, SK]]) { const m = new THREE.InstancedMesh(g, crowdMat(), who.length); m.frustumCulled = false;
  who.forEach((s, i) => { M.makeRotationY(s[3] + Math.sin(i * 5.3) * 0.25).setPosition(s[0] + Math.sin(i * 9.1) * 0.2, s[1], s[2]); m.setMatrixAt(i, M); m.setColorAt(i, pal[(i * 7 + (i >> 3)) % pal.length]); }); crowd.add(m); } }

// ---- players: a recorded jump shot on two rigged figures, and the recording on its own
const rec = await loadShot('../assets/mocap/06_15.bvh');
const [shooter, defender] = await Promise.all(['blue', 'white'].map((k) => makeFigure(`../assets/models/rig-${k}.glb`, rec)));
const bare = makeSkeleton(rec), handBall = makeBall(), bareBall = makeBall(); content.add(shooter.group, defender.group, bare.group, handBall, bareBall); handBall.visible = bareBall.visible = false;
let play = null; // { i: frame, shot: launched yet }

// ---- sample shot chart: 64 simulated attempts, with aim error; made or missed is whatever the physics gives
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283 * rnd());
const MADE = new THREE.Color(0xffd23f), MISS = new THREE.Color(0x8fa9d8), chart = new THREE.Group(), draw = { value: 0 }, log = [];
const tubeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
tubeMat.onBeforeCompile = (s) => { s.uniforms.uDraw = draw; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aS; varying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS + uv.x;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vS; uniform float uDraw;').replace('#include <opaque_fragment>', 'if (vS > uDraw) discard; outgoingLight += diffuseColor.rgb * (.25 + 1.2 * smoothstep(uDraw - .12, uDraw, vS));\n#include <opaque_fragment>'); };
const spots = [];
while (spots.length < 64) { const three = rnd() < 0.5, a = rnd() * Math.PI, r = three ? 24.4 + rnd() * 2.2 : 4 + rnd() * 15, x = Math.cos(a) * r, z = Math.sin(a) * r * (three ? 1 : 0.9); if (Math.abs(x) < 24 && z < 32) spots.push(new THREE.Vector3(x, 7.6 + rnd(), z)); }
spots.forEach((from, i) => {
  const s = shot(from, launch(from, 47 + rnd() * 8, gauss() * 0.011, gauss() * 0.013)), pts = [from.clone()];
  for (let k = 0; k < 900 && !s.floor && !(s.made && s.p.y < 8.6); k++) { step(s, 1 / 240); if (k % 8 === 0) pts.push(s.p.clone()); } pts.push(s.p.clone());
  const col = s.made ? MADE : MISS, geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, s.made ? 0.11 : 0.06, 6), n = geo.attributes.position.count, C = new Float32Array(n * 3), S = new Float32Array(n).fill(i * 0.05);
  for (let k = 0; k < n; k++) col.toArray(C, k * 3); geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setAttribute('aS', new THREE.BufferAttribute(S, 1));
  const m = new THREE.Mesh(geo, tubeMat); m.castShadow = s.made; chart.add(m);
  const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.14, 24), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })); dot.position.set(from.x, 0.08, from.z); dot.castShadow = true; chart.add(dot); log.push({ from, made: s.made });
});
content.add(chart);
const madeN = log.filter((l) => l.made).length;

// ---- live balls
const live = [], pool = Array.from({ length: 4 }, () => { const b = makeBall(); b.visible = false; content.add(b); return b; });
const ghosts = Array.from({ length: 26 }, () => { const b = new THREE.Mesh(pool[0].geometry, new THREE.MeshStandardMaterial({ color: 0xf08a4a, transparent: true, opacity: 0.32, roughness: 0.6, depthWrite: false })); b.visible = false; b.renderOrder = 4; content.add(b); return b; });
let stats = null, ghostI = 0;
function shoot(from, miss = false) {
  const deg = 48 + Math.random() * 6, over = miss ? (Math.random() < 0.5 ? 0.028 : -0.026) : (Math.random() - 0.5) * 0.004, v = launch(from, deg, over, miss ? 0.012 : 0), s = shot(from, v);
  const mesh = pool.find((b) => !live.some((l) => l.mesh === b)) || live.shift().mesh; mesh.visible = true; live.push({ s, mesh, axis: new THREE.Vector3(v.z, 0, -v.x).normalize(), last: 0 });
  const down = Math.sqrt(Math.max(0, v.y ** 2 - 2 * 32.174 * (RIM_Y - from.y))); // vertical speed at rim height
  stats = { s, deg, speed: v.length(), apex: from.y + v.y ** 2 / (2 * 32.174), entry: THREE.MathUtils.radToDeg(Math.atan2(down, Math.hypot(v.x, v.z))), dist: Math.hypot(from.x, from.z) };
  ghosts.forEach((b) => { b.visible = false; }); ghostI = 0; card(); return s;
}
function card() {
  const s = STEPS[cur]; if (s.id === 'chart') { $('stats').innerHTML = `<dt>Attempts</dt><dd>${log.length}</dd><dt>Made</dt><dd>${madeN}</dd>`; return; }
  if (s.id === 'track') { const f = rec.facts, w = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`; $('stats').innerHTML = w('Release height', f.release.toFixed(1) + ' ft') + w('Hips rise', f.rise.toFixed(0) + ' in') + w('Deepest knee', f.knee.toFixed(0) + '°') + w('Elbow at release', f.elbow.toFixed(0) + '°'); return; }
  if (!stats) { $('stats').textContent = ''; return; }
  const row = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`, r = stats.s;
  $('stats').innerHTML = row('Distance', stats.dist.toFixed(1) + ' ft') + row('Launch', stats.deg.toFixed(0) + '°') + row('Speed', (stats.speed * 0.681818).toFixed(1) + ' mph') + row('Peak', stats.apex.toFixed(1) + ' ft') + row('Entry', stats.entry.toFixed(0) + '°') + row('Result', r.made ? 'Made' : r.floor ? 'Missed' : '…');
}

// ---- views
const STEPS = [
  { id: 'chart', tab: 'Shot chart', title: 'Every arc, at its real height', line: 'Gold arcs went in. Lean to follow one from the floor to the rim. Click the court to take a shot.', yaw: 0, pitch: 34, zoom: 1.0, focus: [0, 5, 13], back: -0.02, speed: 1 },
  { id: 'shot', tab: 'The shot', title: 'Freeze a shot in the air', line: 'Both players move from one recorded jump shot. The ball leaves a copy of itself every tenth of a second.', yaw: 55, pitch: 8, zoom: 2.05, focus: [-7, 6.6, 9.6], back: -0.01, speed: 0.45 },
  { id: 'track', tab: 'Motion capture', title: 'Read the movement, joint by joint', line: `${rec.facts.joints} joints recorded from a real person. Move your head to see the shot from any side.`, yaw: 72, pitch: 6, zoom: 4.1, focus: [0, 4.1, 15.2], back: 0, speed: 0.4 },
  { id: 'rim', tab: 'At the rim', title: 'From behind the glass', line: 'The shot comes straight at you. The net moves with the ball.', yaw: 180, pitch: 30, zoom: 4.6, focus: [0, 10.4, 0.4], back: 0.005, speed: 0.3, haze: 0.5 },
];
const SPOT = new THREE.Vector3(-12, 0, 18);
let cur = 0, back = 0, slow = true, wait = 0, touched = -1e9, last = performance.now(), acc = 0, phase = 0, n = 0;
const attractMode = new URLSearchParams(location.search).has('attract'); let auto = attractMode, at = performance.now();
function show(i) {
  cur = (i + STEPS.length) % STEPS.length; const s = STEPS[cur]; $('name').textContent = s.title; $('line').textContent = s.line; back = s.back; phase = 0; scene.fog.far = s.haze || 0.3; at = performance.now();
  live.splice(0).forEach((l) => { l.mesh.visible = false; }); ghosts.forEach((b) => { b.visible = false; }); stats = null; wait = 0.8; draw.value = 0;
  chart.visible = s.id === 'chart'; hoop.userData.support.visible = s.id !== 'rim'; play = null; handBall.visible = bareBall.visible = false; shooter.group.visible = s.id === 'shot' || s.id === 'track'; defender.group.visible = s.id === 'shot'; bare.group.visible = s.id === 'track'; hoop.visible = net.mesh.visible = s.id !== 'track'; stage(s.id);
  viewer.setFocus(s.focus, { recentre: true }); goTo(viewer, s); card();
  $('steps').replaceChildren(...STEPS.map((x, j) => { const b = document.createElement('button'); b.textContent = x.tab; b.setAttribute('aria-pressed', String(j === cur)); b.onclick = () => show(j); return b; }));
}
function stage(id) { // stand the shooter facing the rim; in the capture view the recording plays beside the figure
  const p = id === 'track' ? new THREE.Vector3(0, 0, 15) : SPOT, yaw = Math.atan2(p.x, p.z), d = new THREE.Vector3(-p.x, 0, -p.z).normalize();
  shooter.group.position.copy(p); shooter.group.rotation.y = yaw; if (id === 'track') shooter.group.position.z = 18;
  bare.group.position.set(0, 0, 12.6); bare.group.rotation.y = 0;
  defender.group.position.copy(p).addScaledVector(d, 4.6); defender.group.rotation.y = yaw + Math.PI;
  pose(rec.from);
}
const inWorld = (g, v) => v.applyAxisAngle(UP, g.rotation.y).add(g.position), UP = new THREE.Vector3(0, 1, 0), HB = new THREE.Vector3();
function pose(i) {
  if (shooter.group.visible) shooter.pose(i); if (bare.group.visible) bare.pose(i);
  if (defender.group.visible) defender.pose(Math.max(rec.from, i - 9)); // a beat late, as a defender would be
}
const next = () => { const s = STEPS[cur]; n++;
  if (s.id === 'shot' || s.id === 'track') play = { i: rec.from, shot: false, miss: n % 4 === 0 }; else if (s.id === 'rim') { const a = 0.5 + Math.random() * 2.1; shoot(new THREE.Vector3(Math.cos(a) * 21, 8.6, Math.sin(a) * 21), n % 4 === 3); }
  else shoot(log[(n * 7) % log.length].from); };
$('shoot').onclick = () => { next(); wait = 6; };
$('slow').onclick = () => { slow = !slow; $('slow').setAttribute('aria-pressed', String(slow)); };
addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); if (e.key === ' ') { e.preventDefault(); $('shoot').click(); } });
const ray = new THREE.Raycaster(); let dx = 0, dy = 0;
for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { touched = performance.now(); auto = false; }, { passive: true });
canvas.addEventListener('pointerdown', (e) => { dx = e.clientX; dy = e.clientY; });
canvas.addEventListener('pointerup', (e) => { // a click, not a drag: shoot from that spot
  if (Math.hypot(e.clientX - dx, e.clientY - dy) > 6 || cur !== 0) return;
  const cam = viewer.monoCamera; cam.aspect = canvas.clientWidth / canvas.clientHeight; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2((e.clientX / canvas.clientWidth) * 2 - 1, 1 - (e.clientY / canvas.clientHeight) * 2), cam); const h = ray.intersectObject(floor)[0];
  if (h) { const p = content.worldToLocal(h.point.clone()); if (Math.hypot(p.x, p.z) > 3) { shoot(p.setY(8.4)); wait = 7; } }
});
const DT = 1 / 240, balls = [];
show(0);
viewer.onTick = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; const st = STEPS[cur];
  viewer.depthOffset += (back - viewer.depthOffset) * Math.min(1, dt * 4); clock.value = REDUCED ? 0 : now / 1000;
  draw.value = REDUCED ? 99 : Math.min(99, draw.value + dt * 0.9);
  if (play && play.i < rec.to) {
    play.i = Math.min(rec.to, play.i + dt * 60 * (slow ? st.speed : 1)); pose(play.i);
    const track = st.id === 'track', d = dt * (slow ? st.speed : 1);
    if (play.i < rec.rel) {
      content.worldToLocal(shooter.hands(HB)); handBall.position.copy(HB); handBall.visible = true;
      if (track) { bareBall.position.copy(inWorld(bare.group, held(rec, play.i, new THREE.Vector3()))); bareBall.visible = true; }
    } else if (!play.shot) {
      play.shot = true;
      if (track) play.fly = [handBall, bareBall].map((b) => [b, shot(b.position, launch(b.position, 50))]); else { shoot(HB.clone(), play.miss); handBall.visible = false; }
    }
    if (play.fly) for (const [b, s] of play.fly) { step(s, d); b.position.copy(s.p); b.visible = play.i < rec.rel + 40; }
  }
  acc += dt * (slow ? st.speed : 1); let changed = false;
  while (acc > DT) { acc -= DT; balls.length = 0; for (const l of live) { const was = l.s.made || l.s.floor; step(l.s, DT); balls.push(l.s.p); if (!was && (l.s.made || l.s.floor)) changed = true;
      if (st.id === 'shot' && !l.s.floor && l.s === stats?.s && l.s.t - l.last >= 0.1 && !l.s.made && ghostI < ghosts.length) { l.last += 0.1; const q = ghosts[ghostI++]; q.visible = true; q.position.copy(l.s.p); } }
    net.step(DT, balls); }
  net.draw(); if (changed) card();
  for (const l of [...live]) { l.mesh.position.copy(l.s.p); if (!l.s.floor) l.mesh.rotateOnWorldAxis(l.axis, -dt * (slow ? st.speed : 1) * 12); if (l.s.t > 4.2) { l.mesh.visible = false; live.splice(live.indexOf(l), 1); } }
  if (!REDUCED && (wait -= dt) < 0) { next(); wait = st.id === 'chart' ? 2.6 : st.id === 'shot' ? 9.5 : st.id === 'track' ? (rec.to - rec.from) / 60 / (slow ? st.speed : 1) + 1.2 : 3.1 / (slow ? st.speed : 1); }
  if (!REDUCED && now - touched > 4000) { phase += dt; viewer.nudgePose({ yaw: (st.id === 'rim' ? 3 : 6) * Math.cos(phase * 0.45) * dt }); }
  if (!auto && now - touched > 45000 && touched > 0) auto = true;
  if (auto && now - at > 16000) show(cur + 1);
  renderer.shadowMap.needsUpdate = true;
};
viewer.fitTo([0, 4, 15], [50, 14, 47]); show(0);
Object.assign(shell, { show, shoot, info: { made: madeN, shots: log.length, facts: rec.facts }, last: () => stats && { made: stats.s.made, entry: stats.entry, apex: stats.apex } });
await shell.start();
