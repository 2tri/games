import * as THREE from 'three';
import { VEHICLES, landmark, couple, shadow } from './models.js';
// 웹앱에서는 gate.js가 암호를 풀어 넘겨준 일정을, 그 밖에는 파일을 그대로 쓴다
const box = window.__box;
const { DAYS, MODES, WAYS, FARE_NOTE, INFO, roughWays, extraRoutes } = await (box?.trip || import('./trip.js'));
const { FOODS, FOOD_BY, FOOD_KINDS, RSV } = await (box?.food || import('./food.js'));

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 1. 지도 데이터: 페이지에 함께 올린 파일에서 타일을 꺼낸다 ---------- */
const packs = {};
const got = {};
const SIZE = { base: 2.97, dem: 3.03, sapporo: 2.86, otaru: 0.67, biei: 0.7, airport: 0.45 };
async function pull(url, key) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const rd = r.body.getReader(), parts = [];
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value);
    got[key] = (got[key] || 0) + value.length / 1e6;
    const need = SIZE.base + SIZE.dem, have = Math.min(got.base || 0, SIZE.base) + Math.min(got.dem || 0, SIZE.dem);
    document.querySelector('.prog b').style.width = clamp(have / need * 100, 4, 100) + '%';
    $('loadMsg').textContent = `지도 ${have.toFixed(1)} / ${need.toFixed(1)}MB`;
  }
  return JSON.parse(await new Blob(parts).text());
}
const load = {};
load.base = pull('data/tiles_base.json', 'base').then(d => packs.base = d);
load.dem = pull('data/dem.json', 'dem').then(d => packs.dem = d);
load.routes = (box ? Promise.resolve(box.routes) : fetch('data/routes.json').then(r => r.json())).then(extraRoutes);
load.local = load.base.then(() => Promise.all(['sapporo', 'airport', 'otaru', 'biei'].map(k => pull(`data/tiles_${k}.json`, k).then(d => packs[k] = d))));

const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
// 404로 알리면 빈 타일로 그려지므로 일반 오류로 던져 한 단계 위 지도로 메우게 한다
const gone = k => new Error('no tile ' + k);
const find = k => { for (const n of ['sapporo', 'biei', 'otaru', 'airport', 'base']) if (packs[n]?.[k]) return packs[n][k]; };
maplibregl.addProtocol('pack', async ({ url }) => {
  const k = url.slice(7);
  await load.base;
  let v = find(k);
  if (!v) { await load.local; v = find(k); }
  if (!v) throw gone(k);
  const s = new Blob([bytes(v)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return { data: await new Response(s).arrayBuffer() };
});
maplibregl.addProtocol('dem', async ({ url }) => {
  await load.dem;
  const v = packs.dem[url.slice(6)];
  if (!v) throw gone(url);
  return { data: await createImageBitmap(new Blob([bytes(v)], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }) };
});

/* ---------- 2. 만화풍 지도 스타일과 시간대별 색 ---------- */
const MOOD = {
  day: { land: '#f3f7ff', wood: '#bfe6cd', grass: '#e2f4e4', town: '#f8f3ff', water: '#84cff5', road: '#ffffff', edge: '#bccbe8', big: '#ffd672', rail: '#8d9ac2', b: ['#ffc9c0', '#ffe6a8', '#c4e4ff', '#d9ceff', '#c5eed4'], cap: '#ffffff', shade: '#9db0dc', fog: '#d9ecff', sky: '#8ccbf8', sun: 2.6, amb: 1.9, sunC: 0xffffff },
  dusk: { land: '#fff0e8', wood: '#bcd6bf', grass: '#efe9d4', town: '#ffeae6', water: '#8ab4ea', road: '#fffaf2', edge: '#e0b9b4', big: '#ffbe62', rail: '#a58cb0', b: ['#ffae9e', '#ffd487', '#b9c8f7', '#d7b5f0', '#ffc8a4'], cap: '#fff6ea', shade: '#c08fae', fog: '#ffd9bf', sky: '#ff9f80', sun: 2.5, amb: 1.7, sunC: 0xffd2a0 },
  night: { land: '#3a4881', wood: '#35557a', grass: '#3d5486', town: '#414f8b', water: '#203a78', road: '#6a7ab8', edge: '#2c3768', big: '#ffcb5c', rail: '#8794cf', b: ['#5b6bb3', '#ffd469', '#6f7fc8', '#f6b25c', '#5563a8'], cap: '#dfe6ff', shade: '#1c2654', fog: '#2c3870', sky: '#1b2553', sun: 1.7, amb: 1.75, sunC: 0xcfd8ff },
};
const bCol = c => ['match', ['%', ['floor', ['to-number', ['get', 'render_height'], 6]], 5], 0, c[0], 1, c[1], 2, c[2], 3, c[3], c[4]];
const H = ['*', ['to-number', ['get', 'render_height'], 6], 0.85];
const width = (a, b, c) => ['interpolate', ['exponential', 1.6], ['zoom'], 7, a, 12, b, 16, c];
const BIG = ['match', ['get', 'class'], ['motorway', 'trunk'], true, false];
const ROAD = ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'minor'], true, false];
const layer = (id, type, sl, paint, extra) => ({ id, type, source: 'm', 'source-layer': sl, paint, ...extra });
const round = { layout: { 'line-cap': 'round', 'line-join': 'round' } };
const D = MOOD.day;
const style = {
  version: 8,
  transition: { duration: 900, delay: 0 },
  sources: {
    m: { type: 'vector', tiles: ['pack://{z}/{x}/{y}'], minzoom: 0, maxzoom: 14 },
    dem: { type: 'raster-dem', tiles: ['dem://{z}/{x}/{y}'], tileSize: 256, minzoom: 4, maxzoom: 10, encoding: 'terrarium' },
    hill: { type: 'raster-dem', tiles: ['dem://{z}/{x}/{y}'], tileSize: 256, minzoom: 4, maxzoom: 10, encoding: 'terrarium' },
    way: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    trail: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
  },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': D.land } },
    layer('town', 'fill', 'landuse', { 'fill-color': D.town }, { filter: ['match', ['get', 'class'], ['residential', 'commercial', 'retail', 'industrial'], true, false] }),
    layer('grass', 'fill', 'landcover', { 'fill-color': D.grass }, { filter: ['match', ['get', 'class'], ['grass', 'farmland', 'wetland'], true, false] }),
    layer('wood', 'fill', 'landcover', { 'fill-color': D.wood }, { filter: ['==', ['get', 'class'], 'wood'] }),
    { id: 'hills', type: 'hillshade', source: 'hill', paint: { 'hillshade-exaggeration': 0.45, 'hillshade-shadow-color': D.shade, 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': D.shade } },
    layer('water', 'fill', 'water', { 'fill-color': D.water }),
    layer('stream', 'line', 'waterway', { 'line-color': D.water, 'line-width': width(0.5, 2, 10) }, round),
    layer('runway', 'line', 'aeroway', { 'line-color': '#c9d3ea', 'line-width': width(0.5, 5, 60) }, { filter: ['==', ['get', 'class'], 'runway'] }),
    layer('roadE', 'line', 'transportation', { 'line-color': D.edge, 'line-width': width(0.4, 2.6, 21) }, { filter: ROAD, minzoom: 9.5, ...round }),
    layer('bigE', 'line', 'transportation', { 'line-color': D.edge, 'line-width': width(1.6, 5, 30) }, { filter: BIG, ...round }),
    layer('road', 'line', 'transportation', { 'line-color': D.road, 'line-width': width(0.2, 1.5, 16) }, { filter: ROAD, minzoom: 9.5, ...round }),
    layer('big', 'line', 'transportation', { 'line-color': D.big, 'line-width': width(0.9, 3.2, 23) }, { filter: BIG, ...round }),
    layer('rail', 'line', 'transportation', { 'line-color': D.rail, 'line-width': width(0.8, 1.8, 5), 'line-dasharray': [3, 1.5] }, { filter: ['==', ['get', 'class'], 'rail'] }),
    { id: 'wayE', type: 'line', source: 'way', ...round, paint: { 'line-color': '#ffffff', 'line-width': 10, 'line-opacity': ['get', 'o'] } },
    { id: 'way', type: 'line', source: 'way', ...round, paint: { 'line-color': ['get', 'c'], 'line-width': 5.5, 'line-opacity': ['get', 'o'] } },
    { id: 'trail', type: 'line', source: 'trail', ...round, paint: { 'line-color': '#ff3f7f', 'line-width': 5, 'line-dasharray': [0.1, 1.9] } },
    layer('house', 'fill-extrusion', 'building', { 'fill-extrusion-color': bCol(D.b), 'fill-extrusion-height': H, 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 1 }, { minzoom: 13 }),
    layer('cap', 'fill-extrusion', 'building', { 'fill-extrusion-color': D.cap, 'fill-extrusion-height': ['+', H, 2.6], 'fill-extrusion-base': H, 'fill-extrusion-opacity': 1 }, { minzoom: 13 }),
  ],
  terrain: { source: 'dem', exaggeration: 1.5 },
  sky: { 'sky-color': D.sky, 'horizon-color': D.fog, 'fog-color': D.fog, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.8, 'fog-ground-blend': 0.75 },
  light: { anchor: 'viewport', position: [1.3, 210, 35], intensity: 0.32, color: '#ffffff' },
};

const map = new maplibregl.Map({
  container: 'map', style, center: [141.352, 43.06], zoom: 9, pitch: 50, bearing: -14, maxPitch: 72, minZoom: 3,
  maxBounds: [[92, 2], [178, 65]], attributionControl: false, fadeDuration: 0, canvasContextAttributes: { antialias: true },
});
let refill;
map.on('error', e => {
  if (!/no tile/.test(e.error?.message || '')) return console.warn(e.error?.message || e);
  clearTimeout(refill); refill = setTimeout(() => { map._sourcesDirty = true; map.triggerRepaint(); }, 60); // 상위 지도로 메우기
});
map.touchZoomRotate.enable();

let mood = 'day';
function setMood(m) {
  if (m === mood || !map.getLayer('land')) return;
  mood = m;
  const c = MOOD[m], P = (l, k, v) => map.setPaintProperty(l, k, v);
  P('land', 'background-color', c.land);
  for (const [l, k] of [['town', 'town'], ['grass', 'grass'], ['wood', 'wood'], ['water', 'water']]) P(l, 'fill-color', c[k]);
  for (const [l, k] of [['stream', 'water'], ['roadE', 'edge'], ['bigE', 'edge'], ['road', 'road'], ['big', 'big'], ['rail', 'rail']]) P(l, 'line-color', c[k]);
  P('hills', 'hillshade-shadow-color', c.shade); P('hills', 'hillshade-accent-color', c.shade);
  P('hills', 'hillshade-highlight-color', m === 'night' ? '#7f8fd0' : '#ffffff');
  P('house', 'fill-extrusion-color', bCol(c.b)); P('cap', 'fill-extrusion-color', c.cap);
  map.setSky({ ...style.sky, 'sky-color': c.sky, 'horizon-color': c.fog, 'fog-color': c.fog });
  document.body.classList.toggle('night', m === 'night');
}

/* ---------- 3. 3D 캐릭터 레이어 ---------- */
const world = { scene: new THREE.Scene(), cam: new THREE.Camera(), things: [] };
const sun = new THREE.DirectionalLight(0xffffff, D.sun), amb = new THREE.AmbientLight(0xffffff, D.amb);
sun.position.set(-0.5, -0.8, 1.2);
world.scene.add(sun, amb);
const MC = maplibregl.MercatorCoordinate;
const perPx = (lat, z) => 78271.517 * Math.cos(lat * Math.PI / 180) / 2 ** z; // 화면 1px이 몇 m인지

// 물체 하나를 지도 위 좌표에 화면 크기 px로 세운다
function thing(obj, px) {
  const wrap = new THREE.Group(), turn = new THREE.Group();
  wrap.rotation.x = Math.PI / 2;
  turn.add(obj); wrap.add(turn);
  const sh = shadow(); sh.position.y = 0.02;
  const holder = new THREE.Group(); holder.add(wrap); world.scene.add(holder);
  const t = { obj, turn, holder, sh, px, at: [0, 0], show: 0, want: 1, lift: 0, off: [0, 0], heading: null };
  world.things.push(t);
  return t;
}
function drop(t) { world.scene.remove(t.holder); world.things = world.things.filter(x => x !== t); }

const layer3d = {
  id: 'toys', type: 'custom', renderingMode: '3d',
  onAdd(m, gl) {
    this.r = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
    this.r.autoClear = false;
  },
  render(gl, args) {
    const now = performance.now() / 1000, dt = Math.min(0.1, now - (this.last || now)); this.last = now;
    const c = map.getCenter(), z = map.getZoom(), o = MC.fromLngLat(c, 0), s = o.meterInMercatorCoordinateUnits();
    const main = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix);
    world.cam.projectionMatrix = main.multiply(new THREE.Matrix4().makeTranslation(o.x, o.y, 0)).multiply(new THREE.Matrix4().makeScale(s, -s, s));
    const mpp = perPx(c.lat, z), face = -map.getBearing() * Math.PI / 180, M = MOOD[mood];
    sun.intensity = lerp(sun.intensity, M.sun, dt * 3); amb.intensity = lerp(amb.intensity, M.amb, dt * 3); sun.color.lerp(new THREE.Color(M.sunC), dt * 3);
    for (const t of world.things) {
      t.show += (t.want - t.show) * Math.min(1, dt * 9);
      t.holder.visible = t.show > 0.02;
      if (!t.holder.visible) continue;
      const q = MC.fromLngLat(t.at, 0), k = t.px * mpp * t.show;
      const h = map.queryTerrainElevation(t.at) || 0, cs = Math.cos(face), sn = Math.sin(face);
      const ox = (t.off[0] * cs - t.off[1] * sn) * t.px * mpp, oy = (t.off[0] * sn + t.off[1] * cs) * t.px * mpp;
      t.holder.position.set((q.x - o.x) / s + ox, -(q.y - o.y) / s + oy, h + t.lift * k);
      t.holder.scale.setScalar(k);
      t.turn.rotation.y = t.heading == null ? face : t.heading;
      t.obj.userData.tick?.(calm ? 0 : now, t.moving);
    }
    this.r.resetState();
    this.r.clearDepth();
    this.r.render(world.scene, world.cam);
    this.r.resetState();
  },
};

