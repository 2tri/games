/* MYBOX 시험 올리기 — 사진 6개 안팎을 「시험올리기」 폴더로 올려 보고, 라이브 포토와 날짜가 그대로인지 확인한다.
   node upload-try.js            전용 크롬 창을 열고 로그인을 기다린 뒤 시험한다
   하는 일: 원본을 복사해 시험 폴더를 만들고, 「올리기」 단추만 누르고, 목록을 읽어 견준다.
   하지 않는 일: 지우기·옮기기·공유. 아래 OK에 적힌 글자의 단추가 아니면 누르지 않는다. 쿠키와 로그인 정보는 읽지 않는다. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), { spawn } = require('child_process'), W = require('./mybox-window.js'), show = require('./show.js'), S = require('./sort.js'), C = require('./core.js');
const at = process.argv.indexOf('--home'), H = at > 0 ? path.resolve(process.argv[at + 1]) : os.homedir(), NAME = '시험올리기', sl = ms => new Promise(r => setTimeout(r, ms)), say = (...a) => console.log(...a);
const OK = /^(올리기|(파일|폴더) ?(올리기|업로드|선택)?|내 파일( 목록 (펼치기|닫기))?)$/, PORT = +process.env.MYBOX_PORT || 9377;

/* 라이브 포토를 MYBOX가 내보낸 것과 같은 모양(.livephoto.zip)으로 묶는다 */
function zip(files) {
  const parts = [], dir = []; let off = 0;
  for (const f of files) {
    const raw = fs.readFileSync(f), z = zlib.deflateRawSync(raw), n = Buffer.from(path.basename(f)), d = fs.statSync(f).mtime, h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, 6); h.writeUInt16LE(Math.max(0, d.getFullYear() - 1980) << 9 | d.getMonth() + 1 << 5 | d.getDate(), 8);
    h.writeUInt32LE(zlib.crc32(raw), 10); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(n.length, 22);
    const c = Buffer.alloc(14); c.writeUInt32LE(off, 10); parts.push(Buffer.from('PK\x03\x04'), h, n, z); dir.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, c, n); off += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22); e.write('PK\x05\x06', 0, 'latin1'); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); return Buffer.concat([...parts, cd, e]);
}

/* 시험할 사진 고르기: 원본은 읽기만 하고 복사본으로 시험한다 */
async function pick() {
  const roots = [path.join(H, 'MYBOX_원본', '사진', '자동 올리기'), ...['2_폰사진', '3_영상', '5_받은사진'].map(n => path.join(H, '사진정리', n))].filter(d => fs.existsSync(d)), files = [];
  for (const r of roots) files.push(...await S.readAll(S.walk(r, '').files, r, ''));
  const ext = f => path.extname(f.path).toLowerCase(), key = f => f.path.slice(0, -path.extname(f.path).length).toLowerCase(), mov = new Map(files.filter(f => ext(f) === '.mov').map(f => [key(f), f])), old = files.filter(f => f.size > 2e4 && f.size < 15e6 && f.wall && !/2026/.test(C.fmtTime(f.wall).slice(0, 4)));
  const live = old.filter(f => ext(f) === '.heic' && mov.has(key(f)) && mov.get(key(f)).size < 1e7), one = (n, q) => { const f = old.find(q); return f ? [[n, [f]]] : []; }, out = [];
  if (live[0]) out.push(['라이브_나눠서', [live[0], mov.get(key(live[0]))]]); if (live[1]) out.push(['라이브_묶어서', [live[1], mov.get(key(live[1]))]]);
  out.push(...one('찍은사진', f => /^\.jpe?g$/.test(ext(f)) && f.src === 'exif'), ...one('받은사진', f => /^\.(jpe?g|png)$/.test(ext(f)) && f.src !== 'exif'), ...one('영상', f => /^\.(mp4|mov)$/.test(ext(f)) && ![...live].some(l => key(l) === key(f)))); return out;
}
function make(list) {
  const root = path.join(H, '사진분류', NAME), made = []; if (fs.existsSync(root)) fs.rmSync(root, { recursive: true });      // 이 프로그램이 만든 복사본만 지운다
  for (const [n, fs2] of list) {
    const t = C.fmtTime(fs2[0].wall), d = path.join(root, n, t.slice(0, 4), t.slice(0, 7)); fs.mkdirSync(d, { recursive: true });
    const put = (p, b, src) => { b ? fs.writeFileSync(p, b) : fs.copyFileSync(src, p); const s = fs.statSync(src); fs.utimesSync(p, s.atime, s.mtime); made.push({ kind: n, name: path.basename(p), size: fs.statSync(p).size, was: t }); };
    if (n === '라이브_묶어서') { const b = path.basename(fs2[0].path, path.extname(fs2[0].path)); put(path.join(d, b + '.livephoto.zip'), zip(fs2.map(f => f.path)), fs2[0].path); } else for (const f of fs2) put(path.join(d, path.basename(f.path)), null, f.path);
  }
  return { root, made };
}

