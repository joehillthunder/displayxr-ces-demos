// The Leia panel as a first class seat's own screen: film in real stereo, a flight map, a game, dining, the seat.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeJet } from '../jet.js';
import { boot, goTo, warm, $ } from '../common.js';

const V_H = 0.25, BG = '#4a6076';
const shell = await boot({ V_H, clearColor: BG, margin: 0.86, pitchLimit: [-30, 70] });
const { viewer, canvas } = shell, { scene, content, renderer } = viewer;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const V = (...a) => new THREE.Vector3(...a), std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });

const room = new THREE.Scene(); room.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: 0x5d6f82, side: THREE.BackSide })));
for (const [x, y, z, w, h, k] of [[-4, 2, 2, 1.2, 5, 9], [4, 1, 1, 0.8, 5, 6], [0, 4.6, 0, 5, 1.4, 8], [1, 0, 4.7, 0.5, 4, 5]]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k * 0.93, k * 0.82), side: THREE.DoubleSide })); l.position.set(x, y, z); l.lookAt(0, 0, 0); room.add(l); }
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.02).texture;
const sun = new THREE.DirectionalLight(0xfff0da, 1.8); sun.position.set(-0.3, 0.5, 0.45); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -0.22, right: 0.22, top: 0.18, bottom: -0.18, near: 0.1, far: 1.3 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.0008; scene.add(sun);
const mood = new THREE.PointLight(0xffc98a, 0.03, 0.8, 2); mood.position.set(0.14, 0.03, 0.05); scene.add(mood);
viewer.fitTo([0, 0, 0], [1.1, 0.7, 0.9]);

// A wall that glows softly behind everything; its colour follows the film or the mood light.
const wall = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.ShaderMaterial({ uniforms: { uA: { value: new THREE.Color(0x6d8499) }, uB: { value: new THREE.Color(0x3d5064) } }, depthWrite: false,
  vertexShader: '#include <common>\nvarying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * dxrView(modelMatrix * vec4(position, 1.), viewMatrix); }',
  fragmentShader: 'varying vec2 v; uniform vec3 uA, uB; void main(){ gl_FragColor = vec4(mix(uA, uB, smoothstep(0., 1., length(v * vec2(1., 1.5)) / .3)), 1.);\n#include <colorspace_fragment>\n}' })); wall.position.z = -0.16; wall.renderOrder = -5; scene.add(wall);
const glowA = new THREE.Color(0x6d8499), glowB = new THREE.Color(0x3d5064);

const G = Object.fromEntries(['suite', 'film', 'map', 'play', 'dining'].map((k) => [k, new THREE.Group()]));
content.add(G.suite, G.map, G.dining); scene.add(G.film, G.play); // film and game are fixed to the glass
const loader = new GLTFLoader();
async function model(name, size, group, floor) {
  const [g0, lite] = await Promise.all([loader.loadAsync(`../assets/models/${name}.glb`), fetch(`../assets/models/${name}-lite.bin`).then((r) => r.arrayBuffer())]), o = g0.scene;
  o.traverse((m) => { if (m.isMesh) m.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(lite), 1)); }); // same shape within 0.1%, far fewer triangles
  const b = new THREE.Box3().setFromObject(o, true), s = b.getSize(V()), c = b.getCenter(V()), g = new THREE.Group();
  o.position.sub(c); if (floor !== undefined) o.position.y += s.y / 2; g.add(o); g.scale.setScalar(size / Math.max(s.x, s.y, s.z)); if (floor !== undefined) g.position.y = floor;
  o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); group.add(g); return g;
}
await Promise.all([model('hd-suite', 0.9, G.suite, -0.3), model('hd-meal', 0.86, G.dining, -0.13)]);
const { jet, fans } = makeJet(); jet.scale.setScalar(0.1 / 39.5);

