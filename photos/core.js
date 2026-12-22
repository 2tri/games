/* 사진 대조 — 계산 부분. 화면과 따로 두어 시험할 수 있게 했다. 네트워크 요청은 하나도 없다.
   시각은 모두 "그 자리 시계의 초"(벽시계를 UTC처럼 센 초)로 다룬다. kst = 한국 시간으로 바꾼 값. */
(function (root) {
'use strict';
const KST = 9 * 3600, DAY = 86400;
const VID = new Set('mov mp4 m4v avi 3gp mkv webm hevc mts wmv'.split(' '));
const PIC = new Set('heic heif jpg jpeg png gif dng tif tiff webp bmp avif raw'.split(' '));

/* ── 이름·시각·CSV ── */
function nameParts(name) {
  const file = String(name).normalize('NFC').split(/[\\/]/).pop().trim();
  const dot = file.lastIndexOf('.');
  const ext = dot > 0 ? file.slice(dot + 1).toLowerCase() : '';
  let stem = (dot > 0 ? file.slice(0, dot) : file).toLowerCase().replace(/\s*\(\d+\)$/, '');
  const ed = /^img_e(\d+)$/.exec(stem);            // 아이폰이 고친 사진에 붙이는 이름
  if (ed) stem = 'img_' + ed[1];
  return { file, ext, stem, edited: !!ed };
}
const kindOf = ext => VID.has(ext) ? 'v' : PIC.has(ext) ? 'p' : '';

function parseTime(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (/^\d{13}$/.test(s)) return { wall: Math.floor(+s / 1000) + KST, off: 540, sec: true };
  if (/^\d{10}$/.test(s)) return { wall: +s + KST, off: 540, sec: true };
  const m = /^(\d{4})[-:./]\s*(\d{1,2})[-:./]\s*(\d{1,2})\.?(?:[T\s]+(오전|오후|AM|PM)?\s*(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?\s*(AM|PM)?\s*(Z|UTC|[+-]\d{2}:?\d{2})?)?$/i.exec(s);
  if (!m) return null;
  let h = +(m[5] || 0);
  const ap = (m[4] || m[8] || '').toUpperCase();
  if ((ap === '오후' || ap === 'PM') && h < 12) h += 12;
  if ((ap === '오전' || ap === 'AM') && h === 12) h = 0;
  if (+m[1] < 1980 || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
  let off = null;
  if (m[9]) {
    if (/^(Z|UTC)$/i.test(m[9])) off = 0;
    else { const d = m[9].replace(/[+:-]/g, ''); off = (m[9][0] === '-' ? -1 : 1) * (+d.slice(0, 2) * 60 + +d.slice(2)); }
  }
  return { wall: Date.UTC(+m[1], +m[2] - 1, +m[3], h, +(m[6] || 0), +(m[7] || 0)) / 1000, off, sec: m[7] != null };
}
const toKst = t => t ? (t.off != null ? t.wall - t.off * 60 + KST : t.wall) : null;
const p2 = n => String(n).padStart(2, '0');
function fmtTime(w) {
  if (w == null) return '';
  const d = new Date(w * 1000);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
}
const month = w => w == null ? '' : fmtTime(w).slice(0, 7);

function decodeText(buf) {
  const u8 = new Uint8Array(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^\ufeff/, ''); }
  catch { return new TextDecoder('euc-kr').decode(u8); }       // 엑셀에서 다시 저장한 CSV
}
function parseCsv(text) {
  const first = text.slice(0, text.indexOf('\n') >>> 0), sep = first.split('\t').length > first.split(',').length ? '\t' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some(x => x !== '')) rows.push(row);
  return rows;
}
const HEAD = {
  name: ['파일이름', '파일명', '이름', 'name', 'filename'], taken: ['찍은시각', '촬영시각', '촬영일시', '찍은날짜'], up: ['올린시각', '올린날짜', '업로드시각'],
  size: ['크기바이트', '크기', 'size', '용량바이트'], kind: ['종류', '구분', 'type'], w: ['가로'], h: ['세로'], folder: ['폴더', '경로'],
  src: ['시각출처'], off: ['시간대'], alt: ['다른시각'],
};
function rowsToFiles(rows) {
  if (!rows.length) return { files: [], bad: 0, err: '빈 파일이에요.' };
  const key = s => String(s).replace(/[\s()（）]/g, '').toLowerCase();
  const hs = rows[0].map(key), col = {};
  for (const k in HEAD) { const i = hs.findIndex(h => HEAD[k].includes(h)); if (i >= 0) col[k] = i; }
  if (col.name == null && (col.taken == null || col.size == null)) return { files: [], bad: 0, err: '「찍은 시각」과 「크기」 칸을 찾지 못했어요. 첫 줄이 칸 이름인 CSV 파일을 넣어 주세요.' };
  const get = (r, k) => col[k] == null ? '' : (r[col[k]] || '').trim();
  const files = []; let bad = 0;
  for (const r of rows.slice(1)) {
    const n = get(r, 'name'); if (!n && col.name != null) { bad++; continue; }
    const kd = get(r, 'kind'), ext = nameParts(n).ext;
    const kind = kindOf(ext) || (/영상|동영상|video|movie/i.test(kd) ? 'v' : /사진|이미지|라이브|photo|image/i.test(kd) ? 'p' : '');
    if (!kind) { bad++; continue; }
    let t = parseTime(get(r, 'taken')); const o = get(r, 'off');
    if (t && t.off == null && /^[+-]\d{2}:?\d{2}$/.test(o)) t = parseTime(get(r, 'taken') + o);
    const sz = get(r, 'size').replace(/[,\s]/g, '');
    files.push(makeFile({ name: n, folder: get(r, 'folder'), kind, t, size: /^\d+$/.test(sz) ? +sz : null, w: +get(r, 'w') || null, h: +get(r, 'h') || null,
      src: get(r, 'src') === '파일 날짜' ? 'file' : t ? 'exif' : '', alt: (a => a ? toKst(a) : null)(parseTime(get(r, 'alt'))), up: get(r, 'up'), live: /라이브|live/i.test(kd) }));
  }
  return { files, bad, err: files.length ? '' : '읽을 수 있는 사진 줄이 없어요.' };
}
function makeFile(o) {
  const n = nameParts(o.name);
  return { name: n.file, stem: n.stem, ext: n.ext, edited: n.edited, folder: o.folder || '', kind: o.kind, size: o.size ?? null, w: o.w ?? null, h: o.h ?? null,
    wall: o.t ? o.t.wall : null, off: o.t ? o.t.off : null, kst: toKst(o.t), sec: o.t ? o.t.sec : false, src: o.src || '', alt: o.alt ?? null, up: o.up || '', live: !!o.live };
}
const csvCell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCsv = rows => '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
const fmtOff = o => o == null ? '' : (o < 0 ? '-' : '+') + p2(Math.floor(Math.abs(o) / 60)) + ':' + p2(Math.abs(o) % 60);
function filesToCsv(files) {
  return toCsv([['파일 이름', '찍은 시각', '올린 시각', '크기(바이트)', '종류', '가로', '세로', '폴더', '시각 출처', '시간대', '다른 시각']]
    .concat(files.map(f => [f.name, fmtTime(f.wall), f.up, f.size, f.kind === 'v' ? '영상' : '사진', f.w, f.h, f.folder, f.src === 'file' ? '파일 날짜' : f.src ? '촬영 정보' : '', fmtOff(f.off), fmtTime(f.alt)])));
}

/* ── 사진·영상 파일에서 찍은 시각 읽기 (필요한 부분만 읽는다) ── */
const slice = async (file, a, b) => new DataView(await file.slice(a, Math.min(b, file.size)).arrayBuffer());
const str = (dv, o, n) => { let s = ''; for (let i = 0; i < n && o + i < dv.byteLength; i++) s += String.fromCharCode(dv.getUint8(o + i)); return s; };

function readTiff(dv, base) {                      // EXIF 안쪽(TIFF 꼴)
  if (base + 8 > dv.byteLength) return null;
  const le = dv.getUint16(base) === 0x4949; if (!le && dv.getUint16(base) !== 0x4d4d) return null;
  const u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le), out = {};
  const dir = (off, want) => {
    if (off + 2 > dv.byteLength) return;
    const n = u16(off);
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12; if (e + 12 > dv.byteLength) return;
      const tag = u16(e); if (!(tag in want)) continue;
      const type = u16(e + 2), cnt = u32(e + 4);
      if (type === 7 && tag === 0x9286) out.note = str(dv, base + u32(e + 8), Math.min(cnt, 64)).replace(/\0/g, '').replace(/^ASCII/, '').trim();
      else if (type === 2) { const at = cnt > 4 ? base + u32(e + 8) : e + 8; out[want[tag]] = str(dv, at, cnt).replace(/\0.*$/s, '').trim(); }
      else out[want[tag]] = type === 3 ? u16(e + 8) : u32(e + 8);
    }
  };
  dir(base + u32(base + 4), { 0x8769: 'exif', 0x010f: 'make', 0x0110: 'model', 0x0131: 'soft' });
  if (out.exif) dir(base + out.exif, { 0x9003: 'shot', 0x9004: 'digi', 0x9011: 'off', 0x9012: 'off2', 0xa002: 'w', 0xa003: 'h', 0x9286: 'note' });
  const raw = out.shot || out.digi, z = out.shot ? out.off : out.off2;
  const t = raw ? parseTime(raw + (z && /^[+-]\d\d:\d\d$/.test(z) ? z : '')) : null;
  return { t, w: out.w || null, h: out.h || null, make: out.make || '', model: out.model || '', soft: out.soft || '', note: out.note || '' };
}
async function readJpeg(file) {
  const dv = await slice(file, 0, 262144), r = { t: null, w: null, h: null }; let o = 2;
  while (o + 9 < dv.byteLength && dv.getUint8(o) === 0xff) {
    const mk = dv.getUint8(o + 1), len = dv.getUint16(o + 2);
    if (mk === 0xe1 && !r.t && str(dv, o + 4, 4) === 'Exif') { const x = readTiff(dv, o + 10); if (x) Object.assign(r, x); }
    if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) { r.h = dv.getUint16(o + 5) || r.h; r.w = dv.getUint16(o + 7) || r.w; break; }
    if (mk === 0xda) break;
    o += 2 + len;
  }
  return r;
}
async function readPng(file) {
  const dv = await slice(file, 0, 1048576); let o = 8, r = { t: null, w: dv.getUint32(16), h: dv.getUint32(20) };
  while (o + 8 < dv.byteLength) {
    const len = dv.getUint32(o), ty = str(dv, o + 4, 4);
    if (ty === 'eXIf') { const x = readTiff(dv, o + 8); if (x) Object.assign(r, x, { w: r.w, h: r.h }); }
    else if (ty === 'iTXt' && !r.t) { const m = /(?:photoshop:DateCreated|exif:DateTimeOriginal|xmp:CreateDate)(?:="|>)([^"<]+)/.exec(str(dv, o + 8, Math.min(len, 65536))); if (m) r.t = parseTime(m[1]); }
    else if (ty === 'IEND') break;
    o += 12 + len;
  }
  return r;
}
function* boxes(dv, a, b) {                        // ISO 상자 꼴(HEIC·MOV·MP4)
  while (a + 8 <= b) {
    let len = dv.getUint32(a), head = 8; const type = str(dv, a + 4, 4);
    if (len === 1) { if (a + 16 > b) return; len = dv.getUint32(a + 8) * 4294967296 + dv.getUint32(a + 12); head = 16; } else if (len === 0) len = b - a;
    if (len < head) return;
    yield { type, a: a + head, b: Math.min(a + len, b) }; a += len;
  }
}
async function topBox(file, want) {
  let o = 0;
  for (let i = 0; i < 4000 && o + 8 <= file.size; i++) {
    const dv = await slice(file, o, o + 16); if (dv.byteLength < 8) return null;
    let len = dv.getUint32(0), head = 8; const type = str(dv, 4, 4);
    if (len === 1 && dv.byteLength >= 16) { len = dv.getUint32(8) * 4294967296 + dv.getUint32(12); head = 16; } else if (len === 0) len = file.size - o;
    if (type === want) return { a: o + head, b: o + len };
    if (len < head) return null;
    o += len;
  }
  return null;
}
async function readHeic(file) {
  const mb = await topBox(file, 'meta'); if (!mb || mb.b - mb.a > 16777216) return null;
  const dv = await slice(file, mb.a, mb.b), end = dv.byteLength; let id = -1, loc = null, w = 0, h = 0, idat = 0;
  for (const x of boxes(dv, 4, end)) {
    if (x.type === 'iinf') {
      const v = dv.getUint8(x.a);
      for (const e of boxes(dv, x.a + (v ? 8 : 6), x.b)) {
        if (e.type !== 'infe') continue; const ev = dv.getUint8(e.a); if (ev < 2) continue;
        const wide = ev >= 3; if (str(dv, e.a + (wide ? 10 : 8), 4) === 'Exif') id = wide ? dv.getUint32(e.a + 4) : dv.getUint16(e.a + 4);
      }
    } else if (x.type === 'iloc') loc = x;
    else if (x.type === 'idat') idat = x.a;
    else if (x.type === 'iprp') for (const c of boxes(dv, x.a, x.b)) if (c.type === 'ipco') for (const p of boxes(dv, c.a, c.b))
      if (p.type === 'ispe') { const pw = dv.getUint32(p.a + 4), ph = dv.getUint32(p.a + 8); if (pw * ph > w * h) { w = pw; h = ph; } }
  }
  const none = { t: null, w: w || null, h: h || null };
  if (id < 0 || !loc) return none;
  const v = dv.getUint8(loc.a), s1 = dv.getUint8(loc.a + 4), s2 = dv.getUint8(loc.a + 5);
  const oS = s1 >> 4, lS = s1 & 15, bS = s2 >> 4, iS = v ? s2 & 15 : 0; let o = loc.a + 6;
  const num = n => { let r = 0; for (let i = 0; i < n; i++) r = r * 256 + dv.getUint8(o++); return r; };
  for (let c = num(v < 2 ? 2 : 4); c > 0; c--) {
    const it = num(v < 2 ? 2 : 4), how = v ? num(2) & 15 : 0; num(2); const base = num(bS), n = num(2); let at = 0, len = 0;
    for (let i = 0; i < n; i++) { num(iS); const eo = num(oS), el = num(lS); if (!i) { at = base + eo; len = el; } }
    if (it !== id) continue;
    const ex = how === 1 ? new DataView(dv.buffer, idat + at, len) : await slice(file, at, at + Math.min(len, 1048576));
    const r = ex.byteLength > 12 ? readTiff(ex, 4 + ex.getUint32(0)) : null;
    return { ...none, ...r, w: none.w || (r && r.w), h: none.h || (r && r.h) };
  }
  return none;
}
async function readMovie(file) {
  const mb = await topBox(file, 'moov'); if (!mb || mb.b - mb.a > 134217728) return null;
  const dv = await slice(file, mb.a, mb.b); let mv = null, cr = null, w = 0, h = 0;
  const meta = (a, b) => {
    if (dv.getUint32(a) === 0 && str(dv, a + 4, 4) !== 'hdlr') a += 4;       // MP4는 앞에 4바이트가 더 있다
    const keys = []; let il = null;
    for (const x of boxes(dv, a, b)) {
      if (x.type === 'keys') for (const k of boxes(dv, x.a + 8, x.b)) keys.push(str(dv, k.a, k.b - k.a));
      if (x.type === 'ilst') il = x;
    }
    if (il) for (let o = il.a; o + 8 <= il.b;) {
      const len = dv.getUint32(o), k = keys[dv.getUint32(o + 4) - 1]; if (len < 8) break;
      if (k === 'com.apple.quicktime.creationdate') cr = parseTime(str(dv, o + 24, len - 24)) || cr;
      o += len;
    }
  };
  for (const x of boxes(dv, 0, dv.byteLength)) {
    if (x.type === 'mvhd') { const s = dv.getUint8(x.a) ? dv.getUint32(x.a + 4) * 4294967296 + dv.getUint32(x.a + 8) : dv.getUint32(x.a + 4); if (s > 2082844800) mv = s - 2082844800; }
    else if (x.type === 'meta') meta(x.a, x.b);
    else if (x.type === 'udta') { for (const y of boxes(dv, x.a, x.b)) if (y.type === 'meta') meta(y.a, y.b); }
    else if (x.type === 'trak') for (const y of boxes(dv, x.a, x.b)) if (y.type === 'tkhd') { const tw = dv.getUint32(y.b - 8) >>> 16, th = dv.getUint32(y.b - 4) >>> 16; if (tw * th > w * h) { w = tw; h = th; } }
  }
  const mt = mv != null ? { wall: mv + KST, off: 540, sec: true } : null;
  return { t: cr || mt, alt: cr && mt ? mt.wall : null, w: w || null, h: h || null };
}
/* 파일 하나 → 목록 한 줄. 사진·영상이 아니면 null */
async function readFile(file, path) {
  const n = nameParts(file.name), kind = kindOf(n.ext); if (!kind) return null;
  let r = null, fail = false;
  try {
    const hd = await slice(file, 0, 12), sig = hd.byteLength >= 12 ? str(hd, 4, 4) : '';
    if (hd.byteLength < 12) fail = true;
    else if (hd.getUint16(0) === 0xffd8) r = await readJpeg(file);
    else if (hd.getUint32(0) === 0x89504e47) r = await readPng(file);
    else if (hd.getUint16(0) === 0x4949 || hd.getUint16(0) === 0x4d4d) r = readTiff(await slice(file, 0, 1048576), 0);
    else if (kind === 'v') r = await readMovie(file);
    else if (sig === 'ftyp') r = await readHeic(file);
  } catch { fail = true; }
  let t = r && r.t, src = 'exif';
  if (!t) { const d = new Date(file.lastModified); t = { wall: Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) / 1000, off: null, sec: true }; src = 'file'; }
  const dir = String(path || file.webkitRelativePath || '').split('/').slice(0, -1).join('/');
  const f = makeFile({ name: file.name, folder: dir, kind, t, size: file.size, w: r && r.w, h: r && r.h, src, alt: r && r.alt }); f.fail = fail; f.make = r && r.make || ''; f.model = r && r.model || ''; f.soft = r && r.soft || ''; f.note = r && r.note || '';
  return f;
}

