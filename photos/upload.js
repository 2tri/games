/* MYBOX에 정리한 폴더 올리기.  「MYBOX_올리기.cmd」를 더블클릭하면 이것이 돈다. 멈춰도 다시 열면 이어서 한다.
   node upload.js --plan     올릴 것과 나눈 묶음만 보여 준다(아무것도 올리지 않는다)
   node upload.js --one      한 묶음만 올리고 멈춘다(시험)
   node upload.js            끝까지 올리고, MYBOX 목록과 견준다(첫 묶음을 올린 뒤 먼저 확인하고, 어긋나면 멈춘다)        --check  목록과 견주기만 한다
   올리지 않는 것: 웨딩 원본(0_ 가운데 「…보정본」 폴더만 올린다), 겹치는 사진(6_, 7_), 지울것, 이미 MYBOX에 있는 라이브 포토(다시 올리면 사진과 영상으로 갈라진다)
   폰에만 있던 라이브 포토는 사진은 제자리에, 짧은 영상은 「라이브영상」 폴더에 따로 모아 올린다(PC의 폴더는 그대로). 설정.json의 "라이브"를 "나눠서", "사진만", "보류"로 바꿀 수 있다
   하지 않는 일: 지우기·옮기기·공유. 「올리기」와 다 올린 뒤의 「창 닫기」 말고는 누르지 않는다. 쿠키와 로그인 정보는 읽지 않는다 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js'), C = require('./core.js');
const has = a => process.argv.includes(a), at = process.argv.indexOf('--home'), H = at > 0 ? path.resolve(process.argv[at + 1]) : os.homedir(), TO = path.join(H, '사진정리'), REC = path.join(TO, '기록'), HERE = path.join(H, '사진분류'), STAGE = path.join(HERE, '올리기자리'), STATE = path.join(HERE, '올리기기록.json'), NAME = '사진정리', CLIP = '라이브영상', SKIP = /^(0_|6_|7_|지울것$|기록$)/;
const LIM = { n: +process.env.UP_N || 600, z: +process.env.UP_Z || 3e9 }, sl = ms => new Promise(r => setTimeout(r, ms)), n0 = n => n.toLocaleString('ko-KR'), gb = b => b >= 1e9 ? (b / 1e9).toFixed(2) + 'GB' : (b / 1e6).toFixed(1) + 'MB', LOG = path.join(HERE, '올리기.log');
const say = (...a) => { const s = a.join(' '); console.log(s); try { fs.appendFileSync(LOG, new Date().toLocaleString('ko-KR') + '  ' + s + '\n'); } catch { } };
const PIC = /\.(heic|heif|jpe?g)$/i, MOV = /\.mov$/i, low = p => path.resolve(p).normalize('NFC').toLowerCase(), stem = p => low(p).replace(/\.[^.\\/]+$/, '');
const walk = d => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.isFile() ? [path.join(d, e.name)] : []) : [];
const table = f => { const [h, ...r] = C.parseCsv(C.decodeText(fs.readFileSync(f))).filter(x => x.length > 1); return r.map(x => Object.fromEntries(h.map((k, i) => [k, x[i]]))); };
const logs = re => fs.existsSync(REC) ? fs.readdirSync(REC).filter(n => re.test(n.normalize('NFC'))).sort().map(n => path.join(REC, n)) : [];

/* 이미 MYBOX에 라이브 포토로 있는 사진: 정리 계획에서 MYBOX 쪽이 사진+짧은 영상 짝이던 것이 지금 어디 있는지 따라간다 */
function inBox() {
  const out = new Set(), plan = logs(/^계획_.*\.csv$/), step = logs(/^이동기록_.*\.json$/).map(f => new Map(JSON.parse(fs.readFileSync(f, 'utf8')).moves.map(m => [low(m.from), m.to])));
  const cur = p => { for (const m of step) p = m.get(low(p)) || p; return p; };      // 시간 순서로 한 번씩만 따라간다(갔다가 돌아온 파일이 있어서)
  if (!plan.length) throw new Error('정리 계획(기록 폴더의 계획_*.csv)을 찾지 못함');
  const box = low(path.join(H, 'MYBOX_원본')) + path.sep, un = new Map(); for (const f of plan) for (const r of table(f)) if (low(r['지금 자리']).startsWith(box)) { const k = stem(r['지금 자리']), u = un.get(k) || {}; u[MOV.test(r['지금 자리']) ? 'mov' : PIC.test(r['지금 자리']) ? 'pic' : 'etc'] = r; un.set(k, u); }
  for (const u of un.values()) if (u.pic && u.mov) out.add(stem(cur(u.pic['남긴 쪽'] || u.pic['옮길 자리']))); return out;
}
function choose() {
  let how = '따로'; try { how = JSON.parse(fs.readFileSync(path.join(HERE, '설정.json'), 'utf8'))['라이브'] || how; } catch { }
  const box = inBox(), all = fs.readdirSync(TO).flatMap(n => { const d = path.join(TO, n), c = n.normalize('NFC'); return !SKIP.test(c) ? walk(d) : /^0_/.test(c) && fs.statSync(d).isDirectory() ? fs.readdirSync(d).filter(x => /보정본$/.test(x.normalize('NFC'))).flatMap(x => walk(path.join(d, x))) : []; }), pair = new Map(); for (const p of all) { const k = stem(p), u = pair.get(k) || {}; if (PIC.test(p)) u.pic = 1; if (MOV.test(p)) u.mov = 1; pair.set(k, u); }
  const go = [], inb = [], hold = [], zero = [], apart = [], used = new Set(); for (const p of all) { const u = pair.get(stem(p)), live = u.pic && u.mov && (PIC.test(p) || MOV.test(p)), z = fs.statSync(p).size, f = { p, z, r: path.relative(TO, p) }; if (!z) zero.push(f); else if (live && box.has(stem(p))) inb.push(f); else if (live && how === '보류') hold.push(f); else if (live && how === '따로' && MOV.test(p)) { const d = f.r.split(path.sep); f.r = [CLIP, ...d.slice(1)].join(path.sep); if (used.has(low(f.r))) f.r = [CLIP, ...d].join(path.sep); used.add(low(f.r)); apart.push(f); go.push(f); } else if (live && how === '사진만' && MOV.test(p)) hold.push(f); else go.push(f); }
  return { go, inb, hold, zero, how, apart };
}
/* 한 번에 올릴 묶음으로 나누기: 같은 이름의 폴더를 두 번 올리지 않는다(합쳐질지 갈라질지 모르므로). 큰 폴더는 앞부분을 폴더째 올려 자리를 만들고, 나머지는 그 안으로 들어가 올린다 */
function split(files) {
  const root = { name: NAME, f: [], k: new Map() }; for (const f of files) { let n = root; const d = f.r.split(path.sep); for (const s of d.slice(0, -1)) { if (!n.k.has(s)) n.k.set(s, { name: s, f: [], k: new Map() }); n = n.k.get(s); } n.f.push(f); }
  const flat = n => [...n.f, ...[...n.k.values()].flatMap(flat)], Z = l => l.reduce((a, f) => a + f.z, 0), fits = (a, b) => a.length + b.length <= LIM.n && Z(a) + Z(b) <= LIM.z, chunk = l => { const o = [[]]; for (const f of l) { if (o[o.length - 1].length && !fits(o[o.length - 1], [f])) o.push([]); o[o.length - 1].push(f); } return o; };
  const cut = (n, up) => {
    const a = flat(n), here = [...up, n.name]; if (fits([], a)) return [{ at: up, dir: n.name, files: a }];
    const c = n.f.length ? chunk(n.f) : [[]], first = { at: up, dir: n.name, files: c[0] }, rest = c.slice(1).map(l => ({ at: here, files: l }));
    for (const k of [...n.k.values()].sort((x, y) => x.name < y.name ? -1 : 1)) { const all = flat(k); if (fits(first.files, all)) first.files = first.files.concat(all); else { const p = cut(k, here); if (!first.files.length) first.files = p.shift().files; rest.push(...p); } }
    return [first, ...rest];
  };
  return files.length ? cut(root, []) : [];
}
const key = b => [...b.at, b.dir || '(파일)', b.files.length, b.files[0].r].join('/'), title = b => [...b.at, b.dir].filter(Boolean).join('/') + (b.dir ? '' : ' 안에 파일');

