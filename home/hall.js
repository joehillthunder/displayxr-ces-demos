// "DisplayXR CES Demos", from the office scene of DisplayXR HQ (joehillthunder.github.io): an isometric voxel hall where every demo is a room. Room plaques are
// links into the demos; little people wander between rooms and chat about what they're doing.
//
// Two ways to draw it. In any browser: a flat isometric view with HTML labels. In the DisplayXR
// Browser on a 3D display: the same office as a woven inline-3D scene (display rig, the diorama is
// the subject), with the labels as sprites at their real depth. Rules followed here are in
// DisplayXR/displayxr-web docs/woven-canvas-rules.md.

import * as THREE from 'three';
import { createInline3D, inline3DAvailable, ViewerEase, frameTrackingState } from '@displayxr/inline3d';
import { EyeCamera, DepthCursor, raycastHitTest } from '@displayxr/inline3d/three';
import { WINGS, LOBBY_CHATTER } from './demos.js';

const hero = document.getElementById('hq');
const canvas = document.getElementById('hall');
const cover = document.getElementById('cover');
const labelLayer = document.getElementById('labels');
const feedList = document.getElementById('feed');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
// ?mono forces the flat view (headless checks, or a 2D monitor beside the panel).
const tryWoven = !params.has('mono') && inline3DAvailable();

let renderer;
try {
  // preserveDrawingBuffer: large woven scene canvases can race the weave's read on older
  // DisplayXR Browser builds (porting pitfall 26).
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: tryWoven });
} catch (err) {
  hero.classList.add('no-webgl');
  throw err;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// stage → depthRoot (squashes depth in 3D) → scene (the office, in office units).
// In the flat view both wrappers stay identity.
const stage = new THREE.Scene();
const depthRoot = new THREE.Group();
const scene = new THREE.Group();
stage.add(depthRoot);
depthRoot.add(scene);

// Sprites and the point cloud live on this layer: every camera draws it, the depth cursor's
// raycast skips it (a sprite needs a camera to be raycast, and a point cloud's hit radius is huge).
const LABEL_LAYER = 1;

// ---------- helpers ----------

const BOX = new THREE.BoxGeometry(1, 1, 1);
const mats = new Map();
const mat = (c) => {
  if (!mats.has(c)) mats.set(c, new THREE.MeshLambertMaterial({ color: c }));
  return mats.get(c);
};
const glow = (c, i = 1) => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: i });

// A box whose bottom sits at y. Shared geometry, sized by scale.
function box(parent, w, h, d, c, x, y, z, { shadow = true } = {}) {
  const m = new THREE.Mesh(BOX, typeof c === 'string' ? mat(c) : c);
  m.scale.set(w, h, d);
  m.position.set(x, y + h / 2, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function sphere(parent, r, c, x, y, z, seg = 12) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)), typeof c === 'string' ? mat(c) : c);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function checker(a, b, w, d) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 2;
  const g = cv.getContext('2d');
  g.fillStyle = a; g.fillRect(0, 0, 2, 2);
  g.fillStyle = b; g.fillRect(0, 0, 1, 1); g.fillRect(1, 1, 1, 1);
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 2, d / 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function floor(x0, x1, z0, z1, a, b, y = 0.01) {
  const w = x1 - x0, d = z1 - z0;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map: checker(a, b, w, d) }));
  m.rotation.x = -Math.PI / 2;
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

// Axis-aligned wall from a to b along x (axis 'x', at z = k) or along z (axis 'z', at x = k), with door gaps.
function wall(axis, k, a, b, h, c, gaps = [], t = 0.22) {
  const cuts = [...gaps].sort((p, q) => p[0] - q[0]);
  let s = a;
  for (const [g0, g1] of [...cuts, [b, b]]) {
    if (g0 > s + 0.01) {
      const len = g0 - s, mid = (s + g0) / 2;
      if (axis === 'x') box(scene, len, h, t, c, mid, 0, k);
      else box(scene, t, h, len, c, k, 0, mid);
    }
    s = Math.max(s, g1);
  }
}

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const shade = (hex, f) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString();

// ---------- layout ----------
// Building spans x -13..13, z -14..14. A cross-shaped hall (|z| < 2 and |x| < 2) splits it into four
// quadrants. Each wing names its quadrant; wings sharing one sit side by side, rooms split evenly.

const X0 = -13, X1 = 13, Z0 = -14, Z1 = 14, HALL = 2;
const QUADS = [
  { x0: X0, x1: -HALL, z0: Z0, z1: -HALL, back: true },
  { x0: HALL, x1: X1, z0: Z0, z1: -HALL, back: true },
  { x0: X0, x1: -HALL, z0: HALL, z1: Z1, back: false },
  { x0: HALL, x1: X1, z0: HALL, z1: Z1, back: false },
];

const rooms = [];
const wingSpans = []; // { wing, q, x0, x1 }: the stretch of a quadrant one wing occupies
QUADS.forEach((q, qi) => {
  const wings = WINGS.filter((w) => w.quad === qi);
  const n = wings.reduce((s, w) => s + w.demos.length, 0), rw = (q.x1 - q.x0) / n;
  let i = 0;
  for (const wing of wings) {
    wingSpans.push({ wing, q, x0: q.x0 + i * rw, x1: q.x0 + (i + wing.demos.length) * rw });
    wing.demos.forEach((demo, k) => {
      const x0 = q.x0 + i++ * rw, x1 = x0 + rw;
      const cx = (x0 + x1) / 2;
      rooms.push({
        demo, wing, back: q.back, x0, x1, z0: q.z0, z1: q.z1, cx, cz: (q.z0 + q.z1) / 2,
        first: k === 0, // only a wing's first plaque names the wing
        // a wing that starts partway along a quadrant names itself on the plaque's own line, so the
        // taller two-line plaque doesn't grow up over its neighbour's
        wingInline: k === 0 && i > 1,
        // props sit in the strip furthest from the hall door, people walk in the rest
        propZ: q.back ? q.z0 + 2.4 : q.z1 - 2.4,
        walk: q.back ? [q.z0 + 5, q.z1 - 0.9] : [q.z0 + 0.9, q.z1 - 5],
        doorIn: new THREE.Vector3(cx, 0, q.back ? q.z1 - 0.9 : q.z0 + 0.9),
        doorOut: new THREE.Vector3(cx, 0, q.back ? -1 : 1),
        plaque: new THREE.Vector3(cx, q.back ? 1.65 : 1.05, q.back ? q.z0 + 0.15 : q.z0),
      });
    });
  }
});

// ---------- the building ----------

box(scene, X1 - X0 + 0.8, 0.5, Z1 - Z0 + 0.8, '#3d3a44', 0, -0.5, 0, { shadow: false });
wingSpans.forEach(({ wing, q, x0, x1 }) => floor(x0, x1, q.z0, q.z1, wing.floor[0], wing.floor[1]));
floor(X0, X1, -HALL, HALL, '#5b5966', '#524f5c', 0.012);
floor(-HALL, HALL, Z0, -HALL, '#5b5966', '#524f5c', 0.012);
floor(-HALL, HALL, HALL, Z1, '#5b5966', '#524f5c', 0.012);

