// 만화풍 3D 모델: 기본 도형 + 툰 셰이딩 + 외곽선. 1 단위 = 화면에서 약 1칸, y가 위쪽.
import * as THREE from 'three';

const INK = 0x24305e;
const ramp = new THREE.DataTexture(new Uint8Array([150, 215, 255]), 3, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

const mats = new Map();
function mat(color) {
  if (!mats.has(color)) mats.set(color, new THREE.MeshToonMaterial({ color, gradientMap: ramp }));
  return mats.get(color);
}
const lines = new Map();
function lineMat(w) {
  if (!lines.has(w)) {
    const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>\n transformed += normalize(normal) * ${w.toFixed(4)};`);
    };
    m.customProgramCacheKey = () => 'ink' + w;
    lines.set(w, m);
  }
  return lines.get(w);
}

// 도형 하나: 위치 p, 회전 r, 외곽선 두께 w(0이면 없음)
function add(g, geo, color, p = [0, 0, 0], r = [0, 0, 0], w = 0.022) {
  const m = new THREE.Mesh(geo, mat(color));
  m.position.set(...p);
  m.rotation.set(...r);
  if (w) m.add(new THREE.Mesh(geo, lineMat(w)));
  g.add(m);
  return m;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const ball = (r, s = 18) => new THREE.SphereGeometry(r, s, s * 0.7 | 0);
const cyl = (a, b, h, s = 16) => new THREE.CylinderGeometry(a, b, h, s);
const cone = (r, h, s = 14) => new THREE.ConeGeometry(r, h, s);
const ring = (r, t, a = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 24, a);
const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 14);
const G = () => new THREE.Group();

function base(g, r = 0.62, c = 0xffffff) { add(g, cyl(r, r * 1.08, 0.09, 28), c, [0, 0.045, 0]); }
function face(g, x, y, z, s = 1, gap = 0.1) { // 앞(+z)을 보는 얼굴
  for (const k of [-1, 1]) {
    add(g, ball(0.034 * s, 10), INK, [x + k * gap * s, y, z], [0, 0, 0], 0);
    add(g, ball(0.012 * s, 6), 0xffffff, [x + k * gap * s + 0.01 * s, y + 0.014 * s, z + 0.028 * s], [0, 0, 0], 0);
    add(g, ball(0.03 * s, 8), 0xff9eae, [x + k * gap * 1.75 * s, y - 0.055 * s, z - 0.012 * s], [0, 0, 0], 0);
  }
}
function starGeo(r, d = 0.05) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5 + Math.PI / 2, q = i % 2 ? r * 0.45 : r;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q);
  }
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
}
function heartGeo(r) {
  const s = new THREE.Shape();
  s.moveTo(0, -r);
  s.bezierCurveTo(-r * 1.7, r * 0.1, -r * 0.8, r * 1.3, 0, r * 0.45);
  s.bezierCurveTo(r * 0.8, r * 1.3, r * 1.7, r * 0.1, 0, -r);
  return new THREE.ExtrudeGeometry(s, { depth: r * 0.5, bevelEnabled: false }).translate(0, 0, -r * 0.25);
}

// ---------- 캐릭터 ----------
const oval = (r, x, y, z, s = 16) => new THREE.SphereGeometry(r, s, s * 0.75 | 0).scale(x, y, z);
function person({ hair, coat, trim, pants, shoe, scarf, girl }) {
  const g = G();
  const legs = [-1, 1].map(k => { // 엉덩이를 축으로 흔들리는 다리
    const l = G(); l.position.set(k * 0.075, 0.27, 0); g.add(l);
    add(l, cap(0.052, 0.12), pants, [0, -0.09, 0]);
    add(l, oval(0.075, 0.9, 0.7, 1.35), shoe, [0, -0.215, 0.025]);
    return l;
  });
  if (girl) { // 무릎 위 더플코트
    add(g, cyl(0.13, 0.205, 0.31, 20), coat, [0, 0.38, 0]);
    add(g, cyl(0.208, 0.212, 0.04, 20), trim, [0, 0.235, 0], [0, 0, 0], 0);
    for (const y of [0.33, 0.42]) add(g, ball(0.02, 8), 0x9a6a48, [0, y, y > 0.4 ? 0.158 : 0.185], [0, 0, 0], 0);
  } else { // 올록볼록한 패딩과 배낭
    [[0.17, 0.3], [0.185, 0.39], [0.168, 0.475]].forEach(([r, y]) => add(g, oval(r, 1, 0.5, 0.86), coat, [0, y, 0]));
    add(g, box(0.025, 0.24, 0.02), trim, [0, 0.39, 0.158], [0, 0, 0], 0);
    add(g, new THREE.CapsuleGeometry(0.12, 0.12, 6, 14).scale(1, 1, 0.65), 0xf2a65a, [0, 0.42, -0.2]);
  }
  add(g, ring(0.115, 0.052), scarf, [0, 0.545, 0.01], [Math.PI / 2, 0, 0]);
  add(g, box(0.075, 0.17, 0.035), scarf, [0.075, 0.45, 0.17], [-0.12, 0, 0.12]);

  const head = G(); head.position.y = 0.83; g.add(head);
  if (girl) { // 긴 뒷머리와 옆머리
    add(head, oval(0.27, 1.02, 1.25, 0.62), hair, [0, -0.12, -0.12]);
    for (const k of [-1, 1]) add(head, cap(0.05, 0.2), hair, [k * 0.248, -0.11, 0.06], [0.05, 0, k * 0.08]);
  }
  add(head, ball(0.295, 24), hair, [0, 0.03, -0.035]);
  add(head, oval(0.265, 1, 0.93, 0.95, 24), 0xfbd3bd, [0, -0.025, 0.045], [0, 0, 0], 0);
  // 앞머리: 이마를 따라 놓은 머리카락 뭉치
  const bangs = girl ? [-0.95, -0.55, -0.18, 0.18, 0.55, 0.95] : [-1.0, -0.62, -0.22, 0.2, 0.6, 1.0];
  bangs.forEach((q, i) => add(head, oval(0.085, 0.92, girl ? 1.1 : 1.0 + (i % 2) * 0.25, 0.5), hair,
    [Math.sin(q) * 0.262, 0.145 - Math.abs(q) * 0.05, 0.02 + Math.cos(q) * 0.262], [-0.35, q, girl ? 0 : 0.38], 0));
  if (girl) { // 귀마개
    add(head, ring(0.31, 0.022, Math.PI), 0xffffff, [0, 0.03, -0.01]);
    for (const k of [-1, 1]) add(head, ball(0.085, 14), 0xffffff, [k * 0.3, 0.0, 0.0]);
  } else { // 삐친 머리
    add(head, cone(0.075, 0.17, 8), hair, [0.05, 0.33, -0.02], [0.2, 0, -0.5]);
    add(head, cone(0.06, 0.14, 8), hair, [-0.04, 0.33, -0.04], [0, 0, 0.35]);
    for (const k of [-1, 1]) add(head, ball(0.05, 10), 0xfbd3bd, [k * 0.27, -0.04, 0.02]);
  }
  for (const k of [-1, 1]) { // 큰 눈, 눈썹, 볼
    add(head, oval(0.04, 0.95, 1.5, 0.45), 0x3b2b46, [k * 0.098, -0.035, 0.288], [0, k * 0.3, 0], 0);
    add(head, ball(0.0155, 8), 0xffffff, [k * 0.098 + 0.013, -0.008, 0.306], [0, 0, 0], 0);
    add(head, ball(0.008, 6), 0xffffff, [k * 0.098 - 0.012, -0.06, 0.305], [0, 0, 0], 0);
    if (girl) add(head, box(0.05, 0.012, 0.012), 0x3b2b46, [k * 0.118, 0.026, 0.286], [0, k * 0.3, k * -0.32], 0);
    add(head, oval(0.036, 1.25, 0.7, 0.3), 0xff9490, [k * 0.17, -0.105, 0.252], [0, k * 0.6, 0], 0);
  }
  add(head, new THREE.TorusGeometry(0.026, 0.0075, 6, 12, Math.PI), 0xc4545a, [0, -0.112, 0.291], [0, 0, Math.PI], 0);
  const arms = [-1, 1].map(k => { const q = G(); q.position.set(k * 0.165, 0.49, 0); q.rotation.z = k * 0.42; g.add(q); add(q, cap(0.05, 0.13), coat, [0, -0.1, 0]); add(q, ball(0.048, 10), scarf, [0, -0.215, 0]); return q; });
  g.userData = { legs, arms, head };
  return g;
}
export function couple() {
  const g = G();
  const a = person({ hair: 0x4a3530, coat: 0x6db7e8, trim: 0xffffff, pants: 0x4d5a86, shoe: 0xf4f6fb, scarf: 0x39508f });
  const b = person({ hair: 0x9a6547, coat: 0xfff2dc, trim: 0xf3d9b8, pants: 0x6a5a6e, shoe: 0xc98a62, scarf: 0xff9fb0, girl: true });
  a.position.x = -0.27; b.position.x = 0.27; a.scale.setScalar(1.05); b.scale.setScalar(0.98);
  const h = add(g, heartGeo(0.085), 0xff6f8d, [0, 1.36, 0]);
  g.add(a, b);
  g.userData.tick = (t, moving) => {
    [a, b].forEach((p, i) => {
      const w = moving ? Math.sin(t * 10 + i * 1.4) : 0;
      p.userData.legs.forEach((l, k) => { l.rotation.x = w * 0.75 * (k ? 1 : -1); });
      p.userData.arms.forEach((l, k) => { l.rotation.x = w * 0.7 * (k ? -1 : 1); });
      p.position.y = moving ? Math.abs(Math.sin(t * 10 + i * 1.4)) * 0.05 : Math.sin(t * 2.4 + i) * 0.01;
      p.userData.head.rotation.z = Math.sin(t * 1.7 + i * 2) * 0.06;
      p.userData.head.rotation.y = moving ? 0 : Math.sin(t * 0.8 + i * 3) * 0.18;
    });
    h.position.y = 1.36 + Math.sin(t * 3) * 0.04;
    h.rotation.y = Math.sin(t * 1.5) * 0.7;
  };
  return g;
}

// ---------- 탈것 (앞 = +z). cars 배열을 경로를 따라 이어 붙인다 ----------
function wheels(g, z, y = 0.07, x = 0.2) {
  for (const q of z) for (const k of [-1, 1]) add(g, cyl(0.075, 0.075, 0.07, 14), 0x39406b, [k * x, y, q], [0, 0, Math.PI / 2]);
}
function railCar(body, stripe, front) {
  const g = G();
  add(g, box(0.44, 0.42, 0.92), body, [0, 0.33, 0]);
  add(g, box(0.455, 0.09, 0.935), stripe, [0, 0.2, 0], [0, 0, 0], 0);
  add(g, box(0.455, 0.14, 0.78), 0x8fdcff, [0, 0.4, 0], [0, 0, 0], 0);
  add(g, box(0.4, 0.06, 0.86), 0xffffff, [0, 0.57, 0]);
  if (front) { add(g, box(0.36, 0.16, 0.02), 0xffffff, [0, 0.37, 0.465], [0, 0, 0], 0); face(g, 0, 0.38, 0.475, 1.3, 0.075); }
  wheels(g, [-0.28, 0.28], 0.08, 0.15);
  return g;
}
function busBody(main, sub, h = 0.46) {
  const g = G();
  add(g, box(0.5, h, 1.05), main, [0, 0.13 + h / 2, 0]);
  add(g, box(0.515, 0.12, 1.065), sub, [0, 0.21, 0], [0, 0, 0], 0);
  add(g, box(0.515, 0.17, 0.84), 0x9fe3ff, [0, h * 0.62 + 0.13, -0.03], [0, 0, 0], 0);
  add(g, box(0.45, 0.06, 0.98), 0xffffff, [0, h + 0.15, 0]);
  add(g, box(0.42, 0.2, 0.02), 0xffffff, [0, h * 0.6 + 0.13, 0.528], [0, 0, 0], 0);
  face(g, 0, h * 0.62 + 0.13, 0.54, 1.45, 0.085);
  for (const k of [-1, 1]) add(g, ball(0.035, 8), 0xffe066, [k * 0.18, 0.2, 0.535], [0, 0, 0], 0);
  wheels(g, [-0.32, 0.32], 0.09, 0.23);
  return g;
}
function taxi() {
  const g = G();
  add(g, box(0.52, 0.24, 1.0), 0xffd23f, [0, 0.24, 0]);
  add(g, box(0.46, 0.22, 0.56), 0xffd23f, [0, 0.46, -0.05]);
  add(g, box(0.475, 0.14, 0.44), 0x9fe3ff, [0, 0.47, -0.05], [0, 0, 0], 0);
  add(g, box(0.38, 0.14, 0.575), 0x9fe3ff, [0, 0.47, -0.05], [0, 0, 0], 0);
  add(g, box(0.22, 0.1, 0.12), 0xffffff, [0, 0.62, -0.05]);
  face(g, 0, 0.29, 0.51, 1.4, 0.08);
  wheels(g, [-0.3, 0.3], 0.1, 0.24);
  return g;
}
function plane() {
  const g = G();
  add(g, cap(0.2, 0.75), 0xffffff, [0, 0.35, 0], [Math.PI / 2, 0, 0]);
  add(g, box(1.45, 0.045, 0.3), 0xf2f6ff, [0, 0.3, -0.02]);
  add(g, box(0.56, 0.035, 0.17), 0xf2f6ff, [0, 0.42, -0.52]);
  add(g, box(0.05, 0.34, 0.24), 0xff5a5f, [0, 0.62, -0.5], [-0.3, 0, 0]);
  for (const k of [-1, 1]) add(g, cap(0.065, 0.14), 0xff5a5f, [k * 0.4, 0.21, 0.06], [Math.PI / 2, 0, 0]);
  add(g, box(0.415, 0.05, 0.62), 0x8fdcff, [0, 0.4, -0.05], [0, 0, 0], 0);
  face(g, 0, 0.38, 0.555, 1.5, 0.07);
  return g;
}
export const VEHICLES = {
  plane: { size: 62, gap: 0, lift: 0.9, make: () => [plane()] },
  jr: { size: 44, gap: 0.98, lift: 0, make: () => [railCar(0xf4f7fb, 0x7ed957, 1), railCar(0xf4f7fb, 0x7ed957), railCar(0xf4f7fb, 0x7ed957)] },
  subway: { size: 42, gap: 0.98, lift: 0, make: () => [railCar(0xffffff, 0x18a558, 1), railCar(0xffffff, 0x18a558)] },
  bus: { size: 50, gap: 0, lift: 0, make: () => [busBody(0xffffff, 0xf04a4a)] },
  taxi: { size: 48, gap: 0, lift: 0, make: () => [taxi()] },
  coach: { size: 54, gap: 0, lift: 0, make: () => [busBody(0xffc83d, 0xff7d4d, 0.54)] },
  walk: { size: 54, gap: 0, lift: 0, make: () => [couple()] },
};

// ---------- 명소 ----------
const roofSnow = (g, x, y, z, w, d) => add(g, box(w, 0.07, d), 0xffffff, [x, y, z]);
function pine(g, x, z, s = 1, snow = true) {
  add(g, cyl(0.04 * s, 0.05 * s, 0.14 * s), 0x8a5a3c, [x, 0.1 + 0.07 * s, z]);
  for (let i = 0; i < 3; i++) {
    add(g, cone((0.24 - i * 0.055) * s, 0.26 * s), 0x3fae7a, [x, 0.1 + (0.24 + i * 0.17) * s, z]);
    if (snow) add(g, cone((0.15 - i * 0.035) * s, 0.12 * s), 0xffffff, [x, 0.1 + (0.32 + i * 0.17) * s, z], [0, 0, 0], 0);
  }
}
export const LANDMARKS = {
  airport(g) {
    base(g, 0.66, 0xdfe9f7);
    add(g, box(0.85, 0.24, 0.36), 0xf7fbff, [0, 0.21, -0.1]);
    add(g, box(0.86, 0.1, 0.37), 0x7fd0ff, [0, 0.22, -0.1], [0, 0, 0], 0);
    roofSnow(g, 0, 0.36, -0.1, 0.9, 0.42);
    add(g, cyl(0.07, 0.1, 0.62), 0xffffff, [0.32, 0.45, -0.05]);
    add(g, cyl(0.19, 0.13, 0.17, 10), 0x57b8f5, [0.32, 0.83, -0.05]);
    add(g, cyl(0.21, 0.21, 0.05, 10), 0xffffff, [0.32, 0.94, -0.05]);
    const p = plane(); p.scale.setScalar(0.42); p.position.set(-0.22, 0.1, 0.3); p.rotation.y = 0.9; g.add(p);
    return t => { p.position.y = 0.12 + Math.abs(Math.sin(t * 1.6)) * 0.1; };
  },
  hotel(g) {
    base(g);
    add(g, box(0.62, 0.98, 0.46), 0xffb3a7, [0, 0.58, 0]);
    for (let y = 0; y < 4; y++) for (let x = -1; x < 2; x++) add(g, box(0.11, 0.12, 0.02), (x + y) % 3 ? 0xfff0a8 : 0x9fe3ff, [x * 0.18, 0.42 + y * 0.2, 0.235], [0, 0, 0], 0);
    add(g, box(0.2, 0.2, 0.03), 0x7a4fc0, [0, 0.2, 0.235]);
    roofSnow(g, 0, 1.1, 0, 0.7, 0.54);
    const m = add(g, new THREE.TorusGeometry(0.12, 0.042, 8, 20, Math.PI * 1.2), 0xffd84d, [0, 1.32, 0], [0, 0, 0.6]);
    return t => { m.rotation.z = 0.6 + Math.sin(t * 1.6) * 0.2; m.position.y = 1.32 + Math.sin(t * 2) * 0.03; };
  },
  chair(g) { // 나무 의자
    base(g);
    for (const k of [-1, 1]) {
      add(g, box(0.06, 0.98, 0.09), 0xe0a368, [k * 0.24, 0.56, 0], [-0.32, 0, 0]);
      add(g, box(0.06, 0.07, 0.62), 0xe0a368, [k * 0.24, 0.13, 0.08]);
    }
    add(g, box(0.44, 0.05, 0.36), 0xf2bd84, [0, 0.56, 0.1]);
    add(g, box(0.44, 0.05, 0.4), 0xf2bd84, [0, 0.34, 0.16]);
    add(g, box(0.44, 0.09, 0.05), 0xf2bd84, [0, 0.82, -0.08], [-0.32, 0, 0]);
    add(g, box(0.44, 0.09, 0.05), 0xf2bd84, [0, 0.96, -0.13], [-0.32, 0, 0]);
    const h = add(g, heartGeo(0.12), 0xff5d7a, [0, 1.32, 0]);
    return t => { h.rotation.y = t * 1.6; h.position.y = 1.32 + Math.sin(t * 2.4) * 0.04; };
  },
  tower(g) { // 삿포로 TV타워
    base(g);
    for (const x of [-1, 1]) for (const z of [-1, 1]) add(g, cyl(0.032, 0.05, 0.72, 8), 0xf0503c, [x * 0.17, 0.44, z * 0.17], [z * -0.2, 0, x * 0.2]);
    add(g, box(0.36, 0.05, 0.36), 0xf0503c, [0, 0.32, 0]);
    add(g, box(0.38, 0.16, 0.38), 0x3fa66b, [0, 0.8, 0]);
    add(g, box(0.27, 0.11, 0.02), 0x1c2447, [0, 0.8, 0.2], [0, 0, 0], 0);
    for (const x of [-0.08, -0.03, 0.03, 0.08]) add(g, box(0.028, 0.065, 0.01), 0xffd84d, [x, 0.8, 0.215], [0, 0, 0], 0);
    add(g, box(0.42, 0.05, 0.42), 0xffffff, [0, 0.91, 0]);
    add(g, cone(0.13, 0.5, 4), 0xf0503c, [0, 1.18, 0], [0, Math.PI / 4, 0]);
    add(g, cyl(0.018, 0.018, 0.34, 6), 0xffffff, [0, 1.56, 0]);
    const b = add(g, ball(0.05, 10), 0xffd84d, [0, 1.75, 0]);
    return t => { b.scale.setScalar(1 + Math.sin(t * 5) * 0.25); };
  },
  onigiri(g) {
    base(g);
    const o = G(); o.position.y = 0.52; g.add(o);
    add(o, new THREE.CylinderGeometry(0.42, 0.42, 0.26, 3, 1).rotateX(Math.PI / 2), 0xffffff, [0, 0, 0], [0, 0, 0], 0.05);
    add(o, box(0.28, 0.24, 0.3), 0x2f4a3c, [0, -0.13, 0]);
    face(o, 0, 0.08, 0.14, 1.5, 0.08);
    return t => { o.position.y = 0.52 + Math.abs(Math.sin(t * 3)) * 0.12; o.rotation.z = Math.sin(t * 3) * 0.12; };
  },
  meetup(g) { // 집결지: 관광버스와 깃발
    base(g, 0.7);
    const b = busBody(0xffc83d, 0xff7d4d, 0.54); b.scale.setScalar(0.82); b.position.set(-0.1, 0.08, 0); b.rotation.y = 0.5; g.add(b);
    add(g, cyl(0.02, 0.02, 0.95, 6), 0x8a5a3c, [0.45, 0.55, 0.15]);
    const f = add(g, box(0.3, 0.2, 0.025), 0xff5a5f, [0.61, 0.93, 0.15]);
    return t => { f.rotation.y = Math.sin(t * 4) * 0.3; b.position.y = 0.08 + Math.abs(Math.sin(t * 5)) * 0.02; };
  },
  coffee(g) {
    base(g);
    add(g, cyl(0.3, 0.24, 0.46), 0xffffff, [0, 0.36, 0]);
    add(g, cyl(0.26, 0.26, 0.02), 0x8a5a3c, [0, 0.595, 0], [0, 0, 0], 0);
    add(g, ring(0.13, 0.04), 0xffffff, [0.34, 0.38, 0]);
    face(g, 0, 0.38, 0.285, 1.5, 0.08);
    const s = [0, 1, 2].map(i => add(g, ball(0.06, 10), 0xffffff, [(i - 1) * 0.13, 0.8, 0], [0, 0, 0], 0));
    return t => s.forEach((m, i) => { const q = (t * 0.6 + i * 0.33) % 1; m.position.y = 0.68 + q * 0.5; m.scale.setScalar(1 - q * 0.8); });
  },
  xmas(g) {
    add(g, new THREE.SphereGeometry(0.72, 26, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.26, 1), 0xffffff, [0, 0, 0]);
    add(g, cyl(0.06, 0.08, 0.2), 0x8a5a3c, [0, 0.24, 0]);
    const lights = [];
    for (let i = 0; i < 4; i++) {
      const r = 0.42 - i * 0.09, y = 0.45 + i * 0.25;
      add(g, cone(r, 0.42, 16), 0x2f9e6b, [0, y, 0]);
      add(g, cone(r * 0.62, 0.2, 16), 0xffffff, [0, y + 0.13, 0], [0, 0, 0], 0);
      for (let k = 0; k < 5; k++) {
        const a = k * 1.257 + i * 0.6;
        lights.push(add(g, ball(0.034, 8), [0xff5a5f, 0xffd84d, 0x57b8f5][(k + i) % 3], [Math.cos(a) * r * 0.86, y - 0.13, Math.sin(a) * r * 0.86], [0, 0, 0], 0));
      }
    }
    const s = add(g, starGeo(0.16), 0xffd84d, [0, 1.56, 0]);
    return t => { s.rotation.y = t * 1.5; lights.forEach((l, i) => l.scale.setScalar(1 + Math.sin(t * 5 + i * 1.7) * 0.45)); };
  },
  ebidon(g) { // 새우튀김 덮밥
    base(g);
    add(g, cyl(0.46, 0.26, 0.34, 22), 0xe8443a, [0, 0.27, 0]);
    add(g, cyl(0.465, 0.455, 0.05, 22), 0xffe9c9, [0, 0.42, 0]);
    add(g, ball(0.42).scale(1, 0.36, 1), 0xffffff, [0, 0.43, 0]);
    const s = [-1, 0, 1].map(k => {
      const q = G(); q.position.set(k * 0.17, 0.62, 0.02); q.rotation.set(-0.35, 0, k * -0.12); g.add(q);
      add(q, cap(0.075, 0.4), 0xf5b04a, [0, 0.06, 0]);
      add(q, cone(0.1, 0.15, 6), 0xff6a4d, [0, 0.4, 0], [Math.PI, 0, 0]);
      return q;
    });
    face(g, 0, 0.26, 0.4, 1.4, 0.08);
    return t => s.forEach((q, i) => { q.position.y = 0.62 + Math.abs(Math.sin(t * 2.6 + i * 0.6)) * 0.06; });
  },
  waterfall(g) {
    base(g, 0.68, 0x5cc7ee);
    add(g, box(0.98, 0.7, 0.3), 0x8b94b8, [0, 0.42, -0.24]);
    add(g, box(0.28, 0.46, 0.24), 0x767fa6, [-0.42, 0.3, -0.05]);
    add(g, box(0.28, 0.4, 0.24), 0x767fa6, [0.42, 0.27, -0.05]);
    roofSnow(g, 0, 0.8, -0.24, 1.06, 0.4);
    pine(g, -0.32, -0.26, 0.6); g.children.slice(-7).forEach(m => { m.position.y += 0.72; });
    pine(g, 0.34, -0.26, 0.7); g.children.slice(-7).forEach(m => { m.position.y += 0.72; });
    const w = [];
    for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) w.push([add(g, cap(0.032, 0.13), i % 2 ? 0xffffff : 0xbdeeff, [-0.22 + i * 0.088, 0.4, -0.06], [0, 0, 0], 0), (k / 3 + i * 0.17) % 1]);
    const f = [0, 1, 2, 3].map(i => add(g, ball(0.08, 10), 0xffffff, [-0.2 + i * 0.13, 0.12, 0.02], [0, 0, 0], 0));
    return t => { w.forEach(([m, o]) => { m.position.y = 0.74 - ((t * 0.9 + o) % 1) * 0.6; }); f.forEach((m, i) => m.scale.setScalar(1 + Math.sin(t * 6 + i * 2) * 0.25)); };
  },
  gallery(g) { // 탁신관: 흰 건물과 자작나무
    base(g, 0.7);
    add(g, box(0.68, 0.36, 0.44), 0xfff7ea, [-0.08, 0.27, -0.04]);
    add(g, new THREE.CylinderGeometry(0.36, 0.36, 0.76, 3, 1).rotateZ(Math.PI / 2).rotateX(Math.PI / 6 * 3).scale(1, 0.6, 0.8), 0xffffff, [-0.08, 0.54, -0.04]);
    add(g, box(0.13, 0.22, 0.03), 0x8a5a3c, [-0.08, 0.2, 0.19]);
    for (const k of [-1, 1]) add(g, box(0.13, 0.12, 0.02), 0xffe08a, [-0.08 + k * 0.21, 0.29, 0.185], [0, 0, 0], 0);
    for (const [x, z] of [[0.42, 0.12], [0.5, -0.18], [-0.52, 0.2]]) {
      add(g, cyl(0.026, 0.032, 0.7, 8), 0xffffff, [x, 0.42, z]);
      for (let i = 0; i < 3; i++) add(g, box(0.05, 0.018, 0.05), INK, [x, 0.24 + i * 0.17, z], [0, i, 0], 0);
      add(g, ball(0.15, 12), 0xdff3ff, [x, 0.84, z]);
    }
    const c = G(); c.position.set(0, 1.08, 0.1); g.add(c);
    add(c, box(0.34, 0.22, 0.15), 0x4a5488); add(c, cyl(0.085, 0.085, 0.1), 0x9fe3ff, [0, -0.01, 0.1], [Math.PI / 2, 0, 0]);
    const fl = add(c, starGeo(0.1), 0xffd84d, [0.18, 0.16, 0.08]);
    return t => { c.position.y = 1.08 + Math.sin(t * 2) * 0.04; fl.scale.setScalar(t % 2 < 0.25 ? 1.6 : 0.01); };
  },
  busstop(g) { // 버스 정류장
    base(g, 0.7);
    add(g, box(0.62, 0.4, 0.3), 0xf3d9b5, [-0.18, 0.29, -0.2]); add(g, box(0.2, 0.52, 0.32), 0xe6bf8e, [-0.18, 0.35, -0.2]);
    roofSnow(g, -0.18, 0.5, -0.2, 0.68, 0.36); add(g, cyl(0.07, 0.07, 0.02, 16), 0xffffff, [-0.18, 0.5, -0.03], [Math.PI / 2, 0, 0]);
    add(g, cyl(0.022, 0.022, 0.86, 8), 0x7580a8, [0.42, 0.5, 0.2]);
    const s = G(); s.position.set(0.42, 1.02, 0.2); g.add(s);
    add(s, cyl(0.2, 0.2, 0.045, 24), 0xf04a4a, [0, 0, 0], [Math.PI / 2, 0, 0]);
    add(s, cyl(0.15, 0.15, 0.05, 24), 0xffffff, [0, 0, 0], [Math.PI / 2, 0, 0], 0);
    for (const y of [0.07, 0, -0.07]) add(s, box(0.1, 0.026, 0.06), INK, [0, y, 0], [0, 0, 0], 0);
    for (const y of [0.035, -0.035]) add(s, box(0.028, 0.08, 0.06), INK, [0.038, y, 0], [0, 0, 0], 0);
    return t => { s.rotation.y = Math.sin(t * 1.8) * 0.5; };
  },
  dolphin(g) {
    g.rotation.y = 0.55;
    base(g, 0.7, 0xffffff);
    add(g, cyl(0.56, 0.56, 0.1, 28), 0x4fc3f0, [0, 0.09, 0], [0, 0, 0], 0);
    const d = G(); g.add(d);
    add(d, ball(0.2).scale(1.75, 0.9, 0.85), 0x5b8fe0); add(d, ball(0.17).scale(1.65, 0.7, 0.8), 0xe9f4ff, [0.02, -0.055, 0], [0, 0, 0], 0);
    add(d, cap(0.05, 0.1), 0x5b8fe0, [0.38, -0.03, 0], [0, 0, Math.PI / 2]); add(d, cone(0.08, 0.2, 8), 0x5b8fe0, [-0.03, 0.22, 0], [0, 0, 0.5]);
    add(d, box(0.09, 0.035, 0.36), 0x5b8fe0, [-0.39, 0, 0]);
    for (const k of [-1, 1]) add(d, ball(0.028, 8), INK, [0.24, 0.03, k * 0.135], [0, 0, 0], 0);
    add(g, ring(0.3, 0.035), 0xffc83d, [0, 0.98, 0], [0, Math.PI / 2, 0]);
    const s = [...Array(6)].map((_, i) => add(g, ball(0.045, 8), 0xffffff, [0, 0, 0], [0, 0, 0], 0));
    return t => {
      const a = (t * 0.55 % 1) * Math.PI * 2;
      d.position.set(-Math.cos(a) * 0.42, 0.28 + Math.sin(a) * 0.68, 0); d.rotation.z = Math.PI / 2 - a; d.visible = Math.sin(a) > -0.3;
      if (d.visible) d.rotation.z = Math.cos(a) * 1.05;
      s.forEach((m, i) => { const q = (t * 1.1 + i / 6) % 1; m.position.set((i % 2 ? 0.42 : -0.42) + Math.cos(i * 2) * q * 0.2, 0.14 + Math.sin(q * Math.PI) * 0.26, Math.sin(i * 2) * q * 0.2); });
    };
  },
  penguin(g) {
    base(g, 0.7);
    const P = [[-0.36, 0.1, 0.72], [0.02, 0.18, 1], [0.38, 0.06, 0.62]].map(([x, z, s]) => {
      const p = G(); p.position.set(x, 0.09, z - 0.12); p.scale.setScalar(s); g.add(p);
      add(p, ball(0.23).scale(0.92, 1.3, 0.88), 0x39406b, [0, 0.36, 0]); add(p, ball(0.19).scale(0.88, 1.2, 0.8), 0xffffff, [0, 0.31, 0.07], [0, 0, 0], 0);
      add(p, ball(0.19), 0x39406b, [0, 0.68, 0]); add(p, ball(0.15).scale(1, 0.85, 0.8), 0xffffff, [0, 0.655, 0.065], [0, 0, 0], 0);
      face(p, 0, 0.68, 0.185, 1, 0.065); add(p, cone(0.045, 0.1, 8), 0xffa53d, [0, 0.64, 0.23], [Math.PI / 2, 0, 0]);
      for (const k of [-1, 1]) { add(p, ball(0.075, 10).clone().scale(1, 0.45, 1.4), 0xffa53d, [k * 0.09, 0.035, 0.08]); add(p, ball(0.12, 10).clone().scale(0.35, 1.2, 0.7), 0x39406b, [k * 0.235, 0.36, 0], [0, 0, k * 0.4]); }
      add(p, ring(0.15, 0.04), 0xff5a5f, [0, 0.54, 0], [Math.PI / 2, 0, 0]);
      return p;
    });
    return t => P.forEach((p, i) => { p.rotation.z = Math.sin(t * 5 + i) * 0.14; p.position.y = 0.09 + Math.abs(Math.sin(t * 5 + i)) * 0.05; });
  },
  ramen(g) { // 직접 추가한 맛집
    base(g);
    add(g, cyl(0.46, 0.25, 0.34, 24), 0xf05a4a, [0, 0.27, 0]); add(g, cyl(0.468, 0.456, 0.05, 24), 0xffffff, [0, 0.43, 0]);
    add(g, cyl(0.41, 0.41, 0.02, 24), 0xf0b45a, [0, 0.455, 0], [0, 0, 0], 0);
    for (let i = 0; i < 5; i++) add(g, ring(0.1 + i * 0.045, 0.018), 0xffe9a8, [-0.08, 0.47, 0.02], [Math.PI / 2, 0, 0], 0);
    add(g, ball(0.12, 14).scale(1, 0.55, 1), 0xffffff, [0.2, 0.49, 0.1]); add(g, ball(0.06, 10).scale(1, 0.6, 1), 0xffa62b, [0.2, 0.545, 0.1], [0, 0, 0], 0);
    add(g, box(0.2, 0.26, 0.03), 0x2e5a4a, [0.18, 0.6, -0.24], [-0.2, -0.3, 0]);
    const n = add(g, cyl(0.1, 0.1, 0.03, 10), 0xffffff, [-0.22, 0.5, 0.2]); add(n, ring(0.045, 0.012), 0xff7fa0, [0, 0.02, 0], [Math.PI / 2, 0, 0], 0);
    const c = G(); c.position.set(-0.05, 0.75, -0.02); g.add(c); for (const k of [-1, 1]) add(c, cyl(0.018, 0.012, 0.75, 6), 0xa8683c, [k * 0.04 + 0.2, 0.12, 0], [0, 0, -1.05 + k * 0.05]);
    face(g, 0, 0.27, 0.385, 1.4, 0.08);
    return t => { c.position.y = 0.72 + Math.abs(Math.sin(t * 2.4)) * 0.14; };
  },
  yakiniku(g) {
    base(g);
    add(g, cyl(0.45, 0.3, 0.32, 22), 0x59608c, [0, 0.27, 0]); add(g, cyl(0.4, 0.4, 0.03, 22), 0xff7a3d, [0, 0.44, 0], [0, 0, 0], 0);
    for (let i = -3; i < 4; i++) add(g, box(0.022, 0.03, Math.sqrt(0.17 - i * i * 0.0144) * 2), 0x39406b, [i * 0.12, 0.47, 0], [0, 0, 0], 0);
    const m = [[-0.17, 0.08], [0.15, 0.13], [0.02, -0.17]].map(([x, z], i) => { const q = G(); q.position.set(x, 0.52, z); q.rotation.y = i; g.add(q); add(q, box(0.25, 0.05, 0.17), 0xe85a5a); add(q, box(0.2, 0.055, 0.04), 0xffd9d0, [0, 0.003, 0.02], [0, 0, 0], 0); return q; });
    const s = [...Array(5)].map((_, i) => add(g, ball(0.075, 10), 0xffffff, [0, 0, 0], [0, 0, 0], 0));
    face(g, 0, 0.29, 0.385, 1.4, 0.08);
    return t => { m.forEach((q, i) => { q.position.y = 0.52 + Math.max(0, Math.sin(t * 2 + i * 2)) * 0.1; q.rotation.z = Math.max(0, Math.sin(t * 2 + i * 2)) * 0.4; }); s.forEach((b, i) => { const q = (t * 0.5 + i / 5) % 1; b.position.set(Math.sin(i * 2.2 + q * 3) * 0.16, 0.6 + q * 0.75, Math.cos(i * 3) * 0.12); b.scale.setScalar((1 - q) * 1.1); }); };
  },
  crab(g) {
    base(g);
    add(g, box(0.86, 0.22, 0.56), 0xd99a5b, [0, 0.2, 0]); add(g, box(0.78, 0.05, 0.48), 0xe8f8ff, [0, 0.32, 0]);
    const c = G(); c.position.y = 0.5; g.add(c);
    add(c, ball(0.27).scale(1.2, 0.66, 0.9), 0xf0503c); face(c, 0, 0.06, 0.235, 1.4, 0.09);
    const arms = [-1, 1].map(k => { const a = G(); a.position.set(k * 0.3, 0.06, 0.08); c.add(a); add(a, cap(0.04, 0.16), 0xf0503c, [k * 0.07, 0.1, 0], [0, 0, -k * 0.6]); add(a, ball(0.11, 12), 0xff7a5f, [k * 0.15, 0.27, 0]); add(a, cone(0.05, 0.12, 6), 0xff7a5f, [k * 0.1, 0.38, 0]); add(a, cone(0.05, 0.12, 6), 0xff7a5f, [k * 0.21, 0.37, 0]); return a; });
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) add(c, cap(0.026, 0.2), 0xf0503c, [k * 0.37, -0.06, -0.12 + i * 0.12], [0, 0, k * 1.1]);
    return t => { arms.forEach((a, i) => { a.rotation.z = Math.sin(t * 4 + i * Math.PI) * 0.25; }); c.position.x = Math.sin(t * 1.4) * 0.06; };
  },
  shopping(g) {
    base(g);
    for (const [x, z, s, c] of [[-0.2, 0, 1, 0xff8fa3], [0.24, 0.1, 0.78, 0x57b8f5]]) {
      add(g, box(0.4 * s, 0.5 * s, 0.24 * s), c, [x, 0.09 + 0.25 * s, z]);
      add(g, ring(0.1 * s, 0.018, Math.PI), INK, [x, 0.09 + 0.5 * s, z], [0, 0, 0], 0);
      face(g, x, 0.12 + 0.27 * s, z + 0.125 * s, 1.1 * s, 0.075);
    }
    const s = add(g, starGeo(0.13), 0xffd84d, [0, 1.02, 0]);
    return t => { s.rotation.y = t * 2; s.position.y = 1.02 + Math.sin(t * 2.4) * 0.05; };
  },
  star(g) {
    base(g);
    const s = add(g, starGeo(0.34, 0.14), 0xffc83d, [0, 0.62, 0]);
    return t => { s.rotation.y = Math.sin(t * 1.4) * 0.8; s.position.y = 0.62 + Math.sin(t * 2.2) * 0.05; };
  },
};
export function landmark(kind) {
  const g = G();
  g.userData.tick = (LANDMARKS[kind] || LANDMARKS.star)(g) || (() => {});
  return g;
}
export const shadow = () => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(0.6, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.2, depthWrite: false }));
  return m;
};
