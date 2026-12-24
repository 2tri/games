/* MYBOX에서 지울 목록(clean.py가 만든 것)대로 휴지통으로 보내기. 휴지통은 비우지 않는다.
   node clean.js --plan          폴더마다 몇 개인지 보기만
   node clean.js --only 시험올리기  그 폴더만       --one  한 번만 지우고 멈춘다(시험)       --list <파일>  다른 목록으로(모양은 같음)
   지키는 것: 고른 줄의 이름이 목록과 모두 같을 때만 「삭제」를 누른다. 확인 창에 「영구」「완전」「복구」 같은 말이 있으면 누르지 않고 멈춘다.
   기록: 사진분류\MYBOX지운기록.jsonl, MYBOX지우기.log */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js'), F = require('./folders.js');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; }, has = k => process.argv.includes(k), H = arg('--home') || os.homedir(), D = path.join(H, '사진분류'), REC = path.join(D, 'MYBOX지운기록.jsonl'), LOG = path.join(D, 'MYBOX지우기.log'), sl = ms => new Promise(r => setTimeout(r, ms));
const say = (...a) => { const s = a.join(' '); console.log(s); try { fs.appendFileSync(LOG, new Date().toLocaleString('ko-KR') + '  ' + s + '\n'); } catch { } }, nf = s => s.normalize('NFC');
const marked = p => p.run(() => [...document.querySelectorAll('li.row')].filter(r => (r.querySelector('input[type=checkbox]') || {}).checked).map(r => r.title.normalize('NFC')));
const pick = (p, l) => p.run(l => { const s = new Set(l); let k = 0; for (const r of document.querySelectorAll('li.row')) { const c = r.querySelector('input[type=checkbox]'), w = r.dataset.resourceType !== 'folder' && s.has(r.title.normalize('NFC')); if (c && c.checked !== w) { (r.querySelector('label.input_check') || c).click(); k++; } } return k; }, l);
const layer = () => { const l = [...document.querySelectorAll('[class*=layer],[class*=popup],[class*=modal],[class*=dialog],[role=dialog]')].filter(e => e.getClientRects().length && !e.closest('li.row') && /삭제|휴지통/.test(e.innerText) && e.querySelector('button,a') && !e.dataset.before); l.sort((a, b) => a.innerText.length - b.innerText.length); if (l[0]) return l[0];
  const T = e => (e.innerText || '').trim(), c = [...document.querySelectorAll('button,a')].find(e => e.getClientRects().length && !e.closest('li.row') && T(e) === '취소'); for (let e = c && c.parentElement; e && e !== document.body; e = e.parentElement) if ([...e.querySelectorAll('button,a')].some(b => /^(삭제|확인|예|휴지통으로 이동)$/.test(T(b)))) return e;      // 이름이 다른 창: 「취소」와 확인 단추를 함께 담은 가장 작은 상자
  return null; };