// ---- the seat
{ const f = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.025, 128), std(0x7c6a58, { roughness: 0.35 })); f.position.y = -0.315; f.receiveShadow = true; const r = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.006, 12, 160).rotateX(Math.PI / 2), std(0xd9b36a, { metalness: 1, roughness: 0.25 })); r.position.y = -0.303; G.suite.add(f, r); }
const MOODS = { Day: [0xfff4e4, 1.9, 0x8fc4ff, 0.02, 0x7f99b2], Dusk: [0xffb27a, 1.3, 0xff8a5a, 0.09, 0x94748a], Night: [0x9db4ff, 0.55, 0x6f8dff, 0.1, 0x566a96] };
let light = 'Day';
function setMood(k) { light = k; const [a, i, m, mi, w] = MOODS[k]; sun.color.setHex(a); sun.intensity = i; mood.color.setHex(m); mood.intensity = mi; glowA.setHex(w); glowB.setHex(w).multiplyScalar(0.55); scene.environmentIntensity = k === 'Night' ? 0.45 : k === 'Dusk' ? 0.7 : 1; }

// ---- the film: one picture per eye, on the glass
const video = Object.assign(document.createElement('video'), { src: '../assets/film/bbb-stereo-excerpt.mp4', loop: true, muted: true, playsInline: true, preload: 'auto' });
const START = 0; video.addEventListener('loadedmetadata', () => { video.currentTime = START; }, { once: true });
const vt = new THREE.VideoTexture(video); vt.minFilter = THREE.LinearFilter; let eye = 0;
const screenMat = new THREE.ShaderMaterial({ uniforms: { tV: { value: vt }, uEye: { value: 0 }, uShift: { value: 0 } },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  // top half is the left eye, bottom half the right
  fragmentShader: 'varying vec2 v; uniform sampler2D tV; uniform float uEye, uShift; void main(){ vec2 p = vec2(v.x + (uEye < .5 ? -uShift : uShift), clamp(v.y, .002, .998) * .5 + (uEye < .5 ? .5 : 0.)); gl_FragColor = vec4(texture2D(tV, p).rgb, 1.); }' });
const FW = 0.32, FH = (FW * 9) / 16, screen = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), screenMat); screen.position.y = 0.0195;
screen.onBeforeRender = () => { screenMat.uniforms.uEye.value = eye; screenMat.uniformsNeedUpdate = true; eye = 1; };
{ const o = 0.0018, sh = new THREE.Shape([[-FW / 2 - o, -FH / 2 - o], [FW / 2 + o, -FH / 2 - o], [FW / 2 + o, FH / 2 + o], [-FW / 2 - o, FH / 2 + o]].map((p) => new THREE.Vector2(...p))); sh.holes.push(new THREE.Path([[-FW / 2, -FH / 2], [-FW / 2, FH / 2], [FW / 2, FH / 2], [FW / 2, -FH / 2]].map((p) => new THREE.Vector2(...p))));
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 3 }), std(0xd9b36a, { metalness: 1, roughness: 0.3 })); m.position.set(0, 0.0195, -0.002); G.film.add(screen, m); }
const dot = document.createElement('canvas'); dot.width = dot.height = 4; const dg = dot.getContext('2d', { willReadFrequently: true });
function ambient() { if (video.readyState < 2) return; dg.drawImage(video, 0, 0, 4, 4); const d = dg.getImageData(0, 0, 4, 4).data; let r = 0, g = 0, b = 0; for (let i = 0; i < 64; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } glowA.setRGB(0.12 + r / 4080 * 0.7, 0.14 + g / 4080 * 0.7, 0.17 + b / 4080 * 0.7, THREE.SRGBColorSpace); glowB.copy(glowA).multiplyScalar(0.5); }