const OUTER = '#d8d2c4', INNER = '#8d8796';
wall('x', Z0, X0, X1, 2.6, OUTER, [], 0.35);
wall('z', X0, Z0, Z1, 2.6, OUTER, [], 0.35);
wall('x', Z1, X0, X1, 0.35, OUTER, [[-HALL, HALL]], 0.35);
wall('z', X1, Z0, Z1, 0.35, OUTER, [[-HALL, HALL]], 0.35);
for (const q of QUADS) {
  const qr = rooms.filter((r) => r.x0 >= q.x0 && r.x1 <= q.x1 && r.back === q.back);
  const doors = qr.map((r) => [r.cx - 1.1, r.cx + 1.1]);
  wall('x', q.back ? q.z1 : q.z0, q.x0, q.x1, 0.9, INNER, doors);
  wall('z', q.x0 < 0 ? q.x1 : q.x0, q.z0, q.z1, 0.9, INNER);
  qr.slice(1).forEach((r) => wall('z', r.x0, q.z0, q.z1, 0.9, INNER));
}

// Wall trim: a coloured stripe per wing along the tall back walls.
wingSpans.forEach(({ wing, q, x0, x1 }) => {
  if (q.back) box(scene, x1 - x0, 0.12, 0.05, glow(wing.accent, 0.35), (x0 + x1) / 2, 2.2, Z0 + 0.2, { shadow: false });
});

// ---------- furniture shared by all rooms ----------

const flickers = [];
function desk(x, z, accent, rot = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  box(g, 1.5, 0.08, 0.8, '#b07a4a', 0, 0.62, 0);
  box(g, 0.08, 0.62, 0.7, '#7a5232', -0.68, 0, 0);
  box(g, 0.08, 0.62, 0.7, '#7a5232', 0.68, 0, 0);
  box(g, 0.6, 0.04, 0.3, '#222', 0, 0.7, -0.15);
  box(g, 0.06, 0.25, 0.06, '#222', 0, 0.7, -0.22);
  const screen = glow(accent, 0.6);
  box(g, 0.8, 0.5, 0.06, '#1c1c22', 0, 0.92, -0.25);
  box(g, 0.7, 0.4, 0.02, screen, 0, 0.97, -0.21, { shadow: false });
  box(g, 0.5, 0.06, 0.5, '#33333d', 0, 0.42, 0.65);
  box(g, 0.5, 0.45, 0.08, '#33333d', 0, 0.45, 0.88);
  box(g, 0.08, 0.42, 0.08, '#555', 0, 0, 0.65);
  scene.add(g);
  flickers.push({ m: screen, o: Math.random() * 10 });
}

function plant(x, z, s = 1) {
  box(scene, 0.45 * s, 0.4 * s, 0.45 * s, '#a0522d', x, 0, z);
  box(scene, 0.6 * s, 0.45 * s, 0.6 * s, '#4f9d4a', x, 0.4 * s, z);
  box(scene, 0.4 * s, 0.35 * s, 0.4 * s, '#67b85c', x, 0.85 * s, z);
}

// ---------- one set piece per demo ----------

