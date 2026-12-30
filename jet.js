// A single-aisle jet modelled in code at 737 MAX 8 proportions (39.5 m long, 35.9 m span), so every edge and paint line
// stays sharp. Metres; nose towards +x, up +y. The paint is a look-alike with no airline marks.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const L = 39.5, V = (...a) => new THREE.Vector3(...a), lerp = THREE.MathUtils.lerp, sm = THREE.MathUtils.smoothstep;
const NOSE = 19, BLUE = '#1d6b78', RED = '#f2efe6', GOLD = '#e8955a', PALE = '#cfd8e6';
// Distance from the nose -> centre height, half height, half width.
function hull(d) {
  const n = Math.min(1, d / 6.2), a = Math.pow(1 - Math.pow(1 - n, 2.15), 0.62), t = sm(d, 25, L) * 0.35 + Math.max(0, (d - 25) / (L - 25)) * 0.65;
  return { y: -0.62 * Math.pow(1 - n, 1.7) + 1.28 * t, h: Math.max(0.01, 2.0 * a * (1 - 0.87 * t)), w: Math.max(0.01, 1.88 * a * (1 - 0.88 * t)) };
}
function grid(nu, nv, at, uv) {
  const p = [], t = [], ix = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const q = at(i / nu, j / nv); p.push(q.x, q.y, q.z); t.push(...uv(i / nu, j / nv, q)); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t; }

