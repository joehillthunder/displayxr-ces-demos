// Shared shell: one inline-3D session, the cover until the first woven frame, the real 2D/3D panel
// switch, F11, and a small state() hook for testing.
import * as THREE from 'three';
import { createInline3D } from '@displayxr/inline3d';
import { EyeCamera, EdgeFeather, displayRig } from '@displayxr/inline3d/three';
import { SceneViewer } from '@displayxr/inline3d/viewer';

// ---- crosstalk control -------------------------------------------------------------------------
// Ghosting grows with how far apart a point lands in the two eyes. Each point is slid along the line
// from the point midway between the viewer's eyes, so straight lines stay straight wherever they stand
// while that distance levels off: at most LIMIT[0] of the eye gap behind the glass and LIMIT[1] in front of it.
// Custom vertex shaders must include <common> and use dxrView(worldPosition).
const LIMIT = [Number(new URLSearchParams(location.search).get('behind')) || 0.09, 0.16], EYE_Z = 0.697; // 0.6 m on this panel, in scene units
const f = (n) => n.toFixed(4);
THREE.ShaderChunk.common += `
uniform vec3 dxrEye;
vec4 dxrView(vec4 w, mat4 view){
  float d = max(.05, dxrEye.z - w.z), p = 1. - dxrEye.z / d, k = p > 0. ? ${f(LIMIT[0])} : ${f(LIMIT[1])};
  float q = dxrEye.z / (1. - p / (1. + abs(p) / k));
  return view * vec4(dxrEye + (w.xyz - dxrEye) * (q / d), 1.);
}`;
/** Keeps the shader's dxrEye at the midpoint of the viewer's eyes. three.js does not know this uniform, so it is set here. */
function eyeTracker(gl) {
  const eye = [0, 0, EYE_Z], known = new WeakMap(), use = gl.useProgram.bind(gl); let now = 0, current = null;
  const put = (p) => { if (!p) return; let k = known.get(p); if (!k) known.set(p, k = { at: gl.getUniformLocation(p, 'dxrEye'), n: -1 }); if (k.at && k.n !== now) { gl.uniform3f(k.at, ...eye); k.n = now; } };
  gl.useProgram = (p) => { use(p); current = p; put(p); };
  const follow = (views) => {
    let x = 0, y = 0, z = 0, n = 0; for (const v of views) { const e = v.transform?.position; if (e) { x += e.x; y += e.y; z += e.z; n++; } }
    if (!n || !(z / n > 0.1)) return; eye[0] = x / n; eye[1] = y / n; eye[2] = z / n; now++; put(current);
  };
  follow.reset = () => { eye[0] = eye[1] = 0; eye[2] = EYE_Z; now++; put(current); }; // back to straight ahead, for 2D
  return follow;
}
THREE.ShaderChunk.project_vertex = THREE.ShaderChunk.project_vertex.replace('mvPosition = modelViewMatrix * mvPosition;', `
#ifdef DEPTH_PACKING
  mvPosition = modelViewMatrix * mvPosition; float dxrZ = 0.;
#else
  vec4 dxrW = modelMatrix * mvPosition; float dxrZ = dxrW.z; mvPosition = dxrView(dxrW, viewMatrix);
#endif`);
// Cut-off planes are measured on the true position, not the one with limited depth.
THREE.ShaderChunk.clipping_planes_vertex = '#if NUM_CLIPPING_PLANES > 0\n#ifdef DEPTH_PACKING\n vClipPosition = - mvPosition.xyz;\n#else\n vClipPosition = - (viewMatrix * dxrW).xyz;\n#endif\n#endif';
// Scenes rendered only for reflections are not on the display, so they keep their true shape.
const fromScene = THREE.PMREMGenerator.prototype.fromScene;
THREE.PMREMGenerator.prototype.fromScene = function (scene, ...a) {
  scene.traverse((o) => { for (const m of [o.material].flat()) if (m) m.defines = { ...m.defines, DEPTH_PACKING: 3201 }; });
  return fromScene.call(this, scene, ...a);
};
// Haze is measured from the glass, not the eye, so it is the same for every viewer.
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -dxrZ;\n#endif';

// Textures stay sharp when seen at an angle.
THREE.Texture.DEFAULT_ANISOTROPY = 16;

export const $ = (id) => document.getElementById(id);

// ?ed= names the launcher edition; it is carried between pages so a guest only meets that edition's demos.
export const edition = new URLSearchParams(location.search).get('ed') || 'ces';
export const HOME = `../?ed=${encodeURIComponent(edition)}`;

