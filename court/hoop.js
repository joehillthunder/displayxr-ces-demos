// Ball, hoop, net and the shot simulation. Units are feet; the rim's centre is (0, 10, 0) and the court runs toward +z.
import * as THREE from 'three';
export const G = 32.174, RIM = 0.75, BALL = 0.39, RIM_Y = 10, BOARD_Z = -1.25;

let ballParts = null;
export function makeBall() {
  if (!ballParts) {
    // Leather with raised pebbles and sunk seams, drawn per pixel so it holds up close.
    const w = 2048, h = 1024, col = new ImageData(w, h), hgt = new ImageData(w, h), cells = new Map();
    const cell = (i, j) => { const k = i * 4096 + j; if (!cells.has(k)) cells.set(k, [Math.random() * 0.5 + 0.25, Math.random() * 0.5 + 0.25]); return cells.get(k); };
    for (let y = 0; y < h; y++) { const lat = (y / h) * Math.PI, sl = Math.max(0.05, Math.sin(lat)), n = Math.max(8, Math.round((w / 11) * sl));
      for (let x = 0; x < w; x++) {
        const lon = (x / w) * Math.PI * 2, px = sl * Math.cos(lon), py = Math.cos(lat), pz = sl * Math.sin(lon);
        // four seams: two great circles and the two curved ones
        const seam = Math.min(Math.abs(py), Math.abs(px), Math.abs(Math.hypot(pz - 1.32, py * 0.92) - 0.93), Math.abs(Math.hypot(pz + 1.32, py * 0.92) - 0.93)), s = Math.min(1, Math.max(0, (seam - 0.011) / 0.012));
        const u = (x / w) * n, v = y / 11, ci = Math.floor(u), cj = Math.floor(v), c = cell(ci, cj), r = Math.hypot(u - ci - c[0], v - cj - c[1]), bump = Math.max(0, 1 - r * r * 4.2);
        const k = (y * w + x) * 4, shade = 0.86 + 0.18 * bump;
        col.data[k] = 34 + (204 * shade - 34) * s; col.data[k + 1] = 22 + (101 * shade - 22) * s; col.data[k + 2] = 18 + (44 * shade - 18) * s; col.data[k + 3] = 255;
        const b = 60 * s + 130 * bump * s; hgt.data[k] = hgt.data[k + 1] = hgt.data[k + 2] = b; hgt.data[k + 3] = 255;
      } }
    const tex = (d) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.anisotropy = 16; t.wrapS = THREE.RepeatWrapping; return t; };
    const map = tex(col); map.colorSpace = THREE.SRGBColorSpace;
    ballParts = [new THREE.SphereGeometry(BALL, 96, 64), new THREE.MeshStandardMaterial({ map, roughness: 0.6, bumpMap: tex(hgt), bumpScale: 1.2 })];
  }
  const m = new THREE.Mesh(...ballParts); m.castShadow = true; return m;
}

export function makeHoop() {
  const g = new THREE.Group(), add = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; g.add(m); return m; };
  const red = new THREE.MeshStandardMaterial({ color: 0xe2501f, roughness: 0.35, metalness: 0.2 }), white = new THREE.MeshStandardMaterial({ color: 0xc3d0e6, roughness: 0.5 }), steel = new THREE.MeshStandardMaterial({ color: 0x33517f, roughness: 0.5 });
  add(new THREE.TorusGeometry(RIM + 0.026, 0.03, 14, 72).rotateX(Math.PI / 2), red, 0, RIM_Y, 0);
  add(new THREE.BoxGeometry(0.5, 0.12, 0.5), red, 0, RIM_Y - 0.03, -1.0);
  const glass = add(new THREE.BoxGeometry(6, 3.5, 0.08), new THREE.MeshStandardMaterial({ color: 0xcfe4f5, transparent: true, opacity: 0.16, roughness: 0.05, depthWrite: false }), 0, 11.25, BOARD_Z - 0.05, false); glass.renderOrder = 3;
  const bar = (w, h, x, y) => add(new THREE.BoxGeometry(w, h, 0.1), white, x, y, BOARD_Z - 0.05);
  bar(6, 0.17, 0, 12.92); bar(6, 0.17, 0, 9.58); bar(0.17, 3.5, -2.92, 11.25); bar(0.17, 3.5, 2.92, 11.25);
  bar(2, 0.13, 0, 11.44); bar(2, 0.13, 0, 10.06); bar(0.13, 1.5, -0.94, 10.75); bar(0.13, 1.5, 0.94, 10.75);
  const support = new THREE.Group(); g.add(support); g.userData.support = support;
  const arm = (a, b, r) => { const d = new THREE.Vector3().subVectors(b, a), m = add(new THREE.CylinderGeometry(r, r, d.length(), 14), steel, 0, 0, 0); support.add(m); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); };
  const V = (...a) => new THREE.Vector3(...a);
  arm(V(0, 0, -9), V(0, 9.5, -7.6), 0.36); arm(V(0, 9.4, -7.6), V(0, 10.6, BOARD_Z - 0.2), 0.2); arm(V(0, 7.4, -7.9), V(0, 9.8, BOARD_Z - 0.2), 0.13);
  return g;
}