/* 창 열기와 로그인 기다리기: 주소만 본다 */
async function login(min) {
  const pages = async () => { try { return (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter(t => t.type === 'page').map(t => new URL(t.url)); } catch { return null; } };
  if (!await pages()) { spawn(process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--user-data-dir=' + path.join(H, '사진분류', '크롬_MYBOX전용'), '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + PORT, '--no-first-run', '--no-default-browser-check', '--new-window', ...(process.env.CHROME_ARGS || '').split('|').filter(Boolean), 'https://mybox.naver.com/'], { detached: true, stdio: 'ignore' }).unref(); say('MYBOX 전용 크롬 창을 열었어요. 그 창에서 네이버에 로그인해 주세요.'); }
  for (const end = Date.now() + min * 6e4; Date.now() < end; await sl(2000)) { const l = await pages(); if (l && l.some(u => u.hostname === 'mybox.naver.com' && u.pathname.startsWith('/main'))) return true; } return false;
}
/* 정해 둔 글자의 단추만 누른다 */
async function press(p, find, arg, times = 1, ok = OK) {
  await p.here(); const a = await p.run(find, arg); if (!a) return false; await sl(150);
  const s = await p.run((x, y) => { const e = document.elementFromPoint(x, y), b = e && (e.closest('button,a,label,[role=button],[role=menuitem],li') || e); return b ? (b.innerText || b.title || '').replace(/\s+/g, ' ').trim() : ''; }, ...a);
  if (!ok.test(s)) throw new Error('누르지 않음: 「' + s.slice(0, 40) + '」');
  for (let k = 1; k <= times; k++) for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: a[0], y: a[1], button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : k });
  return s;
}
const byText = t => { const e = [...document.querySelectorAll('button,a,label,li,[role=menuitem]')].filter(e => e.getClientRects().length && !e.closest('li.row') && e.innerText.replace(/\s+/g, ' ').trim() === t).sort((a, b) => a.innerText.length - b.innerText.length || a.querySelectorAll('*').length - b.querySelectorAll('*').length)[0]; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
/* 화면이 바뀌고 멎을 때까지만 기다린다 */
const settle = async (p, was) => { let a = was, calm = 0; for (let i = 0; i < 16; i++) { await sl(300); const b = (await rows(p)).join('\n'); calm = b === a ? calm + 1 : 0; a = b; if (calm >= 2 && b !== was) return; } };
const home = async p => { const was = (await rows(p)).join('\n'); await press(p, () => { const e = [...document.querySelectorAll('a.menu_item')].find(e => e.innerText.trim().startsWith('내 파일')); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + 60, r.y + r.height / 2]; }); await settle(p, was); };
const rows = p => p.run(() => [...document.querySelectorAll('li.row')].map(r => r.innerText.replace(/\s+/g, ' ').replace('즐겨찾기 ', '').trim()));
const enter = async (p, n) => { const was = (await rows(p)).join('\n'), r = await press(p, n => { const e = [...document.querySelectorAll('li.row a,li.row span,li.row div')].find(e => !e.children.length && e.innerText.trim() === n); if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return [b.x + 8, b.y + b.height / 2]; }, n, 2, /./); if (r) await settle(p, was); return !!r; };