// ---- the flight map
const R = 0.4, geoV = (lat, lon, r = R) => { const a = THREE.MathUtils.degToRad(lat), o = THREE.MathUtils.degToRad(lon); return V(Math.cos(a) * Math.cos(o) * r, Math.sin(a) * r, -Math.cos(a) * Math.sin(o) * r); };
const earth = new THREE.Group(); G.map.add(earth);
{ const day = await new THREE.TextureLoader().loadAsync('../assets/earth/day.jpg'); day.colorSpace = THREE.SRGBColorSpace;
  // Brighten the deep ocean (near-black ghosts on this display) and make water shine.
  const mat = std(0xffffff, { map: day, roughness: 0.9 }); mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nfloat sea = smoothstep(.0008, .005, diffuseColor.b - diffuseColor.r) * (1. - smoothstep(.06, .2, diffuseColor.r)); diffuseColor.rgb = mix(diffuseColor.rgb * 1.7 + .012, vec3(.03, .115, .23) + diffuseColor.rgb * .9, sea);').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.95, .62, sea);'); };
  earth.add(new THREE.Mesh(new THREE.SphereGeometry(R, 192, 128), mat));
  earth.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.045, 96, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, vertexShader: '#include <common>\nvarying vec3 n, w; void main(){ vec4 m = dxrView(modelMatrix * vec4(position, 1.), viewMatrix); n = normalize(normalMatrix * normal); w = normalize(-m.xyz); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec3 n, w; void main(){ float f = pow(clamp(-dot(n, w) * 2.6, 0., 1.), 1.6); gl_FragColor = vec4(.62, .8, 1., f * .75); }' }))); }
const A = { lat: 37.72, lon: -122.22 }, B = { lat: 21.32, lon: -157.92 }, a0 = geoV(A.lat, A.lon, 1), b0 = geoV(B.lat, B.lon, 1), ang = a0.angleTo(b0), MILES = Math.round(ang * 3958.8);
const along = (u, o = V()) => { const s = Math.sin(ang); o.copy(a0).multiplyScalar(Math.sin((1 - u) * ang) / s).addScaledVector(b0, Math.sin(u * ang) / s); return o.normalize().multiplyScalar(R * (1.006 + 0.11 * Math.sin(Math.PI * u))); };
class Path extends THREE.Curve { getPoint(u, o) { return along(u, o); } }
const tube = new THREE.TubeGeometry(new Path(), 200, 0.0022, 10), flown = new THREE.Mesh(tube, std(0xffd98a, { emissive: 0xd99a2a, emissiveIntensity: 0.6 })), ahead = new THREE.Mesh(tube.clone(), std(0xc8d6e6, { roughness: 0.6 })); earth.add(flown, ahead);
for (const [p, c] of [[a0, 0xffd98a], [b0, 0xffffff]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 32), std(c, { emissive: c, emissiveIntensity: 0.35 })), ring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0014, 10, 48).rotateX(Math.PI / 2), m.material); m.add(ring); m.position.copy(p).multiplyScalar(R * 1.003); m.quaternion.setFromUnitVectors(V(0, 1, 0), p); earth.add(m); }
earth.add(jet); const mid = along(0.5).normalize(); // turn the globe so the route faces the viewer
const faceYaw = THREE.MathUtils.radToDeg(Math.atan2(-mid.x, mid.z)), facePitch = THREE.MathUtils.radToDeg(Math.asin(mid.y));
const jetM = new THREE.Matrix4(), JN = 1;
function placeJet(u) { const p = along(u), f = along(Math.min(1, u + 0.01)).sub(p).normalize(), up = p.clone().normalize(), s = V().crossVectors(f, up).normalize(); up.crossVectors(s, f); jet.position.copy(p).addScaledVector(up, 0.007); jet.quaternion.setFromRotationMatrix(jetM.makeBasis(f.multiplyScalar(JN), up, s.multiplyScalar(JN))); const n = Math.floor(u * 200) * 60; flown.geometry.setDrawRange(0, n); ahead.geometry.setDrawRange(n, 12000 - n); }
let trip = 0.34;

