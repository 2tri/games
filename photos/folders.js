/* MYBOX 폴더 목록 읽기: 폴더마다 들어가 이름·크기·날짜만 적는다. 지우기·옮기기·공유는 하지 않는다.
   처음에 「시험올리기」 줄을 하나 골라 어떤 단추가 있는지 보고, 「이동」 창을 열어 모양만 본 뒤 취소한다(아무것도 옮기지 않는다)
   결과: 사진분류\MYBOX폴더목록.json, MYBOX사진목록.json, 기록 폴더목록.log */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js');
const hi = process.argv.indexOf('--home'), D = path.join(hi > 0 ? process.argv[hi + 1] : os.homedir(), '사진분류'), PAGE = +process.env.MYBOX_PAGE || 200, LOG = path.join(D, '폴더목록.log'), sl = ms => new Promise(r => setTimeout(r, ms)), say = (...a) => { const s = a.join(' '); console.log(s); try { fs.appendFileSync(LOG, s + '\n'); } catch { } };
const look = p => p.run(() => [...document.querySelectorAll('li.row')].map(r => ({ n: r.title || '', dir: r.dataset.resourceType === 'folder', t: r.innerText.replace(/\s+/g, ' ').replace('즐겨찾기 ', '').trim(), d: { ...r.dataset } })));
async function next(p, page) {
  const first = () => p.run(() => (document.querySelector('li.row') || {}).title + '|' + document.querySelectorAll('li.row').length), f0 = await first();
  const a = await p.run(n => { const l = [...document.querySelectorAll('button,a')].filter(e => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.y > innerHeight - 60 && r.x > 300 && r.width < 60; }).map(e => ({ t: e.innerText.trim(), r: e.getBoundingClientRect(), off: e.disabled || e.getAttribute('aria-disabled') === 'true' })).sort((x, y) => x.r.x - y.r.x), mid = x => [x.r.x + x.r.width / 2, x.r.y + x.r.height / 2], d = l.find(x => x.t === String(n)); if (d) return mid(d); const k = l.map(x => /^\d+$/.test(x.t)).lastIndexOf(true); if (k < 0 || +l[k].t !== n - 1 || !l[k + 1] || l[k + 1].off) return null; return mid(l[k + 1]); }, page + 1);
  if (!a) return false; await p.click(...a); for (let i = 0; i < 50; i++) { await sl(400); const f = await first(); if (f !== f0 && !/\|0$/.test(f)) { await sl(700); return true; } } return false;
}
const seen = p => p.run(() => ({ 단추: [...document.querySelectorAll('button,a[role=button]')].filter(e => e.getClientRects().length && !e.closest('li.row')).map(e => (e.innerText || e.title || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim() + '<' + String(e.className).slice(0, 40) + '>').filter(t => !t.startsWith('<')).slice(0, 40), 창: [...document.querySelectorAll('[class*=layer],[class*=popup],[class*=modal],[class*=dialog],[role=dialog]')].filter(e => e.getClientRects().length && !e.closest('li.row')).sort((a, b) => b.innerText.length - a.innerText.length).slice(0, 2).map(e => e.outerHTML.replace(/<svg.*?<\/svg>/gs, '').replace(/\s+/g, ' ').slice(0, 3500)) }));
/* 폴더로 들어가기: 들어간 뒤 줄이 바뀌었는지 보고, 아니면 세 번까지 다시 한다 */
const again = async p => {
  p.on['Page.javascriptDialogOpening'] = d => p.send('Page.handleJavaScriptDialog', { accept: d.type === 'beforeunload' }).catch(() => { }); await p.send('Page.enable'); await p.send('Page.reload'); await sl(+process.env.MYBOX_RELOAD || 8000);
  const u = new URL(await p.run(() => location.href)); if (u.hostname !== 'mybox.naver.com' || !u.pathname.startsWith('/main')) throw Object.assign(new Error('네이버 로그인이 풀렸거나 MYBOX 화면이 아님: ' + u.hostname + u.pathname), { stop: true }); await show(p);
};
const oops = p => p.run(() => { const e = [...document.querySelectorAll('div,section,p')].filter(e => e.getClientRects().length && !e.closest('li.row') && /일시적인 오류|잠시 후 다시/.test(e.innerText || '')).sort((a, b) => a.innerText.length - b.innerText.length)[0]; return e ? e.innerText.replace(/\s+/g, ' ').trim().slice(0, 100) : ''; });
async function into(p, at) {
  for (let k = 0; k < 4; k++) try {
    if (k || await oops(p)) { const t = await oops(p); say('  화면을 새로 엶', t ? '(' + t + ')' : ''); if (k > 1) await sl(k * (+process.env.MYBOX_RELOAD || 15000)); await again(p); }
     await U.home(p); let ok = true; for (const s of at) { const up = JSON.stringify(await U.rows(p)); if (!await U.enter(p, s) || JSON.stringify(await U.rows(p)) === up) { ok = false; break; } } if (ok) return true; } catch (e) { if (e.stop) throw e; say('  다시', at.join('/'), e.message); }
  return false;
}
/* 쪽 단추로 못 넘어가는 뒤쪽은, 화면이 방금 부른 목록 주소를 시작 번호만 바꿔 읽는다(읽기 요청뿐). 화면에서 읽은 앞쪽과 이름이 모두 같을 때만 믿는다 */
async function rest(p, at, L) {
  await p.run(() => { performance.setResourceTimingBufferSize(2000); performance.clearResourceTimings(); }); if (!await into(p, at)) return null;
  const all = await p.run(async page => {
    const u = performance.getEntriesByType('resource').map(e => e.name).filter(n => { const x = new URL(n); return x.hostname === 'api.mybox.naver.com' && x.pathname === '/service/v2/file/list'; }).pop(); if (!u) return { why: '목록 주소를 못 봄' };
    const find = o => { if (Array.isArray(o)) return o.length && o[0] && typeof o[0] === 'object' && 'resourceKey' in o[0] ? o : null; if (o && typeof o === 'object') for (const v of Object.values(o)) { const r = find(v); if (r) return r; } return null; };
    const x = new URL(u), from = +x.searchParams.get('startNum') || 0, out = []; for (let s = from; s < 40000; s += page) { x.searchParams.set('startNum', s); const r = await fetch(x, { method: 'GET', credentials: 'include', redirect: 'error', headers: { Accept: 'application/json' } }); if (!r.ok) return { why: '답 ' + r.status, n: out.length }; const l = find(await r.json()) || []; out.push(...l.map(o => Object.fromEntries(Object.entries(o).filter(([, v]) => v === null || typeof v !== 'object')))); if (l.length < page) break; await new Promise(r => setTimeout(r, 300)); } return { out };
  }, PAGE); if (!all.out) return say('  주소로 읽기 안 됨', all.why, all.n || '') || null;
  const key = Object.keys(all.out[0] || {}).find(k => String(all.out[0][k]).normalize('NFC') === L[0].n.normalize('NFC') || String(all.out[0][k]).split('/').filter(Boolean).pop() === L[0].n); if (!key) return say('  이름 칸을 못 찾음', Object.keys(all.out[0] || {}).join()) || null;
  const nm = o => String(o[key]).split('/').filter(Boolean).pop() || '', same = L.every((x, i) => all.out[i] && nm(all.out[i]).normalize('NFC') === x.n.normalize('NFC')); if (!same) return say('  화면과 순서가 달라 믿지 않음') || null; say('  주소로 읽음', all.out.length, '줄, 칸', Object.keys(all.out[0]).join());
  return all.out.map((o, i) => L[i] || { n: nm(o), dir: /folder|collection/i.test(String(o.resourceType || o.type || '')), t: '', d: { resourceKey: o.resourceKey, resourceType: o.resourceType }, z: o.fileSize ?? o.resourceSize ?? o.size });
}
async function probe(p) {
  await U.home(p); const tick = () => p.run(() => { const r = [...document.querySelectorAll('li.row')].find(r => r.title.normalize('NFC') === '시험올리기'); if (!r) return null; const c = r.querySelector('input[type=checkbox]'); (r.querySelector('label.input_check') || c).click(); return c.checked; });
  say('줄 하나 고름', await tick()); await sl(900); say('고른 뒤 단추', JSON.stringify((await seen(p)).단추));
  const opened = await p.run(() => { const e = [...document.querySelectorAll('button')].find(e => e.getClientRects().length && !e.closest('li.row') && /^이동(하기)?$/.test((e.innerText || e.title || '').trim())); if (!e) return false; e.click(); return true; });
  if (opened) { await sl(2500); const s = await seen(p); say('이동 창 단추', JSON.stringify(s.단추)); say('이동 창 모양', s.창.join('\n---\n')); say('닫음', await p.run(() => { const e = [...document.querySelectorAll('button')].filter(e => e.getClientRects().length && !e.closest('li.row')).find(e => /^(취소|닫기|창 닫기)$/.test((e.innerText || e.title || '').replace(/\s+/g, ' ').trim())); if (!e) return '단추 못 찾음'; e.click(); return e.innerText.trim(); })); } else say('「이동」 단추를 못 찾음');
  await p.send('Page.enable'); await p.send('Page.reload'); await sl(6000); await show(p); await U.home(p); say('화면을 새로 열어 고른 것을 풂');
}
async function main() {
  const p = await W.open(), out = []; try {
    say('시작', new Date().toLocaleString('ko-KR')); await show(p); if (process.argv.includes('--probe')) await probe(p).catch(e => say('단추 보기 실패', e.message));
    const all = []; for (let s = 0; ; s += 200) { const f = await U.list(p, s); all.push(...f); if (f.length < 200) break; await sl(250); } fs.writeFileSync(path.join(D, 'MYBOX사진목록.json'), JSON.stringify(all)); say('사진 목록', all.length, '건');
    say('읽는 주소', JSON.stringify(await p.run(() => [...new Set(performance.getEntriesByType('resource').map(e => new URL(e.name)).filter(u => /mybox/.test(u.hostname) && !/\.(js|css|png|svg|gif|jpe?g|woff2?|ico)$/.test(u.pathname)).map(u => u.hostname + u.pathname + ' ' + [...u.searchParams.keys()].join()))].slice(0, 25))));
    const save = () => fs.writeFileSync(path.join(D, 'MYBOX폴더목록.json'), JSON.stringify(out)), todo = [[]];
    while (todo.length) {
      const at = todo.shift(), name = at.join('/') || '(맨 위)', ok = await into(p, at);
      if (!ok) { say('못 들어감', name); out.push({ at, bad: true }); save(); continue; }
      let L = [], part = false; for (let page = 1; ; page++) { const r = await look(p); L.push(...r); if (r.length < PAGE) break; if (!await next(p, page)) { say('  쪽 단추', name, page + '쪽', await p.run(() => [...document.querySelectorAll('button,a')].filter(e => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.y > innerHeight - 60 && r.x > 300 && r.width < 60; }).map(e => e.outerHTML.replace(/\s+/g, ' ').slice(0, 140)).join(' '))); const more = await rest(p, at, L); if (more) L = more; else part = L.length >= PAGE * 10; break; } }
      const dirs = L.filter(x => x.dir), files = L.filter(x => !x.dir), live = files.filter(x => /livephoto\.zip$/i.test(x.n)).length; out.push({ at, L, part }); save(); if (!at.length) say('줄에 적힌 것', JSON.stringify(Object.keys(L[0].d)), JSON.stringify(Object.keys((files[0] || { d: {} }).d)));
      say(`[${name}] 폴더 ${dirs.length}, 파일 ${files.length}, 라이브 포토 ${live}${part ? ' (다 못 읽음)' : ''}`); const kids = dirs.map(x => [...at, x.n]).filter(a => a[0] !== '사진정리'), late = a => a[0] === '웨딩'; todo.push(...kids); todo.sort((a, b) => late(a) - late(b));
    }
    await U.home(p); say('폴더 읽기 끝');
  } finally { p.close(); }
}
if (require.main === module) main().then(() => process.exit(0), e => { say('멈춤 ' + e.message); process.exit(1); });
module.exports = { look, next, into, oops, PAGE };
