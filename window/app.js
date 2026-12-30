// Store window: products on one plinth, a true 2D/3D panel switch, finishes, actual size, own GLB.
// Unattended for 25 s it runs as a window display; any touch or key gives control back.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { boot, goTo, $ } from '../common.js';
import { makeRoom, makeRibbon, makeDust, makeSwarm, samplePoints, studio, dissolve, mirror } from './set.js';

const V_H = 0.25;
const shell = await boot({ V_H, clearColor: '#7a2a2e', margin: 0.68, pitchLimit: [0, 0] });
const { viewer, canvas } = shell;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- light and set -----------------------------------------------------------------------------
// The room is fixed to the glass and only the pedestal turns, so the display reads as a real window.
const renderer = viewer.renderer, scene = viewer.scene;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // once per frame, not once per eye
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(studio(), 0.02).texture;
scene.environmentIntensity = 0.85;
const key = new THREE.SpotLight(0xffe9cf, 1.5, 0, 0.42, 0.7, 0);
key.position.set(-0.16, 0.34, 0.3); key.target.position.set(0, -0.02, -0.03); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 0.1; key.shadow.camera.far = 0.9; key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.0006;
scene.add(key, key.target);

const R = 0.62;
const stage = new THREE.Group(); viewer.content.add(stage); // pedestal and product; rises for low products
const stone = new THREE.MeshStandardMaterial({ color: 0xb98d7c, roughness: 0.32, metalness: 0.05 });
const column = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 6, 128, 1, true), stone);
column.position.y = -3.02; column.receiveShadow = true;
const lip = new THREE.Mesh(new THREE.TorusGeometry(R - 0.006, 0.014, 16, 160).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd8a45a, metalness: 1, roughness: 0.22 }));
lip.position.y = -0.012;
// The top is drawn without depth so the mirrored product can be laid over it as a reflection.
const top = new THREE.Mesh(new THREE.CircleGeometry(R - 0.006, 128).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc79a88, roughness: 0.3, transparent: true, depthWrite: false }));
top.renderOrder = 1; top.receiveShadow = true;
stage.add(column, lip, top);
// About a third of the pedestal's depth comes out of the glass.
viewer.fitTo([0, 0.4, 0], [1.24, 1.12, 1.24], { screenPlaneZ: R / 3 });
let room = null;
const buildRoom = () => { if (room) { scene.remove(room.group); room.dispose(); } room = makeRoom(V_H, canvas.clientWidth / canvas.clientHeight); scene.add(room.group); };
buildRoom(); addEventListener('resize', buildRoom);
const ribbon = makeRibbon(); scene.add(ribbon.mesh);
const dust = makeDust(V_H); scene.add(dust.points);
const swarm = makeSwarm(); stage.add(swarm.points);

// ---- products ----------------------------------------------------------------------------------
const loader = new GLTFLoader();
// realM = the longest side in metres, for "Actual size". The watch and shoe files carry no true
// scale, so theirs are typical sizes, not measurements.
const PRODUCTS = [
  { name: 'Eyewear', url: '../assets/models/SunglassesKhronos.glb', line: 'Lens colour shifts as you move.', yaw: -28, pitch: 12,
    tints: [['Black', 0x15130f, 0x39424a], ['Tortoise', 0x4a2612, 0x7a4a22], ['Bottle green', 0x12321f, 0x2d6048]] },
  { name: 'Watch', url: '../assets/models/ChronographWatch.glb', line: 'Look around the case to see the strap behind it.', yaw: -24, pitch: 10, unitM: 0.01,
    labels: { 'Surgical White': 'White', 'Midnight Gold': 'Black and gold', 'Commerce Green': 'Green', 'Khronos Red': 'Red' }, first: 'Midnight Gold' },
  { name: 'Shoe', url: '../assets/models/MaterialsVariantsShoe.glb', line: 'One model, three finishes, changed live.', yaw: -35, pitch: 14, realM: 0.29,
    labels: { midnight: 'Midnight', beach: 'Beach', street: 'Street' } },
];

function solidGlass(root) {
  // Real transmission needs an extra scene pass per eye; tinted alpha reads the same here.
  root.traverse((o) => {
    if (!o.isMesh || !o.material.transmission) return;
    const lens = /lens/i.test(o.material.name);
    o.material = o.material.clone();
    Object.assign(o.material, { transmission: 0, thickness: 0, transparent: true, opacity: lens ? 0.72 : 0.12, depthWrite: false });
  });
}