/* 고른 것 지우기: 「삭제」 → 확인 창 글을 읽고 → 확인 */
async function drop(p, want) {
  const on = await marked(p), s = new Set(want); if (on.length !== want.length || on.some(n => !s.has(n))) throw new Error(`고른 줄이 목록과 다름(${on.length} / ${want.length})`);
  await p.run(() => document.querySelectorAll('[class*=layer],[class*=popup],[class*=modal],[class*=dialog],[role=dialog]').forEach(e => { if (e.getClientRects().length && e.innerText.trim()) e.dataset.before = 1; else delete e.dataset.before; }));      // 원래 떠 있던 것을 확인 창으로 잘못 보지 않게
  const hit = await p.run(() => { const l = [...document.querySelectorAll('button')].filter(e => e.getClientRects().length && !e.closest('li.row') && (e.innerText || '').trim() === '삭제'); if (l.length !== 1) return l.length; l[0].click(); return 'ok'; }); if (hit !== 'ok') throw new Error('「삭제」 단추가 하나가 아님: ' + hit);
  for (let i = 0; i < 40; i++) {
    await sl(250); const t = await p.run(`()=>{const e=(${layer})();return e?e.innerText.replace(/\\s+/g,' ').trim():''}`), left = (await F.look(p)).filter(r => s.has(nf(r.n))).length;
    if (t) {
      if (/영구|완전|복구할 수 없|되돌릴 수 없/.test(t)) throw new Error('휴지통이 아니라 바로 지운다는 글이라 멈춤: ' + t.slice(0, 160)); if (!drop.told) { drop.told = 1; say('  확인 창: ' + t.slice(0, 200)); }
      const b = await p.run(`()=>{const e=(${layer})();const l=e?[...e.querySelectorAll('button,a')].filter(b=>b.getClientRects().length&&/^(삭제|확인|예|휴지통으로 이동)$/.test(b.innerText.trim())):[];if(l.length!==1)return l.length;l[0].click();return 'ok'}`); if (b !== 'ok') throw new Error('확인 창의 단추를 고르지 못함: ' + t.slice(0, 160)); break;
    }
    if (!left) return;
  }
  for (let i = 0; i < 240; i++) { await sl(500); const t = i % 6 ? '' : await F.oops(p); if (t) throw new Error('지우는 중에 MYBOX가 오류를 알림: ' + t); if (!(await F.look(p)).some(r => s.has(nf(r.n)))) return; } throw new Error('2분을 기다려도 목록에서 사라지지 않음');
}
async function main() {
  const only = arg('--only'), G = JSON.parse(fs.readFileSync(arg('--list') || path.join(D, 'MYBOX지울목록.json'), 'utf8')).filter(g => !only || g.at[0] === only || (only === '(맨 위)' && !g.at.length)), gone = new Set(fs.existsSync(REC) ? fs.readFileSync(REC, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(x => x.ok).flatMap(x => x.n.map(n => [...x.at, n].join('/'))) : []);
  for (const g of G) g.left = g.files.map(f => nf(f.n)).filter(n => !gone.has([...g.at, n].join('/'))); const sum = G.reduce((a, g) => a + g.left.length, 0); say(`지울 것 ${sum}개, 폴더 ${G.filter(g => g.left.length).length}곳`); if (has('--plan')) { for (const g of G) say(`  ${g.at.join('/') || '(맨 위)'}: ${g.left.length}개`); return; }
  if (!await U.login(10)) return say('로그인을 기다리다 멈췄어요.'); const p = await W.open(); let n = 0, miss = 0, shut = 0;
  try {
    await show(p); for (const g of G) {
      const left = new Set(g.left), name = g.at.join('/') || '(맨 위)'; if (!left.size) continue; say(`[${name}] ${left.size}개`);
      let here = false; while (left.size) {
        if (!here && !await F.into(p, g.at)) { say('  들어가지 못해 건너뜀'); miss += left.size; if (++shut >= 2) throw new Error('두 폴더에 잇달아 들어가지 못해 멈춤'); break; } shut = 0;
        let hit = []; for (let page = 1; ; page++) { const r = await F.look(p); hit = r.filter(x => !x.dir && left.has(nf(x.n))).map(x => nf(x.n)); if (here || hit.length || r.length < F.PAGE || !await F.next(p, page)) break; }
        if (!hit.length && here) { here = false; continue; }      // 이 쪽에 더 없으면 처음부터 다시 훑는다
        if (!hit.length) { say(`  목록에 있으나 안 보이는 것 ${left.size}개: ${[...left].slice(0, 3).join(', ')}`); miss += left.size; break; }
        await pick(p, hit); await sl(400); await drop(p, hit); fs.appendFileSync(REC, JSON.stringify({ at: g.at, n: hit, ok: true, t: new Date().toISOString() }) + '\n'); hit.forEach(x => left.delete(x)); n += hit.length; here = true; await sl(600); say(`  휴지통으로 ${n} / ${sum}개`); if (has('--one')) return say('한 번만 하고 멈췄어요.');
      }
    }
    say(`끝: 휴지통으로 보낸 것 ${n}개, 안 보인 것 ${miss}개`);
  } finally { p.close(); }
}
if (require.main === module) main().then(() => process.exit(0), e => { say('멈췄어요: ' + (e && e.message || e)); process.exit(1); });
