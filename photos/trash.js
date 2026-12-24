/* MYBOX 휴지통 들여다보기. 읽기만 한다
   node trash.js --look [--home 폴더]    휴지통 목록을 끝까지 읽어 「사진분류\휴지통목록.json」에 적고, 우리가 보낸 것(MYBOX지운기록.jsonl)과 그 전부터 있던 것을 나눈다 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js'), E = require('./finish.js'), F = require('./folders.js');
const hi = process.argv.indexOf('--home'), H = hi > 0 ? path.resolve(process.argv[hi + 1]) : os.homedir(), D = path.join(H, '사진분류'), sl = ms => new Promise(r => setTimeout(r, ms)), nf = s => String(s).normalize('NFC'), n0 = n => n.toLocaleString('ko-KR'), g2 = b => (b / 1e9).toFixed(2) + 'GB', sum = l => `${n0(l.length)}개 ${g2(l.reduce((a, x) => a + x.z, 0))}`;
const lines = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];

/* 휴지통을 열 때 화면이 스스로 부르는 목록 답을 옆에서 보고, 같은 주소를 쪽만 바꿔 끝까지 읽는다(GET만). 주소로 못 읽으면 화면의 줄을 쪽을 넘기며 읽는다 */
const PICK = `o=>{const go=v=>{if(Array.isArray(v))return v.length&&v[0]&&typeof v[0]==='object'&&Object.keys(v[0]).some(k=>/name|path|key/i.test(k))?v:null;if(v&&typeof v==='object')for(const w of Object.values(v)){const r=go(w);if(r)return r}return null};return go(o)}`, find = eval(PICK);
function item(o) {
  const e = Object.entries(o), get = (re, t) => (e.find(([k, v]) => re.test(k) && typeof v === t && v !== '') || ['', ''])[1], num = re => +(e.find(([k, v]) => re.test(k) && /^\d+$/.test(String(v))) || ['', 0])[1], d = {}; for (const [k, v] of e) if (/date|time/i.test(k) && v) d[k] = String(v);
  const p = String(get(/^(org|orig|original|src|before).*path/i, 'string') || get(/path/i, 'string') || ''), n = String(get(/^(resource|file|org|original)?_?name$/i, 'string') || p.split('/').filter(Boolean).pop() || ''); return { n: nf(n), p: nf(p), z: num(/^(resource|file)?_?size$/i), dir: /folder|collection/i.test(String(o.resourceType || o.type || '')), d };
}
async function read(p) {
  const req = new Map(), hit = []; p.on['Network.requestWillBeSent'] = d => req.set(d.requestId, d.request); p.on['Network.responseReceived'] = d => { if (/json/i.test(d.response.mimeType || '')) (req.get(d.requestId) || {}).json = 1; };
  p.on['Network.loadingFinished'] = d => { const r = req.get(d.requestId); if (r && r.json && /(^|\.)naver\.com$/.test(new URL(r.url).hostname)) p.send('Network.getResponseBody', { requestId: d.requestId }).then(b => { const l = find(JSON.parse(b.base64Encoded ? Buffer.from(b.body, 'base64').toString() : b.body)); hit.push({ url: r.url, method: r.method, l: l || [] }); }).catch(() => { }); };
  await p.send('Network.enable'); await p.run(() => document.querySelector('a.link_trash').click()); for (let i = 0; i < 24; i++) { await sl(500); if (i > 5 && hit.some(h => /trash|recycle/i.test(h.url) && h.l.length)) break; } await p.send('Network.disable');
  const note = hit.map(h => { const x = new URL(h.url); return `${h.method} ${x.hostname}${x.pathname}?${[...x.searchParams].map(([k, v]) => k + (/^\d{1,5}$|^[a-z_]{1,14}$/i.test(v) ? '=' + v : '')).join('&')} 줄 ${h.l.length}`; }), c = hit.filter(h => h.method === 'GET' && h.l.length).sort((a, b) => /trash|recycle/i.test(b.url) - /trash|recycle/i.test(a.url) || b.l.length - a.l.length)[0]; const view = await p.run(() => { const r = [...document.querySelectorAll('li.row')]; return { 줄: r.length, 첫줄: r.slice(0, 2).concat(r.slice(-1)).map(e => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 160)), 단추: [...new Set([...document.querySelectorAll('button,a')].filter(e => e.getClientRects().length && !e.closest('li.row')).map(e => e.innerText.replace(/\s+/g, ' ').trim()).filter(t => t && t.length < 24))].slice(0, 40) }; });
  if (c) {
    const x = new URL(c.url), ks = [...x.searchParams.keys()], by = ks.find(k => /^(start|offset|skip|from)/i.test(k)), pg = ks.find(k => /^(page|pageNo|pageNum|pageNumber|currentPage)$/i.test(k)), first = c.l.length, out = c.l.map(item); let why = '';
    if ((by || pg) && first >= 20) for (let i = 1; i < 400; i++) {
      x.searchParams.set(by || pg, by ? +x.searchParams.get(by) + first : +x.searchParams.get(pg) + 1); const r = await p.run(`async()=>{for(let k=0;k<3;k++){const r=await fetch(${JSON.stringify(String(x))},{method:'GET',credentials:'include',redirect:'error',headers:{Accept:'application/json'}});if(r.ok)return {l:(${PICK})(await r.json())||[]};await new Promise(q=>setTimeout(q,3000))}return {why:'답을 못 받음'}}`); if (r.why) { why = r.why; break; } out.push(...r.l.map(item)); if (r.l.length < first) break; await sl(150);
    } else if (first >= 20) why = '쪽을 넘기는 값을 모름: ' + ks.join(',');
    return { out, keys: Object.keys(c.l[0]), note, view, part: why };
  }
  const out = []; for (let page = 1; ; page++) { const l = await p.run(() => [...document.querySelectorAll('li.row')].map(e => e.innerText.replace(/\s+/g, ' ').trim())); out.push(...l.map(t => { const m = /([\d.,]+) ?([KMGT]?)B/.exec(t); return { n: nf(t.split(/ [\d.,]+ ?[KMGT]?B/)[0]), p: '', z: m ? Math.round(+m[1].replace(/,/g, '') * 1024 ** ' KMGT'.indexOf(m[2] || ' ')) : 0, d: { 날: (/\d{4}\. ?\d+\. ?\d+/.exec(t) || [''])[0] }, t }; })); if (l.length < F.PAGE || !await F.next(p, page)) break; }
  return { out, keys: [], note, view, part: '화면의 줄로 읽음' };
}

async function main() {
  if (!await U.login(1)) return console.log('로그인이 필요해요.'); const p = await W.open();
  try {
    await show(p); const r = await read(p), q = await E.quota(p, () => E.reload(p)); fs.writeFileSync(path.join(D, '휴지통목록.json'), JSON.stringify(r.out)); console.log('주소', r.note.join(' | ').slice(0, 1500)); console.log('칸', r.keys.join(',').slice(0, 500)); console.log('화면', JSON.stringify(r.view).slice(0, 1200)); console.log(r.part ? '덜 읽었을 수 있음(' + r.part + ')' : '끝까지 읽음', sum(r.out), '용량', JSON.stringify(q));
    const left = new Map(); for (const x of lines(path.join(D, 'MYBOX지운기록.jsonl')).filter(x => x.ok)) for (const n of x.n) { const k = nf(n).toLowerCase(); left.set(k, (left.get(k) || 0) + 1); } const mine = [], other = []; for (const x of r.out) { const k = nf(x.n).toLowerCase(), c = left.get(k) || 0; if (c) { left.set(k, c - 1); mine.push(x); } else other.push(x); }
    const day = x => (Object.entries(x.d).find(([k]) => /delete|recycle|trash|update/i.test(k)) || ['', ''])[1].slice(0, 10), tally = (l, f) => Object.entries(l.reduce((m, x) => { const k = f(x); (m[k] ||= [0, 0])[0]++; m[k][1] += x.z; return m; }, {})).sort((a, b) => b[1][0] - a[1][0]).slice(0, 14).map(([k, v]) => `${k || '모름'} ${v[0]}개 ${g2(v[1])}`).join(', ');
    console.log('이번에 보낸 것', sum(mine), '| 보냈는데 휴지통에 안 보이는 것', [...left.values()].reduce((a, b) => a + b, 0)); console.log('그 전부터 있던 것', sum(other)); console.log('  폴더:', tally(other, x => nf(x.p).split('/').filter(Boolean).slice(0, -1).slice(0, 2).join('/'))); console.log('  종류:', tally(other, x => path.extname(x.n).toLowerCase() || (x.dir ? '폴더' : '?'))); console.log('  지운 날:', tally(other, day)); console.log('  보낸 것의 지운 날:', tally(mine, day));
    const M = JSON.parse(fs.readFileSync(path.join(D, 'MYBOX남은목록.json'), 'utf8')), nm = new Set(M.map(x => nf(x.p[x.p.length - 1]).toLowerCase() + '|' + x.z)), zs = new Set(M.map(x => x.z)), a = other.filter(x => nm.has(nf(x.n).toLowerCase() + '|' + x.z)), b = other.filter(x => !a.includes(x) && zs.has(x.z)), c = other.filter(x => !a.includes(x) && !b.includes(x)); console.log('  이름과 크기가 같은 것이 MYBOX에 있음', sum(a), '| 크기만 같은 것이 있음', sum(b), '| 없음', sum(c)); for (const x of c.slice(0, 30)) console.log('    ', nf(x.p || x.n).slice(-90), (x.z / 1e6).toFixed(1) + 'MB', JSON.stringify(x.d).slice(0, 120));
    await U.home(p).catch(() => { });
  } finally { p.close(); }
}
if (require.main === module) main().then(() => process.exit(0), e => { console.log('멈췄어요: ' + (e && e.message || e)); process.exit(1); }); module.exports = { read };
