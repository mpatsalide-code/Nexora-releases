// Carta 3D scene: a card-shaped model with two skins (photo-mapped / stylised render),
// drag + inertia rotation, and a shared `state` object that the page animates on scroll.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const W = 5.4, H = 8.5, T = 0.22, R = 0.34, BV = 0.035; // 54 x 85 x ~1.8 mm, scaled
const TAU = Math.PI * 2;

export const state = { fx: .42, fy: 0, h: .78, rx: .08, ry: -.5, rz: .1, glow: 1, dust: 0, float: 1, par: 1, intro: 1 };
const D = { rx: 0, ry: 0, vx: 0, vy: 0, dragging: false, interactive: false, spin: 0 };
const ptr = { x: 0, y: 0, sx: 0, sy: 0 };

let renderer, scene, camera, root, pivot, photo, render, dust, glow, ready = false, gsapRef = null;

function rrShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false); return s;
}
function bodyGeometry() {
  const g = new THREE.ExtrudeGeometry(rrShape(W - 2 * BV, H - 2 * BV, R - BV), {
    depth: T - 2 * BV, bevelEnabled: true, bevelThickness: BV, bevelSize: BV, bevelSegments: 4, curveSegments: 28 });
  g.translate(0, 0, -(T - 2 * BV) / 2); return g;
}
function faceGeometry() {
  const w = W - 2 * BV - .01, h = H - 2 * BV - .01;
  const g = new THREE.ShapeGeometry(rrShape(w, h, R - BV), 28), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5);
  return g;
}
function dot(sizePx, stops) {
  const c = document.createElement('canvas'); c.width = c.height = sizePx; const x = c.getContext('2d');
  const g = x.createRadialGradient(sizePx / 2, sizePx / 2, 0, sizePx / 2, sizePx / 2, sizePx / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col)); x.fillStyle = g; x.fillRect(0, 0, sizePx, sizePx);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ---------- stylised render skins (drawn on canvas) ---------- */
function skin(side) {
  const w = 1024, h = 1612, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2a3048'); g.addColorStop(1, '#171b2c');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  const id = x.getImageData(0, 0, w, h), d = id.data; // fine grain, like the real PVC texture
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n * 1.1; }
  x.putImageData(id, 0, 0);
  const ink = 'rgba(226,232,246,.92)', gold = '#e2b862';
  x.strokeStyle = 'rgba(226,184,98,.55)'; x.lineWidth = 4; roundRect(x, 26, 26, w - 52, h - 52, 46); x.stroke();
  x.lineCap = 'round'; x.lineJoin = 'round';
  const col = (tx, ty, rot, fn) => { x.save(); x.translate(tx, ty); x.rotate(rot); fn(); x.restore(); };
  if (side === 'front') {
    const badge = (y0, hh, l1, l2) => {
      x.strokeStyle = ink; x.lineWidth = 5; roundRect(x, 780, y0, 190, hh, 24); x.stroke();
      col(930, y0 + hh - 24, -Math.PI / 2, () => { x.fillStyle = ink; x.font = '700 46px Helvetica, Arial, sans-serif'; x.fillText(l1, 0, -2);
        x.font = '500 32px Helvetica, Arial, sans-serif'; x.fillText(l2, 0, 40); });
    };
    badge(90, 760, 'Works with Android', 'Find Hub');
    badge(880, 640, 'Locate with', 'Apple Find My');
    x.strokeStyle = ink; x.lineWidth = 6; x.beginPath(); x.arc(840, 130 + 40, 0, 0, 0); // (icon marks)
    [[868, 168, 46], [868, 168, 28], [868, 168, 10]].forEach(([cx, cy, r]) => { x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.stroke(); });
    x.beginPath(); x.arc(868, 940, 34, Math.PI * .75, Math.PI * 1.25); x.stroke(); x.beginPath(); x.arc(868, 940, 34, -Math.PI * .25, Math.PI * .25); x.stroke();
    x.fillStyle = ink; x.beginPath(); x.moveTo(878, 912); x.lineTo(858, 944); x.lineTo(870, 944); x.lineTo(862, 970); x.lineTo(886, 934); x.lineTo(872, 934); x.closePath(); x.fill();
    x.strokeStyle = ink; x.lineWidth = 7; x.beginPath(); x.arc(150, 1350, 76, 0, TAU); x.stroke();
    x.fillStyle = 'rgba(200,214,236,.85)'; x.beginPath(); x.arc(150, 1350, 52, 0, TAU); x.fill();
  } else {
    x.strokeStyle = ink; x.lineWidth = 9; x.fillStyle = ink;
    const cx = 420, cy = 640; x.beginPath(); x.arc(cx, cy, 92, Math.PI * .72, Math.PI * 1.28); x.stroke();
    x.beginPath(); x.arc(cx, cy, 92, -Math.PI * .28, Math.PI * .28); x.stroke();
    x.beginPath(); x.arc(cx, cy, 130, Math.PI * .75, Math.PI * 1.25); x.stroke(); x.beginPath(); x.arc(cx, cy, 130, -Math.PI * .25, Math.PI * .25); x.stroke();
    x.beginPath(); x.moveTo(cx + 18, cy - 62); x.lineTo(cx - 28, cy + 8); x.lineTo(cx, cy + 8); x.lineTo(cx - 16, cy + 62); x.lineTo(cx + 34, cy - 12); x.lineTo(cx + 4, cy - 12); x.closePath(); x.fill();
    col(930, 100, Math.PI / 2, () => { x.font = '600 44px Helvetica, Arial, sans-serif'; x.fillStyle = ink; x.fillText('FC   CE   UKCA   ⌧', 0, 0); });
    col(985, 1500, -Math.PI / 2, () => { x.font = '700 54px Helvetica, Arial, sans-serif'; x.fillStyle = gold; x.letterSpacing = '16px'; x.fillText('CARTA', 0, 0); });
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function roundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }

function makeCard({ frontMap, backMap, edge, roughness, clearcoat }) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(bodyGeometry(), edge));
  const fm = new THREE.MeshPhysicalMaterial({ map: frontMap, roughness, metalness: .04, clearcoat, clearcoatRoughness: .4 });
  const bm = fm.clone(); bm.map = backMap;
  const f = new THREE.Mesh(faceGeometry(), fm); f.position.z = T / 2 + .0015;
  const b = new THREE.Mesh(faceGeometry(), bm); b.position.z = -T / 2 - .0015; b.rotation.y = Math.PI;
  g.add(f, b); return g;
}

export function init({ canvas, assets, gsap }) {
  gsapRef = gsap;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, .1, 100); camera.position.set(0, 0, 24);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .42;
  const key = new THREE.DirectionalLight(0xffe3b0, 2.6); key.position.set(6, 9, 12); scene.add(key);
  const rim = new THREE.DirectionalLight(0xd9a94f, 2.2); rim.position.set(-9, -3, -8); scene.add(rim);
  const fill = new THREE.PointLight(0x8aa4ff, 18, 40); fill.position.set(-8, 2, 9); scene.add(fill);

  const loader = new THREE.TextureLoader(), maxA = renderer.capabilities.getMaxAnisotropy();
  const tex = u => new Promise(res => loader.load(u, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxA; res(t); }, undefined, () => res(null)));
  return Promise.all([tex(assets.front), tex(assets.back)]).then(([front, back]) => {
    root = new THREE.Group(); pivot = new THREE.Group(); root.add(pivot); scene.add(root);
    const slate = new THREE.MeshStandardMaterial({ color: 0x3b4360, roughness: .42, metalness: .55 });
    photo = makeCard({ frontMap: front, backMap: back, edge: slate, roughness: .5, clearcoat: .35 });
    const goldEdge = new THREE.MeshStandardMaterial({ color: 0xe0b45a, roughness: .22, metalness: 1 });
    render = makeCard({ frontMap: skin('front'), backMap: skin('back'), edge: goldEdge, roughness: .62, clearcoat: .22 });
    render.traverse(o => { if (o.material && o.material.map) { o.material.color.setScalar(.62); o.material.envMapIntensity = .5; } });
    pivot.add(photo, render); render.visible = false; render.scale.setScalar(.001);

    glow = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), new THREE.MeshBasicMaterial({
      map: dot(256, [[0, 'rgba(226,184,98,.55)'], [.35, 'rgba(226,150,60,.16)'], [1, 'rgba(0,0,0,0)']]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.z = -5; scene.add(glow);

    const n = 260, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - .5) * 30; pos[i * 3 + 1] = (Math.random() - .5) * 20; pos[i * 3 + 2] = (Math.random() - .5) * 14 - 2; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: .1, map: dot(64, [[0, 'rgba(255,230,170,1)'], [1, 'rgba(255,200,100,0)']]),
      transparent: true, opacity: .0, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
    scene.add(dust);

    addEventListener('pointermove', e => { ptr.x = e.clientX / innerWidth * 2 - 1; ptr.y = e.clientY / innerHeight * 2 - 1; });
    addEventListener('resize', resize); resize(); ready = true;
    gsap.ticker.add(frame); return true;
  });
}
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
export const aspect = () => innerWidth / innerHeight;

