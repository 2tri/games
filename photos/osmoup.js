/* PC 「오즈모_편집」의 영상을 MYBOX 「사진정리/오즈모_편집」에 올리고, 이름과 크기를 견준다. 멈춰도 다시 돌리면 없는 것만 이어서 올린다
   node osmoup.js [--home 폴더] [--count 21]      PC의 영상은 읽기만 한다. MYBOX에 같은 이름에 크기가 다른 것이 있으면 올리지 않고 알린다
   기록: 사진분류\오즈모올리기.log, 오즈모올리기결과.json */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js'), E = require('./finish.js'), L = require('./upload.js'), A = require('./addup.js'), X = require('./empty.js');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; }, H = arg('--home') ? path.resolve(arg('--home')) : os.homedir(), D = path.join(H, '사진분류'), SRC = path.join(H, '오즈모_편집'), TOP = '사진정리', DIR = '오즈모_편집', nf = s => String(s).normalize('NFC'), g2 = b => (b / 1e9).toFixed(2) + 'GB', sum = l => `${l.length}개 ${g2(l.reduce((a, x) => a + x.z, 0))}`, LIM = +process.env.UP_Z || 6e8;
const say = (...a) => { const s = a.join(' '); console.log(s); try { fs.appendFileSync(path.join(D, '오즈모올리기.log'), new Date().toLocaleString('ko-KR') + '  ' + s + '\n'); } catch { } };
const walk = (d, r = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), r + e.name + '/') : /\.(mp4|mov)$/i.test(e.name) ? [{ r: `${nf(r + e.name)}`, p: path.join(d, e.name), z: fs.statSync(path.join(d, e.name)).size }] : []);
async function main() {
  const S = walk(SRC), flat = S.map(f => ({ r: `${DIR}/${nf(path.basename(f.p))}`, n: nf(path.basename(f.p)), p: f.p, z: f.z })), want = +arg('--count'); if (new Set(flat.map(f => f.n.toLowerCase())).size !== flat.length) throw new Error('이름이 같은 영상이 있어 멈춤'); say(`PC에 있는 편집본 ${sum(flat)}${want && want !== flat.length ? ` (전에 센 것은 ${want}개)` : ''}`); if (!flat.length) return false;
  if (!await U.login(1)) { say('로그인이 필요해요.'); return false; } const p = await W.open();
  try {
    await show(p); const q = await E.quota(p, () => E.reload(p)), free = (q.basic || {})['result.unusedQuota']; const top = await X.folder(p, [TOP], true), K = A.kidsOf([]); K.set(TOP, new Set(top.l.map(x => x.n)));
    const d = top.l.find(x => x.dir && x.n === DIR), look = async () => (await X.folder(p, [TOP, DIR])).l; let have = []; if (d) { K.keys.set(`${TOP}/${DIR}`, String(d.raw.resourceKey)); have = await look(); }
    const lack = () => { const m = new Map(have.map(x => [x.n.toLowerCase(), x.z])), bad = flat.filter(f => m.has(f.n.toLowerCase()) && m.get(f.n.toLowerCase()) !== f.z); if (bad.length) throw new Error(`MYBOX에 이름은 같고 크기가 다른 것이 ${bad.length}개 있어 멈춤: ${bad.map(f => f.n).slice(0, 3)}`); return flat.filter(f => !m.has(f.n.toLowerCase())); };
    let todo = lack(); const need = todo.reduce((a, f) => a + f.z, 0); say(`이미 있는 것 ${flat.length - todo.length}개, 올릴 것 ${sum(todo)}, MYBOX 남은 자리 ${free === undefined ? '모름' : g2(free)}`); if (free === undefined || free < need + (+process.env.UP_SPARE || 2e8)) { say('자리가 모자라거나 알 수 없어 올리지 않았어요.'); return false; }
    if (!d) { await L.again(p); await A.mkdir(p, [TOP], DIR, K); say(`폴더를 만들었어요: ${TOP}/${DIR}`); } if (have.length) K.set(`${TOP}/${DIR}`, new Set(have.map(x => x.n)));
    for (let pass = 1; todo.length && pass <= 3; pass++) {
      const B = []; for (const f of todo.sort((a, b) => a.z - b.z)) { const b = B[B.length - 1]; if (b && b.reduce((a, x) => a + x.z, 0) + f.z <= LIM) b.push(f); else B.push([f]); }
      for (const [i, b] of B.entries()) { const t = Date.now(); say(`[${i + 1}/${B.length}] ${sum(b)}`); let bad = ''; try { bad = await A.put(p, { at: [TOP, DIR], files: b }, K); } catch (e) { say('    ' + e.message); await L.again(p); } if (bad) say('    올리다 실패한 것이 있어요: ' + bad); have = await look(); if (have.length) K.set(`${TOP}/${DIR}`, new Set(have.map(x => x.n))); const left = lack().length; say(`    ${Math.round((Date.now() - t) / 1000)}초, 이름과 크기가 맞는 것 ${flat.length - left} / ${flat.length}개`); }
      todo = lack();
    }
    const q2 = await E.quota(p, () => E.reload(p)); fs.writeFileSync(path.join(D, '오즈모올리기결과.json'), JSON.stringify({ 끝: new Date().toISOString(), 모두: flat.length, 맞음: flat.length - todo.length, 못올린것: todo.map(f => f.n), 용량: q2 }, null, 1)); say(todo.length ? `못 올린 것 ${sum(todo)}` : `모두 올렸고 이름과 크기가 맞아요: ${sum(flat)}`, JSON.stringify(q2)); await U.home(p).catch(() => { }); return !todo.length;
  } finally { p.close(); }
}
if (require.main === module) main().then(v => process.exit(v ? 0 : 2), e => { say('멈췄어요: ' + (e && e.message || e)); process.exit(1); });