const today = new Date(), iso = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map(x => String(x).padStart(2, '0')).join('-');

/* ---------- 4. 일정 상태: 원본 + 저장된 수정 + 추가 일정 ---------- */
const store = { edits: {}, added: {}, db: null };
const LOCAL = 'sapporo-trip-edits';
try { Object.assign(store, JSON.parse(localStorage.getItem(LOCAL) || '{}'), { db: null }); } catch { /* 저장소 없음 */ }
const S = { day: 0, i: 0, stops: [], legs: [], marks: [], playing: false, rate: 1, run: 0, overview: true };
let R = {};

const openOn = (f, day) => f.day?.[DAYS.findIndex(d => d.id === (day.id || day))] || f.open;
const foodInfo = (id, day) => { const f = FOOD_BY[id]; return f ? { ja: f.ja, tip: `영업 ${openOn(f, day)}. ${f.rs === 'ask' || f.rs === 'line' ? '예약 안내 없음' : RSV[f.rs]}` } : {}; };
const far = (a, b) => Math.hypot((a[0] - b[0]) * 81300, (a[1] - b[1]) * 111000);
function stopsOf(day) {
  const out = day.stops.map(s => { const e = store.edits[s.id] || {}; return { ...s, n: e.n || s.n, t: e.t ?? s.t, p: e.p || s.p, moved: !!e.p, way: e.way | 0, memo: e.memo || '', done: !!e.done }; });
  const extra = Object.values(store.added).filter(a => a && a.day === day.id && Array.isArray(a.p)).sort((a, b) => (a.t || '99').localeCompare(b.t || '99'));
  for (const a of extra) {
    let at = out.length;
    if (a.t) { at = 0; out.forEach((s, k) => { if (s.t && s.t <= a.t) at = k + 1; }); }
    out.splice(at, 0, { m: 'star', z: 15.6, mood: a.t >= '16:30' ? 'night' : 'day', q: '', memo: '', ...foodInfo(a.food, day), ...a, mine: true });
  }
  return out;
}
function measure(c) { const cum = [0]; for (let k = 1; k < c.length; k++) cum.push(cum[k - 1] + far(c[k - 1], c[k])); return cum; }
// 앞 장소가 원래 일정 그대로면 조사한 교통편을, 새로 끼워 넣었거나 위치를 바꿨으면 어림한 교통편을 쓴다
function waysOf(stops, i) {
  const s = stops[i], a = stops[i - 1]; if (!a) return null;
  const known = WAYS[s.id] || (s.legs ? [{ legs: s.legs }] : null), d = far(a.p, s.p);
  if (known && !a.mine && !a.moved && !s.moved) return WAYS[s.id] || null;
  if (d < 30) return null;
  const g = known?.[0].legs[0], c = g && R[g.r]?.c, head = c && (g.rev ? c.at(-1) : c[0]);
  if (head && d > 3000 && far(a.p, head) < 2500 && !s.moved) return WAYS[s.id] || null;
  return roughWays(a.p, s.p, a.n, s.n, d);
}
const picked = (ways, s) => ways?.[clamp(s.way | 0, 0, ways.length - 1)];
function legsOf(stops, ways) {
  return stops.map((s, i) => {
    if (!i) return [];
    const from = stops[i - 1].p;
    if (far(from, s.p) < 30) return [];
    const segs = (picked(ways[i], s)?.legs || s.legs || []).filter(l => l.c || R[l.r]).map(l => { let c = l.c || R[l.r].c; if (l.rev) c = [...c].reverse(); return { ...l, c: [...c] }; });
    if (!segs.length) return [{ mode: 'walk', c: [from, s.p] }];
    if (far(from, segs[0].c[0]) > 60) segs[0].c.unshift(from);
    const z = segs.at(-1).c;
    if (far(s.p, z.at(-1)) > 60) z.push(s.p);
    return segs;
  }).map(segs => segs.map(g => { const cum = measure(g.c); return { ...g, cum, len: cum.at(-1) }; }));
}
function along(g, d) {
  d = clamp(d, 0, g.len);
  let k = 1; while (k < g.cum.length - 1 && g.cum[k] < d) k++;
  const a = g.c[k - 1], b = g.c[k], w = g.cum[k] - g.cum[k - 1] || 1, t = (d - g.cum[k - 1]) / w;
  return { p: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)], dir: Math.atan2((b[0] - a[0]) * 81300, -(b[1] - a[1]) * 111000) };
}

