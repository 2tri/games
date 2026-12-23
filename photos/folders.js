/* MYBOX 폴더 목록 읽기: 폴더마다 들어가 이름·크기·날짜만 적는다. 지우기·옮기기·공유는 하지 않는다.
   처음에 「시험올리기」 줄을 하나 골라 어떤 단추가 있는지 보고, 「이동」 창을 열어 모양만 본 뒤 취소한다(아무것도 옮기지 않는다)
   결과: 사진분류\MYBOX폴더목록.json, MYBOX사진목록.json, 기록 폴더목록.log */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js');
const D = path.join(os.homedir(), '사진분류'), LOG = path.join(D, '폴더목록.log'), sl = ms => new Promise(r => setTimeout(r, ms)), say = (...a) => { const s = a.join(' '); console.log(s); try { fs.appendFileSync(LOG, s + '\n'); } catch { } };
const look = p => p.run(() => [...document.querySelectorAll('li.row')].map(r => ({ n: r.title || '', dir: r.dataset.resourceType === 'folder', t: r.innerText.replace(/\s+/g, ' ').replace('즐겨찾기 ', '').trim(), d: { ...r.dataset } })));
async function next(p, page) {
  const first = () => p.run(() => (document.querySelector('li.row') || {}).title + '|' + document.querySelectorAll('li.row').length), f0 = await first();
  const a = await p.run(n => { const l = [...document.querySelectorAll('button,a')].filter(e => { const r = e.getBoundingClientRect(); return e.getClientRects().length && r.y > innerHeight - 60 && r.x > 300 && r.width < 60; }).map(e => ({ t: e.innerText.trim(), r: e.getBoundingClientRect(), off: e.disabled || e.getAttribute('aria-disabled') === 'true' })).sort((x, y) => x.r.x - y.r.x), mid = x => [x.r.x + x.r.width / 2, x.r.y + x.r.height / 2], d = l.find(x => x.t === String(n)); if (d) return mid(d); const k = l.map(x => /^\d+$/.test(x.t)).lastIndexOf(true); if (k < 0 || +l[k].t !== n - 1 || !l[k + 1] || l[k + 1].off) return null; return mid(l[k + 1]); }, page + 1);
  if (!a) return false; await p.click(...a); for (let i = 0; i < 50; i++) { await sl(400); const f = await first(); if (f !== f0 && !/\|0$/.test(f)) { await sl(700); return true; } } return false;
}
const seen = p => p.run(() => ({ 단추: [...document.querySelectorAll('button,a[role=button]')].filter(e => e.getClientRects().length && !e.closest('li.row')).map(e => (e.innerText || e.title || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim() + '<' + String(e.className).slice(0, 40) + '>').filter(t => !t.startsWith('<')).slice(0, 40), 창: [...document.querySelectorAll('[class*=layer],[class*=popup],[class*=modal],[class*=dialog],[role=dialog]')].filter(e => e.getClientRects().length && !e.closest('li.row')).sort((a, b) => b.innerText.length - a.innerText.length).slice(0, 2).map(e => e.outerHTML.replace(/<svg.*?<\/svg>/gs, '').replace(/\s+/g, ' ').slice(0, 3500)) }));
async function probe(p) {
  await U.home(p); const tick = () => p.run(() => { const r = [...document.querySelectorAll('li.row')].find(r => r.title.normalize('NFC') === '시험올리기'); if (!r) return null; const c = r.querySelector('input[type=checkbox]'); (r.querySelector('label.input_check') || c).click(); return c.checked; });
  say('줄 하나 고름', await tick()); await sl(900); say('고른 뒤 단추', JSON.stringify((await seen(p)).단추));
  const opened = await p.run(() => { const e = [...document.querySelectorAll('button')].find(e => e.getClientRects().length && !e.closest('li.row') && /^이동(하기)?$/.test((e.innerText || e.title || '').trim())); if (!e) return false; e.click(); return true; });
  if (opened) { await sl(2500); const s = await seen(p); say('이동 창 단추', JSON.stringify(s.단추)); say('이동 창 모양', s.창.join('\n---\n')); say('닫음', await p.run(() => { const e = [...document.querySelectorAll('button')].filter(e => e.getClientRects().length && !e.closest('li.row')).find(e => /^(취소|닫기|창 닫기)$/.test((e.innerText || e.title || '').replace(/\s+/g, ' ').trim())); if (!e) return '단추 못 찾음'; e.click(); return e.innerText.trim(); })); } else say('「이동」 단추를 못 찾음');
  await p.send('Page.enable'); await p.send('Page.reload'); await sl(6000); await show(p); await U.home(p); say('화면을 새로 열어 고른 것을 풂');
}
async function main() {
  const p = await W.open(), out = []; try {
    say('시작', new Date().toLocaleString('ko-KR')); await show(p); await probe(p).catch(e => say('단추 보기 실패', e.message));
    const all = []; for (let s = 0; ; s += 200) { const f = await U.list(p, s); all.push(...f); if (f.length < 200) break; await sl(250); } fs.writeFileSync(path.join(D, 'MYBOX사진목록.json'), JSON.stringify(all)); say('사진 목록', all.length, '건');
    say('읽는 주소', JSON.stringify(await p.run(() => [...new Set(performance.getEntriesByType('resource').map(e => new URL(e.name)).filter(u => /mybox/.test(u.hostname) && !/\.(js|css|png|svg|gif|jpe?g|woff2?|ico)$/.test(u.pathname)).map(u => u.hostname + u.pathname + ' ' + [...u.searchParams.keys()].join()))].slice(0, 25))));
    const save = () => fs.writeFileSync(path.join(D, 'MYBOX폴더목록.json'), JSON.stringify(out)), todo = [[]];
    while (todo.length) {
      const at = todo.shift(), name = at.join('/') || '(맨 위)'; let up = '', ok = false;
      for (let k = 0; k < 3 && !ok; k++) try { await U.home(p); ok = true; for (const s of at) { up = JSON.stringify(await U.rows(p)); if (!await U.enter(p, s) || JSON.stringify(await U.rows(p)) === up) { ok = false; break; } } } catch (e) { ok = false; say('  다시', name, e.message); }
      if (!ok) { say('못 들어감', name); out.push({ at, bad: true }); save(); continue; }
      const L = []; for (let page = 1; ; page++) { const r = await look(p); L.push(...r); if (r.length < 200 || !await next(p, page)) break; }
      const dirs = L.filter(x => x.dir), files = L.filter(x => !x.dir), live = files.filter(x => /livephoto\.zip$/i.test(x.n)).length; out.push({ at, L }); save(); if (!at.length) say('줄에 적힌 것', JSON.stringify(Object.keys(L[0].d)), JSON.stringify(Object.keys((files[0] || { d: {} }).d)));
      say(`[${name}] 폴더 ${dirs.length}, 파일 ${files.length}, 라이브 포토 ${live}`); const kids = dirs.map(x => [...at, x.n]).filter(a => a[0] !== '사진정리'), late = a => a[0] === '웨딩'; todo.push(...kids); todo.sort((a, b) => late(a) - late(b));
    }
    await U.home(p); say('폴더 읽기 끝');
  } finally { p.close(); }
}
main().then(() => process.exit(0), e => { say('멈춤 ' + e.message); process.exit(1); });