const animators = [];
const BUILD = {
  window(g) { // a shop front: products on plinths behind glass, the bag slowly turning
    box(g, 4.6, 0.25, 1.9, '#e9dfcf', 0, 0, 0); box(g, 4.6, 2.3, 0.12, '#7a5a3c', 0, 0.25, -0.9);
    [-2.25, 2.25].forEach((x) => box(g, 0.12, 2.5, 0.12, '#c9a262', x, 0.2, 0.9)); box(g, 4.62, 0.2, 0.3, '#c9a262', 0, 2.6, 0.85); box(g, 4.4, 0.03, 0.12, glow('#ffe2ae', 1.1), 0, 2.45, -0.75, { shadow: false });
    [[-1.4, 0.5], [0, 0.75], [1.4, 0.5]].forEach(([x, h]) => box(g, 0.9, h, 0.8, '#fbf6ec', x, 0.25, 0));
    const bag = new THREE.Group(); bag.position.set(0, 1, 0); g.add(bag); box(bag, 0.85, 0.55, 0.3, '#8a2f24', 0, 0, 0); box(bag, 0.87, 0.24, 0.32, '#6e241b', 0, 0.36, 0); box(bag, 0.14, 0.12, 0.06, '#e2bd68', 0, 0.3, 0.17); [-0.25, 0.25].forEach((x) => box(bag, 0.05, 0.3, 0.05, '#6e241b', x, 0.6, 0)); box(bag, 0.55, 0.05, 0.05, '#6e241b', 0, 0.88, 0);
    box(g, 0.42, 0.55, 0.26, '#e8b06a', -1.4, 0.75, 0); box(g, 0.16, 0.18, 0.16, '#d8b25c', -1.4, 1.3, 0);
    box(g, 0.75, 0.14, 0.3, '#f4f1ea', 1.4, 0.75, 0); box(g, 0.38, 0.22, 0.28, '#3e7cc9', 1.24, 0.88, 0);
    animators.push((t) => { bag.rotation.y = 0.5 + t * 0.5; });
  },
  molecule(g) { // a protein of soft blobs with two drugs sliding into their pockets
    box(g, 2.6, 0.5, 1.8, '#2c3a4c', 0, 0, 0); box(g, 2.4, 0.04, 1.6, glow('#7ac6ff', 0.6), 0, 0.5, 0, { shadow: false });
    const p = new THREE.Group(); p.position.y = 1.75; g.add(p); const skin = new THREE.MeshLambertMaterial({ color: '#8fc4f2', transparent: true, opacity: 0.8 });
    for (let i = 0; i < 34; i++) { const a = i * 2.4, y = 1 - (i / 33) * 2, r = Math.sqrt(1 - y * y); sphere(p, 0.24 + 0.09 * Math.sin(i * 1.7), skin, Math.cos(a) * r * 0.95, y * 0.8, Math.sin(a) * r * 0.75, 10); }
    const drug = (c) => { const d = new THREE.Group(); [[0, 0], [0.17, 0.09], [0.33, 0], [0.48, 0.1], [-0.15, 0.1]].forEach(([x, y]) => sphere(d, 0.13, c, x, y, 0, 10)); p.add(d); return d; };
    const a = drug('#f5b221'), b = drug('#e2461f');
    animators.push((t) => { p.rotation.y = t * 0.25; const k = 0.5 - 0.5 * Math.cos(t * 0.7), q = 0.5 - 0.5 * Math.cos(t * 0.7 + 1); a.position.set(1.05 + k * 0.7, 0.25 + k * 0.3, 0.2); b.position.set(-1.35 - q * 0.6, -0.1 + q * 0.4, 0.3); });
  },
  court(g) { // half court with a player shooting at a real arc
    box(g, 8.6, 0.1, 5.2, '#d9a566', 0, 0, 0.9); box(g, 2.4, 0.02, 2.6, '#b5562f', 0, 0.1, -0.35, { shadow: false }); const line = '#f6efe2';
    [[0, -1.65, 8.4, 0.07], [0, 3.42, 8.4, 0.07], [0, 0.95, 2.4, 0.07]].forEach(([x, z, w, d]) => box(g, w, 0.02, d, line, x, 0.115, z, { shadow: false })); [[-4.17, 0.9, 5.1], [4.17, 0.9, 5.1], [-1.2, -0.35, 2.6], [1.2, -0.35, 2.6]].forEach(([x, z, d]) => box(g, 0.07, 0.02, d, line, x, 0.115, z, { shadow: false }));
    for (let i = 0; i <= 26; i++) { const a = (i / 26) * Math.PI; box(g, 0.24, 0.02, 0.24, line, Math.cos(a) * 3.3, 0.112, -1.05 + Math.sin(a) * 3.5, { shadow: false }); }
    box(g, 0.2, 3, 0.2, '#3a4252', 0, 0.1, -1.75); box(g, 1.9, 1.15, 0.08, '#f7f9fb', 0, 2.55, -1.55); box(g, 0.65, 0.45, 0.02, '#d64545', 0, 2.7, -1.5, { shadow: false }); box(g, 0.55, 0.35, 0.03, '#f7f9fb', 0, 2.75, -1.495, { shadow: false });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.045, 8, 24), mat('#ff5a1f')); rim.rotation.x = Math.PI / 2; rim.position.set(0, 2.7, -1.1); g.add(rim); const net = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.2, 0.42, 12, 3, true), new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true })); net.position.set(0, 2.47, -1.1); g.add(net);
    const pl = new THREE.Group(); pl.position.set(1.9, 0.1, 2.35); pl.rotation.y = -0.5; g.add(pl); box(pl, 0.2, 0.75, 0.24, '#8d5a3b', -0.15, 0, 0); box(pl, 0.2, 0.75, 0.24, '#8d5a3b', 0.15, 0, 0); box(pl, 0.58, 0.32, 0.32, '#1f4fa8', 0, 0.62, 0); box(pl, 0.58, 0.62, 0.3, '#2d63c8', 0, 0.92, 0); box(pl, 0.34, 0.34, 0.32, '#8d5a3b', 0, 1.6, 0); box(pl, 0.36, 0.1, 0.34, '#1d1d1d', 0, 1.92, 0); [-0.36, 0.36].forEach((x) => box(pl, 0.13, 0.62, 0.13, '#8d5a3b', x, 1.45, -0.12));
    const ball = sphere(g, 0.2, '#e8752a', 0, 1, 0, 16);
    animators.push((t) => { const p = t % 3.2, u = Math.min(1, p / 1.3), s = [1.85, 2.35, 2.2]; if (p < 1.3) { ball.position.set(s[0] * (1 - u), s[1] + (2.75 - s[1]) * u + 4 * 1.5 * u * (1 - u), s[2] + (-1.1 - s[2]) * u); } else if (p < 2) { const f = p - 1.3; ball.position.set(0, Math.max(0.3, 2.75 - 5 * f * f), -1.1); } else ball.position.set(s[0], s[1], s[2]); pl.position.y = 0.1 + 0.3 * Math.max(0, Math.sin(p * 5)) * (p < 0.6 ? 1 : 0); });
  },
  air(g) { // a cut-open cabin: rows of three and three
    box(g, 4.8, 0.2, 3.2, '#cfd8e2', 0, 0.2, 0); box(g, 4.8, 0.03, 0.5, '#5f7da3', 0, 0.4, 0, { shadow: false }); box(g, 4.8, 1.9, 0.14, '#f1f4f8', 0, 0.3, -1.62); box(g, 4.8, 0.35, 0.7, '#e2e8ef', 0, 1.95, -1.3); box(g, 4.8, 0.05, 0.08, glow('#fff1cc', 1), 0, 1.92, -0.92, { shadow: false });
    for (let i = 0; i < 6; i++) box(g, 0.34, 0.46, 0.04, glow('#9ed4ff', 0.6), -2 + i * 0.8, 1.05, -1.54, { shadow: false }); const lit = [];
    for (let r = 0; r < 4; r++) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const x = -1.7 + r * 1.1, z = s * (0.5 + k * 0.4), m = new THREE.MeshLambertMaterial({ color: '#2f5fae', emissive: '#ffc94a', emissiveIntensity: 0 }); box(g, 0.42, 0.14, 0.34, m, x, 0.7, z); box(g, 0.13, 0.72, 0.34, m, x - 0.25, 0.75, z); box(g, 0.3, 0.3, 0.06, '#59657a', x, 0.4, z); lit.push(m); }
    animators.push((t) => { const n = Math.floor(t / 1.2) % lit.length, q = (n * 7) % lit.length; lit.forEach((m, i) => (m.emissiveIntensity = i === q ? 0.9 : 0)); });
  },
  suite(g) { // a private suite with a large screen; a little world floats out of it
    box(g, 4, 0.12, 2.7, '#d8cdbb', 0, 0, 0); box(g, 4, 1.35, 0.12, '#6b5444', 0, 0.12, -1.3); box(g, 0.12, 1.35, 2.6, '#7a6150', -1.95, 0.12, 0);
    box(g, 1.1, 0.4, 1.2, '#efe6d8', -1.1, 0.12, 0); box(g, 0.32, 1.15, 1.2, '#efe6d8', -1.6, 0.3, 0); box(g, 1, 0.32, 0.9, '#efe6d8', 0.35, 0.12, 0); box(g, 0.75, 0.62, 0.3, '#a5825e', -0.9, 0.12, 0.95);
    const scr = glow('#4b8fd6', 0.7); box(g, 0.16, 1.45, 2.1, '#1c1c22', 1.75, 0.5, 0); box(g, 0.03, 1.25, 1.9, scr, 1.65, 0.6, 0, { shadow: false });
    const globe = new THREE.Group(); globe.position.set(1.05, 1.3, 0); g.add(globe); sphere(globe, 0.4, '#3a83c9', 0, 0, 0, 20); [[0.3, 0.18, 0.2], [-0.25, 0.1, 0.27], [0.05, -0.22, -0.32], [-0.3, 0.15, -0.18]].forEach(([x, y, z]) => sphere(globe, 0.15, '#67b85c', x, y, z, 10)); const jet = box(g, 0.24, 0.06, 0.1, '#ffffff', 0, 0, 0);
    animators.push((t) => { globe.rotation.y = t * 0.5; const a = t * 0.9; jet.position.set(1.05 + Math.cos(a) * 0.62, 1.35 + Math.sin(a) * 0.15, Math.sin(a) * 0.62); jet.rotation.y = -a + Math.PI / 2; scr.color.setHSL(0.55 + 0.08 * Math.sin(t * 0.6), 0.6, 0.55); scr.emissive.copy(scr.color); });
  },
  drive(g) { // a red car on a stretch of road, arrows running ahead of it
    box(g, 9.2, 0.12, 4, '#3a3d46', 0, 0, 0); for (const z of [-1.85, 1.85]) box(g, 9.2, 0.02, 0.1, '#f2ede0', 0, 0.12, z, { shadow: false }); const c = '#c8202a', car = new THREE.Group(); car.position.set(-2.2, 0.12, 0); g.add(car);
    box(car, 3.6, 0.5, 1.6, c, 0, 0.3, 0); box(car, 1.2, 0.14, 1.5, shade(c, 0.88), 1.15, 0.8, 0); box(car, 1.9, 0.5, 1.36, '#1c2530', -0.35, 0.8, 0); box(car, 1.5, 0.08, 1.3, c, -0.4, 1.3, 0); const wheels = []; [[-1.15, 0.78], [1.15, 0.78], [-1.15, -0.78], [1.15, -0.78]].forEach(([x, z]) => { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16), mat('#17171b')); w.rotation.x = Math.PI / 2; w.position.set(x, 0.34, z); car.add(w); wheels.push(w); }); [-0.55, 0.55].forEach((z) => { box(car, 0.05, 0.12, 0.34, glow('#fff6dc', 1.3), 1.8, 0.58, z, { shadow: false }); box(car, 0.05, 0.1, 0.36, glow('#ff3b30', 1), -1.8, 0.6, z, { shadow: false }); });
    const arrows = []; for (let i = 0; i < 5; i++) { const a = new THREE.Group(), m = glow('#5fe0ff', 1); for (const s of [-1, 1]) { const b = box(a, 0.7, 0.06, 0.2, m, -0.18, 0, s * 0.22, { shadow: false }); b.rotation.y = s * 0.75; } g.add(a); arrows.push([a, m]); }
    animators.push((t) => { arrows.forEach(([a, m], i) => { const u = (i / 5 + t * 0.16) % 1; a.position.set(0.3 + u * 4, 0.2 + 0.25 * u, 0); a.scale.setScalar(Math.min(1, u * 6, (1 - u) * 6) || 0.001); m.emissiveIntensity = 1.2 - 0.6 * u; }); });
  },
};

