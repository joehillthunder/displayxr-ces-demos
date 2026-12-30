// The set around the products. Sizes in display metres unless noted: z = 0 is the glass, +z comes out.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BACK = 0.17; // room depth: far enough for look-around, near enough to stay comfortable
const NOISE = `
float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}`;

// Softboxes in a red room: what the leather, glass and metal reflect.
export function studio() {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: 0x8a5046, side: THREE.BackSide })));
  const box = (w, h, x, y, z, c, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  box(1.6, 6, -4, 1, 2.4, 0xfff0de, 9); box(1.1, 5, 4, 1, 2, 0xffe2c4, 7);
  box(5, 2, 0, 4.6, 0.5, 0xffffff, 6); box(0.5, 5, 1.5, 0.5, 4.6, 0xffffff, 5); box(4, 1.2, 0, 0, -4.7, 0xff9a70, 3);
  return s;
}

// Receding arches behind the glass. The walls start exactly at the screen's edge, so nothing is cut off by the frame.
export function makeRoom(H, aspect) {
  const W = H * aspect, group = new THREE.Group(), made = [];
  const add = (geo, mat, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.z = z; group.add(m); made.push(geo, mat); return m; };
  const N = 5, near = new THREE.Color(0x9a463f), far = new THREE.Color(0xb8604f);
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1), z = i ? -0.104 - (i - 1) * 0.017 : -0.012, c = near.clone().lerp(far, k);
    const w = W * (0.94 - 0.11 * i), top = H * (0.47 - 0.035 * i), r = Math.min(w / 2, H * 0.42), base = -H * 0.62;
    const s = new THREE.Shape([[-W, -H], [W, -H], [W, H], [-W, H]].map((p) => new THREE.Vector2(...p)));
    const h = new THREE.Path(); h.moveTo(-w / 2, base); h.lineTo(-w / 2, top - r);
    h.absarc(-w / 2 + r, top - r, r, Math.PI, Math.PI / 2, true); h.lineTo(w / 2 - r, top); h.absarc(w / 2 - r, top - r, r, Math.PI / 2, 0, true); h.lineTo(w / 2, base); h.closePath();
    s.holes.push(h);
    add(new THREE.ExtrudeGeometry(s, { depth: 0.007, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 3, curveSegments: 48 }),
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }), z - 0.0086);
  }
  // Lit back wall: a soft glow, no detail, because it is the deepest thing on screen.
  const wall = add(new THREE.PlaneGeometry(W * 3, H * 3), new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: new THREE.Color(0xd08a6c) }, uB: { value: new THREE.Color(0xb0584a) } },
    vertexShader: '#include <common>\nvarying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * dxrView(modelMatrix * vec4(position, 1.), viewMatrix); }',
    fragmentShader: `varying vec2 v; uniform float uT; uniform vec3 uA, uB;
void main(){ float d = length((v - vec2(.012 * sin(uT * .3), .01)) / ${(H * 0.75).toFixed(4)}); gl_FragColor = vec4(mix(uA, uB, smoothstep(0., 1., d)), 1.);
#include <colorspace_fragment>
}` }), -BACK);
  const floor = add(new THREE.PlaneGeometry(W * 2, BACK).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a3a38, roughness: 0.4 }), -BACK / 2);
  floor.position.y = -H / 2;
  return { group, tick: (s) => { wall.material.uniforms.uT.value = s; }, dispose: () => made.forEach((m) => m.dispose()) };
}

// A silk band looping behind, beside and in front of the product.
export function makeRibbon() {
  const N = 260, M = 9, pos = new Float32Array(N * M * 3), uv = new Float32Array(N * M * 2), idx = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    uv.set([i / N, j / (M - 1)], (i * M + j) * 2);
    if (j < M - 1) { const a = i * M + j, b = ((i + 1) % N) * M + j; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: 0x1f6b4a, roughness: 0.42, sheen: 1, sheenColor: new THREE.Color(0x9fe0b8), sheenRoughness: 0.35, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const c = new THREE.Vector3(), n = new THREE.Vector3(), tan = new THREE.Vector3(), w = new THREE.Vector3();
  const at = (a, s, o) => o.set(
    0.134 * Math.cos(a) + 0.006 * Math.sin(3 * a + s * 0.7),
    // low in front, high behind: it never hides the product
    -0.012 - 0.07 * Math.sin(a) + 0.013 * Math.sin(2 * a - s * 0.55) + 0.005 * Math.sin(5 * a + s),
    -0.006 + 0.079 * Math.sin(a) + 0.003 * Math.sin(2 * a + s * 0.5));
  return { mesh, tick(s) {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      at(a, s, c); at(a + 0.02, s, tan); tan.sub(c).normalize();
      const roll = a + 0.7 * Math.sin(2 * a - s * 0.4); // one full twist per loop
      n.set(Math.cos(a), 0, Math.sin(a)); w.crossVectors(tan, n).normalize(); n.crossVectors(w, tan);
      w.multiplyScalar(Math.cos(roll * 1)).addScaledVector(n, Math.sin(roll * 1));
      for (let j = 0; j < M; j++) {
        const x = (j / (M - 1) - 0.5), k = x * 0.021, f = 0.0012 * Math.sin(9 * a + s * 1.3) * (1 - 4 * x * x), q = (i * M + j) * 3;
        pos[q] = c.x + w.x * k + n.x * f; pos[q + 1] = c.y + w.y * k + n.y * f; pos[q + 2] = c.z + w.z * k + n.z * f;
      }
    }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
  } };
}