/* 올릴 자리로 간다. 들어간 곳에 이미 올린 것이 보이는지 확인하고, 아니면 멈춘다(엉뚱한 곳에 올리지 않게) */
const goTo = (b, done) => async p => { for (let k = 1; ; k++) try { return await walkIn(p, b, done); } catch (e) { if (k === 3) throw e; await sl(3000); } };
const walkIn = async (p, b, done) => {
  await U.home(p); for (let i = 0; i < b.at.length; i++) {
    if (!await U.enter(p, b.at[i])) throw new Error('폴더를 찾지 못함: ' + b.at.slice(0, i + 1).join('/')); const here = b.at.slice(1, i + 1), kid = new Set(done.filter(r => here.every((s, j) => r[j] === s) && r.length > here.length).map(r => r[here.length])); let ok = false;
    for (let k = 0; k < 20 && !ok; k++) { const R = await U.rows(p); ok = R.some(t => [...kid].some(n => t.startsWith(n + ' '))) && (i || !R.some(t => t.startsWith(NAME + ' '))); if (!ok) await sl(500); } if (!ok) throw new Error('들어간 폴더가 맞는지 확인하지 못함: ' + b.at.slice(0, i + 1).join('/'));
  }
};
const layer = p => p.run(() => [...document.querySelectorAll('[class*=upload],[class*=transfer],[class*=layer],[class*=popup],[class*=modal],[role=dialog]')].filter(e => e.getClientRects().length && e.tagName !== 'BUTTON').map(e => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).sort((a, b) => b.length - a.length)[0] || '');
async function wait(p, n) {
  let last = '', t = Date.now(), told = 0, began = false; const t0 = t; for (; ;) {
    await sl(1500); const s = await layer(p), m = /([\d,]+) ?\/ ?([\d,]+) ?개 ?완료/.exec(s), a = m && +m[1].replace(/,/g, ''), b = m && +m[2].replace(/,/g, ''); if (s !== last) { last = s; t = Date.now(); } if (m || /올리는 중/.test(s)) began = true;
    if (!began && Date.now() - t0 > (+process.env.UP_BEGIN || 9e4)) throw Object.assign(new Error('올리는 창이 나오지 않음' + (s ? ': ' + s.slice(0, 80) : '')), { idle: true });
    if (/용량.{0,12}(부족|초과)/.test(s)) throw new Error('MYBOX 용량이 모자람: ' + s.slice(0, 120));
    if (m && b >= n && a === b && Date.now() - t > 2500) { const bad = /(실패)[^\d]{0,6}([\d,]+)|([\d,]+) ?개? ?실패/.exec(s); await U.press(p, U.byText, '창 닫기', 1, /^창 닫기$/).catch(() => { }); return bad ? s.slice(0, 160) : ''; }
    if (Date.now() - told > 3e4 && m) { told = Date.now(); say(`    ${n0(a)} / ${n0(b)}개`); } if (Date.now() - t > (+process.env.UP_STALL || 6e5)) throw new Error('10분 동안 진행이 없음: ' + (s.slice(0, 160) || '올리는 창이 안 보임'));
  }
}
/* 올린 뒤에 MYBOX 목록과 크기로 견준다. 이번에 올린 것(올린 시각이 시작 뒤인 것)만 센다 */
const recent = async (p, since) => { const all = []; for (let s = 0; ; s += 200) { const f = await U.list(p, s); all.push(...f); if (f.length < 200) break; await sl(300); } const day = v => String(v || '').replace(/^(\d{4})(\d\d)(\d\d)T?(\d\d)(\d\d)(\d\d).*/, '$1-$2-$3 $4:$5:$6'), have = new Map(); for (const f of all) if (day(f[3]) >= since) have.set(+f[0], (have.get(+f[0]) || 0) + 1); return have; };
const take = have => f => { const c = have.get(f.z) || 0; if (c) have.set(f.z, c - 1); return !!c; };
async function verify(p, files, since) {
  let miss = files; for (let k = 0; k < 4; k++) {
    const got = take(await recent(p, since)); miss = files.filter(f => !got(f)); if (!miss.length) break; if (k < 3) await sl(+process.env.UP_AGAIN || 2e4);
  } return miss;
}