rooms.forEach((r, i) => {
  const g = new THREE.Group();
  g.position.set(r.cx, 0, r.propZ);
  scene.add(g);
  BUILD[r.demo.id]?.(g, r);
  const w = r.x1 - r.x0;
  // Set pieces are sized for rooms about 4.5 m wide; shrink them in narrower rooms (5-room wings).
  if (w < 4.4) g.scale.setScalar(w / 4.5);
  const deskZ = r.back ? r.walk[0] + 0.8 : r.walk[1] - 0.8;
  desk(r.x0 + Math.min(1.6, w * 0.25), deskZ, r.wing.accent);
  if (w > 7) desk(r.x1 - 1.6, deskZ, r.wing.accent);
  plant(r.back ? r.x1 - 0.55 : r.x0 + 0.55, r.back ? r.walk[1] - 0.2 : r.walk[0] + 0.2, 0.8);

  // Invisible hover target that tints the floor of the room.
  const hl = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, r.z1 - r.z0 - 0.3), new THREE.MeshBasicMaterial({ color: r.wing.accent, transparent: true, opacity: 0, depthWrite: false }));
  hl.rotation.x = -Math.PI / 2;
  hl.position.set(r.cx, 0.03, r.cz);
  hl.userData.room = r;
  scene.add(hl);
  r.highlight = hl;
});

// Lobby
box(scene, 2.6, 0.95, 0.8, '#8a5a3a', 0, 0, 8.5);
box(scene, 2.8, 0.08, 1, '#c99a6b', 0, 0.95, 8.5);
box(scene, 0.6, 1.2, 0.5, '#2d2d33', -1.3, 0, 12.8);
box(scene, 0.3, 0.2, 0.3, '#eee', -1.3, 1.2, 12.8);
box(scene, 2.6, 0.45, 0.9, '#d6573c', 0, 0, -12.8);
box(scene, 2.6, 0.6, 0.25, '#c04a32', 0, 0.45, -13.2);
box(scene, 1.2, 0.35, 0.7, '#7a5232', 0, 0, -11.3);
plant(1.4, 12.9);
plant(-1.4, -9.5, 0.9);
plant(1.4, -4, 0.8);
const lobbyRug = box(scene, 2.6, 0.02, 3, '#c0573e', 0, 0.02, 4.8, { shadow: false });
lobbyRug.receiveShadow = true;

// ---------- outside: street, trees, billboard, cars, bunnies ----------

// The site is a floating diorama plot, not an endless ground plane: in 3D an endless plane would
// run out of the glass toward the viewer and get cut by the frame edge.
const PX = 34, PZ0 = -22, PZ1 = 27, PCZ = (PZ0 + PZ1) / 2;
box(scene, PX * 2, 1.6, PZ1 - PZ0, '#7a5638', 0, -2.22, PCZ, { shadow: false });
box(scene, PX * 2, 0.12, PZ1 - PZ0, '#5f9a52', 0, -0.62, PCZ, { shadow: false });
box(scene, PX * 2, 0.12, 2.4, '#b9b5ad', 0, -0.5, 15.9, { shadow: false });
box(scene, PX * 2, 0.1, 6, '#3c3c44', 0, -0.5, 20.3, { shadow: false });
for (let x = -PX + 2; x < PX - 1; x += 4) box(scene, 1.8, 0.02, 0.18, '#e9d27a', x, -0.39, 20.3, { shadow: false });
for (let i = 0; i < 6; i++) box(scene, 0.5, 0.02, 5.4, '#e8e8e8', -2.4 + i * 0.95, -0.39, 20.3, { shadow: false });
box(scene, 4, 0.06, 1.4, '#b9b5ad', 0, -0.48, 14.5, { shadow: false });

const trees = [[24, -12], [27, -7], [24, -2], [28, 3], [25, 8], [29, 12], [-24, -10], [-27, -3], [-24, 5], [-28, 11], [-8, 25], [6, 26], [16, 24], [-18, 25], [10, -19], [-12, -19], [30, -16]];
trees.forEach(([x, z]) => {
  const s = rand(0.8, 1.25);
  box(scene, 0.4 * s, 1.2 * s, 0.4 * s, '#7a5232', x, -0.45, z);
  box(scene, 1.8 * s, 1.2 * s, 1.8 * s, '#4f9d4a', x, -0.45 + 1.1 * s, z);
  box(scene, 1.2 * s, 0.8 * s, 1.2 * s, '#67b85c', x, -0.45 + 2.2 * s, z);
});
for (let i = 0; i < 10; i++) box(scene, rand(0.6, 1.1), 0.5, rand(0.6, 1.1), '#3f8a3c', rand(-12, 12), -0.5, rand(14.9, 15.1) + (i % 2 ? 0 : 0.01));

function billboard() {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#f3e3bf'; c.fillRect(0, 0, 1024, 256);
  c.strokeStyle = '#6b4a2b'; c.lineWidth = 6; c.strokeRect(14, 14, 996, 228);
  c.fillStyle = '#3a2a1a';
  c.font = 'bold 120px "Courier New", monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('DISPLAYXR CES', 512, 118);
  c.font = 'bold 28px "Courier New", monospace';
  c.fillText('GLASSES-FREE 3D  ·  LAS VEGAS  ·  2027', 512, 205);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const g = new THREE.Group();
  g.position.set(0, 0, -17.5);
  box(g, 0.4, 5.5, 0.4, '#3a2a1a', -6, -0.5, 0);
  box(g, 0.4, 5.5, 0.4, '#3a2a1a', 6, -0.5, 0);
  box(g, 16.6, 4.4, 0.4, '#6b4a2b', 0, 4.6, -0.05);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.9), new THREE.MeshBasicMaterial({ map: tex }));
  face.position.set(0, 6.8, 0.17);
  g.add(face);
  scene.add(g);
}
billboard();

const cars = [];
const carColors = ['#e07b39', '#3e7cc9', '#d64545', '#f2c94c', '#ececec', '#4caf7a'];
for (let i = 0; i < 6; i++) {
  const g = new THREE.Group();
  const c = carColors[i];
  box(g, 2.6, 0.6, 1.3, c, 0, 0.25, 0);
  box(g, 1.4, 0.5, 1.15, shade(c, 0.85), -0.2, 0.85, 0);
  box(g, 1.3, 0.38, 1.18, '#9cc7e8', -0.2, 0.9, 0, { shadow: false });
  [[-0.85, 0.66], [0.85, 0.66], [-0.85, -0.66], [0.85, -0.66]].forEach(([x, z]) => box(g, 0.5, 0.5, 0.15, '#1a1a1a', x, 0, z));
  const lane = i % 2;
  g.userData = { lane, speed: rand(4, 7), x: rand(-PX + 2, PX - 2) };
  g.position.set(0, -0.4, lane ? 21.7 : 18.9);
  g.rotation.y = lane ? 0 : Math.PI;
  scene.add(g);
  cars.push(g);
}

const bunnies = [];
for (let i = 0; i < 4; i++) {
  const g = new THREE.Group();
  box(g, 0.45, 0.32, 0.3, '#f4f1ea', 0, 0, 0);
  box(g, 0.25, 0.25, 0.25, '#f4f1ea', 0.25, 0.22, 0);
  box(g, 0.06, 0.25, 0.08, '#f4c6c6', 0.25, 0.47, 0.06);
  box(g, 0.06, 0.25, 0.08, '#f4c6c6', 0.25, 0.47, -0.06);
  g.position.set(rand(22, 30), -0.5, rand(-8, 12));
  g.userData = { target: g.position.clone(), next: rand(0, 3) };
  scene.add(g);
  bunnies.push(g);
}

// ---------- people ----------

const NAMES = ['Ada', 'Kai', 'Nova', 'Juno', 'Rex', 'Iris', 'Theo', 'Mila', 'Otto', 'Pia', 'Lux', 'Remy', 'Zara', 'Fern', 'Milo', 'Vega', 'Atlas', 'Lyra', 'Bo', 'Cy', 'Dex', 'Echo', 'Sol', 'Wren', 'Ivo'];
const SKIN = ['#f1c9a5', '#e0ac7e', '#c68a5c', '#8d5a3b', '#5c3a26'];
const HAIR = ['#2b1d14', '#5a3825', '#d9b45a', '#b8452c', '#1d1d1d', '#e8e2d6', '#3c5aa8'];
const SHIRT = ['#3e7cc9', '#4a90d9', '#2d6aa8', '#e07b39', '#6fae5a', '#8e5bd1', '#d14b6a', '#e8e8e8'];
const PANTS = ['#2b3546', '#3a3a44', '#4b3a2a', '#24324a'];

const tagLayer = document.createElement('div');
tagLayer.className = 'tags';
labelLayer.append(tagLayer);

function makePerson(name, home) {
  const g = new THREE.Group();
  const shirt = pick(SHIRT), pants = pick(PANTS), skin = pick(SKIN), hair = pick(HAIR);
  const limb = (x, y, w, h, c) => {
    const p = new THREE.Group();
    p.position.set(x, y, 0);
    box(p, w, h, 0.2, c, 0, -h, 0);
    g.add(p);
    return p;
  };
  const legL = limb(-0.13, 0.5, 0.2, 0.5, pants), legR = limb(0.13, 0.5, 0.2, 0.5, pants);
  box(g, 0.58, 0.55, 0.34, shirt, 0, 0.5, 0);
  const armL = limb(-0.38, 1.02, 0.16, 0.48, shirt), armR = limb(0.38, 1.02, 0.16, 0.48, shirt);
  box(g, 0.44, 0.4, 0.4, skin, 0, 1.05, 0);
  box(g, 0.47, 0.13, 0.43, hair, 0, 1.4, 0);
  box(g, 0.47, 0.25, 0.1, hair, 0, 1.2, -0.18);
  box(g, 0.06, 0.06, 0.02, '#1d1d1d', -0.1, 1.2, 0.205, { shadow: false });
  box(g, 0.06, 0.06, 0.02, '#1d1d1d', 0.1, 1.2, 0.205, { shadow: false });
  g.scale.setScalar(0.9);
  g.userData.person = true;
  scene.add(g);

  const tag = document.createElement('div');
  tag.className = 'tag';
  tag.textContent = name;
  tagLayer.append(tag);

  return { g, legL, legR, armL, armR, name, home, region: home, path: [], wait: rand(0, 2), phase: Math.random() * 6, tag, bubble: null, away: 0 };
}

const inHallH = (p) => Math.abs(p.z) < HALL - 0.4;
function hallPoint() {
  return Math.random() < 0.6
    ? new THREE.Vector3(rand(X0 + 1, X1 - 1), 0, rand(-1.3, 1.3))
    : new THREE.Vector3(rand(-1.3, 1.3), 0, Math.random() < 0.5 ? rand(Z0 + 2.5, -2.5) : rand(2.5, Z1 - 1.2));
}
function roomPoint(r) {
  return new THREE.Vector3(rand(r.x0 + 0.9, r.x1 - 0.9), 0, rand(r.walk[0], r.walk[1]));
}

// Route through doors and the hall; the hall's two strips meet near the origin.
function route(p, to, dest) {
  const pts = [];
  const from = p.region;
  if (from !== 'hall' && from === to) return [dest];
  let cur = p.g.position;
  if (from !== 'hall') { pts.push(from.doorIn.clone(), from.doorOut.clone().setX(from.doorOut.x + rand(-0.5, 0.5))); cur = pts[pts.length - 1]; }
  const hallGoal = to === 'hall' ? dest : to.doorOut.clone().setX(to.doorOut.x + rand(-0.5, 0.5));
  if (!(inHallH(cur) && inHallH(hallGoal))) pts.push(new THREE.Vector3(rand(-0.8, 0.8), 0, rand(-0.8, 0.8)));
  pts.push(hallGoal);
  if (to !== 'hall') pts.push(to.doorIn.clone(), dest);
  return pts;
}

const people = [];
let ni = 0;
rooms.forEach((r) => {
  const n = r.x1 - r.x0 > 7 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const p = makePerson(NAMES[ni++ % NAMES.length], r);
    p.g.position.copy(roomPoint(r));
    people.push(p);
  }
});
for (let i = 0; i < 4; i++) {
  const p = makePerson(NAMES[ni++ % NAMES.length], 'hall');
  p.g.position.copy(hallPoint());
  people.push(p);
}

function nextErrand(p) {
  const roll = Math.random();
  if (p.home === 'hall') {
    if (roll < 0.25) { const r = pick(rooms); p.path = route(p, r, roomPoint(r)); p.region = r; p.away = 1; }
    else { p.path = route(p, 'hall', hallPoint()); p.region = 'hall'; }
    return;
  }
  if (p.region !== p.home) { p.path = route(p, p.home, roomPoint(p.home)); p.region = p.home; return; }
  if (roll < 0.1) { const r = pick(rooms.filter((x) => x !== p.home)); p.path = route(p, r, roomPoint(r)); p.region = r; }
  else if (roll < 0.16) { p.path = route(p, 'hall', hallPoint()); p.region = 'hall'; }
  else p.path = [roomPoint(p.home)];
}

const SPEED = 1.7;
const tmp = new THREE.Vector3();
function stepPerson(p, dt) {
  if (!p.path.length) {
    p.wait -= dt;
    p.legL.rotation.x = p.legR.rotation.x = p.armL.rotation.x = p.armR.rotation.x = 0;
    p.g.position.y = 0;
    if (p.wait <= 0) { nextErrand(p); p.wait = rand(1, 4.5); }
    return;
  }
  tmp.subVectors(p.path[0], p.g.position);
  tmp.y = 0;
  const d = tmp.length();
  if (d < 0.08) { p.path.shift(); return; }
  const s = Math.min(d, SPEED * dt);
  p.g.position.addScaledVector(tmp.normalize(), s);
  const want = Math.atan2(tmp.x, tmp.z);
  let diff = want - p.g.rotation.y;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  p.g.rotation.y += diff * Math.min(1, dt * 10);
  p.phase += dt * 9;
  const sw = Math.sin(p.phase) * 0.6;
  p.legL.rotation.x = sw; p.legR.rotation.x = -sw;
  p.armL.rotation.x = -sw * 0.8; p.armR.rotation.x = sw * 0.8;
  p.g.position.y = Math.abs(Math.cos(p.phase)) * 0.05;
}

// ---------- labels, bubbles and activity feed ----------
// Flat view: HTML labels projected over the canvas. Woven view: the same labels as sprites in the
// scene, so each sits at its room's or person's depth instead of on the glass.

const MONO = '"Cascadia Mono", Consolas, "Courier New", monospace';