export async function boot({ V_H, clearColor, renderScale, ...opts }) {
  const q = new URLSearchParams(location.search);
  const canvas = $('stage');
  const wall = await createInline3D({ lazy: false }).catch((e) => {
    console.warn('inline 3D unavailable, showing 2D', e);
    return { supported: false };
  });
  const viewer = new SceneViewer(THREE, canvas, {
    virtualDisplayHeight: V_H, clearColor, fit: 'contain', ...opts,
    renderScale: Number(q.get('q')) || renderScale || 1, // 1.33 x the panel's own per-eye size, for clean edges
  }).useEyeCamera(EyeCamera, EdgeFeather);
  viewer.renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const setEye = eyeTracker(viewer.renderer.getContext());
  const shell = { setEye, wall, viewer, canvas, handle: null, stereo: false, frames: 0, first: null, errors: [] };
  addEventListener('error', (e) => shell.errors.push(e.message));
  addEventListener('unhandledrejection', (e) => shell.errors.push(String(e.reason)));

  // What the panel reports, never what was asked for. "Woven" alone does not mean 3D: with no 3D
  // display connected DisplayXR falls back to a simulated one whose modes all have one view.
  let has3D = false;
  const label = async () => {
    if (wall.supported && shell.handle) {
      has3D = (await wall.getRenderingModes().catch(() => [])).some((m) => m.viewCount === 2);
      shell.stereo = wall.activeMode.viewCount === 2;
    }
    $('status').textContent = !wall.supported ? '2D preview: open in the DisplayXR Browser for 3D'
      : has3D || !shell.handle ? '' : '2D preview: connect the 3D display, then reload';
    const b = $('mode');
    b.disabled = !has3D;
    b.textContent = shell.stereo ? 'Switch to 2D' : 'Switch to 3D';
  };
  // Called once the page has content to draw.
  shell.start = async () => {
    if (wall.supported) {
      shell.handle = wall.addScene(canvas, (v, l, f) => { shell.frames++; setEye(v); viewer.onFrame(v, l, f); },
        { virtualDisplayHeight: V_H, onLayerLost: (...a) => { setEye.reset(); return viewer.onLayerLost(...a); }, bufferClamped: true });
      const cap = new Promise((r) => setTimeout(() => r({ reason: 'page-timeout' }), 6000));
      shell.first = await Promise.race([shell.handle.firstWoven, cap]);
    } else viewer.startMono();
    $('cover').hidden = true;
    if (wall.supported) for (const e of ['renderingmodechange', 'hardwaredisplaystatechange']) wall.on(e, label);
    if (shell.depth !== 1) applyDepth();
    await label();
  };
  // [ and ] make everything shallower or deeper, for tuning on the panel. Remembered on this computer.
  shell.depth = Number(localStorage.getItem('dxr-depth')) || 1;
  const applyDepth = () => shell.handle?.setViewRig(displayRig({ virtualDisplayHeight: V_H, ipdFactor: shell.depth }));
  let note = 0;
  const depthBy = (d) => {
    shell.depth = Math.min(1, Math.max(0.2, Math.round((shell.depth + d) * 10) / 10)); localStorage.setItem('dxr-depth', shell.depth); applyDepth();
    $('status').textContent = `Depth ${Math.round(shell.depth * 100)}%`; clearTimeout(note); note = setTimeout(label, 1500);
  };
  shell.setStereo = async (on) => {
    await label(); // a panel may have been plugged in since
    if (!has3D) return;
    try { await wall.setStereoEnabled(on); await label(); }
    catch (e) { $('status').textContent = 'This display refused the 2D/3D switch'; console.warn(e); }
  };
  shell.state = () => ({
    supported: wall.supported, stereo: shell.stereo, has3D, button: $('mode').textContent, message: $('status').textContent, frames: shell.frames, first: shell.first,
    woven: shell.handle?.wovenState, withheld: shell.handle?.withheldReason, hw: wall.hardwareDisplayState,
    stats: shell.handle?.stats?.(), buf: [canvas.width, canvas.height], errors: shell.errors,
    bounds: viewer.getSubjectBounds(), pose: viewer.getPose(),
  });
  $('mode').onclick = () => shell.setStereo(!shell.stereo);
  addEventListener('keydown', (e) => {
    if (e.key === 'F11') {
      e.preventDefault();
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    } else if (e.key === 'Home' || e.key === 'h' || e.key === 'H') location.href = document.querySelector('#home')?.href || location.href;
    else if (e.key === '[') depthBy(-0.1); else if (e.key === ']') depthBy(0.1);
    else if (e.key === 'd' || e.key === 'D') shell.setStereo(!shell.stereo);
  });
  label();
  const bar = $('bar');
  if (bar && !$('home') && (edition === 'ces' || edition === 'airline')) { const a = Object.assign(document.createElement('a'), { id: 'home', href: HOME, textContent: 'All demos' }); bar.insertBefore(a, $('mode')); }
  if (wall.supported) addEventListener('pagehide', () => wall.close());
  window.__ces = shell;
  return shell;
}

// Eased move to an absolute pose, the short way round.
export function goTo(viewer, { yaw, pitch, zoom }) {
  const c = viewer.getPose({ target: true });
  const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
  viewer.nudgePose({
    yaw: yaw === undefined ? 0 : wrap(yaw - c.yaw),
    pitch: pitch === undefined ? 0 : pitch - c.pitch,
    zoom: zoom === undefined ? 1 : zoom / c.zoom,
  });
}

/** Load every view's textures and shaders up front, so the first visit to a view does not pause. */
export function warm({ renderer, scene }) {
  const hidden = []; scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  renderer.compile(scene, new THREE.PerspectiveCamera());
  scene.traverse((o) => { for (const m of [o.material].flat()) if (m) for (const k in m) if (m[k]?.isTexture && !m[k].isVideoTexture && m[k].image) renderer.initTexture(m[k]); });
  for (const o of hidden) o.visible = false;
}