async function build(gltf, p) {
  const root = gltf.scene;
  solidGlass(root);
  const box = new THREE.Box3().setFromObject(root, true), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const long = Math.max(size.x, size.y, size.z);
  // Fits the plinth when turned, and the frame's height.
  const s = Math.min((2 * R * 0.94) / Math.hypot(size.x, size.z), 0.88 / size.y);
  const holder = new THREE.Group();
  root.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
  holder.add(root); holder.scale.setScalar(s); holder.position.y = 0.004; holder.visible = false;
  stage.add(holder);
  p.holder = holder; p.s = s; p.h = size.y * s; p.foot = [size.x * s * 1.25, size.z * s * 1.25];
  p.metresPerUnit = (p.realM ? p.realM / long : p.unitM || 1) / s; // real metres per content unit
  p.finishes = [];
  const names = gltf.userData.gltfExtensions?.KHR_materials_variants?.variants?.map((v) => v.name) || [];
  if (names.length) {
    const jobs = [];
    root.traverse((o) => {
      const ext = o.isMesh && o.userData.gltfExtensions?.KHR_materials_variants;
      if (!ext) return;
      for (const m of ext.mappings) jobs.push(gltf.parser.getDependency('material', m.material).then((mat) => {
        gltf.parser.assignFinalMaterial(Object.assign(o, { material: mat }));
        for (const v of m.variants) (o.userData.byVariant ||= {})[v] = o.material;
      }));
    });
    for (const j of jobs) await j;
    p.finishes = names.map((n, i) => ({ id: n, label: p.labels?.[n] || n,
      apply: () => root.traverse((o) => { if (o.userData.byVariant?.[i]) o.material = o.userData.byVariant[i]; }) }));
  } else if (p.tints) {
    p.finishes = p.tints.map(([label, frame, lens]) => ({ id: label, label,
      apply: () => root.traverse((o) => { if (o.isMesh) o.material.color.setHex(/lens/i.test(o.material.name) ? lens : frame); }) }));
  }
  const first = p.finishes.find((f) => f.id === p.first) || p.finishes[0];
  if (first) { first.apply(); p.current = first.id; }
  p.cut = { value: 0 };
  root.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = !o.material.transparent; o.renderOrder = 4; for (const m of Object.values(o.userData.byVariant || { m: o.material })) dissolve(m, p.cut); } });
  p.mirror = mirror(holder, p.cut); stage.add(p.mirror.group);
  p.cloud = samplePoints(holder, stage);
}
// Products added by tripo_assets.py go first; one that fails to load is left out.
const extra = await fetch('../assets/models/extra.json').then((r) => r.json()).catch(() => []);
PRODUCTS.unshift(...extra.filter((p) => !p.hidden));
const loaded = await Promise.all(PRODUCTS.map((p) => loader.loadAsync(p.url).then((g) => build(g, p)).then(() => true, (e) => { console.warn(p.name, e); return false; })));
for (let i = PRODUCTS.length; i--;) if (!loaded[i]) PRODUCTS.splice(i, 1);

// ---- UI ----------------------------------------------------------------------------------------
let cur = null, next = null, t = 1, actual = false, screenH = 0, lift = 0;
function drawFinishes(p) {
  $('finishes').replaceChildren(...p.finishes.map((f) => {
    const b = document.createElement('button');
    b.textContent = f.label; b.setAttribute('aria-pressed', String(p.current === f.id));
    b.onclick = () => { f.apply(); p.mirror.sync(); p.current = f.id; drawFinishes(p); };
    return b;
  }));
}
function drawProducts() {
  $('products').replaceChildren(...PRODUCTS.map((p) => {
    const b = document.createElement('button');
    b.textContent = p.name; b.setAttribute('aria-pressed', String((next || cur) === p)); b.onclick = () => show(p);
    return b;
  }));
}
function settle(p) {
  if (cur && cur !== p) { cur.holder.visible = cur.mirror.group.visible = false; }
  cur = p; next = null; t = 1; p.cut.value = 0; p.holder.visible = p.mirror.group.visible = true; swarm.points.visible = false;
}
function show(p) {
  if (p !== cur || next) {
    if (t < 1 && next) settle(next); // interrupted: finish the last change at once
    next = p; t = 0; p.mirror.sync(); swarm.set((cur || p).cloud, p.cloud);
  }
  $('name').textContent = p.name; $('line').textContent = p.line;
  drawFinishes(p); drawProducts(); frame();
}
// Actual size: content units -> metres on the panel is scale x (canvas height / V_H).
async function frame() {
  const p = next || cur;
  let zoom = 1;
  if (actual) {
    const m = shell.handle && await shell.handle.displayMetrics().catch(() => null);
    screenH = m?.canvasSizeM?.[1] || 0;
    if (screenH) {
      const b = viewer.getSubjectBounds(), fit = b.scale / viewer.getPose().zoom;
      zoom = (p.metresPerUnit * V_H) / (fit * screenH);
    } else { actual = false; $('status').textContent = 'Actual size needs the 3D display'; }
  }
  $('size').setAttribute('aria-pressed', String(actual));
  goTo(viewer, { yaw: p.yaw, pitch: 0, zoom });
}
$('size').onclick = () => { actual = !actual; frame(); };