// Paint bands follow lines that lean back with the tail: d = distance from nose at height y.
const bandX = (d, y) => d + y * 0.78, BANDS = [[28.6, GOLD], [30.3, RED], [32.0, BLUE]];
const W = 8192, H = 2560, px = W / L;
const paint = canvas(W, H, (g) => {
  const yAt = (v) => -Math.cos(v * Math.PI * 2) * 2; // v runs from the belly, up the right side, over the top and back
  g.fillStyle = BLUE; g.fillRect(0, 0, W, H);
  for (const [d, c] of BANDS) { g.fillStyle = c; g.beginPath(); g.moveTo(W, 0); for (let i = 0; i <= 160; i++) g.lineTo(bandX(d, yAt(1 - i / 160)) * px, (i / 160) * H); g.lineTo(W, H); g.fill(); }
  for (const side of [0, 1]) { // v = .25 and .75 are the two sides; heights are measured along the skin
    const mid = side ? 0.25 : 0.75, S = (H / (Math.PI * 2 * 1.94)), Y = (y) => H * mid + (side ? 1 : -1) * y * S, rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect((x - w / 2) * px, Y(y) - (h / 2) * S, w * px, h * S, r * px); };
    g.lineWidth = 3; g.strokeStyle = 'rgba(8,20,70,.35)'; for (let x = 7; x < 34; x += 2.54) { g.beginPath(); g.moveTo(x * px, Y(-2.6)); g.lineTo(x * px, Y(2.6)); g.stroke(); } for (const y of [-1.1, 1.35]) { g.beginPath(); g.moveTo(5 * px, Y(y)); g.lineTo(33 * px, Y(y)); g.stroke(); }
    for (let x = 6.9; x < 31.4; x += 0.508) { rr(x, 0.42, 0.33, 0.46, 0.13); g.fillStyle = '#dbe3ef'; g.fill(); rr(x, 0.42, 0.24, 0.36, 0.1); g.fillStyle = '#1c2636'; g.fill(); }
    for (const [x, w, h, y] of [[5.55, 0.88, 1.85, 0.02], [32.35, 0.78, 1.7, 0.1], [17.1, 0.52, 1.0, 0.3], [18.1, 0.52, 1.0, 0.3]]) { rr(x, y, w, h, 0.13); g.lineWidth = 9; g.strokeStyle = '#e8edf5'; g.stroke(); }
    // flight deck glass
    const glass = (P) => { g.beginPath(); P.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * px, Y(y))); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = '#dbe3ef'; g.stroke(); g.fillStyle = '#141c28'; g.fill(); };
    glass([[1.95, 2.82], [2.55, 2.82], [2.55, 1.62], [1.72, 1.55]]); glass([[2.66, 1.62], [2.66, 2.5], [3.35, 2.1], [3.3, 1.12], [2.9, 1.1]]); glass([[3.42, 1.14], [3.46, 2.0], [3.95, 1.75], [3.9, 1.2]]);
  }
});
const finPaint = canvas(2048, 2048, (g, w, h) => { // covers x 27..42, y 0..12 (metres from the nose, height)
  const X = (x) => ((x - 27) / 15) * w, Y = (y) => h - (y / 12) * h; g.fillStyle = BLUE; g.fillRect(0, 0, w, h);
  for (const [d, c] of [...BANDS, ]) { g.fillStyle = c; g.beginPath(); g.moveTo(X(bandX(d, 0)), Y(0)); g.lineTo(X(bandX(d, 12)), Y(12)); g.lineTo(w, 0); g.lineTo(w, h); g.fill(); }
  g.strokeStyle = 'rgba(8,20,70,.55)'; g.lineWidth = 4; g.beginPath(); g.moveTo(X(36.6), Y(2)); g.lineTo(X(40.05), Y(9)); g.stroke();
});
// The wing, seen from above: x 12..28 from the nose, z 0..18.
const LE = (z) => 13.7 + z * 0.53, TE = (z) => (z < 5.6 ? 21.9 : 21.9 + (z - 5.6) * 0.29), wingY = (z) => -1.15 + z * 0.105;
const wingPaint = canvas(2048, 2304, (g, w, h) => {
  const X = (x) => ((x - 12) / 16) * w, Y = (z) => (z / 18) * h, line = (P, lw, c) => { g.beginPath(); P.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(z))); g.lineWidth = lw; g.strokeStyle = c; g.stroke(); };
  g.fillStyle = '#aab4c3'; g.fillRect(0, 0, w, h); const ch = (z, f) => [lerp(LE(z), TE(z), f), z], run = (f, a, b) => Array.from({ length: 12 }, (_, i) => ch(lerp(a, b, i / 11), f));
  g.fillStyle = '#e3e8ef'; g.beginPath(); [...run(0, 0, 18), ...run(0.11, 0, 18).reverse()].forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(z))); g.fill();
  const d = 'rgba(40,52,72,.6)'; line(run(0.12, 1.8, 16.6), 4, d); line(run(0.68, 1.8, 12), 5, d); line(run(0.55, 2.6, 11.6), 3, d); line(run(0.74, 12, 16.2), 5, d);
  for (const z of [5.6, 8.6, 12, 16.2]) line([ch(z, z > 11 ? 0.74 : 0.68), ch(z, 1)], 5, d); for (const z of [2.6, 4.4, 6.2, 8, 9.8, 11.6]) line([ch(z, 0.55), ch(z, 0.68)], 4, d); for (const z of [4.2, 7, 9.8, 12.6, 15]) line([ch(z, 0), ch(z, 0.12)], 4, d);
});

// A lofted aerofoil: each section has a leading-edge point, a chord, a thickness ratio and the direction thickness points.
const FOIL = 64; const foil = (t) => { const a = t * Math.PI * 2, c = (1 + Math.cos(a)) / 2, y = 5 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4); return [c, (a < Math.PI ? 1 : -1) * y + 0.06 * c * (1 - c)]; };
function loft(S, uv, flat) {
  const at = (u, v) => { const f = u * (S.length - 1), i = Math.min(S.length - 2, Math.floor(f)), k = f - i, a = S[i], b = S[i + 1], [c, y] = foil(v), ch = lerp(a.c, b.c, k), th = lerp(a.t, b.t, k), n = a.n.clone().lerp(b.n, k).normalize(); return a.p.clone().lerp(b.p, k).add(V(-c * ch, 0, 0)).addScaledVector(n, (flat ? y - 0.06 * c * (1 - c) : y) * ch * th); };
  return grid((S.length - 1) * 6, FOIL, at, (u, v, q) => uv(q));
}
const flip = (g) => { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const a = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = a; } g.computeVertexNormals(); return g; };
function outward(g) { // make the faces point away from the middle of the part
  const p = g.attributes.position, ix = g.index.array, a = V(), b = V(), c = V(); let vol = 0; for (let i = 0; i < ix.length; i += 3) { a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]); c.fromBufferAttribute(p, ix[i + 2]); vol += a.dot(b.cross(c)); } return vol < 0 ? flip(g) : g;
}
const mirror = (g) => outward(g.clone().scale(1, 1, -1));

