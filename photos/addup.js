/* 새로 넣은 사진만 MYBOX에 더해 올리기.  「MYBOX_더올리기.cmd」를 더블클릭하면 이것이 돈다. 멈춰도 다시 열면 이어서 한다
   MYBOX 목록을 끝까지 읽어 PC의 「사진정리」와 견주고, 없는 것만 같은 자리의 폴더에 올린다(없는 폴더는 만든다). 있는 것은 건드리지 않는다
   node addup.js --plan   전에 읽어 둔 목록으로 올릴 것만 보여 준다(아무것도 올리지 않는다)        --home <집 폴더>
   올리는 것: add.js가 넣은 것(더하기기록)과, 전에 올렸는데 MYBOX에 안 보이는 것(올린목록). 그 밖에 없는 것은 알리기만 한다
   같은 자리에 이름은 같고 크기가 다른 것이 있으면 올리지 않고 알린다. 다 올린 뒤 다시 읽어 이름과 크기를 견준다
   하지 않는 일: 지우기·옮기기·공유. 쿠키와 로그인 정보는 읽지 않는다 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js'), F = require('./folders.js'), L = require('./upload.js'), E = require('./finish.js');
const has = k => process.argv.includes(k), hi = process.argv.indexOf('--home'), H = hi > 0 ? path.resolve(process.argv[hi + 1]) : os.homedir(), TO = path.join(H, '사진정리'), REC = path.join(TO, '기록'), D = path.join(H, '사진분류'), LIST = path.join(D, '올린목록_20261223.json'), LOG = path.join(D, '더올리기.log'), OUT = path.join(D, '더올리기결과.json'), NAME = '사진정리';
const LIM = { n: +process.env.UP_N || 600, z: +process.env.UP_Z || 3e9 }, sl = ms => new Promise(r => setTimeout(r, ms)), n0 = n => n.toLocaleString('ko-KR'), nf = s => String(s).normalize('NFC'), key = s => nf(s).toLowerCase(), size = l => l.reduce((a, f) => a + f.z, 0), gb = b => b >= 1e9 ? (b / 1e9).toFixed(2) + 'GB' : (b / 1e6).toFixed(1) + 'MB', sum = l => `${n0(l.length)}개 ${gb(size(l))}`;
const say = (...a) => { const s = a.join(' '); console.log(s); try { fs.appendFileSync(LOG, new Date().toLocaleString('ko-KR') + '  ' + s + '\n'); } catch { } }, at = f => [NAME, ...nf(f.r).split(/[\\/]/)];

/* PC에 있어야 할 것(files)과 MYBOX에 있는 것(all)을 견준다. mine: 이번에 올려도 되는 것의 PC 자리 */
function lack(files, all, mine) {
  const have = new Map(all.map(x => [key(x.p.join('/')), x.z])), todo = [], clash = [], other = []; let ok = 0;
  for (const f of files) { const z = have.get(key(at(f).join('/'))); if (z === f.z) ok++; else if (z !== undefined) clash.push({ ...f, box: z }); else (mine.has(key(f.p)) ? todo : other).push(f); } return { todo, clash, other, ok };
}
/* MYBOX에 있는 가장 깊은 폴더를 찾아, 폴더가 있으면 그 안에 파일로, 없으면 「만들 폴더」(dir)로 묶는다 */
function group(todo, dirs) {
  const G = new Map(), D2 = new Set([...dirs].map(key)); for (const f of [...todo].sort((a, b) => a.r < b.r ? -1 : 1)) {
    const d = at(f); let i = d.length - 1; while (i > 0 && !D2.has(key(d.slice(0, i).join('/')))) i--; if (!i) throw new Error(`MYBOX에 「${NAME}」 폴더가 없음`);
    const dir = i === d.length - 1 ? null : d[i], k = d.slice(0, i).join('/') + '|' + (dir || ''), l = G.get(k) || [{ at: d.slice(0, i), dir, files: [] }]; let b = l[l.length - 1];
    if (b.files.length && (b.files.length >= LIM.n || size(b.files) + f.z > LIM.z)) { if (!dir) l.push(b = { at: b.at, dir, files: [] }); }      // 만들 폴더는 나누지 않는다. 만든 뒤에 다시 묶을 때 나뉜다
    b.files.push(f); G.set(k, l);
  } return [...G.values()].flat();
}
const kidsOf = all => { const K = new Map(), put = d => { for (let i = 1; i < d.length; i++) { const k = d.slice(0, i).join('/'); if (!K.has(k)) K.set(k, new Set()); K.get(k).add(d[i]); } }; for (const x of all) put(x.p); for (const d of all.dirs || []) put(d.split('/')); K.put = put; K.keys = all.keys || new Map(); return K; };
/* 올릴 폴더로 간다. 보이는 이름이 모두 그 폴더에 있어야 할 것일 때만 맞다고 본다. 비어 있는 폴더면, 화면이 마지막으로 부른 목록이 그 폴더의 것인지 본다 */
const lastList = p => p.run(() => [performance.getEntriesByType('resource').map(e => new URL(e.name)).filter(u => u.hostname === 'api.mybox.naver.com' && u.pathname === '/service/v2/file/list').map(u => u.searchParams.get('resourceKey')).pop() || '', new URL(location.href).searchParams.get('resourceKey') || '']);
const goTo = (b, K) => async p => {
  const name = b.at.join('/'); if (!K.has(name)) {
    for (let k = 1; ; k++) { await p.run(() => { performance.setResourceTimingBufferSize(5000); performance.clearResourceTimings(); }); if (!await F.into(p, b.at)) throw new Error('폴더에 들어가지 못함: ' + name); await sl(1500); const l = await lastList(p), n = (await F.look(p)).length; if (!n && l.includes(K.keys.get(name))) return; if (k === 3) throw Object.assign(new Error(`비어 있는 폴더에 들어간 것을 확인하지 못함: ${name} (줄 ${n}, 목록 ${l[0] ? '다름' : '안 보임'}, 주소 ${l[1] ? '다름' : '안 보임'})`), { skip: true }); }
  }
  for (let k = 1; ; k++) {
    if (!await F.into(p, b.at)) throw new Error('폴더에 들어가지 못함: ' + b.at.join('/')); const s = K.get(b.at.join('/')) || new Set(); let odd = '줄이 안 보임';
    for (let i = 0; i < 12; i++) { const r = (await F.look(p)).map(x => nf(x.n)), x = r.find(n => !s.has(n)); if (r.length && x === undefined) return; if (r.length) odd = x; await sl(500); } if (k === 3) throw new Error(`들어간 폴더가 맞는지 확인하지 못함: ${b.at.join('/')} (${odd})`);
  }
};
/* 새 폴더 만들기: 「새 폴더」 단추 → 이름 칸 → 확인. 폴더째 올리기가 반응하지 않을 때가 있어 폴더를 먼저 만들고 그 안에 파일로 올린다. 같은 이름이 이미 있으면 만들지 않는다 */
async function mkdir(p, at2, name, K) {
  await goTo({ at: at2 }, K)(p); const row = async () => (await F.look(p)).find(x => x.dir && nf(x.n) === name), full = at2.join('/'), done = x => { if (!K.has(full)) K.set(full, new Set()); K.get(full).add(name); K.keys.set(full + '/' + name, x.d.resourceKey); }; let x = await row(); if (x) return done(x);
  const btn = () => { const t = e => (e.innerText || e.title || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim(), e = [...document.querySelectorAll('button,a,[role=button]')].filter(e => e.getClientRects().length && !e.closest('li.row') && /^새 ?폴더( ?(만들기|추가|생성))?$/.test(t(e)))[0]; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const fail = async why => { const d = await p.run(() => ({ 단추: [...document.querySelectorAll('button,a,[role=button]')].filter(e => e.getClientRects().length && !e.closest('li.row')).map(e => (e.innerText || e.title || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 20) + '<' + String(e.className).slice(0, 40) + '>').slice(0, 60), 칸: [...document.querySelectorAll('input:not([type=checkbox]):not([type=file]),textarea,[contenteditable=true]')].filter(e => e.getClientRects().length).map(e => { let q = e; for (let i = 0; i < 4 && q.parentElement; i++) q = q.parentElement; return q.outerHTML.replace(/<svg.*?<\/svg>/gs, '').replace(/\s+/g, ' ').slice(0, 1200); }).slice(-2) })).catch(() => ({})); say('    새 폴더를 만들지 못함: ' + why + ' ' + JSON.stringify(d)); for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }).catch(() => { }); throw Object.assign(new Error('새 폴더를 만들지 못함: ' + why), { skip: true }); };
  await p.run(() => document.querySelectorAll('input,textarea').forEach(e => { if (e.getClientRects().length) e.dataset.before = 1; else delete e.dataset.before; })); if (!await U.press(p, btn, null, 1, /^새 ?폴더( ?(만들기|추가|생성))?$/).catch(e => fail(e.message))) await fail('「새 폴더」 단추가 없음');
  const box = () => { const l = [...document.querySelectorAll('input,textarea')].filter(e => e.getClientRects().length && !e.dataset.before && !/checkbox|radio|file|hidden|search/.test(e.type)); if (l.length !== 1) return l.length; l[0].focus(); l[0].select(); return 'ok'; }; let b = 0; for (let i = 0; i < 20 && b !== 'ok'; i++) { await sl(250); b = await p.run(box); } if (b !== 'ok') await fail('이름 칸이 하나가 아님 ' + b);
  await p.send('Input.insertText', { text: name }); await sl(300); const v = await p.run(() => document.activeElement.value); if (nf(v || '') !== name) await fail('이름이 다르게 적힘: ' + v);
  const ok = await p.run(() => { for (let e = document.activeElement.parentElement; e && e !== document.body; e = e.parentElement) { const l = [...e.querySelectorAll('button,a')].filter(b => b.getClientRects().length && /^(확인|만들기|생성|저장|완료)$/.test((b.innerText || '').trim())); if (l.length === 1) { l[0].click(); return true; } if (l.length) return false; } return false; });
  if (!ok) for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
  for (let i = 0; i < 30 && !x; i++) { await sl(500); x = await row(); } if (!x) { await F.into(p, at2); x = await row(); } if (!x) await fail('만든 폴더가 목록에 안 보임'); done(x); await sl(500);
}
async function put(p, b, K) {
  if (/개 ?완료/.test(await L.layer(p))) { await U.press(p, U.byText, '창 닫기', 1, /^창 닫기$/).catch(() => { }); await sl(1000); if (/개 ?완료/.test(await L.layer(p))) await L.again(p); }
  await U.up(p, null, { files: b.files.map(f => f.p), go: goTo(b, K), say: () => { }, drop: false }); const bad = await L.wait(p, b.files.length); for (const f of b.files) K.put(at(f)); return bad;
}
/* 첫 묶음이 정말 그 폴더에 들어갔는지 화면에서 본다 */
async function seen(p, b) {
  const want = b.files.map(f => at(f).pop()); let miss = want; for (let k = 0; k < 4 && miss.length; k++) { if (k) await sl(+process.env.UP_AGAIN || 8000); if (!await F.into(p, b.at)) continue; const r = new Set(); for (let page = 1; ; page++) { const l = await F.look(p); l.forEach(x => r.add(nf(x.n))); if (l.length < F.PAGE || !await F.next(p, page)) break; } miss = want.filter(n => !r.has(n)); } return miss;
}
const read = () => JSON.parse(fs.readFileSync(LIST, 'utf8')), mine = () => new Set([...read().up.map(u => key(u.p)), ...fs.readdirSync(REC).filter(n => /^더하기기록_.*\.json$/.test(nf(n))).flatMap(n => JSON.parse(fs.readFileSync(path.join(REC, n), 'utf8')).add.map(a => key(path.join(TO, ...a.r.split('/')))))]);
const tell = r => { say(`PC에서 고른 것 가운데 MYBOX에 이미 있는 것 ${n0(r.ok)}개, 올릴 것 ${sum(r.todo)}`); if (r.clash.length) say(`  같은 자리에 크기가 다른 것이 있어 올리지 않는 것 ${sum(r.clash)}: ${r.clash.slice(0, 5).map(f => f.r).join(', ')}`); if (r.other.length) say(`  이번에 올릴 것이 아니지만 MYBOX에 없는 것 ${sum(r.other)}: ${r.other.slice(0, 5).map(f => f.r).join(', ')}`); };