async function own(file) {
  try {
    const p = { name: 'Your file', line: file.name, yaw: -25, pitch: 12 };
    await build(await loader.parseAsync(await file.arrayBuffer(), ''), p);
    const old = PRODUCTS.findIndex((x) => x.name === 'Your file');
    if (old >= 0) { stage.remove(PRODUCTS[old].holder, PRODUCTS[old].mirror.group); if (cur === PRODUCTS[old]) cur = null; PRODUCTS.splice(old, 1); }
    PRODUCTS.push(p); show(p); $('status').textContent = '';
  } catch (e) { $('status').textContent = `Could not open ${file.name}. Use a self-contained .glb file.`; console.warn(e); }
}
$('open').onclick = () => $('file').click();
$('file').onchange = (e) => { if (e.target.files[0]) own(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', (e) => { e.preventDefault(); $('drop').hidden = false; });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('drop').hidden = true; });
addEventListener('drop', (e) => { e.preventDefault(); $('drop').hidden = true; if (e.dataTransfer.files[0]) own(e.dataTransfer.files[0]); });

// ---- motion ------------------------------------------------------------------------------------
const IDLE = 25000, DWELL = 11000;
let touched = performance.now(), attract = new URLSearchParams(location.search).has('attract'), turnAt = performance.now(), last = performance.now();
document.body.classList.toggle('attract', attract);
const wake = () => { touched = performance.now(); if (attract) { attract = false; document.body.classList.remove('attract'); } };
for (const e of ['pointerdown', 'keydown', 'wheel', 'dragover']) addEventListener(e, wake, { passive: true });
const step = (d) => show(PRODUCTS[(PRODUCTS.indexOf(next || cur) + d + PRODUCTS.length) % PRODUCTS.length]);
addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); });

viewer.onTick = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (t < 1) {
    t = REDUCED ? 1 : Math.min(1, t + dt / 2.6);
    if (t >= 1) settle(next);
    else {
      // The old product breaks up, its points swirl round the pedestal, and the new one forms from them.
      const out = Math.min(1, t / 0.4), into = Math.max(0, (t - 0.62) / 0.38), same = cur === next || !cur;
      if (cur && !same) { cur.cut.value = out; cur.holder.visible = cur.mirror.group.visible = out < 1; }
      next.cut.value = same && cur ? 0 : 1 - into; next.holder.visible = next.mirror.group.visible = into > 0 || (same && !!cur);
      swarm.points.visible = !same || !cur; swarm.tick(t, now / 1000, canvas.height);
    }
  }
  const goal = next || cur;
  lift += ((0.88 - Math.min(0.88, goal.h)) * 0.42 - lift) * Math.min(1, dt * 2.5);
  stage.position.y = lift;
  if (!REDUCED) {
    const s = now / 1000;
    ribbon.tick(s); dust.tick(s, canvas.height); room.tick(s);
    scene.environmentRotation.y = 0.5 * Math.sin(s * 0.35); // the softboxes drift, so highlights travel over the surfaces
    key.position.x = -0.16 + 0.07 * Math.sin(s * 0.3);
  }
  renderer.shadowMap.needsUpdate = true;
  if (!attract && now - touched > IDLE && cur?.name !== 'Your file') { attract = true; actual = false; turnAt = now; document.body.classList.add('attract'); }
  if (attract) {
    if (now - turnAt > DWELL) { turnAt = now; step(1); }
    if (!REDUCED) viewer.nudgePose({ yaw: 9 * dt });
  }
};
ribbon.tick(0); dust.tick(0, canvas.height);
show(PRODUCTS[0]);
Object.assign(shell, { show, PRODUCTS, own, isAttract: () => attract, screen: () => ({ screenH, actual, cur: cur?.name }) });
await shell.start();