/* ---------- 5. 화면: 핀, 카드, 전체 일정 ---------- */
// 산 위 장소가 화면 위로 밀리지 않도록, 화면 중심의 높이를 지형에 부드럽게 맞춘다
map.setCenterClampedToGround(false);
function levelOut(dt) {
  const want = map.queryTerrainElevation(map.getCenter()) || 0, now = map.transform.elevation || 0, z = map.getZoom();
  if (Math.abs(want - now) < 0.5) return;
  map.transform.setElevation(z < 9 ? 0 : Math.abs(want - now) < 3 ? want : lerp(now, want, 1 - Math.exp(-dt * 6)));
  map._sourcesDirty = true;
}
const pad = () => ({ top: document.querySelector('header').offsetHeight + 10, bottom: $('dock').offsetHeight, left: 0, right: 0 });
// 모형이 위로 솟으므로 장소를 볼 때는 살짝 아래에 둔다
const spot = () => { const p = pad(); return { ...p, top: p.top + (innerHeight < 720 ? 50 : 84) }; };
const color = () => DAYS[S.day].color;
function drawWay() {
  const f = [];
  S.legs.forEach((segs, i) => segs.forEach(g => f.push({ type: 'Feature', properties: { c: MODES[g.mode].c, o: S.overview || i <= S.i ? 1 : 0.4 }, geometry: { type: 'LineString', coordinates: g.c } })));
  map.getSource('way')?.setData({ type: 'FeatureCollection', features: f });
}
const gmap = {
  place: s => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.q || s.p[1] + ',' + s.p[0]),
  dir(i) {
    const s = S.stops[i], a = S.stops[i - 1], g = S.legs[i], main = g.length > 1 ? 'transit' : MODES[g[0]?.mode || 'walk'].g || 'transit';
    const at = x => encodeURIComponent(x.q && !x.moved ? x.q : x.p[1] + ',' + x.p[0]);
    return `https://www.google.com/maps/dir/?api=1&origin=${at(a)}&destination=${at(s)}&travelmode=${main}`;
  },
};
const chip = (g, short, tiny) => `<span class="${g.guess ? 'guess' : ''}" style="--c:${MODES[g.mode].c}">${MODES[g.mode].n}${g.min && !tiny ? ` ${g.min >= 60 ? `${g.min / 60 | 0}시간${g.min % 60 ? ' ' + g.min % 60 + '분' : ''}` : g.min + '분'}` : g.km && !short ? ` ${g.km}km` : ''}</span>`;
function drawCards() {
  document.body.style.setProperty('--c', color());
  $('cards').innerHTML = S.stops.map((s, i) => {
    const g = S.legs[i], fly = g.some(x => x.mode === 'plane');
    return `<article class="card${s.food ? ' eat' : ''}${s.done ? ' done' : ''}" data-i="${i}">
      <div class="way">${g.length ? g.map(x => chip(x, g.length > 1, g.length > 2)).join('') : `<small>${i ? '같은 장소' : DAYS[S.day].title}</small>`}${S.ways[i] ? `<button class="fare" data-ways="${i}">${cost(picked(S.ways[i], s))}${S.ways[i].length > 1 ? ` · ${S.ways[i].length}가지` : ''}</button>` : ''}</div>
      <div class="top">${s.t ? `<time>${esc(s.t)}</time>` : ''}<h3>${esc(s.n)}</h3>${s.tag ? `<span class="tag ${esc(s.tag)}">${esc(s.tag)}</span>` : ''}</div>
      ${s.ja ? `<div class="ja" lang="ja">${esc(s.ja)}</div>` : ''}
      <div class="tip">${s.memo ? `<em>${esc(s.memo)}</em>` : ''}${esc(s.tip || '')}</div>
      <div class="act">${i && g.length && !fly ? `<a class="map" target="_blank" rel="noopener" href="${gmap.dir(i)}">구글맵 길찾기</a>` : ''}
        ${s.food && FOOD_BY[s.food] ? `<button data-food="${esc(s.food)}">예약·영업</button>` : s.q || s.mine ? `<a class="map" target="_blank" rel="noopener" href="${gmap.place(s)}">구글맵 장소</a>` : ''}
        <button class="ic" data-done="${esc(s.id)}" aria-pressed="${s.done}" aria-label="완료"><svg viewBox="0 0 24 24"><path d="M5 12.5l5 5 9-11"/></svg></button><button class="ic" data-edit="${esc(s.id)}" aria-label="수정"><svg viewBox="0 0 24 24"><path d="M5 19l1-4L16 5l3 3L9 18z"/></svg></button></div>
    </article>`;
  }).join('') + `<button class="card ghost" data-foods="1"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>${DAYS[S.day].label}에<br>맛집·일정 추가</button>`;
}
/* 맛집 목록: 누르면 영업시간과 예약 방법이 펼쳐지고, 바로 일정에 넣는다 */
const F = { kind: '', open: new Set() };
function drawFood(open) {
  if (open !== undefined) { F.open = new Set(open ? [open] : []); if (open && F.kind && FOOD_BY[open].k !== F.kind) F.kind = ''; }
  const at = near(), used = new Set(Object.values(store.added).map(a => a?.food));
  const list = FOODS.filter(f => !F.kind || f.k === F.kind).map(f => ({ f, d: far(f.p, at.p) })).sort((a, b) => a.d - b.d);
  $('foodKinds').innerHTML = [['', '전체'], ...FOOD_KINDS].map(([k, n]) => `<button data-fk="${k}" aria-pressed="${F.kind === k}">${n}</button>`).join('');
  $('foodList').innerHTML = `<p class="hint">${esc(at.n)}에서 가까운 순입니다. 누르면 영업시간과 예약 방법이 나옵니다.</p>` + list.map(({ f, d }) => {
    const on = F.open.has(f.id), tel = f.tel && '+81' + f.tel.replace(/^0/, '').replace(/-/g, '');
    return `<article class="fd${on ? ' on' : ''}" id="fd-${f.id}"><button class="fh" data-fd="${f.id}" aria-expanded="${on}"><span><b>${esc(f.n)}</b><small>${esc(f.menu)}</small><small>${dist(d)}${used.has(f.id) ? ' · 일정에 있음' : ''}</small></span><i class="rs ${f.rs}">${RSV[f.rs]}</i></button><div class="fw"><div><div class="fb">
      <p class="ja" lang="ja">${esc(f.ja)}</p>
      <dl><dt>영업</dt><dd>${esc(f.open)}</dd><dt>휴무</dt><dd>${esc(f.off)}</dd><dt>예약</dt><dd>${esc(f.rsv)}</dd>${f.tel ? `<dt>전화</dt><dd><a href="tel:${tel}">${f.tel}</a></dd>` : ''}${f.warn ? `<dt>주의</dt><dd>${esc(f.warn)}</dd>` : ''}</dl>
      <div class="fa">${f.book ? `<a class="go" target="_blank" rel="noopener" href="${f.book}">예약 페이지</a>` : ''}<a target="_blank" rel="noopener" href="${gmap.place({ q: `${f.ja} ${f.k === 'otaru' ? '小樽' : '札幌'}`, p: f.p, n: f.ja })}">구글맵</a><a target="_blank" rel="noopener" href="${f.src}">확인한 곳</a></div>
      <button class="put" data-put="${f.id}">${DAYS[S.day].label} 일정에 추가</button></div></div></div></article>`;
  }).join('') + '<p class="src">영업시간과 예약 방법은 2026-12-31에 확인했습니다. 임시 휴무가 있을 수 있으니 가기 전에 한 번 더 확인하세요.</p>';
  if (!$('food').open) { $('food').showModal(); $('food').scrollTop = 0; }
  if (open) $('fd-' + open)?.scrollIntoView({ block: 'nearest' });
}
// 누른 가게가 그 자리에서 펼쳐진다. 열어 둔 다른 가게를 닫지 않아서 보던 목록이 튀지 않는다
function toggleShop(id) {
  const el = $('fd-' + id), on = !F.open.has(id), t0 = performance.now();
  on ? F.open.add(id) : F.open.delete(id);
  el.classList.toggle('on', on); el.firstElementChild.setAttribute('aria-expanded', on);
  const follow = () => { // 아래가 화면 밖으로 나가면 펼쳐지는 만큼만 따라 올린다
    if (!F.open.has(id) || !el.isConnected) return;
    el.scrollIntoView({ block: 'nearest' }); if (performance.now() - t0 < 340) requestAnimationFrame(follow);
  };
  if (on) follow();
}
/* 교통편 비교 */
const yen = n => n.toLocaleString('ko-KR') + '엔';
const mins = m => m >= 60 ? `${m / 60 | 0}시간${m % 60 ? ` ${m % 60}분` : ''}` : m + '분';
const cost = w => !w ? '' : w.car ? `1대 ${yen(w.car[0])}~` : w.yen ? `1인 ${yen(w.yen)}` : '무료';
const wayName = (w, s) => w.n + (w.est ? ' (어림)' : '');
function drawWays(focus) {
  const rows = S.stops.map((s, i) => ({ s, i, w: S.ways[i], a: S.stops[i - 1] })).filter(x => x.w || S.legs[x.i].length);
  const sum = rows.reduce((t, x) => t + (picked(x.w, x.s)?.yen || 0), 0), cab = rows.filter(x => picked(x.w, x.s)?.car).length;
  $('waysTitle').textContent = `${DAYS[S.day].label} 교통편`;
  $('waysBody').style.setProperty('--c', color());
  $('waysBody').innerHTML = `<p class="sum">고른 교통편 합계 <b>1인 ${yen(sum)}</b>${cab ? ` + 택시 ${cab}번` : ''}</p>` + rows.map(({ s, i, w, a }) => `<section id="leg${i}"><h3>${esc(a.n)} <span>→</span> ${esc(s.n)}</h3>${w ? w.map((o, k) => {
    const on = o === picked(w, s);
    return `<article class="opt${on ? ' on' : ''}"><div class="oh"><b>${'ABCDE'[k]}</b><strong>${esc(wayName(o))}</strong><span>약 ${mins(o.min)}</span></div>
      <p class="pr">${o.car ? `1대 약 ${yen(o.car[0])}~${yen(o.car[1])}` : o.yen ? `1인 ${yen(o.yen)} <small>2명 ${yen(o.yen * 2)}</small>` : '무료'}</p>${o.why ? `<p class="why">${esc(o.why)}</p>` : ''}
      <ol>${o.steps.map(([m, from, to, how, min, y]) => `<li style="--c:${MODES[m].c}"><i>${MODES[m].n}</i><div><b>${esc(from)}</b> → <b>${esc(to)}</b><small>${[min && '약 ' + mins(min), y ? yen(y) : ''].filter(Boolean).join(' · ')}</small>${how ? `<p>${esc(how)}</p>` : ''}</div></li>`).join('')}</ol>${o.tip ? `<p class="deal">${esc(o.tip)}</p>` : ''}
      ${w.length > 1 ? `<button data-pick="${i},${k}" ${on ? 'disabled' : ''}>${on ? '지도에 표시 중' : '이 방법으로 바꾸기'}</button>` : ''}</article>`;
  }).join('') : `<p class="one">${S.legs[i].map(g => chip(g)).join('')} ${S.legs[i][0].mode === 'plane' ? '예약한 항공편' : S.legs[i][0].mode === 'coach' ? '투어 버스로 이동' : '걸어서 이동'}</p>`}</section>`).join('') + `<p class="src">${FARE_NOTE}</p>`;
  if (!$('ways').open) $('ways').showModal();
  if (focus != null) $('leg' + focus)?.scrollIntoView({ block: 'start' }); else $('ways').scrollTop = 0;
}
async function pickWay(i, k) {
  const s = S.stops[i], kind = s.mine ? 'added' : 'edits', ok = save(kind, s.id, clean({ ...store[kind][s.id], way: k || undefined }));
  const top = $('ways').scrollTop; drawWays(); $('ways').scrollTop = top;
  if (await ok) toast(`${picked(S.ways[i], S.stops[i]).n}(으)로 바꿨습니다`);
}
function drawDays() {
  $('days').innerHTML = DAYS.map((d, i) => `<button data-day="${i}" aria-pressed="${i === S.day}" style="--c:${d.color}">${d.label}<small>${d.dow}요일</small></button>`).join('');
}
// 여행 정보: 항공편, 숙소, 투어, 예약 식당, 날짜별 교통편, 입국 준비, 연락처
function drawInfo() {
  const dl = rows => `<dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`, note = t => t ? `<p class="deal">${t}</p>` : '';
  const call = t => 'tel:' + t.replace(/[^+\d]/g, '').replace(/^0/, '+81'); // 한국에서 미리 걸어도 되는 번호
  const tel = t => `<a href="${call(t)}">전화 걸기</a>`, map = q => `<a class="go" target="_blank" rel="noopener" href="${gmap.place({ q })}">구글맵</a>`;
  const show = (x, more = '') => `<p class="jp" lang="ja">${x.ja}<br>${x.addr}</p>${more}<div class="fa">${map(x.q)}${tel(x.tel)}<button data-copy="${esc(x.ja + ' ' + x.addr)}">주소 복사</button></div>`;
  const tour = DAYS.find(d => d.id === INFO.tour.day), part = (id, h, body) => `<section id="in-${id}"><h3>${h}</h3>${body}</section>`;
  $('infoNav').innerHTML = [['air', '항공편'], ['stay', '숙소'], ['tour', '투어'], ['table', '식당 예약'], ['move', '교통편'], ['entry', '입국'], ['call', '연락처']].map(([id, n]) => `<button data-jump="in-${id}">${n}</button>`).join('');
  $('infoBody').innerHTML = part('air', '항공편', INFO.air.map(f => `<article class="fly" style="--c:${f.c}"><div class="ft"><b>${f.t} ${f.d}</b><span>${f.no}</span></div><div class="fr"><div><strong>${f.a[1]}</strong>${f.a[0]}</div><i>${mins(f.min)}</i><div><strong>${f.b[1]}</strong>${f.b[0]}</div></div>${dl([['항공사', f.line], ...f.rows])}${note(f.check)}</article>`).join(''))
    + part('stay', '숙소', `<article><h4>${INFO.stay.n}</h4>${dl(INFO.stay.rows)}${show(INFO.stay, '<p class="hint">택시에서는 위 일본어 주소를 보여 주세요.</p>')}</article>`)
    + part('tour', `${tour.title} ${tour.label}`, `<article>${dl(INFO.tour.rows)}<p class="path">${stopsOf(tour).filter(s => s.t && s.t > '08:00' && s.t < '18:30').map(s => `<span><b>${esc(s.t)}</b> ${esc(s.n)}</span>`).join('')}</p>${note(INFO.tour.check)}</article>`)
    + part('table', '식당 예약', INFO.table.map(x => `<article><h4>${x.n}</h4><p>${x.d}</p>${show(x)}</article>`).join('') + '<button data-foods="1">유명 맛집 보고 추가하기</button>')
    + part('move', '날짜별 교통편', '<p class="hint">누르면 다른 방법, 타는 곳, 시간표가 나옵니다.</p>' + DAYS.map((d, k) => { const l = stopsOf(d); return `<article style="--c:${d.color}"><h4>${d.label} ${d.dow} ${esc(d.title)}</h4>${l.map((s, i) => { const w = picked(waysOf(l, i), s); return w ? `<button class="mv" data-hop="${k},${i}"><span>${esc(l[i - 1].n)} → ${esc(s.n)}</span><small>${esc(wayName(w, s))} · ${mins(w.min)} · ${cost(w)}</small></button>` : ''; }).join('') || '<p>투어 버스로 이동합니다.</p>'}</article>`; }).join(''))
    + part('entry', '입국 준비', `<article><ol>${INFO.entry.steps.map(t => `<li>${t}</li>`).join('')}</ol><div class="fa"><a class="go" target="_blank" rel="noopener" href="${INFO.entry.url}">Visit Japan Web 열기</a></div>${note(INFO.entry.check)}</article>`)
    + part('call', '연락처', `<article>${INFO.call.map(([n, t, m]) => `<a class="tel" href="${call(t)}"><span>${n}<small>${m}</small></span><b>${t}</b></a>`).join('')}${note(INFO.callNote)}</article>`) + `<p class="src">${INFO.src}</p>`;
  if (!$('info').open) { $('info').showModal(); $('info').scrollTop = 0; }
}
$('infoBtn').onclick = drawInfo;
function drawList() {
  $('list').innerHTML = '<button data-info>여행 정보 보기 (항공편, 숙소, 연락처)</button>' + DAYS.map((d, k) => `<section style="--c:${d.color}"><div class="dayhead">${d.label} ${d.dow} · ${esc(d.title)}</div>${(l => l.map((s, i) => { const w = picked(waysOf(l, i), s); return `${w ? `<button class="hop" data-hop="${k},${i}">${esc(w.n)} · ${mins(w.min)} · ${cost(w)}</button>` : ''}<div class="row">
    <button class="ck" role="checkbox" aria-checked="${s.done}" aria-label="${esc(s.n)} 완료" data-done="${esc(s.id)}"></button><time>${esc(s.t || '')}</time>
    <button class="nm" data-go="${k},${i}">${esc(s.n)}${s.memo ? `<small>${esc(s.memo)}</small>` : ''}</button><button class="ed" data-edit="${esc(s.id)}">수정</button></div>`; }).join(''))(stopsOf(d))}</section>`).join('');
}
function drawMarks() {
  S.marks.forEach(m => { drop(m.toy); m.el.remove(); });
  S.marks = S.stops.map((s, i) => {
    const toy = thing(landmark(s.m), 58); toy.at = s.p; toy.want = 0;
    toy.holder.children[0].add(toy.sh);
    const el = document.createElement('button');
    el.className = 'pin gone'; el.style.setProperty('--c', color()); el.dataset.pin = i;
    el.innerHTML = `<b><i>${i + 1}</i>${esc(s.n)}</b>`; el.setAttribute('aria-label', `${i + 1}번 ${s.n}`);
    $('pins').append(el);
    return { toy, el };
  });
}
// 핀과 모형이 겹치면 지금 장소를 우선으로 보여주고 나머지는 숫자만 남긴다
let sized = 0;
function layoutPins(force) {
  const now = performance.now(), full = force || now - sized > 140;
  const pts = S.stops.map(s => map.project(s.p));
  S.marks.forEach((m, i) => { m.el.style.transform = `translate(${pts[i].x.toFixed(1)}px,${pts[i].y.toFixed(1)}px)`; });
  if (!full) return;
  sized = now;
  const order = S.stops.map((_, i) => i).sort((a, b) => (b === S.i) - (a === S.i) || a - b), put = [];
  for (const i of order) {
    const on = i === S.i && !S.overview, p = pts[i], m = S.marks[i], w = on ? 82 : 60;
    const near = put.find(q => Math.abs(q.x - p.x) < (w + q.w) / 2 + 6 && Math.abs(q.y - p.y) < 66);
    const touch = put.find(q => q.on ? Math.abs(q.x - p.x) < 92 && p.y - q.y < 46 && q.y - p.y < 110 : Math.hypot(q.x - p.x, q.y - p.y) < 24 || (q.name && Math.abs(q.x - p.x) < 78 && Math.abs(p.y - q.y - 10) < 34));
    m.toy.want = near ? 0 : 1; m.toy.px = on ? 96 : 58;
    const name = !near && !put.some(q => Math.abs(q.x - p.x) < 120 && Math.abs(q.y - p.y) < 34);
    m.el.className = 'pin' + (on ? ' on' : '') + (touch ? ' gone' : name ? '' : ' dot');
    m.el.style.zIndex = on ? 3 : 1;
    if (!touch) put.push({ x: p.x, y: p.y, w: near ? 24 : w, on, name });
    const lab = m.el.firstElementChild, half = lab.offsetWidth / 2 + 7;
    lab.style.marginLeft = (p.x > 14 && p.x < innerWidth - 14 ? clamp(p.x, half, innerWidth - half) - p.x : 0) + 'px';
  }
}