// Point sprites sized in metres, so both eyes and every zoom agree on their size.
const POINT = `#include <common>
uniform float uH; void place(vec4 mv, float size){ gl_Position = projectionMatrix * mv; gl_PointSize = max(1.5, size * projectionMatrix[1][1] * uH * .5 / gl_Position.w); }`;
const DOT = `vec2 q = gl_PointCoord * 2. - 1.; float r2 = dot(q, q); if (r2 > 1.) discard;`;

export function makeDust(H) {
  const N = 70, p = new Float32Array(N * 3), a = new Float32Array(N);
  for (let i = 0; i < N; i++) { p.set([(Math.random() - 0.5) * H * 1.7, (Math.random() - 0.5) * H, -0.02 + Math.random() * 0.06], i * 3); a[i] = Math.random(); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('a', new THREE.BufferAttribute(a, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uH: { value: 1000 } },
    vertexShader: `${POINT} attribute float a; uniform float uT; varying float vA; void main(){ vec3 p = position;
p.x += .012 * sin(uT * .23 + a * 40.); p.y = mod(p.y + uT * .0035 * (.4 + a) + ${(H / 2).toFixed(4)}, ${H.toFixed(4)}) - ${(H / 2).toFixed(4)}; p.z += .006 * sin(uT * .3 + a * 70.);
vA = .15 + .35 * pow(.5 + .5 * sin(uT * (.5 + a) + a * 90.), 3.); place(dxrView(modelMatrix * vec4(p, 1.), viewMatrix), .0011 + .0012 * a); }`,
    fragmentShader: `varying float vA; void main(){ ${DOT} gl_FragColor = vec4(vec3(1., .82, .56), vA * (1. - r2)); \n#include <colorspace_fragment>\n}` });
  const points = new THREE.Points(geo, m); points.frustumCulled = false; points.renderOrder = 6;
  return { points, tick(s, h) { m.uniforms.uT.value = s; m.uniforms.uH.value = h; } };
}

// ---- products as points ------------------------------------------------------------------------
const COUNT = 26000;
// Area-weighted points on the product's surface, coloured from its own textures, in `space` coordinates.
export function samplePoints(holder, space) {
  holder.updateWorldMatrix(true, true); space.updateWorldMatrix(true, false);
  const inv = space.matrixWorld.clone().invert(), tri = [], cum = []; let sum = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), images = new Map();
  const image = (tex) => {
    if (!tex?.image) return null;
    if (!images.has(tex)) { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true });
      try { g.drawImage(tex.image, 0, 0, 256, 256); images.set(tex, g.getImageData(0, 0, 256, 256).data); } catch { images.set(tex, null); } }
    return images.get(tex);
  };
  holder.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry, P = g.attributes.position, n = g.index ? g.index.count : P.count, m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const v = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) A.fromBufferAttribute(P, i).applyMatrix4(m).toArray(v, i * 3);
    const mesh = { v, uv: g.attributes.uv, img: image(o.material.map), col: o.material.color };
    for (let i = 0; i < n; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k));
      A.fromArray(v, a * 3); B.fromArray(v, b * 3).sub(A); C.fromArray(v, c * 3).sub(A); sum += B.cross(C).length(); tri.push(mesh, a, b, c); cum.push(sum);
    }
  });
  const pos = new Float32Array(COUNT * 3), col = new Float32Array(COUNT * 3), c = new THREE.Color();
  for (let i = 0; i < COUNT; i++) {
    const x = Math.random() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < x) lo = mid + 1; else hi = mid; }
    const [m, a, b, d] = tri.slice(lo * 4, lo * 4 + 4); let u = Math.random(), w = Math.random(); if (u + w > 1) { u = 1 - u; w = 1 - w; } const k = 1 - u - w;
    for (let q = 0; q < 3; q++) pos[i * 3 + q] = m.v[a * 3 + q] * k + m.v[b * 3 + q] * u + m.v[d * 3 + q] * w;
    c.copy(m.col);
    if (m.img && m.uv) { const f = (z) => ((z % 1) + 1) % 1, U = f(m.uv.getX(a) * k + m.uv.getX(b) * u + m.uv.getX(d) * w), V = f(m.uv.getY(a) * k + m.uv.getY(b) * u + m.uv.getY(d) * w), j = ((V * 255 | 0) * 256 + (U * 255 | 0)) * 4;
      c.multiply(new THREE.Color().setRGB(m.img[j] / 255, m.img[j + 1] / 255, m.img[j + 2] / 255, THREE.SRGBColorSpace)); }
    c.toArray(col, i * 3);
  }
  return { pos, col };
}

