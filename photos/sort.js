/* 사진 분류 — 폴더 하나를 읽어 종류·날짜별 폴더로 옮긴다. 지우는 기능은 없다.
   node sort.js <사진 폴더>            미리보기를 만들고, 물어본 뒤 옮긴다
   node sort.js <사진 폴더> --preview  미리보기만
   node sort.js <사진 폴더> --go       묻지 않고 옮긴다
   node sort.js --undo <정리 폴더>     마지막으로 옮긴 것을 제자리로 되돌린다
   덧붙이기: --to <정리 폴더>, --list <MYBOX목록.csv>, --phone <아이폰_사진목록.csv>, --now(방금 받은 폴더여도 진행),
   --whole 웨딩=폴더1,폴더2  적은 폴더는 나누지 않고 통째로 「0_웨딩」에 둔다 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), C = require('./core.js');
const LOG = '기록', DUP = '6_똑같은파일', TWIN = '7_같은사진_다른파일', TOPS = ['1_카메라', '2_폰사진', '3_영상', '4_화면캡처', '5_받은사진', DUP, TWIN];
const PHONE = /apple|iphone|ipad|samsung|^lge?\b|lg electronics|google|huawei|xiaomi|oppo|vivo|oneplus|motorola|htc|pantech|\bsky\b|nokia|sony ?ericsson|sony mobile|xperia/i;
const SCREEN = new Set('640x1136 750x1334 828x1792 1125x2436 1170x2532 1179x2556 1206x2622 1242x2208 1242x2688 1260x2736 1284x2778 1290x2796 1320x2868'.split(' '));
const p2 = n => String(n).padStart(2, '0'), stamp = d => `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
const dims = f => f.w && f.h ? Math.min(f.w, f.h) + 'x' + Math.max(f.w, f.h) : '';

/* ── 읽기 ── */
const ASIDE = /^(_|추가_)/;      // _ 는 받는 중, 추가_ 는 폰에서 가려졌거나 지웠을 수 있어 사용자가 보고 정할 것
function walk(dir, skip, out = [], rest = { n: 0, zip: 0 }) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (path.resolve(p) !== skip && !ASIDE.test(e.name.normalize('NFC'))) walk(p, skip, out, rest); }      // 받는 중이거나 따로 둔 폴더는 건너뛴다
    else if (e.isFile()) { if (C.kindOf(C.nameParts(e.name).ext) && !e.name.startsWith('._')) out.push(p); else { rest.n++; if (/\.(zip|alz|egg|7z)$/i.test(e.name)) rest.zip++; } }
  }
  return { files: out, rest };
}
async function readOne(p, base) {                   // 브라우저의 File처럼 보이게 해서 core.js 로 읽는다
  const st = fs.statSync(p), fd = fs.openSync(p, 'r');
  try {
    const file = { name: path.basename(p), size: st.size, lastModified: st.mtimeMs, slice: (a, b) => ({ arrayBuffer: async () => { const n = Math.max(0, Math.min(b, st.size) - a), buf = Buffer.alloc(n), got = n ? fs.readSync(fd, buf, 0, n, a) : 0; return buf.buffer.slice(buf.byteOffset, buf.byteOffset + got); } }) };
    const f = await C.readFile(file, path.relative(base, p).split(path.sep).join('/'));
    f.path = p; f.born = st.birthtimeMs; f.mtime = st.mtimeMs; return f;
  } finally { fs.closeSync(fd); }
}
async function readAll(paths, base, label) {
  const out = []; let last = 0;
  for (const p of paths) {
    try { out.push(await readOne(p, base)); } catch (e) { out.push(null); console.log(`  읽지 못함: ${p} (${e.code || e.message})`); }
    if (Date.now() - last > 500) { last = Date.now(); if (process.stdout.isTTY) process.stdout.write(`\r  ${label} ${out.length} / ${paths.length}   `); }
  }
  if (process.stdout.isTTY) process.stdout.write('\r' + ' '.repeat(50) + '\r');
  return out.filter(Boolean);
}
function readList(file) { return file && fs.existsSync(file) ? C.rowsToFiles(C.parseCsv(C.decodeText(fs.readFileSync(file)))).files : []; }
const findList = re => findListIn(path.join(os.homedir(), 'Downloads'), re);
function findListIn(d, re) {
  try { return fs.readdirSync(d).filter(n => re.test(n.normalize('NFC'))).map(n => path.join(d, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || null; } catch { return null; }
}

/* ── 날짜와 종류 정하기 ── */
function nameDate(name) {                           // KakaoTalk_20240301_123456.jpg, Screenshot_2024-03-01-12-34-56.png
  const m = /(?:^|\D)(20[0-3]\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:[-_. T]*([01]\d|2[0-3])[-_.]?([0-5]\d)(?:[-_.]?([0-5]\d))?)?(?!\d{5})/.exec(name);
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) / 1000 : (e => e ? Math.floor(e[1] / 1000) + 32400 : null)(/^beauty_(1[4-9]\d{11})(?!\d)/i.exec(name));      // beauty_1593252166074.jpeg: 1970년부터 센 1000분의 1초
}
/* MYBOX 자동 올리기가 붙인 이름: P20241112_143320758_….JPG (찍은 시각이 1000분의 1초까지 들어 있다) */
const BOXY = /^[pv]\d{8}_\d{9}_[0-9a-f-]{8,}/i;
function setDate(f, list, phone) {
  if (f.src !== 'file') { f.when = f.wall; f.from = '촬영 정보'; return; }
  const ph = phone.get(f.name.toLowerCase() + '|' + f.size); if (ph != null) { f.when = ph; f.from = '아이폰 목록'; return; }
  const c = list.get(f.kind + f.size) || [], hit = c.filter(m => dims(m) && dims(m) === dims(f)), n = nameDate(f.name);
  if (hit.length && hit.every(m => C.month(m.wall) === C.month(hit[0].wall)) && hit[0].wall != null) { f.when = hit[0].wall; f.from = 'MYBOX 목록'; }
  else if (n) { f.when = n; f.from = BOXY.test(f.name) ? 'MYBOX 이름' : '파일 이름'; }
  else if (f.born - f.mtime > 864e5) { f.when = f.wall; f.from = '파일 날짜'; }      // 내려받은 날보다 하루 넘게 앞선 날짜만 믿는다
  else { f.when = null; f.from = ''; }
}
function classify(u) {
  const f = u.main; if (f.kind === 'v') return '3_영상';
  if (/screenshot/i.test(f.note) || /screenshot|screen ?shot|스크린샷|화면 ?캡[처쳐]/i.test(f.name)) return '4_화면캡처';
  const mk = f.make + ' ' + f.model;
  if (mk.trim()) return PHONE.test(f.make) || PHONE.test(mk) ? '2_폰사진' : '1_카메라';
  if (/adobe|lightroom|photoshop|capture one|dxo/i.test(f.soft) && f.w * f.h >= 8e6) return '1_카메라';
  if (SCREEN.has(dims(f))) return '4_화면캡처';
  return '5_받은사진';
}
function folderOf(cat, when) {
  if (when == null) return path.join(cat, '날짜모름');
  const t = C.fmtTime(when), y = t.slice(0, 4);
  return cat === '1_카메라' ? path.join(cat, t.slice(0, 10)) : cat === '2_폰사진' ? path.join(cat, y, t.slice(0, 7)) : path.join(cat, y);
}

/* ── 똑같은 파일: 크기가 같은 것끼리만 내용 전체를 비교 ── */
function hash(p) {
  const h = crypto.createHash('sha256'), fd = fs.openSync(p, 'r'), b = Buffer.allocUnsafe(1 << 20);
  try { for (let n; (n = fs.readSync(fd, b, 0, b.length, null)) > 0;) h.update(b.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
function markSame(units, kept) {
  const files = u => [u.main, ...u.extra, ...(u.live || [])], all = [...kept, ...units], count = new Map();
  for (const u of all) for (const f of files(u)) count.set(f.size, (count.get(f.size) || 0) + 1);
  const id = f => f.size && count.get(f.size) > 1 ? (f.hash ??= (() => { try { return hash(f.path); } catch { return ''; } })()) || null : null;
  /* 남길 것을 먼저: 이미 정리한 것 → (1) 같은 꼬리표가 없는 이름 → 이름 순 */
  const tail = u => /\(\d+\)|copy|복사본/i.test(u.main.name) ? 1 : BOXY.test(u.main.name) ? 0.5 : 0, seen = new Map(), owner = new Map();
  const add = u => { for (const f of files(u)) { const h = id(f); if (h && !seen.has(h)) { seen.set(h, f); owner.set(h, u); } } };
  kept.forEach(add);
  for (const u of units.slice().sort((a, b) => tail(a) - tail(b) || files(b).length - files(a).length || (a.main.path < b.main.path ? -1 : 1))) {
    const hs = files(u).map(id);
    if (hs.every(h => h && seen.has(h))) { u.same = seen.get(hs[0]); owner.get(hs[0]).paired = true; } else add(u);       // 라이브 포토는 사진과 영상이 모두 같아야 한다
  }
}

/* 같은 사진인데 파일이 다른 것: 찍은 초와 사진 이름(번호)이 모두 같을 때, 또는 MYBOX가 이름을 바꾼 것. 딸린 파일이 많은 쪽 → 가로세로가 큰 쪽 → 용량이 큰 쪽을 남긴다.
   초는 같은데 이름이 다르면 연속 사진일 수 있어 건드리지 않고 수만 센다 */
const SURE = new Set(['촬영 정보', 'MYBOX 목록', 'MYBOX 이름', '아이폰 목록']);
function markTwin(units, kept) {
  const g = new Map(), files = u => [u.main, ...u.extra, ...(u.live || [])], sum = u => files(u).reduce((a, f) => a + f.size, 0), px = u => (u.main.w || 0) * (u.main.h || 0);
  for (const u of [...kept, ...units]) if (!u.same && u.main.when != null && SURE.has(u.main.from)) { const k = u.main.kind + u.main.when; (g.get(k) || g.set(k, []).get(k)).push(u); }
  let unsure = 0; const isNew = new Set(units), same0 = (by, u) => (by.get(u.main.stem || u.main.name.toLowerCase()) || []).some(x => x.twin === u);
  for (const l of g.values()) {
    if (l.length < 2) continue;
    const by = new Map(); for (const u of l) { const k = u.main.stem || u.main.name.toLowerCase(); (by.get(k) || by.set(k, []).get(k)).push(u); }
    for (const same of by.values()) if (same.length > 1 && same.some(u => isNew.has(u))) {
      same.sort((a, b) => files(b).length - files(a).length || px(b) - px(a) || sum(b) - sum(a) || isNew.has(a) - isNew.has(b));
      for (const u of same.slice(1)) u.twin = same[0];
    }
    /* MYBOX가 이름을 바꾼 것: 같은 초의 폰 이름 쪽과 장수가 같고 가로세로 비율이 맞을 때만. 여러 장이면 짝을 헷갈릴 수 있으니 한쪽을 통째로 남긴다 */
    const left = l.filter(u => !u.twin && !u.paired && !same0(by, u)), a = left.filter(u => !BOXY.test(u.main.name)), b = left.filter(u => BOXY.test(u.main.name));
    if (!a.length || !b.length || !left.some(u => isNew.has(u))) { const n = left.filter(u => isNew.has(u)).length; unsure += Math.min(n, left.length - n); continue; }
    const shape = u => { const d = [u.main.w, u.main.h].filter(Boolean).sort((x, y) => x - y); return d.length === 2 ? d[0] / d[1] : null; }, near = (x, y) => x == null || y == null || Math.abs(x - y) < 0.02;
    const sa = a.map(shape).sort(), sb = b.map(shape).sort();
    if (a.length !== b.length || !sa.every((x, i) => near(x, sb[i]))) { unsure += Math.min(a.length, b.length); continue; }
    const tot = (x, f) => x.reduce((n, u) => n + f(u), 0), aWin = (tot(a, u => files(u).length) - tot(b, u => files(u).length) || tot(a, px) - tot(b, px) || tot(a, sum) - tot(b, sum)) >= 0, [win, lose] = aWin ? [a, b] : [b, a];
    const ord = (x, y) => x.main.name < y.main.name ? -1 : 1; win.sort(ord); lose.sort(ord).forEach((u, i) => { u.twin = win[i]; });
  }
  return unsure;
}

/* ── 계획 ── */
async function plan(src, to, listFile, phoneFile, whole = '') {
  const [wname, wdirs = ''] = whole.normalize('NFC').split('='), wset = new Set(wdirs.split(',').map(x => x.trim()).filter(Boolean)), WHOLE = '0_' + wname.trim();
  if (whole && (!wset.size || !wname.trim() || /[\\/:*?"<>|]/.test(wname))) throw new Error('--whole 은 「웨딩=폴더1,폴더2」처럼 적어 주세요');
  const srcs = [].concat(src), got = srcs.map(d => walk(d, path.resolve(to))), paths = got.flatMap(g => g.files), rest = { n: got.reduce((a, g) => a + g.rest.n, 0), zip: got.reduce((a, g) => a + g.rest.zip, 0) }, old = []; src = srcs.join(' + ');
  if (fs.existsSync(to)) for (const t of fs.readdirSync(to)) if (TOPS.includes(t.normalize('NFC')) || /^0_/.test(t)) walk(path.join(to, t), '', old);
  const rows = readList(listFile), bySize = new Map(); for (const m of rows) { const k = m.kind + m.size; (bySize.get(k) || bySize.set(k, []).get(k)).push(m); }
  const files = []; for (let i = 0; i < srcs.length; i++) files.push(...await readAll(got[i].files, srcs[i], '사진 읽는 중')); const done = await readAll(old, to, '정리된 사진 읽는 중');
  const byName = new Map(readList(phoneFile).filter(m => m.wall != null).map(m => [m.name.toLowerCase() + '|' + m.size, m.wall]));
  for (const f of [...files, ...done]) setDate(f, bySize, byName);
  const tOf = f => f.src === 'file' ? null : f.kst, every = C.makeUnits(files, tOf), stay = C.makeUnits(done, tOf), top = u => u.main.folder.split('/')[0], kept = stay.filter(u => top(u) !== DUP && top(u) !== TWIN), isW = u => wset.has(top(u).normalize('NFC')), W = every.filter(isW), units = every.filter(u => !isW(u));   // 파일 날짜는 짝을 가르는 데 쓰지 않는다
  for (const d of wset) if (!W.some(u => top(u).normalize('NFC') === d)) throw new Error('통째로 둘 폴더에 사진이 없어요: ' + d);
  markSame(units, [...kept, ...W]); const unsure = markTwin(units, kept.filter(u => !/^0_/.test(top(u)))), swapped = kept.filter(u => u.twin);
  const taken = new Set(), left = new Set(), exists = p => taken.has(p.toLowerCase()) || !left.has(p.toLowerCase()) && fs.existsSync(p), moves = [];
  for (const u of swapped) for (const f of [u.main, ...u.extra, ...(u.live || [])]) left.add(f.path.toLowerCase());     // 더 나은 것이 들어오면 먼저 있던 것을 비켜 준다
  for (const u of [...swapped, ...W, ...units]) {
    const inW = isW(u) && !u.twin; u.cat = inW ? WHOLE : classify(u); const all = [u.main, ...u.extra, ...(u.live || [])];
    const dir = path.join(to, inW ? path.join(WHOLE, u.main.folder) : u.same ? path.join(DUP, u.main.folder) : u.twin ? path.join(TWIN, C.fmtTime(u.main.when).slice(0, 4)) : folderOf(u.cat, u.main.when)); if (u.same) u.cat = DUP; else if (u.twin) u.cat = TWIN;
    for (let n = 1; ; n++) {                        // 이름이 겹치면 한 묶음에 같은 번호를 붙인다. 덮어쓰지 않는다
      const names = all.map(f => { const e = path.extname(f.name); return path.join(dir, n === 1 ? f.name : `${f.name.slice(0, f.name.length - e.length)} (${n})${e}`); });
      if (names.some(exists)) continue;
      names.forEach((p, i) => { taken.add(p.toLowerCase()); moves.push({ from: all[i].path, to: p, size: all[i].size, shot: tOf(u.main) == null ? '' : C.fmtTime(tOf(u.main)) }); }); break;
    }
  }
  return { src, to, whole: W.length ? WHOLE : '', units: [...W, ...units], kept: stay, swapped, unsure, moves, rest, rows, listFile, unread: paths.length - files.length };
}
/* MYBOX 목록과 견줘 아직 안 받은 것 세기 */
function received(pl) {
  if (!pl.rows.length) return null;
  const time = new Map(), size = new Map(), put = (m, k, u) => (m.get(k) || m.set(k, []).get(k)).push(u);
  for (const u of [...pl.kept, ...pl.units]) {
    const f = u.main, zs = new Set([f.size, ...(u.live || []).map(v => f.size + v.size)]);
    for (const z of zs) { put(size, f.kind + z + dims(f), u); for (const t of new Set([f.wall, f.kst, f.alt].filter(x => x != null))) put(time, f.kind + z + '|' + t, u); }
  }
  for (const u of [...pl.kept, ...pl.units]) if (u.live) for (const t of new Set([u.main.wall, u.main.kst, u.main.when].filter(x => x != null))) put(time, 'L|' + t, u);
  const used = new Set(), years = new Map(), miss = [], take = l => { const u = (l || []).find(u => !used.has(u)); if (u) used.add(u); return !!u; };
  const left = pl.rows.filter(m => !take(time.get(m.kind + m.size + '|' + m.wall)) && !(m.live && take(time.get('L|' + m.wall)))).filter(m => !take(size.get(m.kind + m.size + dims(m)))); const gone = new Set(left);
  for (const m of pl.rows) { const y = m.wall == null ? '모름' : C.fmtTime(m.wall).slice(0, 4), r = years.get(y) || years.set(y, { all: 0, miss: 0 }).get(y); r.all++; if (gone.has(m)) { r.miss++; miss.push(m); } }
  return { all: pl.rows.length, miss, years: [...years].sort((a, b) => a[0] < b[0] ? -1 : 1) };
}

/* ── 알림 ── */
const n0 = n => n.toLocaleString('ko-KR'), gb = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + 'GB' : b >= 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.ceil(b / 1024) + 'KB';
const sizeOf = u => [u.main, ...u.extra, ...(u.live || [])].reduce((a, f) => a + f.size, 0);
function sums(pl) { return [...(pl.whole ? [pl.whole] : []), ...TOPS].map(t => { const us = [...pl.swapped, ...pl.units].filter(u => u.cat === t); return { t, n: us.length, z: us.reduce((a, u) => a + sizeOf(u), 0), us }; }); }
function report(pl, rc, id) {
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), url = p => 'file:///' + p.split(path.sep).map(encodeURIComponent).join('/').replace(/^\/+/, '').replace(/^([A-Za-z])%3A/, '$1:');
  const S = sums(pl), dev = new Map(); for (const u of pl.units) if (u.main.kind === 'p') { const k = u.main.model || u.main.make || '기기 정보 없음'; dev.set(k, (dev.get(k) || 0) + 1); }
  const pick = us => { const v = us.filter(u => /^(jpe?g|png|gif|webp|bmp)$/.test(u.main.ext)), k = Math.max(1, Math.floor(v.length / 8)); return v.filter((_, i) => i % k === 0).slice(0, 8); };
  const none = pl.units.filter(u => u.main.when == null).length;
  const html = `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>사진 분류 미리보기</title><style>body{margin:0 auto;max-width:1100px;padding:24px 16px 60px;font:16px/1.55 "Noto Sans KR","Malgun Gothic",sans-serif;color:#111;background:#fff;word-break:keep-all}h1{font-size:34px;line-height:1.2;margin:0 0 6px}h2{margin:34px 0 8px;font-size:22px;border-top:4px solid #111;padding-top:14px}table{border-collapse:collapse;width:100%}th{text-align:left;color:#555;font-size:14px;border-bottom:2px solid #111;padding:6px 8px 6px 0}td{border-bottom:1px solid #ddd;padding:8px 8px 8px 0;vertical-align:top}.r{text-align:right}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}.g img{width:100%;height:110px;object-fit:cover;background:#eee}.s{color:#555;font-size:14px}b.x{color:#c40024}</style>
<h1>${n0(pl.units.length)}장을 이렇게 나눕니다</h1><p>${esc(pl.src)} → ${esc(pl.to)}<br>옮기기만 하고 지우지 않습니다. 라이브 포토는 사진과 짧은 영상을 한 장으로 세고 함께 옮깁니다.</p>
<table><tr><th>폴더</th><th class="r">개수</th><th class="r">용량</th></tr>${S.map(s => `<tr><td>${s.t}</td><td class="r">${n0(s.n)}</td><td class="r">${gb(s.z)}</td></tr>`).join('')}</table>
<p class="s">${pl.units.some(u => u.twin) || pl.swapped.length ? `「${TWIN}」은 같은 때 찍은 같은 사진 가운데 작은 쪽입니다. ` : ''}${pl.swapped.length ? `이미 정리한 것 가운데 ${n0(pl.swapped.length)}장은 더 큰 파일이 들어와 그 폴더로 비켜 줍니다. ` : ''}${pl.unsure ? `<b class="x">같은 초에 찍었지만 같은 사진인지 확실하지 않아 그대로 둔 것이 ${n0(pl.unsure)}장 있습니다.</b> ` : ''}${none ? `찍은 날을 알 수 없는 것 ${n0(none)}장은 「날짜모름」 폴더로 갑니다. ` : ''}${pl.rest.n ? `사진·영상이 아닌 파일 ${n0(pl.rest.n)}개는 그대로 둡니다. ` : ''}${pl.rest.zip ? `<b class="x">압축 파일 ${pl.rest.zip}개는 먼저 풀어 주세요.</b>` : ''}</p>
${rc ? `<h2>MYBOX에서 다 받았는지</h2><p>목록 ${n0(rc.all)}건 가운데 ${n0(rc.all - rc.miss.length)}건을 받았고, 못 찾은 것은 <b class="x">${n0(rc.miss.length)}건</b>입니다.</p><table><tr><th>찍은 해</th><th class="r">목록</th><th class="r">받은 것</th><th class="r">못 찾은 것</th></tr>${rc.years.map(([y, r]) => `<tr><td>${y}</td><td class="r">${n0(r.all)}</td><td class="r">${n0(r.all - r.miss)}</td><td class="r">${n0(r.miss)}</td></tr>`).join('')}</table>` : ''}
<h2>찍은 기기</h2><table>${[...dev].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, n]) => `<tr><td>${esc(k)}</td><td class="r">${n0(n)}</td></tr>`).join('')}</table>
${S.filter(s => s.n).map(s => `<h2>${s.t} <span class="s">${n0(s.n)}장 가운데 몇 장</span></h2><div class="g">${pick(s.us).map(u => `<div><img loading="lazy" src="${url(u.main.path)}" alt=""><div class="s">${esc(u.main.name)}</div></div>`).join('') || '<p class="s">미리 보여 줄 수 있는 형식(JPG·PNG)이 없습니다.</p>'}</div>`).join('')}</html>`;
  const dir = path.join(pl.to, LOG), where = new Map(pl.moves.map(m => [m.from, m.to])); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `미리보기_${id}.html`); fs.writeFileSync(f, html);
  fs.writeFileSync(path.join(dir, `계획_${id}.csv`), C.toCsv([['지금 자리', '옮길 자리', '날짜를 정한 근거', '기기', '남긴 쪽']].concat([...pl.swapped, ...pl.units].flatMap(u => [u.main, ...u.extra, ...(u.live || [])].map(x => [x.path, where.get(x.path), u.main.from, u.main.model || u.main.make, u.same ? where.get(u.same.path) || u.same.path : u.twin ? where.get(u.twin.main.path) || u.twin.main.path : ''])))));
  if (rc && rc.miss.length) fs.writeFileSync(path.join(dir, `못찾은것_${id}.csv`), C.toCsv([['찍은 시각', '크기(바이트)', '종류', '가로', '세로']].concat(rc.miss.map(m => [C.fmtTime(m.wall), m.size, m.live ? '라이브 포토' : m.kind === 'v' ? '영상' : '사진', m.w, m.h]))));
  return f;
}

/* ── 옮기기와 되돌리기 ── */
function run(pl, id) {
  const dir = path.join(pl.to, LOG); fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, `이동기록_${id}.json`); fs.writeFileSync(log, JSON.stringify({ src: pl.src, to: pl.to, moves: pl.moves }));   // 옮기기 전에 먼저 적는다
  let ok = 0; const bad = [];
  for (const m of pl.moves) {
    try {
      if (fs.existsSync(m.to)) throw new Error('같은 이름이 이미 있음');
      fs.mkdirSync(path.dirname(m.to), { recursive: true }); fs.renameSync(m.from, m.to); ok++;
    } catch (e) { bad.push(`${m.from} (${e.code || e.message})`); }
  }
  return { ok, bad, log };
}
function undo(to) {
  const dir = path.join(to, LOG), logs = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => /^이동기록_.*\.json$/.test(n.normalize('NFC'))).sort() : [];
  if (!logs.length) return null;
  const log = path.join(dir, logs[logs.length - 1]), j = JSON.parse(fs.readFileSync(log, 'utf8')); let ok = 0, same = 0; const bad = [];
  for (const m of j.moves.slice().reverse()) {
    if (!fs.existsSync(m.to)) { if (fs.existsSync(m.from)) same++; else bad.push(`${m.to} (파일이 없음)`); continue; }
    if (fs.existsSync(m.from)) { bad.push(`${m.from} (그 자리에 다른 파일이 있음)`); continue; }
    try { fs.mkdirSync(path.dirname(m.from), { recursive: true }); fs.renameSync(m.to, m.from); ok++; } catch (e) { bad.push(`${m.to} (${e.code || e.message})`); }
  }
  if (!bad.length) fs.renameSync(log, log.replace(/\.json$/, '.되돌림'));
  return { ok, same, bad, log };
}
/* 지금 받는 중인 폴더인지: 3분 안에 새로 생긴 파일이 있으면 참 */
function fresh(dir) { return fs.readdirSync(dir, { withFileTypes: true }).some(e => { const p = path.join(dir, e.name); if (e.isDirectory()) return fresh(p); try { return e.isFile() && Date.now() - fs.statSync(p).birthtimeMs < 18e4; } catch { return true; } }); }
/* 통째로 고르면 안 되는 폴더 */
function refuse(src, to) {
  if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) return '그런 폴더가 없어요: ' + src;
  const h = os.homedir(), eq = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const wide = ['Downloads', 'Desktop', 'Documents', 'Pictures', 'AppData', '다운로드', '바탕 화면', '문서', '사진'];
  if (eq(src, path.parse(path.resolve(src)).root) || (path.resolve(h) + path.sep).toLowerCase().startsWith(path.resolve(src).toLowerCase() + path.sep) || eq(src, path.join(h, 'OneDrive')) || wide.some(d => eq(src, path.join(h, d)) || eq(src, path.join(h, 'OneDrive', d)))) return '이 폴더는 너무 넓어요. 그 안에 사진만 모은 폴더를 만들어 골라 주세요: ' + src;
  if (/^[A-Za-z]:\\(windows|program files|programdata)/i.test(path.resolve(src))) return '윈도우가 쓰는 폴더라 고를 수 없어요.';
  if (eq(src, to) || path.resolve(src).toLowerCase().startsWith(path.resolve(to).toLowerCase() + path.sep)) return '이미 정리한 폴더예요. 새로 받은 사진 폴더를 골라 주세요.';
  if (path.parse(path.resolve(src)).root.toLowerCase() !== path.parse(path.resolve(to)).root.toLowerCase()) return '정리 폴더는 사진과 같은 드라이브에 있어야 해요.';
  return '';
}
const ask = q => new Promise(r => { const l = require('readline').createInterface({ input: process.stdin, output: process.stdout }); l.question(q, a => { l.close(); r(a.trim()); }); });
const showBad = b => { b.slice(0, 10).forEach(x => console.log('  ' + x)); if (b.length > 10) console.log(`  … 모두 ${b.length}개`); };

async function main(argv) {
  const opt = {}, rest = []; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--to' || a === '--list' || a === '--phone' || a === '--whole') opt[a.slice(2)] = argv[++i]; else if (a.startsWith('--')) opt[a.slice(2)] = true; else rest.push(a); }
  let src = rest[0]; if (!src && process.stdin.isTTY) src = await ask(opt.undo ? '되돌릴 「사진정리」 폴더를 이 창에 끌어다 놓고 Enter: ' : '사진 폴더를 이 창에 끌어다 놓고 Enter: ');
  if (!src) { console.log('폴더를 알려 주세요.'); return 1; }
  src = src.replace(/^["']|["']$/g, ''); if (/^[A-Za-z]:$/.test(src)) src += '\\'; src = path.resolve(src);
  if (opt.undo) {
    const r = undo(src); if (!r) { console.log('되돌릴 기록이 없어요. 「사진정리」 폴더를 골라 주세요.'); return 1; }
    console.log(`${n0(r.ok)}개를 제자리로 되돌렸어요.` + (r.bad.length ? ` 못 되돌린 것 ${r.bad.length}개:` : '')); showBad(r.bad); return r.bad.length ? 1 : 0;
  }
  const to = path.resolve(opt.to || path.join(path.dirname(src), '사진정리')), no = refuse(src, to); if (no) { console.log(no); return 1; }
  const list = opt.list || findList(/^MYBOX목록_.*\.csv$/), phone = opt.phone || findList(/^아이폰_?사진목록_.*\.csv$/); console.log(`읽는 폴더: ${src}\n정리 폴더: ${to}\nMYBOX 목록: ${list || '없음'}\n아이폰 목록: ${phone || '없음'}`);
  if (!opt.now && fresh(src)) { console.log('방금 전까지 파일이 들어온 폴더예요. 받기가 끝난 뒤 3분쯤 지나서 다시 해 주세요.'); return 1; }
  const pl = await plan(src, to, list, phone, opt.whole); if (!pl.units.length) { console.log('이 폴더에 사진이나 영상이 없어요.' + (pl.rest.zip ? ` 압축 파일 ${pl.rest.zip}개를 먼저 풀어 주세요.` : '')); return 1; }
  const id = stamp(new Date()), rc = received(pl), page = report(pl, rc, id);
  for (const s of sums(pl)) console.log(`  ${s.t}: ${n0(s.n)}장, ${gb(s.z)}`);
  if (rc) console.log(`MYBOX 목록 ${n0(rc.all)}건 가운데 못 찾은 것 ${n0(rc.miss.length)}건`);
  if (pl.unsure) console.log(`같은 초에 찍었지만 같은 사진인지 확실하지 않아 그대로 둔 것 ${n0(pl.unsure)}장`);
  if (pl.unread) console.log(`읽지 못해 그대로 둔 것 ${n0(pl.unread)}개`);
  if (pl.rest.zip) console.log(`압축 파일 ${pl.rest.zip}개는 풀지 않아서 빠졌어요.`);
  console.log(`미리보기: ${page}`);
  if (opt.preview) return 0;
  if (!opt.go) {
    if (process.platform === 'win32') require('child_process').spawn('explorer.exe', [page], { detached: true, stdio: 'ignore' }).unref();
    const a = await ask('미리보기를 확인했나요? 옮기려면 「예」를 쓰고 Enter (그냥 Enter는 그만두기): '); if (!/^(예|네|ㅇㅇ?|y|yes)$/i.test(a)) { console.log('옮기지 않았어요.'); return 0; }
  }
  const r = run(pl, id); console.log(`${n0(r.ok)}개 파일을 옮겼어요. 되돌리려면 「되돌리기.cmd」에 「사진정리」 폴더를 끌어다 놓으세요.` + (r.bad.length ? ` 못 옮긴 것 ${r.bad.length}개:` : '')); showBad(r.bad); return r.bad.length ? 1 : 0;
}
module.exports = { ASIDE, LOG, setDate, hash, findListIn, ask, walk, readAll, nameDate, classify, folderOf, plan, received, report, run, undo, refuse, sums, fresh };
if (require.main === module) main(process.argv.slice(2)).then(c => { process.exitCode = c; }, e => { console.log('멈췄어요: ' + (e && e.stack || e)); process.exitCode = 1; });