/* ---------- 6. 카메라와 이동 애니메이션 ---------- */
const us = thing(couple(), 62); us.want = 0; us.off = [-0.95, -0.55];
let cars = [], carMode = '';
function ride(mode) {
  if (mode === carMode) return;
  cars.forEach(drop); cars = []; carMode = mode;
  if (!mode) return;
  const v = VEHICLES[mode];
  cars = v.make().map(o => { const t = thing(o, v.size); t.lift = v.lift; t.moving = true; t.turn.add(t.sh); t.sh.position.y = 0.02 - v.lift; return t; });
}
let awake = 0;
const wake = (ms = 15000) => { awake = Math.max(awake, performance.now() + ms); };
function tween(ms, step) {
  const run = S.run; let t = 0, last = performance.now();
  return new Promise(res => {
    const f = now => {
      if (run !== S.run) return res(false);
      t = Math.min(1, t + Math.min(100, now - last) * S.rate / ms); last = now;
      step(t);
      t < 1 ? requestAnimationFrame(f) : res(true);
    };
    requestAnimationFrame(f);
  });
}
const tilt = i => -14 + [0, 16, -10, 22, 6, -18][i % 6];
const view = s => ({ center: s.p, zoom: s.z + (innerWidth > 900 ? 0.4 : 0), pitch: s.z < 10 ? 40 : 58, bearing: tilt(S.i) });
function select(i, scroll = true) {
  S.i = i; S.overview = false;
  drawWay(); setMood(S.stops[i].mood || 'day');
  us.at = S.stops[i].p;
  if (scroll) centerCard(i);
}
let auto = 0;
function centerCard(i, smooth = true) {
  const el = $('cards').children[i]; if (!el) return;
  auto = performance.now() + 900;
  $('cards').scrollTo({ left: el.offsetLeft - ($('cards').clientWidth - el.offsetWidth) / 2, behavior: smooth && !calm ? 'smooth' : 'auto' });
}
async function flyTo(i, scroll = true) {
  if (G.on) { G.follow = false; $('me').setAttribute('aria-pressed', 'mixed'); S.i = i; map.flyTo({ ...view(S.stops[i]), padding: spot(), maxDuration: 2500 }); if (scroll) centerCard(i); return; }
  S.run++; stopPlay(); ride('');
  select(i, scroll); us.want = 1; wake();
  const v = view(S.stops[i]);
  calm ? map.jumpTo({ ...v, padding: spot() }) : map.flyTo({ ...v, speed: 1.5, maxDuration: 3200, padding: spot() });
  settle(i);
}
// 산 높이는 지형을 다 읽은 뒤에야 정확해져서, 도착 후 어긋났으면 가운데로 다시 맞춘다
async function settle(i) {
  const run = S.run;
  for (let k = 0; k < 8;) {
    await new Promise(r => setTimeout(r, 260));
    if (run !== S.run || S.i !== i || S.overview || G.on) return;
    if (map.isMoving()) continue;
    k++;
    const p = map.project(S.stops[i].p), q = map.getPadding(), c = map.getContainer();
    const dx = p.x - c.clientWidth / 2, dy = p.y - (q.top + (c.clientHeight - q.top - q.bottom) / 2);
    if (Math.hypot(dx, dy) > 12) map.easeTo({ ...view(S.stops[i]), padding: spot(), duration: calm ? 0 : 420 });
    else if (map.areTilesLoaded()) return;
  }
}
function overview(jump) {
  if (G.on) gpsOff();
  S.run++; stopPlay(); ride('');
  S.overview = true; S.i = 0; us.want = 0; setMood('day'); drawWay(); centerCard(0, false); wake();
  const b = new maplibregl.LngLatBounds();
  S.stops.forEach(s => b.extend(s.p)); S.legs.flat().forEach(g => g.c.forEach(c => b.extend(c)));
  const p = pad(); map.stop(); map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  const c = map.cameraForBounds(b, { bearing: 0, padding: { top: p.top + 60, bottom: p.bottom + 10, left: 74, right: 74 }, maxZoom: 14.4 }) || { zoom: 9 };
  const to = { center: b.getCenter(), zoom: Math.min(c.zoom, 14.4), pitch: 42, bearing: 0, padding: p };
  jump || calm ? map.jumpTo(to) : map.easeTo({ ...to, duration: 1700 });
}
const span = { plane: 6500, jr: 6500, subway: 3200, bus: 5200, taxi: 5000, coach: 6800, walk: 3200 };
async function travel(i) {
  const segs = S.legs[i], dest = S.stops[i];
  select(i); wake(60000); us.want = 0;
  if (!segs.length || calm) { const v = view(dest); us.want = 1; map.flyTo({ ...v, padding: spot(), duration: calm ? 0 : 1600 / S.rate }); settle(i); return tween(1700, () => {}); }
  const c0 = map.getCenter().toArray(), b0 = map.getBearing(), end = view(dest), p0 = map.getPitch();
  let z0 = map.getZoom(), b1 = b0;
  const H0 = map.getContainer().clientHeight - pad().top - pad().bottom, W0 = Math.min(map.getContainer().clientWidth, 900);
  for (let k = 0; k < segs.length; k++) {
    const g = segs[k], last = k === segs.length - 1, v = VEHICLES[g.mode];
    const xs = g.c.map(c => c[0]), ys = g.c.map(c => c[1]);
    const w = (Math.max(...xs) - Math.min(...xs)) * 81300, h = (Math.max(...ys) - Math.min(...ys)) * 111000;
    const fit = Math.log2(78271.5 * 0.73 / Math.max(w / (W0 * 0.8), h / (H0 * 1.1), 0.5));
    const zm = clamp(fit + (g.len > 20000 ? 0.75 : 0.1), 3.6, 15.3), z1 = last ? end.zoom : clamp(Math.max(zm, 13.2), 3.6, 15);
    const zs = z0, bs = b1, be = last ? end.bearing : b1 + (k % 2 ? 9 : -9), ps = k ? 56 : p0, pe = last ? end.pitch : 56;
    ride(g.mode);
    const far0 = k === 0 && far(c0, g.c[0]) > 40;
    const ok = await tween(span[g.mode] * clamp(0.62 + g.len / 60000, 0.62, 1.12), t => {
      const e = g.mode === 'walk' ? t : ease(t) * 0.75 + t * 0.25, z = t < 0.3 ? lerp(zs, zm, ease(t / 0.3)) : t > 0.68 ? lerp(zm, z1, ease((t - 0.68) / 0.32)) : zm;
      const here = along(g, g.len * e), m = perPx(here.p[1], z) * v.size;
      cars.forEach((c, q) => { const a = along(g, Math.max(g.len * e, Math.min(g.len, m * v.gap * cars.length * 0.2)) - q * v.gap * m); c.at = a.p; c.heading = a.dir; c.want = 1; if (g.mode === 'plane') c.lift = v.lift * Math.sin(Math.PI * clamp(t, 0.04, 0.96)) + 0.05; c.sh.position.y = 0.02 - c.lift; });
      let ctr = here.p;
      if (far0 && t < 0.28) { const q = ease(t / 0.28); ctr = [lerp(c0[0], here.p[0], q), lerp(c0[1], here.p[1], q)]; }
      map.jumpTo({ center: ctr, zoom: z, bearing: lerp(bs, be, ease(t)), pitch: lerp(ps, g.mode === 'plane' && t < 0.7 ? 42 : pe, ease(Math.min(1, t * 1.4))), padding: spot() });
    });
    if (!ok) return false;
    z0 = z1; b1 = be;
  }
  ride(''); us.want = 1; settle(i);
  return true;
}
function stopPlay() { S.playing = false; $('play').querySelector('span').textContent = '여행 재생'; $('play').querySelector('path').setAttribute('d', 'M8 5l11 7-11 7z'); }
async function play() {
  if (S.playing) { S.run++; stopPlay(); wake(); return; }
  if (G.on) gpsOff();
  S.run++; const run = S.run; map.stop();
  S.playing = true; $('play').querySelector('span').textContent = '멈추기'; $('play').querySelector('path').setAttribute('d', 'M8 5v14M16 5v14');
  wake(600000);
  if (S.overview || S.i === S.stops.length - 1) {
    if (!S.overview && S.day < DAYS.length - 1) { setDay(S.day + 1, false, true); }
    select(0); us.want = 1; ride('');
    map.flyTo({ ...view(S.stops[0]), duration: calm ? 0 : 1900 / S.rate, padding: spot() }); settle(0);
    if (!await tween(2900, () => {}) || run !== S.run) return;
  }
  while (S.i < S.stops.length - 1) {
    if (!await travel(S.i + 1) || run !== S.run) return;
    if (!await tween(1900, () => {}) || run !== S.run) return;
  }
  stopPlay();
  toast(S.day < DAYS.length - 1 ? '오늘 일정 끝! 다시 누르면 다음 날로 이어집니다' : '삿포로 여행 끝! 수고하셨습니다');
}
function setDay(k, jump, keep) {
  S.day = k; S.i = 0; build(); drawDays();
  if (!keep) overview(jump);
}
function build() {
  S.stops = stopsOf(DAYS[S.day]); S.ways = S.stops.map((s, i) => waysOf(S.stops, i)); S.legs = legsOf(S.stops, S.ways); S.i = Math.min(S.i, S.stops.length - 1);
  drawCards(); drawMarks(); drawWay();
}
function refresh() { // 저장 내용이 바뀌었을 때 화면 위치는 그대로 두고 다시 그린다
  const x = $('cards').scrollLeft, id = S.stops[S.i]?.id, to = S.stops[G.next]?.id; build();
  const nx = S.stops.findIndex(s => s.id === to); if (nx >= 0) G.next = nx;
  const at = S.stops.findIndex(s => s.id === id); if (at >= 0 && at !== S.i) { S.i = at; drawWay(); centerCard(at, false); } else $('cards').scrollLeft = x;
  if ($('sheet').open) drawList(); if (!G.on) us.at = S.stops[S.i].p; wake(3000);
}
let toastT;
function toast(m) { note.textContent = m; note.hidden = false; raise(); clearTimeout(toastT); toastT = setTimeout(() => { note.hidden = true; }, 3600); }
// 창이 열려 있으면 안내가 창 뒤에 가려지고 눌리지도 않으므로, 맨 위 창 안으로 옮겨 보여 준다
const note = $('toast'), undo = $('undo');
const front = () => [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
function raise() {
  const box = front(); for (const e of [note, undo]) if (e.parentNode !== box) box.append(e);
  undo.style.bottom = box === document.body ? $('dock').offsetHeight + 8 + 'px' : '';
}
new MutationObserver(() => { if (!note.hidden || !undo.hidden) raise(); }).observe(document.body, { subtree: true, attributeFilter: ['open'] });
let undoT, undoRun = null;
function offerUndo(m, run) {
  undo.firstElementChild.textContent = m; undo.hidden = false; undoRun = run; raise();
  clearTimeout(undoT); undoT = setTimeout(() => { undo.hidden = true; undoRun = null; }, 8000);
}
undo.lastElementChild.onclick = () => { clearTimeout(undoT); undo.hidden = true; const run = undoRun; undoRun = null; run?.(); };
// 바뀌기 전 자리를 적어 두고, 다시 그린 뒤 옛 자리에서 새 자리로 미끄러지게 한다. 빠진 것은 그 자리에서 사라진다
const GLIDE = { duration: 280, easing: 'cubic-bezier(.2,.8,.3,1)' };
const pieces = () => $('sheet').open ? $('list').querySelectorAll('.row,.hop,.dayhead') : $('cards').querySelectorAll('article');
const idOf = e => e?.querySelector('[data-edit]')?.dataset.edit;
const nameOf = e => e.matches('.hop') ? 'hop ' + idOf(e.nextElementSibling) : idOf(e) || e.textContent;
let snapT;
function glide(draw) {
  auto = performance.now() + 900; // 카드가 저절로 움직인 것을 손으로 넘긴 것으로 보지 않는다
  if (calm) return draw();
  $('cards').style.scrollSnapType = 'none'; clearTimeout(snapT); // 움직이는 중에 브라우저가 카드 위치를 다시 맞추면 화면이 튄다
  const runs = []; // 느린 폰에서는 이 시각에도 움직임이 덜 끝나 있어, 먼저 끝내야 옆 카드로 잘못 맞추지 않는다
  snapT = setTimeout(() => { runs.forEach(a => a.finish()); $('cards').style.scrollSnapType = ''; }, GLIDE.duration + 60);
  const seen = r => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  const was = new Map([...pieces()].map(e => [nameOf(e), [e, e.getBoundingClientRect(), getComputedStyle(e).getPropertyValue('--c')]])), out = draw();
  for (const e of pieces()) {
    const k = nameOf(e), a = was.get(k)?.[1], b = e.getBoundingClientRect(); was.delete(k);
    if (!a) { if (seen(b)) runs.push(e.animate([{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], GLIDE)); continue; }
    const dx = a.left - b.left, dy = a.top - b.top;
    if ((seen(a) || seen(b)) && Math.hypot(dx, dy) > 1) runs.push(e.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], GLIDE));
  }
  for (const [e, r, c] of was.values()) {
    if (!seen(r)) continue;
    e.inert = true; e.style.cssText += `;position:fixed;z-index:3;margin:0;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;--c:${c}`; front().append(e);
    const end = () => e.remove(); e.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.86 }], { ...GLIDE, duration: 220, fill: 'forwards' }).finished.then(end, end);
  }
  return out;
}