function canvasTexture(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w * 2; cv.height = h * 2;
  const c = cv.getContext('2d');
  c.scale(2, 2);
  draw(c);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// A sprite whose bottom centre is its anchor, `height` office units tall.
function sprite(tex, w, h, height) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  s.scale.set((height * w) / h, height, 1);
  s.center.set(0.5, 0);
  s.layers.set(LABEL_LAYER);
  return s;
}

const measure = document.createElement('canvas').getContext('2d');
function textWidth(text, font) {
  measure.font = font;
  return measure.measureText(text).width;
}

function plaqueSprite(r) {
  const name = r.demo.name.toUpperCase(), wing = r.wing.name.toUpperCase();
  const fName = `600 22px ${MONO}`, fWing = `500 12px ${MONO}`;
  const w = Math.ceil(Math.max(textWidth(name + ' →', fName), r.first ? textWidth(wing, fWing) : 0) + 34), h = r.first ? 56 : 36;
  const draw = (hot) => (c) => {
    c.beginPath(); c.roundRect(1.5, 1.5, w - 3, h - 3, 5);
    c.fillStyle = hot ? 'rgba(12,14,20,.97)' : 'rgba(20,22,28,.82)'; c.fill();
    c.lineWidth = hot ? 3 : 1.5; c.strokeStyle = hot ? r.wing.accent : 'rgba(255,255,255,.18)'; c.stroke();
    c.fillStyle = r.wing.accent; c.fillRect(1.5, 1.5, 5, h - 3);
    c.textAlign = 'center';
    if (r.first) { c.font = fWing; c.fillText(wing, w / 2 + 2, 20); }
    c.font = fName; c.fillStyle = '#f1ede4'; c.fillText(hot ? name + ' →' : name, w / 2 + 2, h - 11);
  };
  const s = sprite(canvasTexture(w, h, draw(false)), w, h, (1.5 * h) / 56);
  // Always drawn over the wall it hangs on (a camera-facing sprite would otherwise cut into it).
  s.material.depthTest = false;
  s.renderOrder = 10;
  s.userData = { room: r, cold: s.material.map, hot: canvasTexture(w, h, draw(true)) };
  return s;
}

function tagSprite(name) {
  const f = `600 15px ${MONO}`, w = Math.ceil(textWidth(name, f) + 12), h = 22;
  return sprite(canvasTexture(w, h, (c) => {
    c.fillStyle = 'rgba(20,22,28,.72)'; c.beginPath(); c.roundRect(0, 0, w, h, 3); c.fill();
    c.fillStyle = '#e6e2d8'; c.font = f; c.textAlign = 'center'; c.fillText(name, w / 2, 16);
  }), w, h, 0.5);
}

function bubbleSprite(text) {
  const f = `500 15px ${MONO}`, maxW = 210, lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (line && textWidth(next, f) > maxW) { lines.push(line); line = word; } else line = next;
  }
  lines.push(line);
  const w = Math.ceil(Math.max(...lines.map((l) => textWidth(l, f))) + 22), bodyH = lines.length * 19 + 12, h = bodyH + 9;
  return sprite(canvasTexture(w, h, (c) => {
    c.fillStyle = '#fbf8f1';
    c.beginPath(); c.roundRect(0, 0, w, bodyH, 7); c.fill();
    c.beginPath(); c.moveTo(w / 2 - 7, bodyH - 1); c.lineTo(w / 2, h); c.lineTo(w / 2 + 7, bodyH - 1); c.fill();
    c.fillStyle = '#2a2620'; c.font = f; c.textAlign = 'center';
    lines.forEach((l, i) => c.fillText(l, w / 2, 21 + i * 19));
  }), w, h, (h / 22) * 0.8);
}

const plaques = rooms.map((r) => {
  const a = document.createElement('a');
  a.className = 'plaque';
  a.href = r.demo.url;
  a.style.setProperty('--accent', r.wing.accent);
  a.innerHTML = `${r.first ? `<small>${r.wing.name}</small>` : ''}<span>${r.demo.name}</span>`;
  if (r.wingInline) a.classList.add('wing-inline');
  a.title = r.demo.desc;
  a.addEventListener('pointerenter', () => setHot(r));
  a.addEventListener('pointerleave', () => setHot(null));
  a.addEventListener('focus', () => setHot(r));
  a.addEventListener('blur', () => setHot(null));
  labelLayer.append(a);
  return { r, el: a, sprite: null };
});
const lobbyTag = document.createElement('div');
lobbyTag.className = 'plaque plaque-static';
lobbyTag.innerHTML = '<span>Lobby</span>';
labelLayer.append(lobbyTag);
const lobbyAnchor = new THREE.Vector3(0, 0.1, 6.6);

// 3D labels, built the first time the woven view starts.
const labels3d = new THREE.Group();
labels3d.visible = false;
scene.add(labels3d);
function buildLabels3d() {
  if (labels3d.children.length) return;
  plaques.forEach((p) => {
    const s = plaqueSprite(p.r);
    s.position.copy(p.r.plaque);
    if (p.r.back) { s.position.y = 1.3; s.position.z += 0.35; }
    p.sprite = s;
    labels3d.add(s);
  });
  people.forEach((p) => {
    p.tag3d = tagSprite(p.name);
    p.tag3d.position.y = 1.98;
    p.tag3d.visible = false;
    p.g.add(p.tag3d);
  });
}
function showLabels3d(on) {
  labels3d.visible = on;
  people.forEach((p) => p.tag3d && (p.tag3d.visible = on));
}

let hot = null;
function setHot(r) {
  if (r === hot) return;
  hot = r;
  plaques.forEach((p) => {
    p.el.classList.toggle('hot', p.r === r);
    if (p.sprite) p.sprite.material.map = p.r === r ? p.sprite.userData.hot : p.sprite.userData.cold;
  });
  canvas.style.cursor = r ? 'pointer' : '';
}

const bubbles = [];
function say(p) {
  const r = p.region === 'hall' ? null : p.region;
  const text = pick(r ? r.demo.chatter : LOBBY_CHATTER);
  const b = { until: clock + 4.5 };
  if (woven) {
    b.sprite = bubbleSprite(text);
    b.sprite.position.y = 2.6;
    b.sprite.material.depthTest = false; // over the wall signs, like the flat view's bubbles
    b.sprite.renderOrder = 11;
    p.g.add(b.sprite);
  } else {
    b.el = document.createElement('div');
    b.el.className = 'bubble';
    b.el.textContent = text;
    labelLayer.append(b.el);
  }
  p.bubble = b;
  bubbles.push(p);
  const li = document.createElement('li');
  li.innerHTML = `<b style="--accent:${r ? r.wing.accent : '#bbb'}">${r ? r.demo.name : 'Lobby'}</b> `;
  li.append(`${p.name}: ${text}`);
  feedList.prepend(li);
  while (feedList.children.length > 3) feedList.lastChild.remove();
}
function unsay(p) {
  const b = p.bubble;
  if (b.el) b.el.remove();
  if (b.sprite) { p.g.remove(b.sprite); b.sprite.material.map.dispose(); b.sprite.material.dispose(); }
  p.bubble = null;
  bubbles.splice(bubbles.indexOf(p), 1);
}

// ---------- flat camera ----------

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
camera.layers.enable(LABEL_LAYER);
const target = new THREE.Vector3(0, 0, 1.5);
const BASE_AZ = Math.PI / 4, ELEV = 0.62, DIST = 120;
let viewH = 20;
const fitPts = [[X0, 0, Z0], [X1, 0, Z0], [X0, 0, Z1], [X1, 0, Z1], [X0, 2.6, Z0], [-8, 9.3, -17.5], [8, 9.3, -17.5]].map((p) => new THREE.Vector3(...p));