/* 이 묶음이 이미 조금이라도 올라가 있는지: 같은 이름의 폴더가 보이거나, 앞에 올린 것을 빼고도 크기가 같은 새 파일이 있는지 */
async function there(p, b, before, st) {
  const got = take(await recent(p, st.t0)); before.forEach(got); const n = b.files.filter(got).length; if (!b.dir) return n ? `파일 ${n0(n)}개` : '';
  await goTo(b, st.done.flatMap(d => d.r))(p); const row = (await U.rows(p)).some(r => r.normalize('NFC').startsWith(b.dir.normalize('NFC') + ' ')); return [row && '같은 이름의 폴더', n && `파일 ${n0(n)}개`].filter(Boolean).join(', ');
}
const again = async p => { p.on['Page.javascriptDialogOpening'] = d => { say('    MYBOX가 띄운 창: ' + String(d.message || d.type).slice(0, 80)); p.send('Page.handleJavaScriptDialog', { accept: d.type === 'beforeunload' }).catch(() => { }); }; await p.send('Page.enable'); await p.send('Page.reload'); await sl(+process.env.UP_RELOAD || 8000); await show(p); await U.home(p); };
/* 한 묶음 올리기. 올리기가 시작되지 않았으면 화면을 새로 열고, 아무것도 안 올라간 것을 확인한 뒤에만 다시 한다(세 번까지) */
async function put(p, b, dir, before, st) {
  for (let k = 1; ; k++) try {
    if (/개 ?완료/.test(await layer(p))) { await U.press(p, U.byText, '창 닫기', 1, /^창 닫기$/).catch(() => { }); await sl(1000); if (/개 ?완료/.test(await layer(p))) await again(p); }      // 앞 묶음의 「완료」를 이번 것으로 잘못 보지 않게
    await U.up(p, dir, { files: b.dir ? null : b.files.map(f => f.p), go: goTo(b, st.done.flatMap(d => d.r)), say: () => { }, drop: false }); return await wait(p, b.files.length);
  } catch (e) {
    if (!e.idle || k === 3) throw e; say(`    올리기가 시작되지 않았어요(${e.message}). 화면을 새로 열고 다시 해요.`); await again(p); const t = await there(p, b, before, st); if (t) throw new Error(`이 묶음이 일부 올라가 있어 겹치지 않게 멈춤: ${t}`);
  }
}