/* ---------- 7. 저장: 계정에 연결된 저장소, 없으면 이 기기 ---------- */
async function save(kind, id, val) {
  const old = store[kind][id];
  if (val) store[kind][id] = val; else delete store[kind][id];
  refresh();
  try {
    if (store.db) { const d = store.db.doc(`${kind}/${id}`); await (val ? d.set(val) : d.delete()); }
    else { localStorage.setItem(LOCAL, JSON.stringify({ edits: store.edits, added: store.added })); sync?.touch(); }
    return true;
  } catch (e) {
    console.warn(e); if (old) store[kind][id] = old; else delete store[kind][id];
    refresh(); toast('저장하지 못했습니다. 연결을 확인해 주세요'); return false;
  }
}
let sync = null; // 웹앱에서 두 폰을 맞추는 기능(sync.js)
async function connect() {
  if (box?.sync) {
    const { startSync } = await import('./sync.js');
    sync = startSync({ repo: box.sync, store, local: LOCAL, toast, apply() { refresh(); if ($('ways').open) { const y = $('ways').scrollTop; drawWays(); $('ways').scrollTop = y; } if ($('food').open) drawFood(); } });
    return;
  }
  const db = await window.claude?.use?.('db').catch(() => null);
  if (!db) return;
  store.db = db;
  for (const kind of ['edits', 'added']) db.collection(kind).onSnapshot(snap => {
    store[kind] = Object.fromEntries(snap.docs.map(d => [d.id, { ...d.data() }])); refresh();
  }, e => console.warn(e));
}
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== false));
function findStop(id) { for (const d of DAYS) { const s = stopsOf(d).find(x => x.id === id); if (s) return [s, d]; } return []; }
function toggleDone(id) {
  const [s] = findStop(id); if (!s) return;
  s.mine ? save('added', id, clean({ ...store.added[id], done: !s.done })) : save('edits', id, clean({ ...store.edits[id], done: !s.done }));
}
let form = null;
const HOME = DAYS[1].stops[0].p; // 호텔
const KINDS = [['ramen', '맛집'], ['coffee', '카페'], ['shopping', '쇼핑'], ['star', '기타']];
let shops = null;
const loadShops = () => shops ||= fetch('data/places.json').then(r => r.json()).then(l => l.map(([n, x, y, k, alt = '']) => ({ n, alt, k, p: [x, y], key: fold(n + ' ' + alt) }))).catch(e => { shops = null; throw e; });
// 히라가나와 가타카나, 전각과 반각, 대소문자를 구분하지 않고 찾는다
const fold = t => t.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96)).replace(/[\s・'’.-]/g, '');
const MENU = { 라멘: 'ラーメン|ラー麺|拉麺|麺屋|ramen', 초밥: '寿司|鮨|スシ|寿シ|sushi', 스시: '寿司|鮨|スシ|寿シ|sushi', 징기스칸: 'ジンギスカン|成吉思汗|ダルマ', 양고기: 'ジンギスカン|成吉思汗|ダルマ', 수프카레: 'スープカレー|スープカリー|soupcurry', 스프카레: 'スープカレー|スープカリー|soupcurry', 카레: 'カレー|カリー|curry', 해산물: '海鮮|カニ|蟹|魚', 게: 'カニ|蟹', 야키니쿠: '焼肉|焼キ肉|ホルモン', 야키토리: '焼鳥|焼キ鳥|ヤキトリ|串', 우동: 'ウドン|饂飩', 소바: 'ソバ|蕎麦', 돈카츠: 'トンカツ|豚カツ|トン勝', 디저트: 'パフェ|スイーツ|ケーキ|アイス|洋菓子' };
const KIND_WORD = { 카페: 1, 커피: 1, 빵집: 1, 이자카야: 2, 술집: 2, 쇼핑: 3, 백화점: 3, 관광: 4 };
const KIND_NAME = ['식당', '카페·빵', '주점', '쇼핑', '관광'];
// 구글맵 링크나 좌표에서 위치를 읽는다. 지도 범위(일본 북부)를 벗어나면 받지 않는다
function readSpot(t) {
  const m = t.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || t.match(/[?&](?:q|query|ll|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i) || t.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || t.match(/(-?\d{1,3}\.\d+)[°\s]*[,\s]\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const p = [+(+m[2]).toFixed(5), +(+m[1]).toFixed(5)];
  return p[0] > 138 && p[0] < 146.5 && p[1] > 41 && p[1] < 46 ? p : 'far';
}
const linkName = t => { const m = t.match(/\/maps\/place\/([^/@]+)/); try { return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : ''; } catch { return ''; } };
const near = () => { const s = S.stops[S.i]; return !S.overview && s && far(s.p, HOME) > 4000 ? s : { n: '호텔', p: HOME }; };
async function findShops() {
  const raw = $('fFind').value.trim(), box = $('fRes'), at = near();
  if (!raw) { box.innerHTML = ''; return; }
  let list; try { list = await loadShops(); } catch { box.innerHTML = '<p>가게 목록을 불러오지 못했습니다</p>'; return; }
  if (raw !== $('fFind').value.trim()) return;
  const w = raw.replace(/\s/g, ''), re = MENU[w] && new RegExp(MENU[w]), k = KIND_WORD[w], q = fold(raw);
  const hit = list.filter(x => re ? re.test(x.key) : k != null ? x.k === k : x.key.includes(q)).map(x => ({ ...x, d: far(x.p, at.p) })).sort((a, b) => a.d - b.d);
  box.innerHTML = hit.length ? `<p>${esc(at.n)}에서 가까운 순, ${hit.length}곳${hit.length > 12 ? ' 중 12곳' : ''}</p>` + hit.slice(0, 12).map(x => `<button type="button" data-shop="${esc(JSON.stringify([x.n, x.p, x.k]))}"><b>${esc(x.n)}</b><small>${x.alt ? esc(x.alt) + ' · ' : ''}${KIND_NAME[x.k]} · ${dist(x.d)}</small></button>`).join('')
    : '<p>목록에 없습니다. 일본어나 영어 이름으로 찾아보거나, 아래에 구글맵 좌표를 붙여 주세요.</p>';
}
function setSpot(p, from) { form.p = p; $('fMsg').textContent = `위치: ${from}, 호텔에서 ${dist(far(p, HOME))}`; }
function setKind(m) { form.m = m; const k = ['crab', 'yakiniku'].includes(m) ? 'ramen' : m; document.querySelectorAll('#fKind button').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === k)); }
function showShop() { // 맛집 목록에서 고른 가게는 검색칸 대신 그날 영업시간과 예약 방법을 보여 준다
  const f = FOOD_BY[form.food];
  $('fSearch').hidden = !!f; $('fInfo').hidden = !f; $('fSpot').hidden = !!f;
  if (f) $('fInfo').textContent = `${$('fDay').selectedOptions[0].textContent} 영업 ${openOn(f, $('fDay').value)}\n예약: ${f.rsv}`;
}
function openEdit(id, draft) {
  const [s, d] = id ? findStop(id) : [];
  form = { id, p: draft?.p || null, mine: !id || s?.mine, q: draft?.q || '', food: draft?.food ?? s?.food ?? '' };
  $('editTitle').textContent = id ? '일정 수정' : '맛집·일정 추가';
  $('fDay').innerHTML = DAYS.map(x => `<option value="${x.id}">${x.label} ${x.dow}</option>`).join('');
  $('fName').value = draft?.n ?? s?.n ?? ''; $('fTime').value = draft?.t ?? s?.t ?? ''; $('fMemo').value = draft?.memo ?? s?.memo ?? '';
  $('fDay').value = draft?.day ?? d?.id ?? DAYS[S.day].id; $('fDay').disabled = !form.mine;
  $('fMine').hidden = !form.mine; $('fFind').value = ''; $('fRes').innerHTML = ''; $('fPaste').value = '';
  setKind(draft?.m ?? s?.m ?? 'ramen'); showShop();
  $('fDel').hidden = !id; $('fDel').parentElement.classList.toggle('one', !id); $('fDel').textContent = form.mine ? '삭제' : '원래대로';
  $('fMsg').textContent = id ? '' : '위치를 정하지 않으면 호텔 위치로 저장됩니다.';
  if (form.p) setSpot(form.p, draft?.from || '지도에서 정함');
  if (!$('edit').open) { $('edit').showModal(); $('edit').scrollTop = 0; }
  if (form.mine) loadShops().catch(() => {});
}
const draft = () => ({ id: form?.id, p: form?.p, m: form?.m, q: form?.q, food: form?.food, n: $('fName').value, t: $('fTime').value, memo: $('fMemo').value, day: $('fDay').value });
$('fDay').onchange = showShop;
$('fKind').innerHTML = KINDS.map(([m, n]) => `<button type="button" data-kind="${m}">${n}</button>`).join('');
$('fQuick').innerHTML = ['라멘', '초밥', '징기스칸', '수프카레', '해산물', '이자카야', '카페'].map(x => `<button type="button" data-quick="${x}">${x}</button>`).join('');
let fT; $('fFind').oninput = () => { clearTimeout(fT); fT = setTimeout(findShops, 180); };
$('fFind').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); findShops(); } };
$('fPaste').oninput = () => {
  const t = $('fPaste').value.trim(); if (!t) return;
  const p = readSpot(t);
  if (Array.isArray(p)) { setSpot(p, '붙여 넣은 좌표'); const n = linkName(t); if (n && !$('fName').value.trim()) $('fName').value = n.slice(0, 60); }
  else $('fMsg').textContent = p === 'far' ? '홋카이도 밖의 위치입니다. 좌표를 다시 확인해 주세요.' : /goo\.gl/.test(t) ? '짧은 링크에는 좌표가 없습니다. 구글맵에서 가게를 길게 눌러 나온 좌표를 붙여 주세요.' : '좌표를 읽지 못했습니다. 예: 43.0553, 141.3530';
};
$('form').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.kind) setKind(b.dataset.kind);
  else if (b.dataset.quick) { $('fFind').value = b.dataset.quick; findShops(); }
  else if (b.dataset.shop) {
    const [n, p, k] = JSON.parse(b.dataset.shop);
    $('fName').value = n.slice(0, 60); form.q = n; form.food = ''; setKind(['ramen', 'coffee', 'ramen', 'shopping', 'star'][k]); setSpot(p, n); $('fRes').innerHTML = ''; $('fFind').value = '';
    $('fTime').focus({ preventScroll: true }); $('fName').scrollIntoView({ block: 'center' });
  }
});
$('form').onsubmit = async e => {
  e.preventDefault();
  const v = draft(), n = v.n.trim();
  if (!n) { $('fMsg').textContent = '이름을 적어 주세요.'; $('fName').focus(); return; }
  let ok, id = v.id;
  if (form.mine) {
    id ||= 'my' + Date.now().toString(36);
    const old = store.added[id] || {}, p = v.p || old.p || HOME;
    // 검색한 가게는 이름과 좌표로, 나머지는 좌표로 구글맵을 연다
    const q = v.q || (v.p ? '' : old.q);
    ok = await save('added', id, clean({ ...old, id, n, t: v.t, memo: v.memo.trim(), day: v.day, m: v.m, p, food: v.food, q: v.q ? `${v.q} ${far(p, HOME) < 15000 ? '札幌' : p[0] < 141.1 && p[1] > 43.1 ? '小樽' : ''}`.trim() : q }));
  } else {
    const o = DAYS.flatMap(d => d.stops).find(s => s.id === v.id), old = store.edits[v.id] || {};
    const next = clean({ ...old, n: n === o.n ? '' : n, memo: v.memo.trim(), p: v.p || old.p });
    if (v.t !== (o.t || '')) next.t = v.t; else delete next.t;
    ok = await save('edits', v.id, Object.keys(next).length ? next : null);
  }
  if (!ok) return;
  $('edit').close(); toast(store.db || sync?.on() ? '저장했습니다' : '이 기기에 저장했습니다');
  if (!form.mine || G.on) return;
  const k = DAYS.findIndex(d => d.id === v.day); if (k !== S.day) setDay(k, false, true); // 저장한 곳을 바로 보여 준다
  const i = S.stops.findIndex(s => s.id === id); if (i >= 0) flyTo(i);
};
$('fDel').onclick = async () => {
  const { id, mine } = form, kind = mine ? 'added' : 'edits', was = store[kind][id], name = findStop(id)[0]?.n || '', day = S.day, at = S.stops.findIndex(s => s.id === id);
  const shown = mine && !S.overview && at >= 0 && at === S.i, next = mine && G.on && at >= 0 && at === G.next;
  $('edit').close();
  if (!was) return toast('고친 내용이 없습니다');
  if (!await glide(() => { const done = save(kind, id, null); if (shown) centerCard(S.i, false); return done; })) return;
  const now = S.stops[S.i]?.id, same = () => S.day === day && !S.overview && !G.on && S.stops[S.i]?.id === now;
  if (shown) setTimeout(() => { if (same() && !store[kind][id]) flyTo(S.i, false); }, 320); // 카드가 다음 장소로 바뀌었으니 지도도 맞춘다
  offerUndo(mine ? `${name} 삭제했습니다` : `${name} 처음 내용으로 바꿨습니다`, async () => {
    let back = -1;
    const ok = await glide(() => {
      const here = shown && same(), done = save(kind, id, { ...was, ...store[kind][id] }), i = S.stops.findIndex(s => s.id === id); // 그사이 상대 폰에서 고친 내용은 지키면서 되살린다
      if (next && G.on && i >= 0) G.next = i;
      if (here && i >= 0) { back = i; select(i, false); centerCard(i, false); }
      if ($('sheet').open) $('list').querySelector(`[data-edit="${id}"]`)?.closest('.row').scrollIntoView({ block: 'nearest' });
      return done;
    });
    if (!ok) return;
    toast('되돌렸습니다'); if (back >= 0) flyTo(back, false);
  });
};
$('fPos').onclick = () => {
  const keep = draft(); $('edit').close(); $('sheet').close(); S.run++; stopPlay(); ride('');
  const [s] = keep.id ? findStop(keep.id) : [];
  map.stop(); map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  map.jumpTo({ center: keep.p || s?.p || HOME, zoom: 14.6, pitch: 0, bearing: 0 });
  document.body.classList.add('aiming'); $('aim').hidden = false; us.want = 0;
  const end = p => { document.body.classList.remove('aiming'); $('aim').hidden = true; map.easeTo({ pitch: 55, padding: pad(), duration: 500 }); openEdit(keep.id, { ...keep, p: p || keep.p, q: p ? '' : keep.q }); };
  $('aimOk').onclick = () => end(map.getCenter().toArray().map(x => +x.toFixed(5))); $('aimNo').onclick = () => end(null);
};