// ---- the game: steer a glider through rings
const glider = new THREE.Group(); { const g = new THREE.BufferGeometry(), P = [[0, 0, -1], [-0.8, 0.12, 0.6], [0, 0, 0.45], [0.8, 0.12, 0.6], [0, -0.26, 0.55]], F = [[0, 1, 2], [0, 2, 3], [0, 4, 1], [0, 3, 4], [1, 4, 2], [2, 4, 3]]; g.setAttribute('position', new THREE.Float32BufferAttribute(F.flatMap((f) => f.flatMap((i) => P[i])), 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, std(0xfaf3e4, { side: THREE.DoubleSide, roughness: 0.45, flatShading: true })); m.scale.setScalar(0.026); m.castShadow = true; glider.add(m); const trim = new THREE.Mesh(new THREE.ConeGeometry(0.0022, 0.012, 16).rotateX(-Math.PI / 2), std(0xe0573a)); trim.position.z = -0.025; glider.add(trim); G.play.add(glider); }
const RINGS = 7, ringGeo = new THREE.TorusGeometry(0.03, 0.0032, 20, 72), rings = Array.from({ length: RINGS }, () => { const m = new THREE.Mesh(ringGeo, std(0xe9b44c, { roughness: 0.3, metalness: 0.55, transparent: true })); G.play.add(m); return m; });
const SP = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.0016), std(0xffe2a0, { emissive: 0xffb84a, emissiveIntensity: 0.7 }), 90), sparks = Array.from({ length: 90 }, () => ({ p: V(0, 0, 9), v: V(), t: 9 })); SP.frustumCulled = false; G.play.add(SP);
{ const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,255,255,.5)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); var puff = new THREE.CanvasTexture(c); }
const mist = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.45), new THREE.MeshBasicMaterial({ map: puff, color: 0xb9cbdd, transparent: true, opacity: 0.5, depthWrite: false }), 26), MI = Array.from({ length: 26 }, () => ({ x: (Math.random() - 0.5) * 0.9, y: -0.05 - Math.random() * 0.16, z: Math.random(), s: 0.12 + Math.random() * 0.16 })); mist.frustumCulled = false; mist.renderOrder = -1; G.play.add(mist);
const game = { x: 0, y: 0, tx: 0, ty: 0, score: 0, streak: 0, best: 0, left: 60, on: false, n: 0 }, Q0 = new THREE.Quaternion(), M4 = new THREE.Matrix4(), QS = new THREE.Quaternion();
const lane = (r, z) => { const n = game.n++; r.position.set(0.095 * Math.sin(n * 1.13) * Math.cos(n * 0.37), 0.012 + 0.05 * Math.sin(n * 0.83 + 1), z); r.userData.done = false; r.scale.setScalar(1); r.material.color.setHex(0xe9b44c); };
function resetGame(on) { Object.assign(game, { score: 0, streak: 0, left: 60, on, n: 0 }); rings.forEach((r, i) => lane(r, -0.28 - i * 0.16)); facts(); }
const PLANE_Z = 0.03, steer = (e) => { game.tx = ((e.clientX / canvas.clientWidth) * 2 - 1) * 0.17; game.ty = (1 - (e.clientY / canvas.clientHeight) * 2) * 0.105; };
canvas.addEventListener('pointermove', (e) => { if (STEPS[cur].id === 'play' && !auto) steer(e); });
function tickGame(dt, s) {
  const next = rings.filter((r) => !r.userData.done && r.position.z < PLANE_Z).sort((a, b) => b.position.z - a.position.z)[0];
  if (!game.on && next) { game.tx = next.position.x; game.ty = next.position.y; } // flies itself until someone plays
  const k = 1 - Math.exp(-dt * (game.on ? 9 : 4)), vx = game.tx - game.x, vy = game.ty - game.y; game.x += vx * k; game.y += vy * k;
  glider.position.set(game.x, game.y + 0.0015 * Math.sin(s * 2.4), PLANE_Z); glider.rotation.set(0.12 + THREE.MathUtils.clamp(vy * 9, -0.6, 0.6), THREE.MathUtils.clamp(-vx * 5, -0.5, 0.5), THREE.MathUtils.clamp(-vx * 12, -1, 1));
  const speed = 0.17 + 0.0025 * Math.min(40, game.score);
  for (const r of rings) {
    const z0 = r.position.z; r.position.z += speed * dt; r.rotation.y = 0.18 * Math.sin(s + r.position.x * 30);
    if (!r.userData.done && z0 < PLANE_Z && r.position.z >= PLANE_Z) { r.userData.done = true; const hit = Math.hypot(r.position.x - game.x, r.position.y - game.y) < 0.027;
      if (hit) { r.material.color.setHex(0x9be0b4); let n = 0; for (const p of sparks) if (p.t > 1 && n++ < 26) { const a = Math.random() * 6.283; p.p.set(r.position.x + Math.cos(a) * 0.03, r.position.y + Math.sin(a) * 0.03, PLANE_Z); p.v.set(Math.cos(a) * 0.05, Math.sin(a) * 0.05, (Math.random() - 0.7) * 0.07); p.t = 0; } }
      if (game.on) { if (hit) { game.streak++; game.score += 1 + Math.floor(game.streak / 5); } else game.streak = 0; facts(); } }
    r.material.opacity = Math.min(1, (r.position.z + 1.1) * 2.5) * (1 - THREE.MathUtils.smoothstep(r.position.z, 0.04, 0.075));
    if (r.position.z > 0.08) lane(r, Math.min(...rings.map((q) => q.position.z)) - 0.16);
  }
  sparks.forEach((p, i) => { p.t += dt * 1.5; p.p.addScaledVector(p.v, dt); SP.setMatrixAt(i, M4.compose(p.p, QS.setFromAxisAngle(V(0, 1, 0), p.t * 5), V(1, 1, 1).multiplyScalar(Math.max(0, 1 - p.t)))); }); SP.instanceMatrix.needsUpdate = true;
  MI.forEach((m, i) => { m.z = (m.z + dt * speed * 0.7) % 1; const z = -0.95 + m.z * 0.85, f = Math.min(1, m.z * 4, (1 - m.z) * 5); mist.setMatrixAt(i, M4.compose(V(m.x * (1 - z), m.y * (1 - z), z), Q0, V(m.s * (1 - z) * 2, m.s * (1 - z) * 2, 1).multiplyScalar(Math.max(0.001, f)))); }); mist.instanceMatrix.needsUpdate = true;
  if (game.on) { const was = Math.ceil(game.left); game.left -= dt; if (Math.ceil(game.left) !== was) facts(); if (game.left <= 0) { game.on = false; game.left = 0; game.best = Math.max(game.best, game.score); facts(); buttons(); } }
}