export function makeJet() {
  const jet = new THREE.Group(), add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; jet.add(o); return o; };
  const gloss = { roughness: 0.28, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }, phys = (o) => new THREE.MeshPhysicalMaterial({ ...gloss, ...o });
  const body = grid(260, 128, (u, v) => { const d = u < 0.25 ? 16 * u * u * (L * 0.25) : u * L, s = hull(d), a = v * Math.PI * 2; return V(NOSE - d, s.y - Math.cos(a) * s.h, Math.sin(a) * s.w); }, (u, v) => [(u < 0.25 ? 16 * u * u * 0.25 : u), v]);
  { const n = body.attributes.normal, row = 129; for (let i = 0; i <= 260; i++) { const a = i * row, b = a + 128, q = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, q.x, q.y, q.z); n.setXYZ(b, q.x, q.y, q.z); } }
  const b2 = outward(body); add(b2, phys({ map: paint, side: THREE.DoubleSide }));

  const wuv = (q) => [(NOSE - q.x - 12) / 16, 1 - Math.abs(q.z) / 18], sec = (z, t) => ({ p: V(NOSE - LE(z), wingY(z), z), c: TE(z) - LE(z), t, n: V(0, 1, 0) });
  const wing = outward(loft([sec(0.6, 0.15), sec(3, 0.135), sec(5.6, 0.12), sec(9, 0.11), sec(13, 0.105), sec(16.7, 0.1)], wuv)), grey = phys({ map: wingPaint, roughness: 0.42, clearcoat: 0.4 }); const left = [];
  add(wing, grey); left.push(add(mirror(wing), grey));
  const tip = (P) => outward(loft(P.map(([x, y, z, c, ny, nz]) => ({ p: V(NOSE - x, y, z), c, t: 0.09, n: V(0, ny, nz) })), () => [0.5, 0.5], true)), zt = 16.7, xt = LE(zt), yt = wingY(zt), ct = TE(zt) - xt;
  const lets = [tip([[xt, yt, zt, ct, 1, 0], [xt + 0.35, yt + 0.16, zt + 0.42, ct * 0.88, 0.75, -0.65], [xt + 0.8, yt + 0.75, zt + 0.78, ct * 0.7, 0.3, -0.95], [xt + 2.0, yt + 2.75, zt + 1.22, 0.55, 0.2, -0.98]]), tip([[xt + 0.35, yt, zt - 0.05, ct * 0.75, 1, 0], [xt + 0.9, yt - 0.4, zt + 0.5, ct * 0.5, 0.6, 0.8], [xt + 1.75, yt - 1.2, zt + 0.95, 0.35, 0.5, 0.86]])];
  const bl = phys({ color: BLUE }); add(mergeGeometries(lets), bl); left.push(add(mergeGeometries(lets.map(mirror)), bl));
  const st = outward(loft([[34.2, 0.4, 4.1], [36.6, 3.6, 2.7], [39.0, 7.15, 1.35]].map(([x, z, c]) => ({ p: V(NOSE - x, 1.35 + z * 0.12, z), c, t: 0.1, n: V(0, 1, 0) })), () => [0.5, 0.5], true)); add(mergeGeometries([st, mirror(st)]), phys({ color: PALE, roughness: 0.4 }));
  const fin = outward(loft([[27.6, 1.75, 9.6, 0.05], [30.8, 2.45, 7.2, 0.08], [32.2, 3.6, 6.2, 0.1], [36.9, 8.9, 2.5, 0.1], [37.3, 9.05, 2.0, 0.06]].map(([x, y, c, t]) => ({ p: V(NOSE - x, y, 0), c, t, n: V(0, 0, 1) })), (q) => [(NOSE - q.x - 27) / 15, q.y / 12], true)); add(fin, phys({ map: finPaint }));

  // engines: nacelle with a polished lip and serrated edge, turning fan, core and cone
  const lathe = (P, n = 144) => new THREE.LatheGeometry(P.map(([x, r]) => new THREE.Vector2(r, x)), n).rotateZ(-Math.PI / 2), fans = [], EX = NOSE - 12.1, EY = -2.05, EZ = 4.95;
  const cowl = lathe([[-4.15, 1.0], [-4.13, 1.03], [-3.2, 1.2], [-2, 1.3], [-1, 1.31], [-0.32, 1.22]]); { const p = cowl.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) < -4.1) { const a = Math.atan2(p.getZ(i), p.getY(i)); p.setX(i, p.getX(i) - 0.17 * Math.abs(((((a / (Math.PI * 2)) * 18) % 1) + 1) % 1 - 0.5) * 2); } cowl.computeVertexNormals(); }
  const lip = lathe([[-0.32, 1.22], [-0.12, 1.15], [-0.02, 1.07], [0, 1.0], [-0.06, 0.94], [-0.3, 0.9], [-0.7, 0.9]]), duct = lathe([[-0.7, 0.9], [-1.4, 0.93], [-4.1, 0.97]]), core = lathe([[-3.4, 0.72], [-4.3, 0.62], [-5.0, 0.5], [-5.0, 0.44], [-4.4, 0.4]]), cone = lathe([[-4.3, 0.34], [-5.0, 0.26], [-5.7, 0.02]], 64);
  const spinner = lathe([[-0.5, 0.001], [-0.58, 0.07], [-0.95, 0.26], [-1.15, 0.29]], 64), blade = grid(10, 3, (u, v) => { const r = 0.26 + u * 0.635, tw = 0.5 + u * 0.62, c = (v - 0.5) * (0.24 + 0.12 * Math.sin(u * 2.6)); return V(-1.02 + Math.cos(tw) * c, r, Math.sin(tw) * c + 0.1 * u * u); }, (u, v) => [u, v]), blades = mergeGeometries(Array.from({ length: 18 }, (_, i) => blade.clone().rotateX((i / 18) * Math.PI * 2)));
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe4e8ee, metalness: 1, roughness: 0.16, side: THREE.DoubleSide }), titan = new THREE.MeshStandardMaterial({ color: 0x8a93a3, metalness: 0.85, roughness: 0.34, side: THREE.DoubleSide }), inner = new THREE.MeshStandardMaterial({ color: 0x59616f, roughness: 0.6, side: THREE.DoubleSide }), navy = phys({ color: BLUE, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(EX, EY, s * EZ); const put = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; e.add(o); return o; };
    put(cowl, navy); put(lip, chrome); put(duct, inner); put(core, titan); put(cone, titan); const f = new THREE.Group(); f.add(new THREE.Mesh(blades, titan), new THREE.Mesh(spinner, inner)); e.add(f); fans.push(f);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.93, 64).rotateY(Math.PI / 2), inner); disc.position.x = -1.5; e.add(disc);
    const py = outward(loft([[-0.9, 1.15, 4.6], [-1.6, 1.95, 5.0]].map(([x, y, c]) => ({ p: V(x, y, 0), c, t: 0.08, n: V(0, 0, 1) })), () => [0.5, 0.5], true)); put(py, phys({ color: PALE })); jet.add(e);
  }
  const pods = [3.4, 7.2, 10.6].map((z) => { const g = new THREE.SphereGeometry(1, 24, 16).scale(1.7, 0.2, 0.17).translate(NOSE - TE(z) + 0.5, wingY(z) - 0.3, z); return g; }), pale = phys({ color: PALE }); add(mergeGeometries(pods), pale); left.push(add(mergeGeometries(pods.map(mirror)), pale));
  { const belly = new THREE.SphereGeometry(1, 64, 32).scale(5.2, 1.0, 2.0).translate(NOSE - 18, -1.5, 0); add(belly, phys({ color: BLUE })); }
  for (const [s, c] of [[1, 0x4dff9a], [-1, 0xff5a4d]]) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: c })); o.position.set(NOSE - xt + 0.05, yt, s * (zt + 0.1)); jet.add(o); }
  return { jet, fans, left, length: L };
}
