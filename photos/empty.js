/* MYBOX 휴지통: 정한 폴더에서 버려진 것만 되살리고, 되살아난 것을 확인한 뒤 나머지를 비운다(비우면 되돌릴 수 없다. 사용자가 좋다고 한 뒤에만 --go)
   node empty.js --back <폴더 경로> --count <개수> [--go] [--home 폴더]      --go가 없으면 몇 개인지 보기만
   지키는 것: ① 사용자에게 보여 준 목록(휴지통목록.json)에 없는 것이 휴지통에 있으면 멈춘다  ② 하나를 먼저 되살려 그 폴더에 들어갔는지 본다
             ③ 되살릴 것이 모두 이름과 크기까지 그 폴더에 있어야만 비운다  ④ 확인 창의 글을 읽고 누른다. 모르는 모양이면 멈춘다
   기록: 사진분류\휴지통비우기.log, 휴지통비운기록.json */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js'), E = require('./finish.js'), F = require('./folders.js'), T = require('./trash.js');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; }, H = arg('--home') ? path.resolve(arg('--home')) : os.homedir(), D = path.join(H, '사진분류'), sl = ms => new Promise(r => setTimeout(r, ms)), nf = s => String(s).normalize('NFC'), g2 = b => (b / 1e9).toFixed(2) + 'GB', sum = l => `${l.length.toLocaleString('ko-KR')}개 ${g2(l.reduce((a, x) => a + x.z, 0))}`;
const say = (...a) => { const s = a.join(' '); console.log(s); try { fs.appendFileSync(path.join(D, '휴지통비우기.log'), new Date().toLocaleString('ko-KR') + '  ' + s + '\n'); } catch { } }, id = x => [x.p, x.n, x.z, x.d.deleteDate || ''].join('|'), key = x => String(x.raw.resourceKey), WAIT = +process.env.MYBOX_EMPTY || 240000;