export function makeSwarm() {
  const geo = new THREE.BufferGeometry(), rnd = new Float32Array(COUNT * 3).map(() => Math.random());
  const attr = (n) => { const a = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3); geo.setAttribute(n, a); return a; };
  const from = attr('position'), to = attr('aTo'), c0 = attr('aC0'), c1 = attr('aC1'); geo.setAttribute('aR', new THREE.BufferAttribute(rnd, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, uniforms: { uP: { value: 0 }, uT: { value: 0 }, uH: { value: 1000 } },
    vertexShader: `${POINT} attribute vec3 aTo, aC0, aC1, aR; uniform float uP, uT; varying vec3 vC; varying float vA; void main(){
float lag = .22 * aR.x, k = clamp((uP - .08 - lag) / .55, 0., 1.), e = k * k * (3. - 2. * k), arc = sin(3.14159 * e);
vec3 p = mix(position, aTo, e);
float ang = arc * (1.6 + 1.6 * aR.y); // swirl round the pedestal's axis
p.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p.xz;
float rad = length(p.xz); p.xz *= 1. + arc * (.35 + .75 * aR.z) * (.62 / max(.25, rad)) * .6;
p.y += arc * (.16 * sin(aR.y * 6.28 + uT) + .22 * aR.z);
vC = mix(mix(aC0, aC1, e), vec3(.95, .42, .1), arc * .5);
vA = smoothstep(.0, .12, uP) * (1. - smoothstep(.86, 1., uP));
vec4 mv = dxrView(modelMatrix * vec4(p, 1.), viewMatrix); place(mv, (.0011 + .0009 * aR.y) * (1. + .5 * arc)); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ ${DOT} if (vA < .02) discard; float z = sqrt(1. - r2); gl_FragColor = vec4(vC * (.35 + .75 * z) + .1 * pow(z, 14.), vA);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
  const points = new THREE.Points(geo, m); points.frustumCulled = false; points.renderOrder = 5; points.visible = false;
  return { points, set(a, b) { from.array.set(a.pos); to.array.set(b.pos); c0.array.set(a.col); c1.array.set(b.col); for (const x of [from, to, c0, c1]) x.needsUpdate = true; },
    tick(p, s, h) { m.uniforms.uP.value = p; m.uniforms.uT.value = s; m.uniforms.uH.value = h; } };
}

// Eats a material away with 3D noise and a hot gold edge. cut: 0 = whole, 1 = gone.
// fadeFrom: also fades with depth below the pedestal top, for the reflection.
export function dissolve(m, cut, reflection = null) {
  if (m.userData.cutBy === cut) return m;
  m.userData = { ...m.userData, cutBy: cut };
  m.onBeforeCompile = (s) => {
    s.uniforms.uCut = cut; if (reflection) s.uniforms.uTop = reflection;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform float uCut; ${reflection ? 'uniform vec2 uTop;' : ''}\n${NOISE}`)
      .replace('#include <opaque_fragment>', `float dn = .65 * vnoise(vWp * 260.) + .35 * vnoise(vWp * 700.); float edge = dn - (uCut * 1.1 - .05);
if (uCut > .001) { if (edge < 0.) discard; outgoingLight += vec3(1.6, .75, .22) * (1. - smoothstep(0., .07, edge)); }
${reflection ? 'diffuseColor.a *= .42 * (1. - smoothstep(0., uTop.y, uTop.x - vWp.y));' : ''}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (reflection ? 'cut-mirror' : 'cut');
  m.needsUpdate = true; return m;
}

// The product upside down under the pedestal's top, fading with depth: a polished-stone reflection.
export function mirror(holder, cut) {
  const pivot = holder.clone(), group = new THREE.Group(), mats = new Map(), src = [], dst = [], uTop = { value: new THREE.Vector2() };
  pivot.visible = true; group.add(pivot); group.scale.y = -1; group.visible = false;
  holder.traverse((o) => { if (o.isMesh) src.push(o); }); pivot.traverse((o) => { if (o.isMesh) dst.push(o); });
  const sync = () => src.forEach((o, i) => {
    const m = o.material; if (!mats.has(m)) { const c = m.clone(); c.transparent = true; c.depthWrite = true; mats.set(m, dissolve(c, cut, uTop)); }
    const c = mats.get(m); if (m.color) c.color.copy(m.color); dst[i].material = c;
  });
  const v = new THREE.Vector3();
  dst.forEach((o) => { o.castShadow = o.receiveShadow = false; o.renderOrder = 2; o.onBeforeRender = () => { group.getWorldPosition(v); uTop.value.set(v.y, 0.028); }; });
  sync(); return { group, sync };
}