// A net of linked points (Verlet), pushed around by the ball.
export function makeNet() {
  const C = 14, Rr = 7, P = [], links = [];
  for (let r = 0; r < Rr; r++) for (let c = 0; c < C; c++) {
    const a = ((c + (r % 2) / 2) / C) * Math.PI * 2, rad = RIM * (1 - 0.42 * Math.sqrt(r / (Rr - 1))), p = new THREE.Vector3(Math.cos(a) * rad, RIM_Y - 0.02 - r * 0.25, Math.sin(a) * rad);
    P.push({ p, o: p.clone(), rest: p.clone(), pin: r === 0 });
  }
  for (let r = 0; r < Rr - 1; r++) for (let c = 0; c < C; c++) { const a = r * C + c, d = r % 2 ? 1 : -1; for (const n of [c, (c + d + C) % C]) links.push([a, (r + 1) * C + n]); }
  const len = links.map(([a, b]) => P[a].p.distanceTo(P[b].p)), d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), s = new THREE.Vector3(), mid = new THREE.Vector3(), M = new THREE.Matrix4();
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), links.length); mesh.frustumCulled = false; mesh.castShadow = true;
  const draw = () => { links.forEach(([a, b], i) => { d.subVectors(P[b].p, P[a].p); const l = d.length(); mesh.setMatrixAt(i, M.compose(mid.lerpVectors(P[a].p, P[b].p, 0.5), q.setFromUnitVectors(up, d.divideScalar(l || 1)), s.set(1, l, 1))); }); mesh.instanceMatrix.needsUpdate = true; };
  draw();
  return { mesh, draw, step(dt, balls) {
    for (const n of P) { if (n.pin) continue; const vx = (n.p.x - n.o.x) * 0.985, vy = (n.p.y - n.o.y) * 0.985, vz = (n.p.z - n.o.z) * 0.985; n.o.copy(n.p); n.p.x += vx + (n.rest.x - n.p.x) * 0.0012; n.p.y += vy - G * dt * dt; n.p.z += vz + (n.rest.z - n.p.z) * 0.0012; }
    for (let k = 0; k < 5; k++) {
      links.forEach(([a, b], i) => { const A = P[a], B = P[b]; d.subVectors(B.p, A.p); const l = d.length() || 1e-6, f = (l - len[i]) / l; if (A.pin) B.p.addScaledVector(d, -f); else { A.p.addScaledVector(d, f / 2); B.p.addScaledVector(d, -f / 2); } });
      for (const b of balls) if (b.y < 11 && b.y > 7) for (const n of P) { if (n.pin) continue; d.subVectors(n.p, b); const l = d.length(); if (l < BALL + 0.02) n.p.addScaledVector(d, (BALL + 0.02 - l) / (l || 1)); }
    }
  } };
}

// Launch velocity that carries the ball from `from` through the rim's centre at the given angle (no air drag).
export function launch(from, deg, over = 0, side = 0) {
  const d = Math.hypot(from.x, from.z), th = THREE.MathUtils.degToRad(deg), h = RIM_Y - from.y;
  const v = Math.sqrt((G * d * d) / (2 * Math.cos(th) ** 2 * (d * Math.tan(th) - h))) * (1 + over), a = Math.atan2(-from.x, -from.z) + side;
  return new THREE.Vector3(Math.sin(a) * Math.cos(th) * v, Math.sin(th) * v, Math.cos(a) * Math.cos(th) * v);
}
const D = new THREE.Vector3(), N = new THREE.Vector3();
function hit(s, n, depth, e) { s.p.addScaledVector(n, depth); const vn = s.v.dot(n); if (vn < 0) { s.v.addScaledVector(n, -(1 + e) * vn); s.touched = true; } }
export function step(s, dt) {
  const y0 = s.p.y; s.v.y -= G * dt; s.p.addScaledVector(s.v, dt); s.t += dt;
  const r = Math.hypot(s.p.x, s.p.z);
  if (r > 1e-4) { D.set(s.p.x - (s.p.x / r) * (RIM + 0.026), s.p.y - RIM_Y, s.p.z - (s.p.z / r) * (RIM + 0.026)); const l = D.length(); if (l < BALL + 0.03) hit(s, N.copy(D).divideScalar(l || 1), BALL + 0.03 - l, 0.55); }
  D.set(s.p.x - THREE.MathUtils.clamp(s.p.x, -3, 3), s.p.y - THREE.MathUtils.clamp(s.p.y, 9.5, 13), s.p.z - THREE.MathUtils.clamp(s.p.z, BOARD_Z - 0.1, BOARD_Z)); const l = D.length(); if (l < BALL && l > 1e-6) hit(s, N.copy(D).divideScalar(l), BALL - l, 0.68);
  if (s.p.y < BALL) { hit(s, N.set(0, 1, 0), BALL - s.p.y, 0.74); s.v.x *= 0.985; s.v.z *= 0.985; s.floor = true; }
  if (!s.made && y0 >= RIM_Y && s.p.y < RIM_Y && r < RIM) { s.made = true; s.v.x *= 0.45; s.v.z *= 0.45; s.v.y *= 0.72; }
  return s;
}
export const shot = (from, v) => ({ p: from.clone(), v: v.clone(), t: 0, made: false, touched: false, floor: false });