/* ---------- 8. 조작 ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.day) setDay(+d.day);
  else if (d.pin) flyTo(+d.pin);
  else if (d.ways) drawWays(+d.ways);
  else if (d.pick) pickWay(...d.pick.split(',').map(Number));
  else if (d.hop) { const [k, i] = d.hop.split(',').map(Number); $('sheet').close(); $('info').close(); if (k !== S.day) setDay(k); drawWays(i); }
  else if (d.foods) { $('info').close(); drawFood(''); }
  else if ('info' in d) { $('sheet').close(); drawInfo(); }
  else if (d.jump) $(d.jump).scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  else if (d.copy) navigator.clipboard.writeText(d.copy).then(() => { b.textContent = '복사했습니다'; setTimeout(() => { b.textContent = '주소 복사'; }, 1800); }, () => { b.textContent = '복사 실패'; });
  else if (d.food) drawFood(d.food);
  else if (d.fd) toggleShop(d.fd);
  else if (d.fk !== undefined) { F.kind = d.fk; F.open.clear(); drawFood(); }
  else if (d.put) { const f = FOOD_BY[d.put]; $('food').close(); openEdit(null, { day: DAYS[S.day].id, n: f.n, m: f.m, p: f.p, q: f.ja, food: f.id, from: f.n }); }
  else if (d.done) toggleDone(d.done);
  else if (d.edit) openEdit(d.edit);
  else if (d.go) { const [k, i] = d.go.split(',').map(Number); $('sheet').close(); if (k !== S.day) setDay(k, false, true); flyTo(i); }
  else if ('close' in d) b.closest('dialog').close();
});
$('cards').addEventListener('click', e => { const a = e.target.closest('a[href*="/maps/dir/"]'); if (a && G.pos) a.href = a.href.replace(/&origin=[^&]*/, ''); });
$('cards').addEventListener('click', e => { const c = e.target.closest('article.card'); if (c && !e.target.closest('a,button')) flyTo(+c.dataset.i); });
let sT;
$('cards').addEventListener('scroll', () => {
  if ($('cards').clientWidth > 700) return; // 카드가 여러 장 보이는 넓은 화면에서는 눌러서 고른다
  clearTimeout(sT);
  sT = setTimeout(() => {
    if (performance.now() < auto || S.playing) return;
    const mid = $('cards').scrollLeft + $('cards').clientWidth / 2;
    const i = [...$('cards').children].reduce((b, c, k, a) => Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid) < Math.abs(a[b].offsetLeft + a[b].offsetWidth / 2 - mid) ? k : b, 0);
    if (i < S.stops.length && (i !== S.i || S.overview && i)) flyTo(i, false);
  }, 160);
}, { passive: true });
$('play').onclick = play;
$('prev').onclick = () => { if (S.i > 0) flyTo(S.i - 1); else if (!S.overview) overview(); else if (S.day) setDay(S.day - 1); };
$('next').onclick = async () => {
  if (S.overview) return flyTo(0);
  if (S.i >= S.stops.length - 1) return S.day < DAYS.length - 1 ? setDay(S.day + 1) : overview();
  if (G.on) return flyTo(S.i + 1);
  S.run++; stopPlay(); map.stop(); await travel(S.i + 1);
};
$('speed').onclick = () => { S.rate = { 1: 2, 2: 0.5, 0.5: 1 }[S.rate]; $('speed').textContent = S.rate === 0.5 ? '0.5배' : S.rate + '배'; };
$('open').onclick = () => { drawList(); $('sheet').showModal(); };
$('add').onclick = () => { $('sheet').close(); openEdit(null); };
$('addFood').onclick = () => drawFood('');
$('foodOwn').onclick = () => { $('food').close(); openEdit(null, { day: DAYS[S.day].id }); };
$('waysBtn').onclick = () => drawWays(S.overview ? null : Math.min(S.i + 1, S.stops.length - 1));
for (const ev of ['dragstart', 'zoomstart', 'rotatestart']) map.on(ev, e => { if (e.originalEvent) { wake(); if (G.on) { G.follow = false; $('me').setAttribute('aria-pressed', 'mixed'); return; } if (S.playing || carMode) { S.run++; stopPlay(); ride(''); us.want = 1; } } });
addEventListener('pointerdown', () => wake(), { passive: true });
addEventListener('resize', () => { map.setPadding(pad()); });