function placeCamera(az) {
  camera.position.set(target.x + Math.sin(az) * Math.cos(ELEV) * DIST, target.y + Math.sin(ELEV) * DIST, target.z + Math.cos(az) * Math.cos(ELEV) * DIST);
  camera.lookAt(target);
}

function resize() {
  const w = hero.clientWidth, h = hero.clientHeight, aspect = w / h;
  renderer.setSize(w, h, false);
  // Fit the building and billboard: measure at unit size, then scale.
  camera.left = -aspect; camera.right = aspect; camera.top = 1; camera.bottom = -1;
  camera.updateProjectionMatrix();
  placeCamera(BASE_AZ);
  camera.updateMatrixWorld();
  let mx = 0, my = 0;
  const v = new THREE.Vector3();
  for (const p of fitPts) {
    v.copy(p).applyMatrix4(camera.matrixWorldInverse);
    mx = Math.max(mx, Math.abs(v.x)); my = Math.max(my, Math.abs(v.y));
  }
  const narrow = w < 700;
  viewH = Math.max(my * (narrow ? 1.0 : 1.04), (mx / aspect) * (narrow ? 1.08 : 1.02));
  camera.left = -viewH * aspect; camera.right = viewH * aspect; camera.top = viewH; camera.bottom = -viewH;
  camera.updateProjectionMatrix();
  hero.classList.toggle('narrow', narrow);
}

// ---------- lights ----------

scene.add(new THREE.HemisphereLight('#dfeeff', '#4a4038', 1.5));
const sun = new THREE.DirectionalLight('#fff3df', 2.2);
sun.position.set(25, 40, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);
// The shadow camera works in world units, so it follows the office's scale in the woven view.
function setShadowScale(k) {
  Object.assign(sun.shadow.camera, { left: -38 * k, right: 38 * k, top: 38 * k, bottom: -38 * k, near: k, far: 120 * k });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.02 * k;
}
setShadowScale(1);

// ---------- picking ----------
// Flat: the ortho camera. Woven: one camera at the midpoint between the eyes. There is one cursor
// on one screen, so pick against that cyclopean view, never an eye camera.

const ray = new THREE.Raycaster();
ray.layers.enable(LABEL_LAYER);
const ndc = new THREE.Vector2();
const pickCam = new THREE.PerspectiveCamera();
pickCam.matrixAutoUpdate = false;
let havePickCam = false;
function roomAt(e) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  const cam = woven ? (havePickCam ? pickCam : null) : camera;
  if (!cam) return null;
  ray.setFromCamera(ndc, cam);
  const targets = rooms.map((r) => r.highlight);
  if (woven) plaques.forEach((p) => p.sprite && targets.push(p.sprite));
  for (const hit of ray.intersectObjects(targets, false)) if (hit.object.userData.room) return hit.object.userData.room;
  return null;
}
canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') setHot(roomAt(e)); });
canvas.addEventListener('pointerleave', () => setHot(null));
canvas.addEventListener('click', (e) => { const r = roomAt(e); if (r) location.href = r.demo.url; });

// ---------- simulation (shared by both views) ----------

let clock = 0, last = performance.now(), nextSay = 0;
let woven = false;

function step(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  clock += dt;
  const sway = reduceMotion ? 0 : Math.sin(clock * 0.12) * 0.06;
  if (woven) scene.rotation.y = -BASE_AZ - sway;
  else placeCamera(BASE_AZ + sway);

  animators.forEach((f) => f(clock));
  flickers.forEach((f) => (f.m.emissiveIntensity = 0.45 + 0.25 * Math.sin(clock * 3 + f.o) + (Math.sin(clock * 17 + f.o) > 0.97 ? 0.4 : 0)));
  people.forEach((p) => stepPerson(p, dt));
  cars.forEach((c) => {
    const u = c.userData;
    u.x += (u.lane ? 1 : -1) * u.speed * dt;
    if (u.x > PX - 1.5) u.x = -PX + 1.5;
    if (u.x < -PX + 1.5) u.x = PX - 1.5;
    c.position.x = u.x;
  });
  bunnies.forEach((b) => {
    const u = b.userData;
    u.next -= dt;
    if (u.next <= 0) { u.target.set(rand(22, 31), -0.5, rand(-9, 13)); u.next = rand(2, 5); }
    tmp.subVectors(u.target, b.position); tmp.y = 0;
    const d = tmp.length();
    if (d > 0.1) {
      b.position.addScaledVector(tmp.normalize(), Math.min(d, dt * 1.4));
      b.rotation.y = Math.atan2(-tmp.z, tmp.x);
      b.position.y = -0.5 + Math.abs(Math.sin(clock * 8)) * 0.25;
    } else b.position.y = -0.5;
  });
  rooms.forEach((r) => {
    const m = r.highlight.material;
    m.opacity += ((r === hot ? 0.22 : 0) - m.opacity) * 0.2;
  });

  bubbles.slice().forEach((p) => clock > p.bubble.until && unsay(p));
  nextSay -= dt;
  if (nextSay <= 0) {
    nextSay = rand(1.4, 2.6);
    const free = people.filter((p) => !p.bubble);
    if (bubbles.length < (hero.classList.contains('narrow') ? 2 : 4) && free.length) say(pick(free));
  }
}

// ---------- flat view loop ----------