/* ── 묶기: 라이브 포토(사진+짧은 영상), 고친 사진, RAW+JPG 를 한 장으로 ── */
function makeUnits(files, tOf) {
  const g = new Map();
  const alone = [];
  for (const f of files) { if (!f.stem) { alone.push({ main: f, extra: [], live: f.live ? [] : null }); continue; } const k = f.folder + '|' + f.stem; (g.get(k) || g.set(k, []).get(k)).push(f); }
  const units = alone;
  for (const list of g.values()) {
    const near = (u, f, lim) => { const a = tOf(u.main), b = tOf(f); return a == null || b == null ? null : Math.abs(a - b) <= lim; };
    const mine = [];
    for (const kind of ['p', 'v']) {
      const same = list.filter(f => f.kind === kind).sort((a, b) => a.edited - b.edited || (a.ext === 'dng') - (b.ext === 'dng'));
      for (const f of same) {
        let u = mine.find(u => u.main.kind === kind && u.extra.concat(u.main).every(x => x.ext !== f.ext || x.edited !== f.edited) && (near(u, f, 2) || f.edited));
        if (u) { u.extra.push(f); continue; }
        if (kind === 'v') {
          u = mine.find(u => u.main.kind === 'p' && (near(u, f, 10) ?? (list.length === 2)));
          if (u && (f.ext === 'mov' || f.ext === 'mp4')) { (u.live ||= []).push(f); continue; }
        }
        mine.push({ main: f, extra: [], live: null });
      }
    }
    units.push(...mine);
  }
  return units;
}