function nearest(v, target) { return Math.round((v - target) / TAU) * TAU + target; }

function frame(time) {
  if (!ready) return;
  const t = time, s = state, vh = 2 * Math.tan(camera.fov * Math.PI / 360) * camera.position.z, vw = vh * camera.aspect;
  // drag / inertia / auto-spin / settle
  if (!D.dragging) {
    D.ry += D.vy; D.rx += D.vx; D.vy *= .93; D.vx *= .9;
    if (D.interactive) { if (Math.abs(D.vy) < .004) D.ry += D.spin; }
    else { D.ry += (nearest(D.ry, 0) - D.ry) * .07; D.vy *= .8; }
    D.rx += ((D.interactive ? D.rx : 0) - D.rx) * (D.interactive ? 0 : .07);
  }
  D.rx = Math.max(-.9, Math.min(.9, D.rx));
  ptr.sx += (ptr.x - ptr.sx) * .06; ptr.sy += (ptr.y - ptr.sy) * .06;
  root.position.set(s.fx * vw / 2, s.fy * vh / 2 + Math.sin(t * .9) * .16 * s.float, 0);
  root.scale.setScalar(s.h * vh / H * (.55 + .45 * s.intro));
  root.rotation.set(s.rx + D.rx + ptr.sy * .12 * s.par + Math.cos(t * .7) * .03 * s.float, s.ry + D.ry + ptr.sx * .22 * s.par - (1 - s.intro) * 2.4, s.rz + Math.sin(t * .6) * .02 * s.float, 'YXZ');
  glow.position.set(root.position.x, root.position.y, -5); glow.material.opacity = s.glow * s.intro; glow.scale.setScalar(1 + Math.sin(t * .8) * .03);
  dust.material.opacity = s.dust * .6; dust.rotation.y = t * .02; dust.position.y = Math.sin(t * .1) * .5;
  renderer.render(scene, camera);
}

/* ---------- public controls ---------- */
export function bindDrag(el) {
  let lx = 0, ly = 0, id = null;
  el.addEventListener('pointerdown', e => { if (!D.interactive) return; D.dragging = true; id = e.pointerId; el.setPointerCapture(id); lx = e.clientX; ly = e.clientY; D.vy = D.vx = 0; el.classList.add('grab'); });
  el.addEventListener('pointermove', e => { if (!D.dragging || e.pointerId !== id) return;
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    D.ry += dx * .011; D.rx += dy * .006; D.vy = dx * .011; D.vx = dy * .002; });
  const up = e => { if (e.pointerId !== id) return; D.dragging = false; el.classList.remove('grab'); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
export function setInteractive(on) { D.interactive = on; D.spin = on ? .004 : 0; if (on) D.vy = D.vy || 0; }
export function setView(v) {
  const target = { front: 0, back: Math.PI, edge: Math.PI / 2 - .18, angle: .7 }[v] ?? 0;
  D.vy = D.vx = 0; D.spin = 0; D.dragging = false;
  gsapRef.to(D, { ry: nearest(D.ry, target), rx: v === 'angle' ? -.3 : 0, duration: 1.3, ease: 'power3.inOut', onComplete: () => { D.spin = .004; } });
}
export function setMode(m) {
  const toR = m === 'render', a = toR ? photo : render, b = toR ? render : photo;
  b.visible = true;
  gsapRef.timeline()
    .to(a.scale, { x: .001, y: .001, z: .001, duration: .35, ease: 'power2.in' }, 0)
    .to(D, { ry: D.ry + Math.PI * 2, duration: 1, ease: 'power3.inOut' }, 0)
    .add(() => { a.visible = false; }, .35)
    .fromTo(b.scale, { x: .001, y: .001, z: .001 }, { x: 1, y: 1, z: 1, duration: .7, ease: 'back.out(1.6)' }, .3);
}
export const hasGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } };
