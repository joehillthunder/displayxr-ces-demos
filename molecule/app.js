// ABL1 kinase with nilotinib and asciminib, drawn from the deposited coordinates (PDB 5MO4).
// Positions, contacts and the distance between the drugs are all computed from the file.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boot, goTo, $ } from '../common.js';
import { surfaceNet } from './surface.js';

const V_H = 0.25;
const shell = await boot({ V_H, clearColor: '#2f6fae', margin: 0.84, pitchLimit: [-88, 88] });
const { viewer } = shell;
viewer.scene.environment = new THREE.PMREMGenerator(viewer.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
viewer.scene.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(-0.5, 0.9, 1); viewer.scene.add(sun);

// ---- parse -------------------------------------------------------------------------------------
const text = await (await fetch('../assets/mol/5mo4.pdb')).text();
const residues = new Map(), ligands = { NIL: [], AY7: [] }, waters = [], ss = new Map();
for (const l of text.split('\n')) {
  const rec = l.slice(0, 6).trim();
  if (rec === 'HELIX') for (let i = +l.slice(21, 25); i <= +l.slice(33, 37); i++) ss.set(i, 'H');
  else if (rec === 'SHEET') for (let i = +l.slice(22, 26); i <= +l.slice(33, 37); i++) ss.set(i, 'E');
  else if (rec === 'ATOM' || rec === 'HETATM') {
    if (!' A'.includes(l[16])) continue; // first alternate position only
    const a = { name: l.slice(12, 16).trim(), res: l.slice(17, 20).trim(), seq: +l.slice(22, 26), el: l.slice(76, 78).trim(),
      p: new THREE.Vector3(+l.slice(30, 38), +l.slice(38, 46), +l.slice(46, 54)), b: +l.slice(60, 66) || 30 };
    if (a.el === 'H') continue;
    if (ligands[a.res]) ligands[a.res].push(a);
    else if (a.res === 'HOH') waters.push(a);
    else if (rec === 'ATOM') {
      if (!residues.has(a.seq)) residues.set(a.seq, { seq: a.seq, res: a.res, atoms: [] });
      residues.get(a.seq).atoms.push(a);
    }
  }
}
const chain = [...residues.values()].filter((r) => ['CA', 'C', 'O'].every((n) => (r[n] = r.atoms.find((a) => a.name === n)?.p)));
const box = new THREE.Box3(); chain.forEach((r) => box.expandByPoint(r.CA));
const mid = box.getCenter(new THREE.Vector3());
const centroid = (as) => as.reduce((s, a) => s.add(a.p), new THREE.Vector3()).divideScalar(as.length);
for (const r of residues.values()) for (const a of r.atoms) a.p.sub(mid); // CA/C/O share these vectors
for (const k in ligands) for (const a of ligands[k]) a.p.sub(mid);
for (const a of waters) a.p.sub(mid);
for (const c of chain) c.b = c.atoms.find((a) => a.name === 'CA').b;
const near = (lig, d) => [...residues.values()].filter((r) => r.atoms.some((a) => lig.some((b) => a.p.distanceToSquared(b.p) < d * d)));

// ---- materials: anything too far in front of the glass fades, which also opens the pocket --------
// Motion: each atom's typical displacement comes from its B-factor, u = sqrt(B / 8 pi^2) in angstroms.
// Its size is data; its speed and direction are illustrative.
const cut = { value: 1 }, time = { value: 0 }, sway = { value: 1 };
const MOVE = `attribute float aB; uniform float uTime, uSway;
vec3 wob(vec3 p){ vec3 q = p * .16; return vec3(sin(q.y * 1.7 + q.z + uTime * 1.9) + .6 * sin(q.z * 2.3 - uTime * 2.7), sin(q.z * 1.6 + q.x + uTime * 2.1) + .6 * sin(q.x * 2.1 + uTime * 2.9), sin(q.x * 1.8 + q.y - uTime * 1.7) + .6 * sin(q.y * 2.2 + uTime * 2.4)) * .85; }
vec3 thermal(vec3 p){ return p + uSway * sqrt(aB / 78.96) * wob(p); }`;
const fading = (m, fade = true) => {
  if (fade) m.transparent = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uCut: cut, uTime: time, uSway: sway });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying float vWz;\n${MOVE}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = thermal(position);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWz = (modelMatrix * vec4(transformed, 1.0)).z;');
    if (fade) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWz; uniform float uCut;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= 1.0 - smoothstep(uCut, uCut + 0.025, vWz);\nif (diffuseColor.a < 0.02) discard;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'thermal' + fade;
  return m;
};