async function main() {
  const files = L.choose().go, M = mine(); if (has('--plan')) {
    const all = JSON.parse(fs.readFileSync(path.join(D, 'MYBOX남은목록.json'), 'utf8')), r = lack(files, all, M), B = group(r.todo, new Set(all.flatMap(x => x.p.slice(0, -1).map((_, i) => x.p.slice(0, i + 1).join('/'))))); tell(r); say(`묶음 ${B.length}개`); for (const b of B) say(`  ${b.at.join('/')}${b.dir ? ' 에 새 폴더 ' + b.dir : ''}: ${sum(b.files)}`); return;
  }
  say('시작'); if (!await U.login(10)) return say('로그인을 기다리다 멈췄어요. 로그인한 뒤 다시 열면 돼요.'); say('로그인 확인'); await sl(3000); const p = await W.open(), res = { 시작: new Date().toISOString() }, keep = () => fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
  try {
    if (!await show(p)) say('화면이 가려져 있어 느릴 수 있어요.'); let last = Infinity, idle = 0, first = true, total = 0, r, stuck = '';
    for (let pass = 1; ; pass++) {
      say(pass === 1 ? 'MYBOX에 지금 있는 것을 읽어요(몇 분 걸려요).' : '올린 뒤 MYBOX를 다시 읽어 견줘요.'); const all = await E.tree(p), K = kidsOf(all); r = lack(files, all, M); tell(r); if (pass === 1) { res.처음 = { 올릴것: r.todo.length, 크기: size(r.todo) }; total = r.todo.length; } res.남은것 = r.todo.length; res.크기다름 = r.clash.map(f => f.r); res.그밖에없는것 = r.other.map(f => f.r); keep();
      if (!r.todo.length) break; if (stuck) { for (const f of r.todo.slice(0, 20)) say('  못 올린 것: ' + f.r); say('건너뛴 묶음이 있어요(' + stuck + '). 클로드에게 알려 주세요.'); break; } if (r.todo.length >= last && !idle) { for (const f of r.todo.slice(0, 20)) say('  안 올라가는 것: ' + f.r); say('다시 올려도 늘지 않아 멈췄어요. 클로드에게 알려 주세요.'); break; } last = r.todo.length;
      const m = /([\d.,]+) ?([MGT])B? ?\/ ?([\d.,]+) ?([MGT])B?/.exec(await E.bar(p)), g = (v, u) => +v.replace(/,/g, '') * 2 ** ({ M: 20, G: 30, T: 40 })[u]; if (m) { const free = g(m[3], m[4]) - g(m[1], m[2]); say(`MYBOX 남은 자리 ${gb(free)}, 올릴 것 ${gb(size(r.todo))}`); if (free < size(r.todo)) { say('자리가 모자라 올리지 않았어요.'); break; } }
      const full = b => K.has(b.at.join('/')), G = group(r.todo, all.dirs), B = [...G.filter(b => b.dir), ...G.filter(b => !b.dir && !full(b)), ...G.filter(b => !b.dir && full(b))], few = B.filter(b => !b.dir && full(b)).sort((a, b) => K.get(a.at.join('/')).size - K.get(b.at.join('/')).size)[0]; if (first && few) B.unshift(...B.splice(B.indexOf(few), 1)); let n = 0, broke = false;
      for (let i = 1; B.length; i++) {
        const b = B.shift(), t = Date.now(), name = b.at.slice(1).join('/'); say(`[${i}/${i + B.length}] ${name}${b.dir ? ' 에 새 폴더 ' + b.dir : ''}: ${sum(b.files)}`); let bad = '';
        try { if (b.dir) { if (stuck) { say('    건너뜀'); continue; } await mkdir(p, b.at, b.dir, K); all.dirs.add([...b.at, b.dir].join('/')); B.unshift(...group(b.files, all.dirs)); say('    폴더를 만들었어요.'); continue; } bad = await put(p, b, K); idle = 0; if (bad) say('    올리다 실패한 것이 있어요: ' + bad); }
        catch (e) { if (e.skip) { stuck = e.message; say('    건너뛰고 다음 것부터 해요: ' + e.message.slice(0, 200)); await L.again(p); continue; } if (!e.idle || ++idle > 3) throw e; say(`    올리기가 시작되지 않았어요(${e.message}). 화면을 새로 열고, 무엇이 올라갔는지 다시 읽은 뒤 이어서 해요.`); await L.again(p); broke = true; break; }
        n += b.files.length; say(`    끝, ${Math.round((Date.now() - t) / 1000)}초, 모두 ${n0(n)} / ${n0(r.todo.length)}개`); res.이번에올린것 = n; keep();
        if (first) { const miss = await seen(p, b); if (miss.length) throw new Error(`첫 묶음을 그 폴더에서 확인하지 못함(${miss.length}개): ${miss.slice(0, 3).join(', ')}`); say('    첫 묶음이 그 폴더에 있는 것을 확인했어요. 이어서 올려요.'); first = false; }
      } if (!broke) idle = 0;
    }
    const J = read(), old = new Set(J.up.map(u => key(u.p))), miss = new Set([...r.todo, ...r.clash, ...r.other].map(f => key(f.p))), neu = files.filter(f => !old.has(key(f.p)) && M.has(key(f.p)) && !miss.has(key(f.p))); if (neu.length) { J.up.push(...neu.map(f => ({ r: f.r, p: f.p, z: f.z }))); fs.writeFileSync(LIST, JSON.stringify(J)); }
    const q = cp.spawnSync(process.env.PYTHON || 'python', ['-I', '-X', 'utf8', path.join(__dirname, 'compare.py'), H], { encoding: 'utf8', maxBuffer: 1 << 26 }); res.대조 = (q.stdout || '') + (q.status ? '\n오류 ' + (q.stderr || '').slice(-600) : ''); say('\n' + res.대조); res.용량 = await E.bar(p); res.끝 = new Date().toISOString(); keep(); await U.home(p).catch(() => { });
    say(r.todo.length ? `아직 못 올린 것 ${sum(r.todo)}. 다시 열면 이어서 해요.` : `모두 올렸고 이름과 크기가 맞아요(처음에 없던 ${n0(total)}개). 클로드에게 「끝났어」라고 해 주세요.`);
  } finally { p.close(); }
}
if (require.main === module) main().then(() => process.exit(0), e => { say('멈췄어요: ' + (e && e.message || e)); process.exit(1); });
module.exports = { lack, group, kidsOf };
