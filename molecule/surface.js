// Naive surface nets over a smooth atom density: a closed, even mesh of the protein's surface.
import * as THREE from 'three';

export function surfaceNet(atoms, h) {
  const box = new THREE.Box3(); atoms.forEach((a) => box.expandByPoint(a.p)); box.expandByScalar(5);
  const o = box.min, n = box.getSize(new THREE.Vector3()).divideScalar(h).ceil().addScalar(1), X = n.x, Y = n.y, Z = n.z;
  const f = new Float32Array(X * Y * Z), bw = new Float32Array(X * Y * Z), at = (x, y, z) => x + X * (y + Y * z);
  const K = 1.9; // sharpness: higher follows single atoms more closely
  for (const a of atoms) {
    const R = a.r * 1.95, lo = [0, 1, 2].map((i) => Math.max(0, Math.ceil((a.p.getComponent(i) - R - o.getComponent(i)) / h))), hi = [0, 1, 2].map((i) => Math.min(n.getComponent(i) - 1, Math.floor((a.p.getComponent(i) + R - o.getComponent(i)) / h)));
    for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) {
      const d2 = (o.x + x * h - a.p.x) ** 2 + (o.y + y * h - a.p.y) ** 2 + (o.z + z * h - a.p.z) ** 2, e = Math.exp(K * (1 - d2 / (a.r * a.r))), i = at(x, y, z);
      f[i] += e; bw[i] += e * a.b;
    }
  }
  const pos = [], nor = [], bf = [], idx = [], id = new Int32Array(X * Y * Z).fill(-1);
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], off = [...Array(8).keys()].map((c) => (c & 1) + X * ((c >> 1 & 1) + Y * (c >> 2 & 1)));
  for (let z = 0; z < Z - 1; z++) for (let y = 0; y < Y - 1; y++) for (let x = 0; x < X - 1; x++) {
    const i = at(x, y, z), v = off.map((q) => f[i + q] - 1); let s = 0; for (let c = 0; c < 8; c++) if (v[c] > 0) s |= 1 << c;
    if (!s || s === 255) continue;
    let px = 0, py = 0, pz = 0, k = 0;
    for (const [a, b] of E) if ((v[a] > 0) !== (v[b] > 0)) { const t = v[a] / (v[a] - v[b]); const q = (m) => (a >> m & 1) + t * ((b >> m & 1) - (a >> m & 1)); px += q(0); py += q(1); pz += q(2); k++; }
    px /= k; py /= k; pz /= k; id[i] = pos.length / 3; pos.push(o.x + (x + px) * h, o.y + (y + py) * h, o.z + (z + pz) * h);
    // outward normal = downhill in density
    let gx = 0, gy = 0, gz = 0, B = 0, W = 0;
    for (let c = 0; c < 8; c++) { const wx = c & 1 ? px : 1 - px, wy = c >> 1 & 1 ? py : 1 - py, wz = c >> 2 & 1 ? pz : 1 - pz, q = v[c] + 1; gx += (c & 1 ? 1 : -1) * wy * wz * q; gy += (c >> 1 & 1 ? 1 : -1) * wx * wz * q; gz += (c >> 2 & 1 ? 1 : -1) * wx * wy * q; B += bw[i + off[c]]; W += f[i + off[c]]; }
    const l = Math.hypot(gx, gy, gz) || 1; nor.push(-gx / l, -gy / l, -gz / l); bf.push(W ? B / W : 30);
  }
  const S = [1, X, X * Y];
  for (let z = 1; z < Z - 1; z++) for (let y = 1; y < Y - 1; y++) for (let x = 1; x < X - 1; x++) {
    const i = at(x, y, z), a = f[i] > 1;
    for (let d = 0; d < 3; d++) { const b = f[i + S[d]] > 1; if (a === b) continue; const u = S[(d + 1) % 3], w = S[(d + 2) % 3], q = [id[i - u - w], id[i - w], id[i], id[i - u]]; if (q.some((m) => m < 0)) continue;
      if (a) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(bf, 1)); g.setIndex(idx);
  return g;
}