/* 목록 주소(읽기)를 처음부터 끝까지 */
async function all(p, url) {
  const out = []; for (let s = 0, n = 0; n < 400; n++) {
    const u = new URL(url); u.searchParams.set('startNum', s); const r = await p.run(`async()=>{for(let k=0;k<3;k++){const r=await fetch(${JSON.stringify(String(u))},{method:'GET',credentials:'include',redirect:'error',headers:{Accept:'application/json'}});if(r.ok){const j=await r.json();return {l:(${T.PICK})(j)||[]}}await new Promise(q=>setTimeout(q,3000))}return {why:1}}`);
    if (r.why) throw new Error('목록을 읽지 못함: ' + u.pathname); out.push(...r.l.map(T.item)); const row = +u.searchParams.get('pagingRow') || 200; if (r.l.length < row) return out; s += row; await sl(120);
  } throw new Error('목록이 너무 김');
}
/* 그 폴더에 바로 들어 있는 파일 */
async function folder(p, at) {
  await p.run(() => { performance.setResourceTimingBufferSize(3000); performance.clearResourceTimings(); }); if (!await F.into(p, at)) throw new Error('폴더에 들어가지 못함: ' + at.join('/')); await sl(1200);
  const url = await p.run(() => performance.getEntriesByType('resource').map(e => e.name).filter(n => { const x = new URL(n); return x.hostname === 'api.mybox.naver.com' && x.pathname === '/service/v2/file/list'; }).pop()); if (!url) throw new Error('폴더 목록 주소를 못 봄');
  const l = (await all(p, url)).filter(x => !x.dir).map(x => { const q = nf(x.raw.resourcePath || x.p); return { ...x, p: q, n: q.split('/').pop() }; }), root = '/' + at.join('/') + '/'; if (l.some(x => !x.p.startsWith(root))) throw new Error('엉뚱한 폴더의 목록이 옴: ' + l[0].p.slice(0, 80)); return { url, l };
}
const seen = p => p.run(() => [...document.querySelectorAll('button,a,[role=button]')].filter(e => e.getClientRects().length && !e.closest('li.row')).map(e => (e.innerText || e.title || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(t => t && t.length < 30).slice(-45));
/* 새로 뜬 확인 창: words가 들어 있고 단추가 있는 가장 작은 상자 */
const LAYER = `(words,ok)=>{const W=new RegExp(words),K=new RegExp(ok),T=e=>(e.innerText||'').replace(/\\s+/g,' ').trim(),vis=e=>e.getClientRects().length&&!e.closest('li.row'),l=[...document.querySelectorAll('[class*=layer],[class*=popup],[class*=modal],[class*=dialog],[class*=alert],[role=dialog],[role=alertdialog]')].filter(e=>vis(e)&&W.test(T(e))&&[...e.querySelectorAll('button,a')].some(b=>vis(b)&&K.test(T(b)))&&!e.dataset.before).sort((a,b)=>T(a).length-T(b).length);if(l[0])return l[0];const c=[...document.querySelectorAll('button,a')].find(e=>vis(e)&&T(e)==='취소');for(let e=c&&c.parentElement;e&&e!==document.body;e=e.parentElement)if(W.test(T(e))&&[...e.querySelectorAll('button,a')].some(b=>K.test(T(b))))return e;return null}`;
/* 단추 하나를 누르고, 확인 창이 뜨면 글을 읽고 확인을 누른다. done()이 참이면 끝 */
async function act(p, name, words, ok, done, ms, native) {
  await native.arm(); native.expect = new RegExp(words); native.seen = [];
  await p.run(() => document.querySelectorAll('[class*=layer],[class*=popup],[class*=modal],[class*=dialog],[class*=alert],[role=dialog],[role=alertdialog]').forEach(e => { if (e.getClientRects().length && (e.innerText || '').trim()) e.dataset.before = 1; else delete e.dataset.before; }));
  const hit = await p.run(re => { const R = new RegExp(re), l = [...document.querySelectorAll('button,a,[role=button]')].filter(e => e.getClientRects().length && !e.closest('li.row') && R.test((e.innerText || e.title || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()) && !e.querySelector('button,a,[role=button]')); if (l.length !== 1) return l.length; if (l[0].disabled) return '꺼져 있음'; l[0].click(); return 'ok'; }, name);
  if (hit !== 'ok') throw new Error(`단추 ${name}: ${hit}. 보이는 단추: ${(await seen(p)).join(' / ')}`);
  let told = '', yes = 0; for (const end = Date.now() + ms; Date.now() < end; await sl(400)) {
    if (await done()) return told; if (native.seen.length && !told) { told = native.seen[0]; say('  확인 창:', told); }
    if (yes) { const t = await F.oops(p); if (t) throw new Error('MYBOX가 오류를 알림: ' + t); continue; }
    const t = await p.run(`()=>{const e=(${LAYER})(${JSON.stringify(words)},${JSON.stringify(ok)});return e?e.innerText.replace(/\\s+/g,' ').trim().slice(0,240):''}`); if (!t) continue; if (!told) { told = t; say('  확인 창:', t); }
    const b = await p.run(`()=>{const e=(${LAYER})(${JSON.stringify(words)},${JSON.stringify(ok)}),K=new RegExp(${JSON.stringify(ok)}),l=e?[...e.querySelectorAll('button,a')].filter(b=>b.getClientRects().length&&K.test(b.innerText.replace(/\\s+/g,' ').trim())):[];if(l.length!==1)return l.length;l[0].click();return 'ok'}`); if (b !== 'ok') throw new Error('확인 창의 단추를 고르지 못함(' + b + '): ' + t); yes = 1;
  } throw new Error(`기다려도 끝나지 않음(${name}) 확인 창: ${told || '없음'} / 보이는 단추: ${(await seen(p)).join(' / ')}`);
}

async function main() {
  const at = arg('--back').split('/').filter(Boolean).map(nf), count = +arg('--count'), root = '/' + at.join('/') + '/'; if (!at.length || !(count > 0)) return say('--back <폴더> --count <개수>가 있어야 해요.');
  const ok = JSON.parse(fs.readFileSync(path.join(D, '휴지통목록.json'), 'utf8')), under = x => (x.p.replace(/\/?$/, '/')).startsWith(root), need = ok.filter(under); if (need.length !== count) throw new Error(`보여 준 목록에서 되살릴 것이 ${count}개가 아니라 ${need.length}개`);
  if (!await U.login(1)) return say('로그인이 필요해요.'); const p = await W.open(), native = { seen: [], expect: /^$/ }, arm = async () => { await p.send('Page.enable'); p.on['Page.javascriptDialogOpening'] = d => { const y = d.type === 'beforeunload' || native.expect.test(d.message); native.seen.push(d.message); p.send('Page.handleJavaScriptDialog', { accept: y }).catch(() => { }); }; };
  native.arm = arm; const rec = { 시작: new Date().toISOString(), 되살릴것: need.map(x => [x.p, x.n, x.z]) }, save = () => fs.writeFileSync(path.join(D, '휴지통비운기록.json'), JSON.stringify(rec, null, 1));
  try {
    await show(p); await E.reload(p); await arm(); const r = await T.read(p); if (r.part || !r.url) throw new Error('휴지통 목록을 끝까지 못 읽음: ' + r.part);
    const okd = new Map(); for (const x of ok) okd.set(id(x), (okd.get(id(x)) || 0) + 1); const guard = l => { const m = new Map(okd), odd = l.filter(x => { const c = m.get(id(x)) || 0; m.set(id(x), c - 1); return c < 1; }); if (odd.length) throw new Error(`보여 드린 목록에 없던 것이 휴지통에 ${odd.length}개 있어 멈춤: ${odd.slice(0, 3).map(x => x.n)}`); }; guard(r.out);
    const inT = r.out.filter(under); let f = await folder(p, at); const inF = () => { const m = new Set(f.l.map(x => nf(x.n) + '|' + x.z)); return need.filter(x => m.has(nf(x.n) + '|' + x.z)); }; const n0 = f.l.length, had = inF().length;
    say(`휴지통 ${sum(r.out)}. 되살릴 것 ${sum(need)}: 휴지통에 ${inT.length}개, 폴더에 이미 ${had}개. 나머지 비울 것 ${sum(r.out.filter(x => !under(x)))}. 그 폴더에 지금 ${n0}개`); if (inT.length + had !== need.length) throw new Error('되살릴 것의 개수가 맞지 않음'); if (!process.argv.includes('--go')) return say('보기만 했어요.');
    /* 되살리기: 화면이 부르는 휴지통 목록의 시작 번호만 바꿔 되살릴 것이 보이는 자리를 연다 */
    let shift = 0; p.on['Fetch.requestPaused'] = d => { const u = new URL(d.request.url), q = { requestId: d.requestId }; if (d.request.method === 'GET' && u.searchParams.get('startNum') === '0' && shift) { u.searchParams.set('startNum', shift); q.url = String(u); } p.send('Fetch.continueRequest', q).catch(() => { }); };
    for (let round = 0; round < 60; round++) {
      const l = await all(p, r.url); guard(l); const w = l.filter(under), i = l.findIndex(under); if (!w.length) break; const K = new Set(w.map(key)); shift = i; await U.home(p); await p.send('Fetch.enable', { patterns: [{ urlPattern: '*/service/waste/list*' }] });
      try {
        const rows = () => p.run(() => [...document.querySelectorAll('li.row')].map(e => e.dataset.resourceKey || '')), box = l => p.run(l => { const s = new Set(l), on = []; for (const e of document.querySelectorAll('li.row')) { const c = e.querySelector('input[type=checkbox]'), y = s.has(e.dataset.resourceKey); if (c && c.checked !== y) (e.querySelector('label.input_check') || c).click(); } for (const e of document.querySelectorAll('li.row')) if ((e.querySelector('input[type=checkbox]') || {}).checked) on.push(e.dataset.resourceKey); return on; }, l);
        await p.run(() => document.querySelector('a.link_trash').click()); let v = []; for (let k = 0; k < 40; k++) { await sl(500); v = await rows(); if (v.includes(key(l[i]))) break; } await sl(600); v = (await rows()).filter(k => K.has(k)); if (!v.length) throw new Error('되살릴 줄이 화면에 안 보임. 줄 ' + (await rows()).length + '개, 줄 모양: ' + (await p.run(() => (document.querySelector('li.row') || {}).outerHTML || '')).replace(/[\w%+/=-]{24,}/g, '…').replace(/\s+/g, ' ').slice(0, 900));
        if (!round) v = v.slice(0, 1); let on = await box(v); await sl(500); on = await box(v); if (on.length !== v.length || on.some(k => !v.includes(k))) throw new Error(`고른 줄이 다름(${on.length} / ${v.length})`); const set = new Set(v);
        await act(p, '^(선택한? ?(항목|파일)? ?)?(복원|복원하기|되돌리기|복구|복구하기)$', '복원|복구|되돌', '^(복원|복원하기|복구|복구하기|되돌리기|확인|예)$', async () => !(await rows()).some(k => set.has(k)), 120000, native);
      } finally { await p.send('Fetch.disable'); shift = 0; }
      await sl(1500); f = await folder(p, at); const now = inF().length; say(`  되살림: 폴더에서 확인 ${now} / ${need.length}개`); rec.되살림 = now; save(); if (!round && now !== had + 1) throw new Error('첫 하나를 되살렸는데 폴더에 보이지 않아 멈춤(아무것도 비우지 않음)');
    }
    const last = await all(p, r.url); guard(last); f = await folder(p, at); if (last.some(under) || inF().length !== need.length || f.l.length !== n0 + need.length - had) throw new Error(`되살린 것이 맞지 않아 비우지 않음: 휴지통에 ${last.filter(under).length}개, 폴더에서 확인 ${inF().length}/${need.length}, 폴더 ${n0} → ${f.l.length}`);
    say(`되살리기 끝: ${need.length}개 모두 폴더에 있음(폴더 ${n0} → ${f.l.length}개). 이제 비울 것 ${sum(last)}`); rec.비운것 = last.map(x => [x.p, x.n, x.z]); save();
    if (last.length) {
      await U.home(p); await p.run(() => document.querySelector('a.link_trash').click()); await sl(4000); let left = last.length, t = 0; const how = await act(p, '^휴지통 비우기$', '비우|삭제|복구', '^(비우기|휴지통 비우기|확인|예|삭제|영구 ?삭제|완전 ?삭제)$', async () => { if (Date.now() - t < 5000) return false; t = Date.now(); left = await p.run(`async()=>{const r=await fetch(${JSON.stringify(r.url)},{credentials:'include',headers:{Accept:'application/json'}});return r.ok?((${T.PICK})(await r.json())||[]).length:-1}`); return left === 0; }, WAIT, native); rec.확인창 = how;
    }
    f = await folder(p, at); const q = await E.quota(p, () => E.reload(p)); rec.끝 = new Date().toISOString(); rec.용량 = q; rec.폴더 = f.l.length; save(); say(`휴지통 비우기 끝. 되살린 것 폴더에서 다시 확인 ${inF().length}/${need.length}. 용량`, JSON.stringify(q)); await U.home(p).catch(() => { });
  } finally { p.close(); }
}
if (require.main === module) main().then(() => process.exit(0), e => { say('멈췄어요: ' + (e && e.message || e)); process.exit(1); });
