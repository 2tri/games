/* MYBOX 휴지통 들여다보기. 읽기만 한다
   node trash.js --look [--home 폴더]    휴지통 목록을 끝까지 읽어 「사진분류\휴지통목록.json」에 적고, 우리가 보낸 것(MYBOX지운기록.jsonl)과 그 전부터 있던 것을 나눈다 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js'), E = require('./finish.js'), F = require('./folders.js');
const hi = process.argv.indexOf('--home'), H = hi > 0 ? path.resolve(process.argv[hi + 1]) : os.homedir(), D = path.join(H, '사진분류'), sl = ms => new Promise(r => setTimeout(r, ms)), nf = s => String(s).normalize('NFC'), n0 = n => n.toLocaleString('ko-KR'), g2 = b => (b / 1e9).toFixed(2) + 'GB', sum = l => `${n0(l.length)}개 ${g2(l.reduce((a, x) => a + x.z, 0))}`;
const lines = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];

/* 휴지통 화면이 스스로 부른 목록 주소를 쪽만 바꿔 끝까지 읽는다. 주소가 다르게 생겼으면 화면에 보이는 줄만 읽는다 */
async function read(p) {
  await p.run(() => { performance.setResourceTimingBufferSize(3000); performance.clearResourceTimings(); document.querySelector('a.link_trash').click(); }); await sl(3500);
  const urls = await p.run(() => performance.getEntriesByType('resource').map(e => e.name).filter(n => new URL(n).hostname === 'api.mybox.naver.com')); let note = urls.map(u => { const x = new URL(u); return x.pathname + '?' + [...x.searchParams].map(([k, v]) => k + (/^\d{1,5}$|^[a-z]{1,12}$/i.test(v) ? '=' + v : '')).join('&'); });
  for (const u of urls.filter(u => /recycle|trash|list/i.test(new URL(u).pathname)).reverse()) {
    const r = await p.run(async u => {
      const find = o => { if (Array.isArray(o)) return o.length && o[0] && typeof o[0] === 'object' && 'resourceKey' in o[0] ? o : null; if (o && typeof o === 'object') for (const v of Object.values(o)) { const r = find(v); if (r) return r; } return null; };
      const x = new URL(u); if (!x.searchParams.has('startNum')) return { why: 'startNum 없음' }; const row = +x.searchParams.get('pagingRow') || 200, out = []; let keys = [];
      for (let s = 0; s < 60000; s += row) { x.searchParams.set('startNum', s); let r; for (let k = 0; k < 3; k++) { r = await fetch(x, { method: 'GET', credentials: 'include', redirect: 'error', headers: { Accept: 'application/json' } }); if (r.ok) break; await new Promise(q => setTimeout(q, 3000)); } if (!r.ok) return { why: '답 ' + r.status }; const l = find(await r.json()) || []; if (!keys.length && l[0]) keys = Object.keys(l[0]); out.push(...l.map(o => { const d = {}; for (const [k, v] of Object.entries(o)) if (/date|time/i.test(k) && v) d[k] = String(v); return { n: String(o.resourceName || (o.resourcePath || '').split('/').filter(Boolean).pop() || ''), p: String(o.originalPath || o.orgResourcePath || o.resourcePath || ''), z: +o.resourceSize || 0, k: o.resourceKey, dir: /folder|collection/i.test(String(o.resourceType)), d }; })); if (l.length < row) break; await new Promise(q => setTimeout(q, 200)); } return { out, keys };
    }, u); if (r.out && r.out.length) return { ...r, note }; note.push(new URL(u).pathname + ' → ' + (r.why || '빈 목록'));
  }
  const l = await F.look(p); return { out: l.map(x => ({ n: nf(x.n), p: '', z: 0, dir: x.dir, d: {}, t: x.t })), keys: l[0] ? Object.keys(l[0].d) : [], note, part: true };
}

async function main() {
  if (!await U.login(1)) return console.log('로그인이 필요해요.'); const p = await W.open();
  try {
    await show(p); const r = await read(p), q = await E.quota(p, () => E.reload(p)); fs.writeFileSync(path.join(D, '휴지통목록.json'), JSON.stringify(r.out)); console.log('주소', r.note.join(' | ').slice(0, 900)); console.log('칸', r.keys.join(',').slice(0, 500)); console.log(r.part ? '화면에 보이는 줄만 읽음' : '끝까지 읽음', sum(r.out), '용량', JSON.stringify(q));
    const left = new Map(); for (const x of lines(path.join(D, 'MYBOX지운기록.jsonl')).filter(x => x.ok)) for (const n of x.n) { const k = nf(n).toLowerCase(); left.set(k, (left.get(k) || 0) + 1); } const mine = [], other = []; for (const x of r.out) { const k = nf(x.n).toLowerCase(), c = left.get(k) || 0; if (c) { left.set(k, c - 1); mine.push(x); } else other.push(x); }
    const day = x => (Object.entries(x.d).find(([k]) => /delete|recycle|trash|update/i.test(k)) || ['', ''])[1].slice(0, 10), tally = (l, f) => Object.entries(l.reduce((m, x) => { const k = f(x); (m[k] ||= [0, 0])[0]++; m[k][1] += x.z; return m; }, {})).sort((a, b) => b[1][0] - a[1][0]).slice(0, 14).map(([k, v]) => `${k || '모름'} ${v[0]}개 ${g2(v[1])}`).join(', ');
    console.log('이번에 보낸 것', sum(mine), '| 보냈는데 휴지통에 안 보이는 것', [...left.values()].reduce((a, b) => a + b, 0)); console.log('그 전부터 있던 것', sum(other)); console.log('  폴더:', tally(other, x => nf(x.p).split('/').filter(Boolean).slice(0, -1).slice(0, 2).join('/'))); console.log('  종류:', tally(other, x => path.extname(x.n).toLowerCase() || (x.dir ? '폴더' : '?'))); console.log('  지운 날:', tally(other, day)); console.log('  보낸 것의 지운 날:', tally(mine, day));
    const M = JSON.parse(fs.readFileSync(path.join(D, 'MYBOX남은목록.json'), 'utf8')), nm = new Set(M.map(x => nf(x.p[x.p.length - 1]).toLowerCase() + '|' + x.z)), zs = new Set(M.map(x => x.z)), a = other.filter(x => nm.has(nf(x.n).toLowerCase() + '|' + x.z)), b = other.filter(x => !a.includes(x) && zs.has(x.z)), c = other.filter(x => !a.includes(x) && !b.includes(x)); console.log('  이름과 크기가 같은 것이 MYBOX에 있음', sum(a), '| 크기만 같은 것이 있음', sum(b), '| 없음', sum(c)); for (const x of c.slice(0, 30)) console.log('    ', nf(x.p || x.n).slice(-90), (x.z / 1e6).toFixed(1) + 'MB', JSON.stringify(x.d).slice(0, 120));
    await U.home(p).catch(() => { });
  } finally { p.close(); }
}
if (require.main === module) main().then(() => process.exit(0), e => { console.log('멈췄어요: ' + (e && e.message || e)); process.exit(1); }); module.exports = { read };