const proj = new THREE.Vector3();
function toScreen(v, w, h) {
  proj.copy(v).project(camera);
  return [(proj.x * 0.5 + 0.5) * w, (-proj.y * 0.5 + 0.5) * h, proj.z];
}
const place = (el, x, y) => (el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`);
const head = new THREE.Vector3();

let onScreen = true;
function frame(now) {
  if (!onScreen || woven) return;
  step(now);
  renderer.render(stage, camera);

  const w = hero.clientWidth, h = hero.clientHeight;
  plaques.forEach(({ r, el }) => { const [x, y] = toScreen(r.plaque, w, h); place(el, x, y); });
  { const [x, y] = toScreen(lobbyAnchor, w, h); place(lobbyTag, x, y); }
  people.forEach((p) => {
    head.copy(p.g.position); head.y += 1.75;
    const [x, y] = toScreen(head, w, h);
    place(p.tag, x, y);
    if (p.bubble?.el) place(p.bubble.el, x, y - 16);
  });
  requestAnimationFrame(frame);
}
function startFlat() {
  resize();
  last = performance.now();
  requestAnimationFrame(frame);
}
new IntersectionObserver(([e]) => {
  const was = onScreen;
  onScreen = e.isIntersecting;
  if (onScreen && !was && !woven) { last = performance.now(); requestAnimationFrame(frame); }
}).observe(hero);
addEventListener('resize', () => (woven ? resizeWoven() : resize()));

// ---------- woven (3D) view ----------
// Display rig: the canvas is a portal onto a virtual display VDH metres tall and the office is the
// subject, turned to the same isometric angle and scaled into it. Room height sits on the glass,
// the street comes out toward the viewer, the back wall and billboard sit behind it.

const VDH = 0.3;
const SKY = '#a9d2ea';
let depth = Math.min(1, Math.max(0.05, Number(params.get('depth')) || 0.35)); // building depth as a share of VDH
let subjectDepth = 1, dxr = null, handle = null, cursor = null, haveGood = false;
const eyes = [new EyeCamera(THREE), new EyeCamera(THREE)];
eyes.forEach((e) => e.camera.layers.enable(LABEL_LAYER));
const good = [0, 1].map(() => ({ proj: new Float32Array(16), pose: new Float32Array(16), x: 0, y: 0, width: 0, height: 0 }));
const ease = new ViewerEase(); // glides the eyes when a viewer is found or lost instead of snapping

const corners = [];
for (const x of [X0, X1]) for (const y of [0, 2.6]) for (const z of [Z0, Z1]) corners.push(new THREE.Vector3(x, y, z));

function frameSubject() {
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  depthRoot.scale.set(1, 1, 1);
  scene.position.set(0, 0, 0);
  scene.scale.setScalar(1);
  scene.rotation.set(ELEV, -BASE_AZ, 0, 'XYZ');
  scene.updateMatrix();
  const v = new THREE.Vector3(), lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const p of fitPts) { v.copy(p).applyMatrix4(scene.matrix); lo.min(v); hi.max(v); }
  let z0 = Infinity, z1 = -Infinity;
  for (const p of corners) { v.copy(p).applyMatrix4(scene.matrix); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
  const s = Math.min((VDH * aspect * 0.96) / (hi.x - lo.x), (VDH * 0.92) / (hi.y - lo.y));
  const glass = new THREE.Vector3(0, 0.8, 0).applyMatrix4(scene.matrix);
  scene.scale.setScalar(s);
  scene.position.set((-s * (lo.x + hi.x)) / 2, (-s * (lo.y + hi.y)) / 2, -s * glass.z);
  subjectDepth = s * (z1 - z0);
  setShadowScale(s);
  applyDepth();
}
function applyDepth() {
  depthRoot.scale.z = Math.min(1, (depth * VDH) / subjectDepth);
}

// SBS backing store: two eyes side by side. Kept no wider than the panel (half a panel per eye is
// what a lenticular delivers anyway), never below half resolution.
function sizeSBS() {
  const dpr = devicePixelRatio || 1;
  const cssW = canvas.clientWidth, cssH = canvas.clientHeight;
  const scale = Math.max(0.5, Math.min(1, (screen.width * dpr) / 2 / (cssW * dpr)));
  const ew = Math.round(cssW * dpr * scale), eh = Math.round(cssH * dpr * scale);
  if (canvas.width === ew * 2 && canvas.height === eh) return false; // setSize clears even for equal values
  renderer.setSize(ew * 2, eh, false);
  return true;
}
function resizeWoven() {
  hero.classList.toggle('narrow', hero.clientWidth < 700);
  if (sizeSBS()) { frameSubject(); drawGood(); }
}

function drawGood() {
  renderer.clear();
  if (!haveGood) return; // still present a frame: an undrawn canvas can drop out of the weave
  renderer.setScissorTest(true);
  for (let i = 0; i < 2; i++) {
    const g = good[i];
    renderer.setViewport(g.x, g.y, g.width, g.height);
    renderer.setScissor(g.x, g.y, g.width, g.height);
    eyes[i].setFromMatrices(g.proj, g.pose);
    renderer.render(stage, eyes[i].camera);
  }
  renderer.setScissorTest(false);
}

const ma = new THREE.Matrix4(), mb = new THREE.Matrix4(), pa = new THREE.Vector3(), pb = new THREE.Vector3();
function onFrame(views, layer, frame) {
  step(performance.now());
  // Validate everything before clearing: a short view list or a null viewport is the session's
  // per-frame fallback, and clearing on it is a black blink. Replay the last good frame instead.
  if (!views || views.length < 2 || !layer) return drawGood();
  const vps = [layer.getViewport(views[0]), layer.getViewport(views[1])];
  if (vps.some((vp) => !vp || vp.width <= 0 || vp.height <= 0)) return drawGood();
  cursor?.update(views, { layer });
  for (let i = 0; i < 2; i++) {
    const g = good[i], vp = vps[i];
    g.proj.set(views[i].projectionMatrix);
    g.pose.set(views[i].transform.matrix);
    g.x = vp.x; g.y = vp.y; g.width = vp.width; g.height = vp.height;
  }
  ease.apply(good, frameTrackingState(frame));
  haveGood = true;
  drawGood();
  ma.fromArray(good[0].pose); mb.fromArray(good[1].pose);
  pa.setFromMatrixPosition(ma).add(pb.setFromMatrixPosition(mb)).multiplyScalar(0.5);
  ma.setPosition(pa);
  pickCam.matrixWorld.copy(ma);
  pickCam.matrixWorldInverse.copy(ma).invert();
  pickCam.projectionMatrix.fromArray(good[0].proj);
  pickCam.projectionMatrixInverse.copy(pickCam.projectionMatrix).invert();
  havePickCam = true;
}

const nextFrame = () => new Promise((res) => requestAnimationFrame(res));

async function startWoven() {
  let w;
  try { w = await createInline3D({ lazy: false }); } catch { return; }
  if (!w.supported) return;
  dxr = w;
  woven = true; // stops the flat loop
  cover.hidden = false; // on top of the canvas until the first woven frame; a hard cut, never a fade
  hero.classList.add('woven'); // hides the full-bleed HTML label layer (display: none)
  hero.querySelectorAll('[data-overlay]').forEach((el) => dxr.addGlobalOverlay(el));
  bubbles.slice().forEach(unsay);
  buildLabels3d();
  showLabels3d(true);

  renderer.setPixelRatio(1); // getViewport() is already in backing-store pixels
  renderer.autoClear = false;
  renderer.setClearColor(SKY, 1); // a transparent woven frame comes out black on the panel
  sizeSBS();
  frameSubject();
  renderer.clear();

  // The depth cursor rises over content that comes out of the glass (the street, the front rooms).
  const solids = scene.children.filter((o) => !o.userData.person && o !== labels3d && !o.isLight);
  cursor = new DepthCursor(THREE, { canvas, hitTest: raycastHitTest(THREE, solids), raysPerFrame: 4 });
  stage.add(cursor.object);

  // Settle the canvas for two frames before registering it (rule 4).
  await nextFrame(); await nextFrame();
  handle = dxr.addScene(canvas, onFrame, { virtualDisplayHeight: VDH, rectCover: 'auto', onLayerLost: backToFlat });
  handle.firstWoven.then(() => (cover.hidden = true));
  addEventListener('pagehide', () => dxr.close());

  const slider = document.getElementById('depth');
  slider.value = depth;
  slider.addEventListener('input', () => { depth = Number(slider.value); applyDepth(); });

  // Reading the cards below the hero: put the panel in real 2D for sharp text, and back to 3D when
  // the office scrolls into view (the SDK eases the disparity in and out).
  let stereoOn = true;
  new IntersectionObserver(([e]) => {
    const want = e.intersectionRatio >= 0.25;
    if (want === stereoOn) return;
    stereoOn = want;
    dxr.setStereoEnabled(want).catch(() => {});
  }, { threshold: [0, 0.25, 0.5] }).observe(hero);
}

function backToFlat() {
  woven = false;
  cover.hidden = true;
  hero.classList.remove('woven');
  showLabels3d(false);
  bubbles.slice().forEach(unsay);
  if (cursor) { stage.remove(cursor.object); cursor.dispose(); cursor = null; }
  depthRoot.scale.set(1, 1, 1);
  scene.position.set(0, 0, 0);
  scene.rotation.set(0, 0, 0);
  scene.scale.setScalar(1);
  setShadowScale(1);
  renderer.autoClear = true;
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  startFlat();
}

startFlat();
hero.classList.add('ready');
// Start with a little chatter so the office is already busy on arrival.
people.slice().sort(() => Math.random() - 0.5).slice(0, 3).forEach((p) => say(p));
if (tryWoven) startWoven();