// ---- screens
const STEPS = [
  { id: 'suite', tab: 'Suite', title: 'Your seat', line: 'Set the light. Drag to look around the suite.', yaw: -62, pitch: 20, zoom: 0.94, focus: [0, 0, 0], back: 0 },
  { id: 'film', tab: 'Film', title: 'Big Buck Bunny', line: 'Made in stereo, shown without glasses.', yaw: 0, pitch: 0, zoom: 1, focus: [0, 0, 0], back: 0 },
  { id: 'map', tab: 'Flight map', title: 'Oakland to Honolulu', line: 'Drag the globe to look around.', yaw: faceYaw, pitch: facePitch - 14, zoom: 1.12, focus: [0, 0, 0], back: -0.035 },
  { id: 'play', tab: 'Play', title: 'Ring glider', line: 'Move the pointer or your finger to fly through the rings.', yaw: 0, pitch: 0, zoom: 1, focus: [0, 0, 0], back: 0 },
  { id: 'dining', tab: 'Dining', title: 'Seared salmon', line: 'Roasted asparagus, lemon and herb sauce. Look around the plate before you choose.', yaw: -20, pitch: 34, zoom: 1.15, focus: [0, -0.02, 0], back: 0 },
];
let cur = 0, back = 0, touched = -1e9, last = performance.now(), at = last, phase = 0, blink = 0, tripTick = 0, auto = new URLSearchParams(location.search).has('attract');
const row = (a, b) => `<dt>${a}</dt><dd>${b}</dd>`, mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function facts() {
  const s = STEPS[cur].id; let h = '';
  if (s === 'map') { const m = Math.round(MILES * (1 - trip)); h = row('Distance left', m.toLocaleString('en-US') + ' mi') + row('Time left', `${Math.floor(m / 480)} h ${Math.round(((m / 480) % 1) * 60)} min`) + row('Ground speed', '480 mph') + row('Altitude', '36,000 ft'); }
  if (s === 'play') h = row('Score', game.score) + row('Streak', game.streak) + row('Time', mmss(Math.max(0, Math.ceil(game.left)))) + (game.best ? row('Best', game.best) : '');
  if (s === 'film') h = row('Time', video.duration ? `${mmss(video.currentTime)} / ${mmss(video.duration)}` : '…');
  $('stats').innerHTML = h;
}
function buttons() {
  const s = STEPS[cur].id, mk = (t, f, on) => { const b = document.createElement('button'); b.textContent = t; if (on !== undefined) b.setAttribute('aria-pressed', String(on)); b.onclick = () => { f(); buttons(); }; return b; };
  $('tools').replaceChildren(...(s === 'suite' ? Object.keys(MOODS).map((k) => mk(k, () => setMood(k), light === k))
    : s === 'film' ? [mk('Back 30 s', () => { video.currentTime = Math.max(0, video.currentTime - 30); }), mk(video.paused ? 'Play' : 'Pause', () => { video.paused ? video.play() : video.pause(); }), mk('Forward 30 s', () => { video.currentTime = Math.min(video.duration - 1, video.currentTime + 30); }), mk(video.muted ? 'Sound on' : 'Sound off', () => { video.muted = !video.muted; })]
    : s === 'play' ? [mk(game.on ? 'Start again' : 'Start', () => resetGame(true))] : []));
}
function show(i) {
  cur = (i + STEPS.length) % STEPS.length; const s = STEPS[cur]; $('name').textContent = s.title; $('line').textContent = s.line; back = s.back; phase = 0; at = performance.now(); document.body.dataset.view = s.id;
  for (const k in G) G[k].visible = k === s.id; sun.castShadow = s.id !== 'film';
  if (s.id === 'film') { video.play().catch(() => {}); } else video.pause();
  if (s.id === 'play') resetGame(false); if (s.id !== 'film') setMood(s.id === 'suite' ? light : 'Day');
  viewer.setFocus(s.focus, { recentre: true }); goTo(viewer, s); facts(); buttons();
  $('steps').replaceChildren(...STEPS.map((x, j) => { const b = document.createElement('button'); b.textContent = x.tab; b.setAttribute('aria-pressed', String(j === cur)); b.onclick = () => show(j); return b; }));
}
video.addEventListener('play', () => STEPS[cur].id === 'film' && buttons()); video.addEventListener('pause', () => STEPS[cur].id === 'film' && buttons());
addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); });
for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { touched = performance.now(); auto = false; }, { passive: true });
placeJet(trip); show(0);
viewer.onTick = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000), s = now / 1000, st = STEPS[cur]; last = now; eye = 0;
  viewer.depthOffset += (back - viewer.depthOffset) * Math.min(1, dt * 4); renderer.shadowMap.needsUpdate = true;
  const u = wall.material.uniforms, e = Math.min(1, dt * 2.5); u.uA.value.lerp(glowA, e); u.uB.value.lerp(glowB, e);
  if ((blink += dt) > 0.25) { blink = 0; if (st.id === 'film') { ambient(); facts(); } }
  if (st.id === 'play') tickGame(dt, s);
  if (st.id === 'map') { trip += REDUCED ? 0 : dt * 0.012; if (trip > 0.97) trip = 0.03; for (const f of fans) f.rotation.x -= dt * 9; placeJet(trip); if ((tripTick += dt) > 1) { tripTick = 0; facts(); } }
  if (!REDUCED && now - touched > 4000) { phase += dt; if (st.id === 'suite' || st.id === 'dining') viewer.nudgePose({ yaw: (st.id === 'dining' ? 12 : 9 * Math.cos(phase * 0.35)) * dt }); if (st.id === 'map') viewer.nudgePose({ yaw: 5 * Math.cos(phase * 0.4) * dt }); }
  if (!auto && touched > 0 && now - touched > 60000 && !game.on && (st.id !== 'film' || video.paused)) auto = true;
  if (auto && now - at > (st.id === 'film' ? 30000 : 15000)) show(cur + 1);
};
Object.assign(shell, { show, setMood, game, resetGame, video, screenMat, info: { MILES, rings: RINGS } });
warm(viewer);
await shell.start();
