/* MYBOX 마무리.  네이버에 로그인한 뒤 「MYBOX_마무리.cmd」를 더블클릭하면 아래를 차례로 한다. 멈춰도 다시 열면 이어서 한다
   ① 남은 것만 휴지통으로(하나 먼저 보내 휴지통에 있는지 본다)  ② 휴지통이 용량을 차지하는지, 며칠 보관하는지 화면에서 읽기
   ③ MYBOX에 남은 파일을 끝까지 읽어 PC와 견주기(compare.py)     ④ 영상 10개를 내려받아 처음부터 끝까지 재생되는지, PC 것과 똑같은지 보기
   하지 않는 일: 휴지통 비우기, 영구 삭제, 옮기기, 공유. 쿠키와 로그인 정보는 읽지 않는다.  --home <집 폴더>  --no-send  휴지통으로 보내지 않고 ②부터 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js'), F = require('./folders.js'), C = require('./core.js');
const has = k => process.argv.includes(k), hi = process.argv.indexOf('--home'), H = hi > 0 ? path.resolve(process.argv[hi + 1]) : os.homedir(), D = path.join(H, '사진분류'), REC = path.join(D, 'MYBOX지운기록.jsonl'), LOG = path.join(D, '마무리.log'), OUT = path.join(D, '마무리결과.json'), sl = ms => new Promise(r => setTimeout(r, ms)), nf = s => String(s).normalize('NFC');
const say = (...a) => { const s = a.join(' '); console.log(s); try { fs.appendFileSync(LOG, new Date().toLocaleString('ko-KR') + '  ' + s + '\n'); } catch { } }, R = {}, keep = (k, v) => { R[k] = v; fs.writeFileSync(OUT, JSON.stringify(R, null, 1)); }, g2 = b => (b / 2 ** 30).toFixed(2) + 'GB';
const list = () => JSON.parse(fs.readFileSync(path.join(D, 'MYBOX지울목록.json'), 'utf8')).flatMap(g => g.files.map(f => [...g.at, nf(f.n)].join('/'))), sent = () => new Set(fs.existsSync(REC) ? fs.readFileSync(REC, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(x => x.ok).flatMap(x => x.n.map(n => [...x.at, nf(n)].join('/'))) : []);
const child = (...a) => cp.spawnSync(process.execPath, [path.join(__dirname, 'clean.js'), '--home', H, ...a], { stdio: 'inherit' }).status;

/* 보내기 전에: 지울 것마다 PC에 파일이 있고, 짝 맞춤 확인(check.py)에서 이상한 것이 없었는지 */
function gate() {
  const [h, ...r] = C.parseCsv(C.decodeText(fs.readFileSync(path.join(D, 'MYBOX지울목록.csv')))).filter(x => x.length > 1), k = n => h.indexOf(n), go = r.filter(x => x[k('지움')] === '예'), lost = go.filter(x => x[k('까닭')] !== '시험올리기' && !fs.existsSync(x[k('PC에 있는 곳')]));
  if (go.length !== list().length || lost.length) throw new Error(`지울 목록이 PC와 맞지 않음(목록 ${list().length}, 표 ${go.length}, PC에 없는 것 ${lost.length})`); if (list().some(x => x.startsWith('웨딩/'))) throw new Error('지울 목록에 웨딩이 있음');
  const b = path.join(H, '사진정리', '기록'), c = fs.readdirSync(b).filter(n => nf(n).startsWith('확인_')).sort().pop(), t = c ? fs.readFileSync(path.join(b, c, '확인.txt'), 'utf8') : ''; if (!/이상한 것 0개/.test(t)) throw new Error('짝 맞춤 확인(check.py) 결과가 깨끗하지 않아 보내지 않음');
}
/* 화면이 스스로 부르는 용량 답을 옆에서 읽는다(따로 요청하지 않는다. 답의 숫자만 본다) */
async function quota(p, act) {
  const got = {}, ids = new Map(); p.on['Network.responseReceived'] = d => { try { const u = new URL(d.response.url); if (u.hostname === 'api.mybox.naver.com' && u.pathname.startsWith('/api/v1/user/quota/')) ids.set(d.requestId, u.pathname.split('/').pop()); } catch { } };
  p.on['Network.loadingFinished'] = d => { const n = ids.get(d.requestId); if (n) p.send('Network.getResponseBody', { requestId: d.requestId }).then(b => { const flat = {}, go = (o, k) => { for (const [a, v] of Object.entries(o || {})) if (v && typeof v === 'object') go(v, k + a + '.'); else if (typeof v === 'number' || /^\d+$/.test(String(v))) flat[k + a] = +v; }; go(JSON.parse(b.base64Encoded ? Buffer.from(b.body, 'base64') : b.body), ''); got[n] = flat; }).catch(() => { }); };
  await p.send('Network.enable'); await act(); for (let i = 0; i < 20 && !(got.basic && i > 8); i++) await sl(500); await p.send('Network.disable'); return got;
}
const reload = async p => { p.on['Page.javascriptDialogOpening'] = d => p.send('Page.handleJavaScriptDialog', { accept: d.type === 'beforeunload' }).catch(() => { }); await p.send('Page.enable'); await p.send('Page.reload'); await sl(+process.env.MYBOX_RELOAD || 8000); await show(p); };
const bar = p => p.run(() => (/[\d.,]+ ?[MGT]B ?\/ ?[\d.,]+ ?[MGT]B/.exec(document.body.innerText.replace(/\s+/g, ' ')) || [''])[0]);
/* 휴지통 보기만 한다. 줄을 고르거나 단추를 누르지 않는다 */
async function bin(p, name) {
  await p.run(() => document.querySelector('a.link_trash').click()); let r = []; for (let i = 0; i < 25; i++) { await sl(700); r = await p.run(() => [...document.querySelectorAll('li.row')].map(r => (r.title || r.innerText).normalize('NFC'))); if (!name || r.some(x => x.includes(name))) break; }
  const note = await p.run(() => [...new Set([...document.querySelectorAll('p,span,strong,em,div,li,button')].filter(e => e.getClientRects().length && !e.closest('li.row') && [...e.childNodes].some(n => n.nodeType === 3 && /휴지통|\d+ ?일|보관|자동.{0,6}삭제|용량/.test(n.textContent))).map(e => e.innerText.replace(/\s+/g, ' ').trim()).filter(t => t.length < 160))].slice(0, 12));
  return { 있음: !!name && r.some(x => x.includes(name)), 줄: r.length, 안내: note, 용량: await bar(p) };
}
/* 폴더마다 목록 주소(읽기)만 불러 끝까지 읽는다 */
async function tree(p) {
  await p.run(() => { performance.setResourceTimingBufferSize(3000); performance.clearResourceTimings(); }); if (!await F.into(p, [])) throw new Error('맨 위 폴더에 들어가지 못함'); await sl(1500);
  const base = await p.run(() => performance.getEntriesByType('resource').map(e => e.name).filter(n => { const x = new URL(n); return x.hostname === 'api.mybox.naver.com' && x.pathname === '/service/v2/file/list'; }).pop()); if (!base) throw new Error('목록 주소를 못 봄');
  const read = (key, from) => p.run(async (u, key, from) => {
    const find = o => { if (Array.isArray(o)) return o.length && o[0] && typeof o[0] === 'object' && 'resourceKey' in o[0] ? o : null; if (o && typeof o === 'object') for (const v of Object.values(o)) { const r = find(v); if (r) return r; } return null; }, x = new URL(u), out = [], row = +x.searchParams.get('pagingRow') || 200; if (key) x.searchParams.set('resourceKey', key);
    for (let s = from; s < 60000; s += row) { x.searchParams.set('startNum', s); let r; for (let k = 0; k < 3; k++) { r = await fetch(x, { method: 'GET', credentials: 'include', redirect: 'error', headers: { Accept: 'application/json' } }); if (r.ok) break; await new Promise(q => setTimeout(q, 5000 * (k + 1))); } if (!r.ok) return { why: '답 ' + r.status }; const l = find(await r.json()) || []; out.push(...l.map(o => ({ p: o.resourcePath, z: +o.resourceSize || 0, k: o.resourceKey, dir: /folder|collection/i.test(String(o.resourceType)) }))); if (l.length < row) break; await new Promise(q => setTimeout(q, 250)); } return { out };
  }, base, key, from);
  const all = [], todo = [{ key: '', at: '/' }], seen = new Set(); all.dirs = new Set(); all.keys = new Map(); let t = Date.now(), n = 0;
  while (todo.length) {
    const d = todo.shift(), r = await read(d.key, 0); if (!r.out) throw new Error(`목록을 읽지 못함 ${d.at}: ${r.why}`); n++;
    for (const x of r.out) { const q = nf(x.p || ''); if (!q.startsWith(d.at)) throw new Error(`엉뚱한 폴더의 목록이 옴: ${d.at} → ${q.slice(0, 60)}`); if (seen.has(x.k)) continue; seen.add(x.k); if (x.dir) { todo.push({ key: x.k, at: q.replace(/\/?$/, '/') }); const w = q.split('/').filter(Boolean).join('/'); all.dirs.add(w); all.keys.set(w, x.k); } else all.push({ p: q.split('/').filter(Boolean), z: x.z }); }
    if (Date.now() - t > 2e4) { t = Date.now(); say(`  MYBOX 읽는 중: 폴더 ${n}곳, 파일 ${all.length.toLocaleString()}개`); } await sl(120);
  }
  fs.writeFileSync(path.join(D, 'MYBOX남은목록.json'), JSON.stringify(all)); say(`MYBOX에 있는 파일 ${all.length.toLocaleString()}개 ${g2(all.reduce((a, x) => a + x.z, 0))}, 폴더 ${n}곳`); return all;
}
const sha = f => new Promise((r, j) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', b => h.update(b)).on('error', j).on('end', () => r(h.digest('hex'))); });
/* 영상 10개: 크기가 고루 섞이게 고르고, 하나씩 「내려받기」 해서 끝까지 풀어 본다 */
async function videos(p, all) {
  const M = JSON.parse(fs.readFileSync(path.join(D, '올린목록_20261223.json'), 'utf8')), pc = new Map(M.up.map(u => ['사진정리', ...nf(u.r).split(/[\\/]/)].join('/')).map((k, i) => [k, M.up[i].p])), V = all.filter(x => /\.(mov|mp4|m4v)$/i.test(x.p[x.p.length - 1]) && x.p[0] === '사진정리' && x.z > 0 && x.z < 2e8 && fs.existsSync(pc.get(x.p.join('/')) || '')).sort((a, b) => a.z - b.z);
  const even = (l, n) => l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.round((i + 0.5) * l.length / n - 0.5)]), clip = V.filter(x => x.p[1] === '라이브영상'), real = V.filter(x => x.p[1] !== '라이브영상'), a = even(real, 8), S = [...a, ...even(clip, 10 - a.length)], dir = path.join(D, '재생확인', String(Date.now())), out = []; fs.mkdirSync(dir, { recursive: true });
  await p.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true }); let st = {}; p.on['Browser.downloadProgress'] = d => { st = d; };
  for (const x of S) {
    const at = x.p.slice(0, -1), n = x.p[x.p.length - 1], o = { 이름: n, 폴더: at.join('/'), 크기: x.z }; out.push(o); try {
      if (!await F.into(p, at)) throw new Error('폴더에 들어가지 못함'); let hit = false; for (let page = 1; !hit; page++) { hit = (await F.look(p)).some(r => nf(r.n) === n); if (!hit && !await F.next(p, page)) break; } if (!hit) throw new Error('화면에서 못 찾음');
      await p.run(n => { for (const r of document.querySelectorAll('li.row')) { const c = r.querySelector('input[type=checkbox]'), w = r.title.normalize('NFC') === n; if (c && c.checked !== w) (r.querySelector('label.input_check') || c).click(); } }, n); await sl(600); const on = await p.run(() => [...document.querySelectorAll('li.row')].filter(r => (r.querySelector('input[type=checkbox]') || {}).checked).map(r => r.title.normalize('NFC'))); if (on.length !== 1 || on[0] !== n) throw new Error('고르기가 어긋남');
      st = {}; const had = new Set(fs.readdirSync(dir)); if (!await U.press(p, U.byText, '내려받기', 1, /^내려받기$/)) throw new Error('「내려받기」 단추를 못 찾음'); let f = ''; for (let i = 0; i < 300; i++) { await sl(1000); f = fs.readdirSync(dir).find(y => !had.has(y) && !y.endsWith('.crdownload')); if (f && fs.statSync(path.join(dir, f)).size === x.z) break; if (st.state === 'canceled') throw new Error('내려받기가 끊김'); f = ''; } if (!f) throw new Error('5분 안에 다 받지 못함'); f = path.join(dir, f);
      o['PC와 똑같음'] = await sha(f) === await sha(pc.get(x.p.join('/'))); const r = cp.spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-stats', '-i', f, '-map', '0:v:0', '-map', '0:a:0?', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }), t = (r.stderr || '').match(/time=(\d+):(\d+):([\d.]+)/g), last = t && /(\d+):(\d+):([\d.]+)/.exec(t[t.length - 1]); o.초 = last ? Math.round(+last[1] * 3600 + +last[2] * 60 + +last[3]) : 0; const e = (r.stderr || '').split(/[\r\n]+/).filter(l => l && !/^(frame|size)=|to muxer/.test(l.trim())); o.재생됨 = r.status === 0 && !e.length && last !== null && last !== undefined; if (e.length) o.오류 = e[0].slice(0, 160);
    } catch (e) { o.오류 = e.message; o.재생됨 = false; } say(`  영상 ${out.length}/${S.length} ${o.재생됨 ? '재생됨' : '안 됨'}${o['PC와 똑같음'] ? ', PC 것과 똑같음' : ''} ${o.초 || 0}초 ${(x.z / 1e6).toFixed(1)}MB ${n.slice(0, 40)} ${o.오류 || ''}`);
  }
  await U.home(p).catch(() => { }); return out;
}
async function main() {
  say('시작'); if (!await U.login(10)) return say('로그인을 기다리다 멈췄어요. 로그인한 뒤 다시 열면 돼요.'); await sl(3000); let p = await W.open(), all = list(), was = sent(); say(`지울 목록 ${all.length}개: 휴지통으로 간 것 ${all.filter(x => was.has(x)).length}개, 남은 것 ${all.filter(x => !was.has(x)).length}개`); keep('시작할 때', { 목록: all.length, 간것: all.filter(x => was.has(x)).length });
  try { const q = await quota(p, () => reload(p)), b = await bar(p); keep(has('--no-send') || was.size ? '용량(이어서)' : '용량(보내기 전)', { 화면: b, 답: q }); say('MYBOX 용량', b, JSON.stringify(q)); } finally { p.close(); }
  if (!has('--no-send') && all.some(x => !was.has(x))) {
    gate(); if (!was.size) {
      if (child('--only', '시험올리기', '--one') || !sent().size) return say('첫 시험에서 멈춤. 나머지는 보내지 않았어요.'); p = await W.open(); let b; try { b = await bin(p, [...sent()][0].split('/').pop()); await U.home(p); } finally { p.close(); } keep('휴지통(첫 하나)', b); say('휴지통 확인', JSON.stringify(b)); if (!b.있음) return say('휴지통에 들어간 것을 확인하지 못해 나머지는 보내지 않았어요.');
    }
    const c = child(); was = sent(); keep('보낸 뒤', { 간것: all.filter(x => was.has(x)).length, 남은것: all.filter(x => !was.has(x)).length }); say(`휴지통으로 간 것 ${R['보낸 뒤'].간것}개, 남은 것 ${R['보낸 뒤'].남은것}개`); if (c) return say('보내다 멈췄어요. 다시 열면 남은 것부터 이어서 해요.');
  }
  p = await W.open(); try {
    const q = await quota(p, () => reload(p)); keep('용량(보낸 뒤)', { 화면: await bar(p), 답: q }); keep('휴지통', await bin(p, '')); say('보낸 뒤 용량', R['용량(보낸 뒤)'].화면, JSON.stringify(q)); say('휴지통 안내', JSON.stringify(R['휴지통'].안내)); await U.home(p);
    const t = await tree(p), now = new Set(t.map(x => x.p.join('/'))); keep('지울 목록 가운데 MYBOX에 아직 보이는 것', all.filter(x => now.has(x)).length); say('지울 목록 가운데 아직 보이는 것', R['지울 목록 가운데 MYBOX에 아직 보이는 것'] + '개');
    const r = cp.spawnSync(process.env.PYTHON || 'python', ['-I', '-X', 'utf8', path.join(__dirname, 'compare.py'), H], { encoding: 'utf8', maxBuffer: 1 << 26 }); keep('PC와 대조', (r.stdout || '') + (r.status ? '\n오류 ' + (r.stderr || '').slice(-600) : '')); say('\n' + R['PC와 대조']);
    keep('영상 10개', await videos(p, t)); const v = R['영상 10개']; say(`영상 ${v.length}개 가운데 재생됨 ${v.filter(x => x.재생됨).length}개, PC 것과 똑같음 ${v.filter(x => x['PC와 똑같음']).length}개`); keep('끝', new Date().toISOString()); say('모두 끝났어요. 클로드에게 「끝났어」라고 해 주세요.');
  } finally { p.close(); }
}
if (require.main === module) main().then(() => process.exit(0), e => { say('멈췄어요: ' + (e && e.message || e)); process.exit(1); });
module.exports = { tree, quota, reload, bar, bin };