/* ── 맞추기 ── */
const OK = 'ok', MAYBE = 'maybe', NO = 'no';
function match(phone, boxAll, opt = {}) {
  /* 목록에 시간대 표시가 없으면, 그대로 볼 때와 9시간 더해 볼 때 가운데 많이 맞는 쪽을 쓴다 */
  const noMark = boxAll.filter(m => m.wall != null && m.off == null && m.sec);
  let shift = 0;
  if (opt.zone === 'utc') shift = noMark.length ? KST : 0;
  else if (opt.zone !== 'kst' && noMark.length) {
    const set = new Set(phone.filter(p => p.kst != null && p.src !== 'file').map(p => p.kind + p.kst));
    let a = 0, b = 0; for (const m of noMark) { if (set.has(m.kind + m.wall)) a++; if (set.has(m.kind + (m.wall + KST))) b++; }
    if (b >= 3 && b > a * 2) shift = KST;
  }
  const mT = m => m.wall == null ? null : m.off != null ? m.kst : m.wall + shift;

  const seen = new Set(), box = []; let dup = 0;       // 같은 사진이 두 번 올라간 것은 하나로
  for (const m of boxAll) {
    const t = mT(m);
    if (t != null && m.sec && m.size) { const k = m.kind + t + '|' + m.size; if (seen.has(k)) { dup++; continue; } seen.add(k); }
    box.push(m);
  }
  const by = (fn) => { const g = new Map(); for (const m of box) { const k = fn(m); if (k != null) (g.get(k) || g.set(k, []).get(k)).push(m); } return g; };
  const bySec = by(m => m.sec && mT(m) != null ? m.kind + mT(m) : null), byName = by(m => m.stem ? m.kind + m.stem : null), bySize = by(m => m.size ? m.kind + m.size : null);
  const used = new Set(), hit = new Map();             // hit: 폰 파일 → {why, m}
  const times = p => [...new Set([p.kst, p.wall, p.alt].filter(t => t != null))];
  const take = (p, m, why) => { used.add(m); hit.set(p, { why, m }); };
  const pass = fn => { for (const p of order) if (!hit.has(p)) fn(p); };
  const units = makeUnits(phone, f => f.kst), unitOf = new Map();
  for (const u of units) for (const f of [u.main, ...u.extra]) unitOf.set(f, u);
  /* 라이브 포토는 MYBOX가 사진만의 크기로 적는지, 짧은 영상까지 더해 적는지 모르므로 둘 다 본다 */
  const sizes = p => { const u = unitOf.get(p); return !p.size ? [] : u && u.live ? [p.size, ...u.live.map(v => p.size + (v.size || 0))] : [p.size]; };
  const dims = f => f.w && f.h ? Math.min(f.w, f.h) + 'x' + Math.max(f.w, f.h) : '';
  const order = phone.slice().sort((a, b) => a.edited - b.edited);
  const atSec = p => times(p).flatMap(t => bySec.get(p.kind + t) || []).filter(m => !used.has(m));
  const named = p => (byName.get(p.kind + p.stem) || []);

  pass(p => { const m = atSec(p).find(m => m.stem === p.stem); if (m) take(p, m, '찍은 시각과 이름이 같아요'); });
  pass(p => { const z = sizes(p), m = atSec(p).find(m => m.size && z.includes(m.size)); if (m) take(p, m, '찍은 시각과 크기가 같아요'); });
  pass(p => { const m = p.size && named(p).find(m => !used.has(m) && m.size === p.size); if (m) take(p, m, '이름과 크기가 같아요'); });
  pass(p => {                                          // 이름이 같고, 시각이 1분 안쪽이거나 시간대만큼만 다름
    if (p.src === 'file') return;
    for (const m of named(p)) {
      if (used.has(m) || mT(m) == null) continue;
      const d = Math.min(...times(p).map(t => Math.abs(t - mT(m))));
      if (d <= 60) return take(p, m, '이름이 같고 찍은 시각이 1분 안쪽이에요');
      const r = d % 1800; if (d <= 14 * 3600 && Math.min(r, 1800 - r) <= 2) return take(p, m, '이름이 같고 시간대만 달라요');
    }
  });

  const sized = p => sizes(p).flatMap(z => bySize.get(p.kind + z) || []).filter(m => !used.has(m) && !m.stem);
  pass(p => {                                          // 이름이 없는 목록: 크기가 바이트까지 같은 것
    const c = sized(p); if (!c.length) return;
    if (p.src !== 'file') for (const m of c) {
      if (mT(m) == null) continue;
      const d = Math.min(...times(p).map(t => Math.abs(t - mT(m)))), r = d % 1800;
      if (d <= 60) return take(p, m, '크기가 같고 찍은 시각이 1분 안쪽이에요');
      if (d <= 14 * 3600 && Math.min(r, 1800 - r) <= 2) return take(p, m, '크기가 같고 시간대만 달라요');
    }
    if (c.length > 1) return;
    if (p.kind === 'v' && p.size >= 3e6) return take(p, c[0], '영상 크기가 바이트까지 같아요');
    if ((p.src === 'file' || mT(c[0]) == null) && p.size >= 1e5 && dims(p) && dims(p) === dims(c[0])) take(p, c[0], '크기(바이트)와 가로세로가 똑같아요');
  });

  /* MYBOX가 폰의 파일 이름과 크기를 그대로 두는지, 한 초에 하나씩만 있는 짝으로 본다 */
  const pSec = new Map(); for (const p of phone) if (p.kst != null && p.src !== 'file') pSec.set(p.kind + p.kst, (pSec.get(p.kind + p.kst) || []).concat(p));
  let one = 0, same = 0; const noName = box.length > 0 && box.every(m => !m.stem), cls = u => u.live ? 'l' : u.main.kind, sz = {};
  for (const [k, ps] of pSec) {
    const ms = bySec.get(k); if (ps.length !== 1 || !ms || ms.length !== 1) continue;
    if (ms[0].stem) { one++; if (ps[0].stem === ms[0].stem) same++; }
    const u = unitOf.get(ps[0]); if (u && ms[0].size) { const c = sz[cls(u)] ||= [0, 0]; c[0]++; if (sizes(ps[0]).includes(ms[0].size)) c[1]++; }
  }
  const keeps = one >= 10 && same / one >= 0.8, keepsSize = u => { const c = sz[cls(u)]; return !!c && c[0] >= 10 && c[1] / c[0] >= 0.8; };

  for (const u of units) {
    const h = [u.main, ...u.extra].map(f => hit.get(f)).find(Boolean);
    u.st = h ? OK : NO; u.why = h ? h.why : ''; u.m = h ? h.m : null;
  }
  /* 시각만 같은 것: 한 초에 여러 장일 수 있어 묶음끼리 센다 */
  const groups = new Map();
  for (const u of units) if (u.st === NO) for (const t of times(u.main)) {
    const k = u.main.kind + t; if ((bySec.get(k) || []).some(m => !used.has(m))) { (groups.get(k) || groups.set(k, []).get(k)).push(u); break; }
  }
  for (const [k, us] of groups) {
    const ms = bySec.get(k).filter(m => !used.has(m));
    us.forEach((u, i) => {
      if (us.length > ms.length) { u.st = MAYBE; u.why = `같은 초에 찍은 폰 사진 ${us.length}장 가운데 MYBOX에는 ${ms.length}장만 있어요`; u.m = ms[0]; }
      else if (u.main.src === 'file') { u.st = MAYBE; u.why = '사진 안에 찍은 시각이 없어서 파일 날짜로만 맞았어요'; u.m = ms[i]; }
      else if (keeps && ms[i].stem !== u.main.stem) { u.st = MAYBE; u.why = '찍은 시각은 같은데 이름과 크기가 달라요'; u.m = ms[i]; }
      else if (!ms[i].stem && keepsSize(u) && !u.main.edited && !u.extra.length) { u.st = MAYBE; u.why = '찍은 시각은 같은데 크기가 달라요'; u.m = ms[i]; }
      else { u.st = OK; u.why = '찍은 시각이 초까지 같아요'; u.m = ms[i]; used.add(ms[i]); }
    });
  }
  /* 이름만 같은 것 */
  for (const u of units) if (u.st === NO) {
    const c = named(u.main).filter(m => !used.has(m)); u.why = 'MYBOX 목록에 없어요'; if (!c.length) continue;
    const t = u.main.kst, far = m => u.main.src !== 'file' && t != null && mT(m) != null && Math.abs(t - mT(m)) > DAY;
    const m = c.find(m => !far(m));
    if (m) { u.st = MAYBE; u.m = m; u.why = mT(m) == null ? '이름만 같아요. MYBOX 쪽에 찍은 시각이 없어요' : `이름만 같아요. MYBOX 쪽은 ${fmtTime(mT(m))}`; }
    else u.why = `MYBOX 목록에 없어요. 이름만 같은 다른 날(${fmtTime(mT(c[0])).slice(0, 10)}) 사진이 있어요`;
  }
  /* 크기만 같은 것 */
  for (const u of units) if (u.st === NO) {
    const m = [u.main, ...u.extra].flatMap(sized)[0]; if (!m || !(u.main.size >= 1e5)) continue;
    u.st = MAYBE; u.m = m; u.why = mT(m) == null ? '크기만 똑같아요. MYBOX 쪽에 찍은 시각이 없어요' : `크기만 똑같아요. MYBOX 쪽은 ${fmtTime(mT(m))}`;
  }
  /* 라이브 포토의 짧은 영상 */
  for (const u of units) if (u.live && u.st === OK) u.liveMiss = !(u.m && u.m.live) && !u.live.some(f => hit.has(f) || atSec(f).length);

  const boxUnits = makeUnits(box, mT);
  const bt = boxUnits.map(u => mT(u.main)).filter(t => t != null); let lo = Infinity, hi = -Infinity; for (const t of bt) { if (t < lo) lo = t; if (t > hi) hi = t; }
  const months = new Map(), mrow = k => months.get(k) || months.set(k, { month: k, phone: 0, box: 0, no: 0, maybe: 0 }).get(k);
  for (const u of units) { const r = mrow(month(u.main.wall)); r.phone++; if (u.st === NO) r.no++; if (u.st === MAYBE) r.maybe++; }
  for (const u of boxUnits) mrow(month(mT(u.main))).box++;
  const cnt = s => units.filter(u => u.st === s).length;
  const size = u => [u.main, ...u.extra, ...(u.live || [])].reduce((a, f) => a + (f.size || 0), 0);
  for (const u of units) u.size = size(u);
  return {
    units, months: [...months.values()].sort((a, b) => a.month < b.month ? 1 : -1), total: units.length, ok: cnt(OK), maybe: cnt(MAYBE), no: cnt(NO),
    videos: units.filter(u => u.main.kind === 'v').length, lives: units.filter(u => u.live).length, liveMiss: units.filter(u => u.liveMiss).length,
    edited: units.filter(u => u.extra.some(f => f.edited)).length, noShot: units.filter(u => u.main.src === 'file').length,
    boxFiles: boxAll.length, boxBytes: boxAll.reduce((a, m) => a + (m.size || 0), 0), boxUnits: boxUnits.length, dup, shift, marked: boxAll.some(m => m.off != null),
    keeps, noName, renamed: one >= 10 && !keeps, noTime: boxAll.filter(m => m.wall == null).length, noSec: boxAll.filter(m => m.wall != null && !m.sec).length,
    lo: bt.length ? lo : null, hi: bt.length ? hi : null,
    before: bt.length ? units.filter(u => u.st !== OK && u.main.src !== 'file' && u.main.kst != null && u.main.kst < lo).length : 0, after: bt.length ? units.filter(u => u.st !== OK && u.main.src !== 'file' && u.main.kst != null && u.main.kst > hi).length : 0,
    boxTime: mT,
  };
}
const api = { nameParts, kindOf, parseTime, toKst, fmtTime, month, decodeText, parseCsv, rowsToFiles, makeFile, toCsv, filesToCsv, readFile, makeUnits, match, OK, MAYBE, NO };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(this);