/* ---------- 9. 내 위치(GPS): 실제로 움직일 때 캐릭터가 따라 움직인다 ---------- */
const G = { on: false, follow: false, pos: null, shown: null, acc: 0, v: 0, t: 0, next: 0, id: null, lock: null, trail: [], dir: 0 };
const dist = m => m < 1000 ? Math.round(m / 10) * 10 + 'm' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + 'km';
const reach = s => (s.z >= 15 ? 90 : s.z >= 14 ? 160 : s.z >= 13 ? 320 : 1500) + Math.min(G.acc, 120);
function gpsMood() { const h = new Date().getHours() + new Date().getMinutes() / 60; return h < 6.5 || h >= 16.8 ? 'night' : h >= 15.3 ? 'dusk' : 'day'; }
function gpsText() {
  const s = S.stops[G.next];
  $('gpsMsg').textContent = !G.pos ? '위치를 찾는 중' : s ? far(G.pos, s.p) < reach(s) ? `${s.n} 근처${s.t ? ` · ${s.t} 예정` : ''}` : `${s.n}까지 직선 ${dist(far(G.pos, s.p))}` : '오늘 일정을 모두 지났습니다';
  $('gpsAcc').textContent = G.pos ? `오차 약 ${dist(Math.max(10, G.acc))}${G.v > 1.5 ? ` · 시속 ${Math.round(G.v * 3.6)}km` : ''}` : '';
}
// 빠르게 움직이면 지금 구간의 이동수단으로 갈아탄다. 가장 가까운 경로의 수단을 고른다
function gpsRide() {
  if (G.v < 5) return '';
  let best = '', gap = 1e9;
  for (const g of S.legs[G.next] || []) for (const c of g.c) { const d = far(c, G.pos); if (d < gap && g.mode !== 'walk') { gap = d; best = g.mode; } }
  return best || 'bus';
}
function gpsFix(e) {
  const p = [e.coords.longitude, e.coords.latitude], now = e.timestamp, acc = e.coords.accuracy || 0;
  if (acc > 3000) return;
  const step = G.pos ? far(G.pos, p) : 0, gap = (now - G.t) / 1000;
  if (G.pos && step < Math.min(acc, 25) * 0.35) { G.acc = acc; G.v *= 0.5; } // 제자리 흔들림은 무시
  else {
    const v = e.coords.speed ?? (G.pos && gap > 0.5 ? step / gap : 0);
    G.v = G.pos ? G.v * 0.4 + v * 0.6 : v || 0;
    if (G.pos) G.dir = Math.atan2((p[0] - G.pos[0]) * 81300, -(p[1] - G.pos[1]) * 111000);
    G.from = G.shown || p; G.pos = p; G.acc = acc; G.t0 = performance.now(); G.t = now;
    const last = G.trail.at(-1);
    if (!last || far(last, p) > 12) { G.trail.push(p.map(x => +x.toFixed(5))); if (G.trail.length > 4000) G.trail.shift(); drawTrail(); }
  }
  // 도착: 다음 장소부터 본다. 방금 있던 곳 근처의 뒤 일정은 그 시간이 다가와야, 건너뛰는 일정은 한 시간 전부터 인정한다
  if (G.last && far(p, G.last) > 500) G.last = null;
  const before = (t, m) => { const d = new Date(), [h, k] = t.split(':'); return d.getHours() * 60 + d.getMinutes() >= h * 60 + +k - m; };
  for (let i = G.next; i < S.stops.length; i++) {
    const s = S.stops[i];
    if (far(p, s.p) > reach(s)) continue;
    if (G.last && far(s.p, G.last) < 400 && far(s.p, G.last) < reach(s) + 60 && !(s.t && before(s.t, 15))) continue;
    if (i > G.next && s.t && !before(s.t, 60)) continue;
    G.next = i + 1; G.last = s.p; S.i = i; S.overview = false; drawWay(); centerCard(i);
    toast(/(출발|도착)$/.test(s.n) ? s.n : `도착! ${s.n}`); break;
  }
  const mode = gpsRide(); ride(mode); us.want = mode ? 0 : 1; us.moving = G.v > 0.5;
  setMood(gpsMood()); gpsText(); wake(20000);
  if (G.follow) map.easeTo({ center: p, zoom: G.v > 20 ? 12.2 : G.v > 5 ? 13.8 : 15.8, pitch: 56, padding: spot(), duration: calm ? 0 : 1100 });
}
function gpsFrame() { // 위치가 띄엄띄엄 들어와도 부드럽게 이어서 움직인다
  if (!G.on || !G.pos) return;
  if (performance.now() - G.t0 > 9000 && G.v) { G.v = 0; us.moving = false; ride(''); us.want = 1; gpsText(); } // 한동안 새 위치가 없으면 멈춘 것으로 본다
  const t = clamp((performance.now() - G.t0) / 1100, 0, 1);
  G.shown = [lerp(G.from[0], G.pos[0], t), lerp(G.from[1], G.pos[1], t)];
  us.at = G.shown; us.off = [0, 0]; us.heading = us.moving ? G.dir : null;
  cars.forEach((c, q) => { const m = perPx(G.pos[1], map.getZoom()) * VEHICLES[carMode].size * VEHICLES[carMode].gap * q; c.at = [G.shown[0] - Math.sin(G.dir) * m / 81300, G.shown[1] + Math.cos(G.dir) * m / 111000]; c.heading = G.dir; c.want = 1; });
}
function drawTrail() {
  map.getSource('trail')?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: G.trail.length > 1 ? G.trail : [] } });
  try { localStorage.setItem('sapporo-trail', JSON.stringify({ d: iso, c: G.trail })); } catch { /* 저장소 없음 */ }
}
const holdScreen = async () => { try { if (G.on && !document.hidden) G.lock = await navigator.wakeLock?.request('screen'); } catch { /* 지원 안 함 */ } };
function gpsOff(msg) {
  if (G.id != null) navigator.geolocation.clearWatch(G.id);
  G.lock?.release?.().catch(() => {}); Object.assign(G, { on: false, follow: false, id: null, lock: null, shown: null, pos: null, v: 0 });
  $('gps').hidden = true; $('me').setAttribute('aria-pressed', false);
  us.off = [-0.95, -0.55]; us.heading = null; us.moving = false; us.at = S.stops[S.i].p; us.want = S.overview ? 0 : 1; ride('');
  if (msg) toast(msg);
}
function gpsOn() {
  if (!navigator.geolocation) return toast('이 브라우저는 위치 기능을 지원하지 않습니다');
  const was = [S.i, S.overview];
  S.run++; stopPlay(); ride(''); map.stop();
  const k = DAYS.findIndex(d => d.date === iso);
  if (k >= 0 && k !== S.day) setDay(k, true, true);
  const now = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
  let from = S.stops.findIndex(s => !s.done);
  if (k >= 0) S.stops.forEach((s, i) => { if (s.t && s.t < now && i + 1 > from) from = i + 1; });
  Object.assign(G, { on: true, follow: true, next: Math.max(0, from), last: null, pos: null, shown: null, v: 0 });
  try { const o = JSON.parse(localStorage.getItem('sapporo-trail') || '{}'); G.trail = o.d === iso ? o.c : []; } catch { G.trail = []; }
  S.i = Math.min(G.next, S.stops.length - 1); S.overview = false; drawTrail(); drawWay(); centerCard(S.i, false); us.want = 0; $('gps').hidden = false; $('me').setAttribute('aria-pressed', true); gpsText(); holdScreen();
  G.id = navigator.geolocation.watchPosition(gpsFix, e => {
    if (e.code === 1) gpsOff(window !== top || /claude/.test(location.hostname) ? '클로드 페이지에서는 위치 기능이 막혀 있습니다. 별도 웹주소로 열면 쓸 수 있습니다' : '위치 권한이 꺼져 있습니다. 브라우저 설정에서 허용해 주세요'), was[1] ? overview() : flyTo(was[0]); // 켜기 전 화면으로 돌아간다
    else $('gpsMsg').textContent = '위치 신호가 약합니다. 계속 찾는 중';
  }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 25000 });
}
$('me').onclick = () => { if (!G.on) gpsOn(); else if (!G.follow) { G.follow = true; $('me').setAttribute('aria-pressed', true); if (G.pos) map.easeTo({ center: G.pos, zoom: 15.8, padding: spot(), duration: 700 }); } else gpsOff('내 위치를 껐습니다'); };
$('gpsX').onclick = () => gpsOff();
document.addEventListener('visibilitychange', holdScreen);

