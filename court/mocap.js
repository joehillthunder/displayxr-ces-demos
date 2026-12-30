// A recorded jump shot (CMU motion capture) played on rigged figures and as a bare skeleton. Units: feet.
import * as THREE from 'three';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const FT = (2.54 / 0.45 / 100) * 3.28084; // CMU length unit -> feet
const FPS = 60;
// figure bone, its child (gives the bone's direction), the recorded joint and its child
const side = (S) => [['Shoulder', 'Arm'], ['Arm', 'ForeArm'], ['ForeArm', 'Hand'], ['UpLeg', 'Leg'], ['Leg', 'Foot'], ['Foot', 'ToeBase']].map(([a, b]) => [S + a, S + b, S + a, S + b]).concat([[S + 'Hand', S + 'HandMiddle1', S + 'Hand', S + 'FingerBase']]);
const MAP = [['Hips', 'Spine', 'Hips', null], ['Spine', 'Spine1', 'LowerBack', 'Spine'], ['Spine1', 'Spine2', 'Spine', 'Spine1'], ['Spine2', 'Neck', 'Spine1', null], ['Neck', 'Head', 'Neck', null], ['Head', 'HeadTop_End', 'Head', null], ...side('Left'), ...side('Right')];
const SHOW = ['Hips', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase', 'LowerBack', 'Spine', 'Spine1', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftFingerBase', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightFingerBase'];

export async function loadShot(url) {
  const { skeleton, clip } = await new BVHLoader().loadAsync(url), root = skeleton.bones[0], by = {};
  for (const b of skeleton.bones) by[b.name] ||= b;
  const mixer = new THREE.AnimationMixer(root); mixer.clipAction(clip).play();
  const n = Math.floor(clip.duration * FPS), P = {}, Q = {};
  for (const k in by) { P[k] = new Float32Array(n * 3); Q[k] = new Float32Array(n * 4); }
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) { mixer.setTime(i / FPS + 1e-3); root.updateMatrixWorld(true); for (const k in by) { by[k].getWorldPosition(p).multiplyScalar(FT).toArray(P[k], i * 3); by[k].getWorldQuaternion(q).toArray(Q[k], i * 4); } }
  const at = (k, i, o = new THREE.Vector3()) => o.fromArray(P[k], Math.min(n - 1, Math.max(0, i)) * 3);
  let rel = 0; for (let i = 0; i < n; i++) if (P.RightHand[i * 3 + 1] > P.RightHand[rel * 3 + 1]) rel = i;
  // Everything is measured from where the shooter stands at release, facing -z.
  const base = at('Hips', rel).clone(), dir = at('RightHand', rel - 14).add(at('LeftHand', rel - 14)).multiplyScalar(0.5).sub(at('Hips', rel - 14)); dir.y = 0;
  const turn = new THREE.Quaternion().setFromUnitVectors(dir.normalize(), new THREE.Vector3(0, 0, -1)), v = new THREE.Vector3(); base.y = 0;
  for (const k in P) for (let i = 0; i < n; i++) { v.fromArray(P[k], i * 3).sub(base).applyQuaternion(turn).toArray(P[k], i * 3); q.fromArray(Q[k], i * 4).premultiply(turn).toArray(Q[k], i * 4); }
  const angle = (a, b, c, i) => THREE.MathUtils.radToDeg(at(a, i).sub(at(b, i)).angleTo(at(c, i).sub(at(b, i))));
  let stand = 0, knee = 180; for (let i = 0; i < 30; i++) stand += at('Hips', i).y / 30;
  let top = 0; for (let i = rel - 60; i < rel + 30; i++) { top = Math.max(top, at('Hips', i).y); knee = Math.min(knee, angle('RightUpLeg', 'RightLeg', 'RightFoot', i)); }
  return { n, P, Q, at, rel, from: rel - 105, to: Math.min(n - 1, rel + 66), offsets: Object.fromEntries(Object.entries(by).map(([k, b]) => [k, b.position.clone()])),
    parent: Object.fromEntries(Object.entries(by).map(([k, b]) => [k, b.parent?.name])), stand,
    facts: { release: at('RightFingerBase', rel).y, rise: (top - stand) * 12, knee, elbow: angle('RightArm', 'RightForeArm', 'RightHand', rel), joints: SHOW.length } };
}

const lerpP = (rec, k, i, o) => { const a = Math.floor(i); return rec.at(k, a, o).lerp(rec.at(k, a + 1, tmpB), i - a); };
const tmpB = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qp = new THREE.Quaternion();