async function main() {
  const c = choose(), B = split(c.go), sum = l => `${n0(l.length)}개 ${gb(l.reduce((a, f) => a + f.z, 0))}`; let st = { t0: '', done: [] }; try { st = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { }
  const did = new Set(st.done.map(d => d.k)), todo = B.filter(b => !did.has(key(b))); say(`올릴 것 ${sum(c.go)}, ${B.length}묶음${did.size ? ` (이미 올린 것 ${B.length - todo.length}묶음)` : ''}`); say(`  이미 MYBOX에 라이브 포토로 있어 빼는 것 ${sum(c.inb)}`); if (c.apart.length) say(`  라이브 포토의 짧은 영상은 「${CLIP}」 폴더에 따로: ${sum(c.apart)}`); if (c.hold.length) say(`  폰에만 있던 라이브 포토${c.how === '사진만' ? '의 짧은 영상, 올리지 않는 것' : ', 남겨 둔 것'} ${sum(c.hold)}`); for (const f of c.zero) say('  내용이 비어 빼는 것 ' + f.r);
  if (has('--plan')) { for (const b of B) say(`  ${did.has(key(b)) ? '끝 ' : ''}${title(b)}: ${sum(b.files)}`); return; }
  if (st.done.length && st.done.some(d => !B.some(b => key(b) === d.k)) && !has('--check')) return say('올리기 시작한 뒤에 「사진정리」 폴더가 바뀌었어요. 그대로 이어 올리면 어긋날 수 있어 멈췄어요. 클로드에게 알려 주세요.');
  if (!await U.login(10)) return say('로그인을 기다리다 멈췄어요. 로그인한 뒤 다시 열면 이어서 해요.'); say('로그인 확인'); await sl(3000); const p = await W.open();
  try {
    if (!await show(p)) say('화면이 가려져 있어 느릴 수 있어요. MYBOX 창을 앞에 두면 좋아요.'); await U.home(p);
    if (!has('--check')) {
      if (!st.done.length && (await U.rows(p)).some(r => r.startsWith(NAME + ' '))) return say(`MYBOX에 「${NAME}」 폴더가 이미 있어 올리지 않았어요. 클로드에게 알려 주세요.`);
      const m = /([\d.]+) ?(GB|TB) ?\/ ?([\d.]+) ?(GB|TB)/.exec(await p.run(() => document.body.innerText.replace(/\s+/g, ' '))), need = todo.reduce((a, b) => a + b.files.reduce((x, f) => x + f.z, 0), 0); if (m) { const g = (v, u) => v * (u === 'TB' ? 1024 : 1) * 2 ** 30, free = g(m[3], m[4]) - g(m[1], m[2]); say(`MYBOX 남은 용량 ${gb(free)}, 올릴 것 ${gb(need)}`); if (free < need) return say('용량이 모자라 올리지 않았어요.'); } else say('MYBOX 남은 용량은 화면에서 읽지 못했어요.');
      if (!st.t0) { const d = Date.now(); st.t0 = C.fmtTime((d - new Date(d).getTimezoneOffset() * 6e4) / 1000 - 600); }
      const up = B.filter(b => did.has(key(b))).flatMap(b => b.files); if (st.done.length && todo.length) { const t = await there(p, todo[0], up, st); if (t) return say(`다음에 올릴 「${title(todo[0])}」이 이미 일부 올라가 있어요(${t}). 겹치지 않게 멈췄어요. 클로드에게 알려 주세요.`); }
      for (const [i, b] of todo.entries()) {
        say(`[${B.length - todo.length + i + 1}/${B.length}] ${title(b)}: ${sum(b.files)}`); fs.rmSync(STAGE, { recursive: true, force: true }); let dir = null; const t = Date.now();      // 올리기자리에는 이 프로그램이 만든 이음(하드 링크)만 있다. 지워도 원본은 그대로다
        if (b.dir) { dir = path.join(STAGE, b.dir); const cut = b.at.length; for (const f of b.files) { const q = path.join(dir, ...f.r.split(path.sep).slice(b.at.length ? cut : 0)); fs.mkdirSync(path.dirname(q), { recursive: true }); fs.linkSync(f.p, q); } }
        const bad = await put(p, b, dir, up, st); up.push(...b.files); if (bad) say('    올리다 실패한 것이 있어요: ' + bad);
        const s = (Date.now() - t) / 1000; st.done.push({ k: key(b), r: [...new Set(b.files.map(f => f.r.split(path.sep).slice(0, 3).join('\n')))].map(x => x.split('\n')), bad: bad || undefined }); fs.writeFileSync(STATE, JSON.stringify(st)); say(`    끝, ${Math.round(s)}초 (1초에 ${gb(b.files.reduce((a, f) => a + f.z, 0) / s)})`); if (has('--one')) break;
        if (st.done.length === 1) { const miss = await verify(p, b.files, st.t0); if (miss.length) { for (const f of miss.slice(0, 10)) say('  안 보임: ' + f.r); return say(`첫 묶음을 확인하니 ${n0(b.files.length)}개 가운데 ${n0(miss.length)}개가 MYBOX 목록에 안 보여서 멈췄어요. 클로드에게 알려 주세요.`); } say(`    첫 묶음 확인: ${n0(b.files.length)}개 모두 MYBOX 목록에 있음. 이어서 올려요.`); }
      }
      fs.rmSync(STAGE, { recursive: true, force: true });
    }
    const ks = new Set(st.done.map(d => d.k)), up = B.filter(b => ks.has(key(b))).flatMap(b => b.files), miss = up.length ? await verify(p, up, st.t0) : []; say(`확인: 올린 ${sum(up)} 가운데 MYBOX 목록에 있는 것 ${n0(up.length - miss.length)}개, 안 보이는 것 ${n0(miss.length)}개`); for (const f of miss.slice(0, 30)) say('  안 보임: ' + f.r);
    say(B.every(b => ks.has(key(b))) ? '모두 올렸어요.' : `남은 묶음 ${B.filter(b => !ks.has(key(b))).length}개. 다시 열면 이어서 올려요.`); await U.home(p);
  } finally { p.close(); }
}
if (require.main === module) main().then(() => process.exit(0), e => { say('멈췄어요: ' + (e && e.message || e)); process.exit(1); });
module.exports = { split, inBox, choose, wait, layer, again };