/* 폴더째 올리기: 폴더 고르기 창이 있으면 그 창으로, 없으면 끌어다 놓기로. files를 주면 그 파일들만 올린다. go는 올릴 자리로 가는 함수. drop이 false면 끌어다 놓기는 하지 않는다(폴더 줄 위에 놓일 수 있어서) */
async function up(p, dir, { files = null, go = home, say: tell = say, drop = true } = {}) {
  const want = files ? /^파일 ?(올리기|업로드|선택)?$/ : /^폴더 ?(올리기|업로드|선택)?$/, isDir = a => a.includes('webkitdirectory');
  let ch = null; p.on['Page.fileChooserOpened'] = d => { ch = d; }; await p.send('Page.enable'); await p.send('Page.setInterceptFileChooserDialog', { enabled: true });
  try {
    await go(p); if (!await press(p, byText, '올리기')) throw new Error('「올리기」 단추를 찾지 못함'); for (let i = 0; i < 8 && !ch; i++) await sl(250);
    if (!ch) {
      const m = await p.run(() => [...document.querySelectorAll('button,a,label,li,[role=menuitem]')].filter(e => e.getClientRects().length && !e.closest('li.row')).map(e => e.innerText.replace(/\s+/g, ' ').trim()).filter(t => t.length < 20 && /폴더|파일/.test(t))); tell('「올리기」를 누르니 나온 것:', [...new Set(m)].join(' | ') || '없음');
      for (const t of [...new Set(m)].filter(t => want.test(t))) { await press(p, byText, t); for (let i = 0; i < 12 && !ch; i++) await sl(250); if (ch) break; }
    }
    if (ch && ch.backendNodeId) {
      const a = (await p.send('DOM.describeNode', { backendNodeId: ch.backendNodeId })).node.attributes || []; tell('파일 고르기 창:', ch.mode, a.includes('webkitdirectory') ? '폴더째 가능' : '파일만');
      if (isDir(a) === !files) { await p.send('DOM.setFileInputFiles', { files: files || [dir], backendNodeId: ch.backendNodeId }); return files ? '파일 고르기' : '폴더 고르기'; }
    }
    if (!drop) throw Object.assign(new Error('파일 고르기 창이 열리지 않음'), { idle: true });
    const c = await p.run(() => { const r = (document.querySelector('.scroller') || document.querySelector('li.row')?.parentElement || document.body).getBoundingClientRect(); return [Math.min(r.x + r.width / 2, innerWidth - 40), Math.max(r.y + 5, Math.min(r.y + r.height / 2, r.y + 300, innerHeight - 40))]; }); await p.send('Input.setIgnoreInputEvents', { ignore: false }).catch(() => {});
    for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop']) { await p.send('Input.dispatchDragEvent', { type, x: c[0], y: c[1], data: { items: [], files: files || [dir], dragOperationsMask: 1 } }); await sl(400); } return '끌어다 놓기 ' + c.map(Math.round).join();
  } finally { await p.send('Page.setInterceptFileChooserDialog', { enabled: false }).catch(() => {}); }
}
/* 사진 목록 한 쪽 읽기: 읽기 요청(GET) 하나뿐 */
const list = (p, start) => p.run(async start => {
  const u = new URL('https://photo.mybox.naver.com/v3/api/files'); u.search = new URLSearchParams([['startIndex', start], ['displayCount', 200], ['sort', 'E'], ['order', 'D'], ['fileType', 'I'], ['fileType', 'V'], ['addition', '{"count":{}}'], ['include', 'resourceKey']]);
  const r = await fetch(u, { method: 'GET', credentials: 'include', redirect: 'error', headers: { Accept: 'application/json' } }), j = await r.json(); if (j.resultcode !== '000') throw new Error('목록 답이 다름 ' + j.resultcode);
  return j.resultvalue.files.map(f => [f.fileSize, f.fileType === 'V' ? '영상' : f.mediaType === 'live-photo' ? '라이브 포토' : '사진', f.exifDate, f.uploadDate, f.modifyDate, f.resourceKey]);
}, start);