// ---- ribbon ------------------------------------------------------------------------------------
const COL = { H: new THREE.Color(0xe8eef6), E: new THREE.Color(0x7cc0ee), C: new THREE.Color(0xa9c4de) };
const SHAPE = { H: [1.35, 0.28], E: [1.25, 0.28], C: [0.32, 0.32] };
function ribbon(seg) {
  const SUB = 8, RING = 14, n = seg.length;
  const kind = seg.map((r) => ss.get(r.seq) || 'C');
  const pts = seg.map((r, i) => (kind[i] === 'E' && i && i < n - 1)
    ? r.CA.clone().multiplyScalar(2).add(seg[i - 1].CA).add(seg[i + 1].CA).multiplyScalar(0.25) : r.CA.clone());
  const side = seg.map((r) => r.O.clone().sub(r.C).normalize());
  for (let i = 1; i < n; i++) if (side[i].dot(side[i - 1]) < 0) side[i].negate();
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const pos = [], nor = [], col = [], bf = [], idx = [], total = (n - 1) * SUB;
  const P = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color();
  for (let k = 0; k <= total; k++) {
    const u = k / total, f = k / SUB, i = Math.min(n - 2, Math.floor(f)), w = f - i, e = w * w * (3 - 2 * w);
    curve.getPoint(u, P); curve.getTangent(u, T);
    S.lerpVectors(side[i], side[i + 1], w); S.addScaledVector(T, -S.dot(T)).normalize(); N.crossVectors(T, S);
    const a = SHAPE[kind[i]], b = SHAPE[kind[i + 1]];
    let W = a[0] + (b[0] - a[0]) * e; const H = a[1] + (b[1] - a[1]) * e;
    if (kind[i] === 'E' && kind[i + 1] !== 'E') W = 2.1 * (1 - w) + SHAPE.C[0] * w; // arrow head at a strand's end
    c.lerpColors(COL[kind[i]], COL[kind[i + 1]], e);
    for (let j = 0; j < RING; j++) {
      const t = (j / RING) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t);
      v.copy(P).addScaledVector(S, x * W).addScaledVector(N, y * H); pos.push(v.x, v.y, v.z);
      v.set(0, 0, 0).addScaledVector(S, x / W).addScaledVector(N, y / H).normalize(); nor.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b); bf.push(seg[i].b * (1 - w) + seg[i + 1].b * w);
      if (k < total) { const p = k * RING + j, q = k * RING + ((j + 1) % RING); idx.push(p, p + RING, q, q, p + RING, q + RING); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('aB', new THREE.Float32BufferAttribute(bf, 1)); geo.setIndex(idx);
  return geo;
}
const segs = [[]];
chain.forEach((r, i) => { if (i && r.CA.distanceTo(chain[i - 1].CA) > 4.3) segs.push([]); segs.at(-1).push(r); }); // unmodelled gaps stay gaps
const protein = new THREE.Mesh(mergeGeometries(segs.filter((s) => s.length > 2).map(ribbon)),
  fading(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })));
viewer.content.add(protein);

// ---- atoms and bonds ---------------------------------------------------------------------------
const ELEMENT = { N: 0x2f58c9, O: 0xc8322b, F: 0x3f9b57, CL: 0x3f9b57, S: 0xc79a1e };
const VDW = { C: 1.7, N: 1.55, O: 1.52, F: 1.47, CL: 1.75, S: 1.8 };
function sticks(atoms, carbon, r, ball) {
  const parts = [], paint = (geo, hex, bval) => {
    const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); geo.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(n).fill(bval), 1)); parts.push(geo);
  };
  const hex = (a) => ELEMENT[a.el] ?? carbon, up = new THREE.Vector3(0, 1, 0);
  for (const a of atoms) paint(new THREE.SphereGeometry(typeof ball === 'number' ? ball : VDW[a.el] || 1.7, 20, 14).translate(...a.p), hex(a), a.b);
  if (r) for (let i = 0; i < atoms.length; i++) for (let j = i + 1; j < atoms.length; j++) {
    const a = atoms[i], b = atoms[j], d = a.p.distanceTo(b.p);
    if (d > (['CL', 'S'].includes(a.el) || ['CL', 'S'].includes(b.el) ? 1.95 : 1.7)) continue;
    const q = new THREE.Quaternion().setFromUnitVectors(up, b.p.clone().sub(a.p).normalize());
    for (const [end, w] of [[a, 0.25], [b, 0.75]])
      paint(new THREE.CylinderGeometry(r, r, d / 2, 12, 1, true).applyQuaternion(q).translate(...a.p.clone().lerp(b.p, w)), hex(end), (a.b + b.b) / 2);
  }
  return mergeGeometries(parts);
}
const NIL = 0xf5b221, ASC = 0xe2461f;
const drugMat = () => fading(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28 }), false);
const drugs = {}, vol = {}, pocket = {}, contact = {}, at = {};
for (const [k, c] of [['NIL', NIL], ['AY7', ASC]]) {
  viewer.content.add(drugs[k] = new THREE.Mesh(sticks(ligands[k], c, 0.27, 0.42), drugMat()));
  viewer.content.add(vol[k] = new THREE.Mesh(sticks(ligands[k], c, 0, 'vdw'), drugMat())); vol[k].visible = false;
  contact[k] = near(ligands[k], 4);
  const side = contact[k].map((r) => sticks(r.atoms.filter((a) => !['N', 'C', 'O'].includes(a.name)), 0xf1f0ea, 0.13, 0.2));
  viewer.content.add(pocket[k] = new THREE.Mesh(mergeGeometries(side), fading(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }))));
  pocket[k].visible = false;
  at[k] = centroid(ligands[k]);
}

// ---- the protein's surface, contoured from its atoms with the drugs left out, so the pockets are really there
const ligandAtoms = Object.entries(ligands).flatMap(([k, as]) => as.map((a) => ({ p: a.p, k })));
const net = surfaceNet([...residues.values()].flatMap((r) => r.atoms.map((a) => ({ p: a.p, r: (VDW[a.el] || 1.7) + 0.25, b: a.b }))), 1.05);
{
  const P = net.attributes.position, n = P.count, col = new Float32Array(n * 3), v = new THREE.Vector3(), c = new THREE.Color();
  const base = new THREE.Color(0xa9cdec), lining = { NIL: new THREE.Color(0xffd98a), AY7: new THREE.Color(0xffb199) };
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i); let d = 1e9, k = 'NIL';
    for (const a of ligandAtoms) { const q = a.p.distanceToSquared(v); if (q < d) { d = q; k = a.k; } }
    c.copy(base).lerp(lining[k], 1 - THREE.MathUtils.smoothstep(Math.sqrt(d), 3.5, 7)).toArray(col, i * 3);
  }
  net.setAttribute('color', new THREE.BufferAttribute(col, 3));
}
const hole = { value: 0 }, shellA = { value: 0 };
const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
solid.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, { uTime: time, uSway: sway, uHole: hole });
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;\n${MOVE}`).replace('#include <begin_vertex>', 'vec3 transformed = thermal(position);')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;');
  // The pocket sits at the display's centre, so the window into it is a funnel around the z axis.
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uHole;')
    .replace('#include <opaque_fragment>', `float front = vW.z + .012, rim = uHole * (.72 + 9. * max(0., front)) - length(vW.xy * vec2(.8, 1.));
if (front > 0. && rim > 0.) discard;
if (!gl_FrontFacing) outgoingLight *= vec3(.62, .5, .52);
if (front > 0.) outgoingLight += vec3(.9, .55, .25) * smoothstep(-.0016, 0., rim) * step(.001, uHole);
#include <opaque_fragment>`);
};
const surface = new THREE.Mesh(net, solid); surface.visible = false; viewer.content.add(surface);
// The same surface as a thin glassy shell, for the views that show the fold inside it.
const glass = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: time, uSway: sway, uA: shellA },
  vertexShader: `#include <common>
${MOVE} varying vec3 vN, vV; void main(){ vec4 mv = dxrView(modelMatrix * vec4(thermal(position), 1.), viewMatrix); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vN, vV; uniform float uA; void main(){ float f = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(mix(vec3(.45, .72, 1.), vec3(1.), f), uA * (.05 + .5 * f * f * f)); \n#include <colorspace_fragment>\n}` });
const shellMesh = new THREE.Mesh(net, glass); shellMesh.renderOrder = 8; viewer.content.add(shellMesh);