/* ---------- 10. 눈과 그리기 주기 ---------- */
const sc = $('snow'), sx = sc.getContext('2d');
const flakes = Array.from({ length: 64 }, () => ({ x: Math.random(), y: Math.random(), r: 1.4 + Math.random() * 3.2, v: 0.03 + Math.random() * 0.06, w: Math.random() * 6 }));
let lastDraw = 0;
function beat(now) {
  requestAnimationFrame(beat);
  if (document.hidden) return;
  const busy = now < awake || S.playing;
  if (now - lastDraw < (busy ? 30 : 95)) return; // 가만히 두면 천천히 그려서 배터리를 아낀다
  const dt = Math.min(0.12, (now - lastDraw) / 1000); lastDraw = now;
  gpsFrame(); levelOut(dt);
  if (map.getLayer('toys')) map.triggerRepaint();
  if (calm) return;
  const W = innerWidth, Hh = innerHeight;
  if (sc.width !== W || sc.height !== Hh) { sc.width = W; sc.height = Hh; }
  sx.clearRect(0, 0, W, Hh);
  for (const f of flakes) {
    f.y += f.v * dt * 1.6; f.x += Math.sin(now / 1400 + f.w) * 0.0006;
    if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
    sx.beginPath(); sx.arc(f.x * W, f.y * Hh, f.r, 0, 7); sx.fillStyle = 'rgba(255,255,255,.92)'; sx.fill();
    if (mood === 'day') { sx.strokeStyle = 'rgba(110,140,205,.4)'; sx.lineWidth = 1; sx.stroke(); }
  }
}
map.on('render', () => layoutPins());

/* ---------- 11. 시작 ---------- */
const left = Math.round((new Date(2027, 0, 6) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5);
$('dday').textContent = left > 0 ? `D-${left}` : left > -4 ? `${1 - left}일차` : '다녀왔어요';
const first = Math.max(0, DAYS.findIndex(d => d.date === iso));

// MapLibre 5.6.0 결함 보정: 최대 배율 타일은 하위 타일이 1개뿐인데 라이브러리가 4개를 읽다가 멈춘다
function fixTiles() {
  const t = Object.values(map.style.sourceCaches).flatMap(c => Object.values(c._tiles))[0]?.tileID, P = t && Object.getPrototypeOf(t);
  if (!P?.children) return console.warn('tile fix skipped');
  const old = P.children;
  P.children = function (z) { const c = old.call(this, z); return c.length === 1 ? [c[0], c[0], c[0], c[0]] : c; };
}
async function start(state) {
  if (!DAYS[state?.day]) state = null; // 처음 열면 빈 값이 넘어온다
  try {
    const ready = new Promise(r => map.once('load', r));
    [R] = await Promise.all([load.routes, load.base, load.dem, ready]);
    fixTiles(); map.addLayer(layer3d);
    setDay(state?.day ?? first, true);
    if (state && !state.overview) flyTo(clamp(state.i | 0, 0, S.stops.length - 1));
    if (state?.draft) openEdit(state.draft.id, state.draft);
    requestAnimationFrame(beat); wake(20000);
    $('load').classList.add('off'); setTimeout(() => { $('load').hidden = true; }, 700);
    connect();
  } catch (e) {
    console.error(e);
    $('loadMsg').textContent = '지도를 불러오지 못했습니다. 연결을 확인하고 새로고침해 주세요.';
  }
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ day: S.day, i: S.i, overview: S.overview, draft: $('edit').open ? draft() : null }));
hot?.ready ? hot.ready(start) : start(hot?.data?.day != null ? hot.data : null);
if (new URLSearchParams(location.search).has('test')) window.__t = { G, us, cars: () => cars, S, MODES, map, flyTo, travel, play, setDay, overview, store, world };

if (box && location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => {});