async function main() {
  const L = await pick(); if (!L.length) return say('시험할 사진을 찾지 못했어요.'); const { root, made } = make(L); say(`시험할 것 ${made.length}개`); for (const m of made) say(`  ${m.kind}: ${m.name.slice(0, 22)}… ${m.size.toLocaleString()}바이트, 찍은 때 ${m.was}`);
  if (process.argv.includes('--make')) return; if (!await login(6)) return say('로그인을 기다리다 멈췄어요. 로그인한 뒤 다시 하면 돼요.'); say('로그인 확인'); await sl(3000);
  const p = await W.open(); try {
    say('화면 움직임:', await show(p)); await home(p); if ((await rows(p)).some(r => r.startsWith(NAME + ' '))) return say(`MYBOX에 「${NAME}」 폴더가 이미 있어 올리지 않았어요.`);
    const t0 = Date.now(), how = await up(p, root); say('올린 방법:', how); let last = '', calm = 0;
    for (const end = Date.now() + 15e4; Date.now() < end && calm < 8; await sl(1500)) {
      const t = await p.run(() => [...document.querySelectorAll('[class*=upload],[class*=transfer],[class*=layer],[class*=popup],[class*=modal],[class*=toast],[role=dialog]')].filter(e => e.getClientRects().length && e.tagName !== 'BUTTON').map(e => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).sort((a, b) => b.length - a.length)[0] || ''); if (t !== last) { say(`  ${Math.round((Date.now() - t0) / 1000)}초:`, t.slice(0, 220) || '(창 닫힘)'); last = t; calm = 0; } else calm++;
    }
    await home(p); say('「' + NAME + '」 폴더:', (await rows(p)).find(r => r.startsWith(NAME + ' ')) || '안 보임');
    for (const [n] of L) { await home(p); if (!await enter(p, NAME) || !await enter(p, n)) { say(`  ${n}: 폴더가 안 보임`); continue; } const y = (await rows(p))[0]; if (y && await enter(p, y.split(' ')[0])) { const m = (await rows(p))[0]; if (m && await enter(p, m.split(' ')[0])) say(`  ${n}/${y.split(' ')[0]}/${m.split(' ')[0]}:`, (await rows(p)).map(r => r.slice(0, 100)).join(' ; ')); } }
    const all = []; for (let s = 0; ; s += 200) { const f = await list(p, s); all.push(...f); if (f.length < 200) break; await sl(300); } const d = v => String(v || '').replace(/^(\d{4})(\d\d)(\d\d)T?(\d\d)(\d\d)(\d\d).*/, '$1-$2-$3 $4:$5:$6'), since = C.fmtTime((t0 - new Date(t0).getTimezoneOffset() * 6e4) / 1000 - 600), neu = all.filter(f => d(f[3]) >= since);
    say(`사진 목록 ${all.length.toLocaleString()}건 가운데 방금 올라간 것 ${neu.length}건`); for (const f of neu) { const m = made.find(m => m.size === +f[0]), o = all.filter(x => x[0] === f[0] && !neu.includes(x)); say(`  ${m ? m.kind : '짝을 못 찾음'}: ${f[1]}, 찍은 시각 ${d(f[2]) || '없음'}, 바꾼 시각 ${d(f[4])}, ${f[0]}바이트${m ? ` | PC에서 본 때 ${m.was}` : ''}${o.length ? ` | 예전 것: ${o[0][1]}, 찍은 시각 ${d(o[0][2]) || '없음'}, 바꾼 시각 ${d(o[0][4])}` : ''}`); }
    for (const m of made) if (!neu.some(f => +f[0] === m.size)) say(`  사진 목록에 크기가 같은 것이 없음: ${m.kind} ${m.name.slice(-20)}`); await home(p);
  } finally { p.close(); }
}
if (require.main === module) main().then(() => process.exit(0), e => { say('멈췄어요: ' + (e && e.message || e)); process.exit(1); });
module.exports = { zip, pick, make, up, OK, login, press, byText, home, enter, rows, list };