// ---- crystal waters, at their deposited positions
const drop = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 12, 8), new THREE.MeshStandardMaterial({ color: 0x9ccbf0, roughness: 0.4, transparent: true, opacity: 0.6 }), waters.length);
const wetNear = waters.filter((w) => chain.some((r) => r.CA.distanceToSquared(w.p) < 144));
drop.count = wetNear.length; wetNear.forEach((w, i) => drop.setMatrixAt(i, new THREE.Matrix4().setPosition(w.p))); viewer.content.add(drop);

// ---- polar contacts: N or O of the drug within 3.5 A of N or O of the protein
const polar = {}, beads = {};
const polarAtoms = [...residues.values()].flatMap((r) => r.atoms.filter((a) => a.el === 'N' || a.el === 'O'));
for (const k in ligands) {
  polar[k] = ligands[k].filter((a) => a.el === 'N' || a.el === 'O').flatMap((a) => polarAtoms.filter((b) => a.p.distanceTo(b.p) <= 3.5).map((b) => [a, b]));
  const B = 6; beads[k] = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.max(1, polar[k].length * B));
  beads[k].count = polar[k].length * B; beads[k].visible = false; beads[k].frustumCulled = false; viewer.content.add(beads[k]);
}
const M4 = new THREE.Matrix4(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3(), Q0 = new THREE.Quaternion();
function flow(k, s, grow) { // beads run from protein to drug along each contact
  let i = 0; for (const [a, b] of polar[k]) for (let j = 0; j < 6; j++) { const f = ((j / 6 + s * 0.12) % 1) * 0.6 + 0.2; beads[k].setMatrixAt(i++, M4.compose(V3.lerpVectors(b.p, a.p, f), Q0, S3.setScalar(grow * Math.sin(f * Math.PI)))); }
  beads[k].instanceMatrix.needsUpdate = true;
}
let gap = Infinity;
for (const a of ligands.NIL) for (const b of ligands.AY7) gap = Math.min(gap, a.p.distanceTo(b.p));

const size = box.getSize(new THREE.Vector3()).addScalar(5);
viewer.fitTo([0, 0, 0], size.toArray());

// ---- story -------------------------------------------------------------------------------------
const facing = (p) => ({ yaw: -THREE.MathUtils.radToDeg(Math.atan2(p.x, p.z)), pitch: THREE.MathUtils.radToDeg(Math.atan2(p.y, Math.hypot(p.x, p.z))) });
// The view that spreads the two drugs across the screen.
const across = at.AY7.clone().sub(at.NIL), broad = { yaw: THREE.MathUtils.radToDeg(Math.atan2(across.z, across.x)), pitch: 8 };
const STEPS = [
  { tab: 'Overview', title: 'Two medicines, one protein', line: 'ABL1 kinase, crystallised with nilotinib and asciminib bound at the same time.', ...broad, zoom: 1, cut: 1, back: -0.03 },
  { tab: 'Nilotinib', title: 'Nilotinib sits in the ATP site', line: 'The pocket where the enzyme normally holds its fuel. Look around the rim to see inside.', ...facing(at.NIL), zoom: 1.9, focus: at.NIL, lig: 'NIL', cut: 0.012, back: -0.01 },
  { tab: 'Asciminib', title: 'Asciminib sits somewhere else', line: 'It fills the myristoyl pocket, away from the ATP site. Look around the rim to see inside.', ...facing(at.AY7), zoom: 1.9, focus: at.AY7, lig: 'AY7', cut: 0.012, back: -0.01 },
  { tab: 'Both', title: `${gap.toFixed(0)} Å apart at their closest`, line: 'Two separate pockets in one protein, both filled. Move your head to judge the gap.', ...broad, zoom: 1.35, focus: at.NIL.clone().add(at.AY7).multiplyScalar(0.5), cut: 0.03, back: -0.02 },
];
let dock = 1, docking = null;
const OUT = new THREE.Vector3(), SPIN = new THREE.Quaternion(), HOME = new THREE.Vector3(), Y = new THREE.Vector3(0.3, 1, 0.2).normalize();
let cur = 0, back = -0.03, cutTo = 1, touched = -1e9, phase = 0, last = performance.now();
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tc = (s) => s[0] + s.slice(1).toLowerCase();
function show(i) {
  cur = (i + STEPS.length) % STEPS.length; const s = STEPS[cur];
  $('name').textContent = s.title; $('line').textContent = s.line;
  $('contacts').textContent = s.lig ? `${polar[s.lig].length} polar contact${polar[s.lig].length === 1 ? '' : 's'} within 3.5 Å, shown as moving beads. ${contact[s.lig].length} residues within 4 Å: ${contact[s.lig].map((r) => tc(r.res) + r.seq).join(', ')}` : '';
  for (const k in pocket) pocket[k].visible = s.lig === k;
  viewer.setFocus(s.focus || new THREE.Vector3(), { recentre: true });
  goTo(viewer, s); back = s.back; cutTo = s.cut; phase = 0;
  dock = s.lig && !REDUCED ? 0 : 1; docking = s.lig || null; hole.value = 0;
  surface.visible = !!s.lig; shellMesh.visible = !s.lig; protein.visible = !s.lig; for (const k in beads) beads[k].visible = false;
  $('steps').replaceChildren(...STEPS.map((x, j) => {
    const b = document.createElement('button'); b.textContent = x.tab; b.setAttribute('aria-pressed', String(j === cur)); b.onclick = () => show(j); return b;
  }));
}
$('fill').onclick = () => {
  const on = !vol.NIL.visible; for (const k in vol) { vol[k].visible = on; drugs[k].visible = !on; }
  $('fill').setAttribute('aria-pressed', String(on));
};
addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); });
shell.canvas.addEventListener('pointerdown', () => { touched = performance.now(); });
show(0);
viewer.onTick = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  viewer.depthOffset += (back - viewer.depthOffset) * Math.min(1, dt * 4);
  // The cut starts off the front of the protein (0.15 m) so it closes in smoothly.
  cut.value += (Math.min(cutTo, 0.15) - Math.min(cut.value, 0.15)) * Math.min(1, dt * 3);
  const s = now / 1000, st = STEPS[cur]; time.value = s; sway.value = REDUCED ? 0 : 1;
  shellA.value += ((st.lig ? 0 : 1) - shellA.value) * Math.min(1, dt * 2.5);
  hole.value += ((st.lig ? 0.046 : 0) - hole.value) * Math.min(1, dt * 1.8); // the surface opens over the pocket
  if (docking) {
    // The drug starts in front of the glass, to one side, and turns into its deposited position.
    dock = Math.min(1, dock + dt / 4.2); const u = Math.max(0, (dock - 0.22) / 0.78), e = 1 - (1 - u) ** 3, far = 1 - e, c = at[docking];
    viewer.content.updateWorldMatrix(true, false);
    const k = 1 / viewer.content.getWorldScale(S3).x;
    OUT.set(0.075 * far, 0.03 * Math.sin(far * Math.PI) + 0.025 * far, 0.045 * Math.min(1, far * 2.2)).multiplyScalar(k).applyQuaternion(viewer.content.getWorldQuaternion(SPIN).invert());
    SPIN.setFromAxisAngle(Y, far * 2.6); HOME.copy(c).applyQuaternion(SPIN).negate().add(c).add(OUT);
    for (const m of [drugs[docking], vol[docking]]) { m.quaternion.copy(SPIN); m.position.copy(HOME); }
    const g = Math.min(1, Math.max(0, (dock - 0.9) / 0.1)); beads[docking].visible = g > 0; if (g > 0) flow(docking, s, g);
  }
  for (const k in drugs) if (k !== docking && drugs[k].position.lengthSq()) for (const m of [drugs[k], vol[k]]) { m.position.set(0, 0, 0); m.quaternion.identity(); }
  if (!REDUCED && now - touched > 5000) { phase += dt; viewer.nudgePose({ yaw: 5 * Math.cos(phase * 0.6) * dt }); } // slow sway
};
Object.assign(shell, { show, info: { polar: { NIL: polar.NIL.length, AY7: polar.AY7.length }, waters: drop.count, tris: net.index.count / 3, gap, residues: residues.size, segs: segs.length, atoms: { NIL: ligands.NIL.length, AY7: ligands.AY7.length }, contacts: { NIL: contact.NIL.length, AY7: contact.AY7.length } } });
await shell.start();