export async function makeFigure(url, rec) {
  const model = clone((await new GLTFLoader().loadAsync(url)).scene), holder = new THREE.Group(), face = new THREE.Group(), group = new THREE.Group(), B = {};
  model.traverse((o) => { if (o.isBone) B[o.name.replace(/^mixamorig:?/, '')] ||= o; if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
  face.add(model); holder.add(face); group.add(holder); group.updateMatrixWorld(true);
  const w = (b) => b.getWorldPosition(new THREE.Vector3()), across = w(B.LeftUpLeg).sub(w(B.RightUpLeg)); across.y = 0;
  face.quaternion.setFromUnitVectors(across.normalize(), new THREE.Vector3(1, 0, 0)); group.updateMatrixWorld(true);
  const foot = Math.min(w(B.LeftToeBase).y, w(B.RightToeBase).y), s = rec.stand / (w(B.Hips).y - foot) * 0.97; holder.scale.setScalar(s); group.updateMatrixWorld(true);
  const joints = MAP.filter(([b, c]) => B[b] && B[c]).map(([b, c, r, rc]) => {
    const from = w(B[c]).sub(w(B[b])).normalize(), off = rc && rec.offsets[rc], to = off && off.length() > 1e-3 ? off.clone().normalize() : null;
    const rest = B[b].getWorldQuaternion(new THREE.Quaternion());
    return { bone: B[b], r, fix: (to ? new THREE.Quaternion().setFromUnitVectors(from, to) : new THREE.Quaternion()).multiply(rest) };
  });
  const hip = new THREE.Vector3(), m = new THREE.Matrix4();
  return { group, hands: (o) => B.LeftHandMiddle1.getWorldPosition(o).lerp(B.RightHandMiddle1.getWorldPosition(new THREE.Vector3()), 0.55), pose(i) {
    const a = Math.min(rec.n - 2, Math.max(0, Math.floor(i))), f = i - a;
    holder.updateWorldMatrix(true, false); group.getWorldQuaternion(qp); const gq = qp.clone();
    for (const j of joints) {
      qa.fromArray(rec.Q[j.r], a * 4).slerp(qb.fromArray(rec.Q[j.r], (a + 1) * 4), f).multiply(j.fix).premultiply(gq);
      if (j.r === 'Hips') { lerpP(rec, 'Hips', i, hip); group.localToWorld(hip); j.bone.position.copy(hip.applyMatrix4(m.copy(j.bone.parent.matrixWorld).invert())); }
      j.bone.parent.updateWorldMatrix(true, false); j.bone.quaternion.copy(j.bone.parent.getWorldQuaternion(qp).invert().multiply(qa)); j.bone.updateMatrixWorld(false);
    }
  } };
}

// The recording itself: joints, bones, and the paths of the hands, head and feet.
export function makeSkeleton(rec) {
  const group = new THREE.Group(), bones = SHOW.slice(1).map((k) => { let p = rec.parent[k]; while (p && !SHOW.includes(p)) p = rec.parent[p]; return [p || 'Hips', k]; });
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc845, emissive: 0x6a4a00, roughness: 0.35 }), pale = new THREE.MeshStandardMaterial({ color: 0xa9c4f0, roughness: 0.5 });
  const J = new THREE.InstancedMesh(new THREE.SphereGeometry(0.105, 18, 12), gold, SHOW.length), L = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 10), pale, bones.length);
  J.castShadow = L.castShadow = true; J.frustumCulled = L.frustumCulled = false; group.add(J, L);
  const trails = [['RightFingerBase', 0xffc845], ['LeftFingerBase', 0xf08a4a], ['Head', 0xa9c4f0], ['RightLeg', 0x7fd1c2]].map(([k, color]) => {
    const pts = []; for (let i = rec.from; i <= rec.to; i += 3) pts.push(rec.at(k, i).clone());
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, 0.035, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.4 })); m.castShadow = true; group.add(m); return m;
  });
  const M = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), q = new THREE.Quaternion();
  return { group, pose(i) {
    SHOW.forEach((k, n) => { lerpP(rec, k, i, a); J.setMatrixAt(n, M.makeTranslation(a.x, a.y, a.z)); });
    bones.forEach(([p, k], n) => { lerpP(rec, p, i, a); lerpP(rec, k, i, b); d.subVectors(b, a); const l = d.length() || 1e-4; L.setMatrixAt(n, M.compose(a.addScaledVector(d, 0.5), q.setFromUnitVectors(up, d.divideScalar(l)), s.set(1, l, 1))); });
    J.instanceMatrix.needsUpdate = L.instanceMatrix.needsUpdate = true;
    const f = Math.min(1, Math.max(0, (i - rec.from) / (rec.to - rec.from))); for (const t of trails) t.geometry.setDrawRange(0, Math.floor(f * 220) * 8 * 6);
  } };
}
// Where a ball held in both hands sits.
export const held = (rec, i, o) => lerpP(rec, 'LeftFingerBase', i, o).lerp(lerpP(rec, 'RightFingerBase', i, new THREE.Vector3()), 0.6);
