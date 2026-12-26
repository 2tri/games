/* PC 「오즈모_편집」의 영상을 MYBOX 「사진정리/오즈모_편집」에 올리고, 이름과 크기를 견준다. 멈춰도 다시 돌리면 없는 것만 이어서 올린다
   node osmoup.js [--home 폴더] [--count 21]      PC의 영상은 읽기만 한다. MYBOX에 같은 이름에 크기가 다른 것이 있으면 올리지 않고 알린다
     --raw 0010,0012   「오즈모_원본/DJI_001」에서 이 번호의 원본(.MP4)도 「사진정리/오즈모_원본」에 올린다. 번호마다 꼭 하나씩 있어야 하고, 아니면 아무것도 올리지 않는다
     --rawdir 이름     원본을 넣을 「사진정리」 아래 폴더 이름
   기록: 사진분류\오즈모올리기.log, 오즈모올리기결과.json */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), W = require('./mybox-window.js'), show = require('./show.js'), U = require('./upload-try.js'), E = require('./finish.js'), L = require('./upload.js'), A = require('./addup.js'), X = require('./empty.js');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; }, H = arg('--home') ? path.resolve(arg('--home')) : os.homedir(), D = path.join(H, '사진분류'), SRC = path.join(H, '오즈모_편집'), TOP = '사진정리', DIR = '오즈모_편집', nf = s => String(s).normalize('NFC'), g2 = b => (b / 1e9).toFixed(2) + 'GB', sum = l => `${l.length}개 ${g2(l.reduce((a, x) => a + x.z, 0))}`, LIM = +process.env.UP_Z || 6e8;
const say = (...a) => { const s = a.join(' '); console.log(s); try { fs.appendFileSync(path.join(D, '오즈모올리기.log'), new Date().toLocaleString('ko-KR') + '  ' + s + '\n'); } catch { } };
const walk = (d, r = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), r + e.name + '/') : /\.(mp4|mov)$/i.test(e.name) ? [{ r: `${nf(r + e.name)}`, p: path.join(d, e.name), z: fs.statSync(path.join(d, e.name)).size }] : []);
// 고른 번호의 원본. 없거나 둘 이상이면 멈춘다
function raw() {
  const no = arg('--raw').split(',').map(s => s.trim()).filter(Boolean), l = no.length ? walk(path.join(H, '오즈모_원본', 'DJI_001')) : [], bad = [];
  const out = [...new Set(no)].flatMap(n => { const m = l.filter(f => new RegExp(`_${n}_D\\.MP4$`, 'i').test(f.r)); if (!/^\d{4}$/.test(n) || m.length !== 1 || !m[0].z) bad.push(`${n}(${m.length}개)`); return m; });
  if (bad.length) throw new Error(`PC에서 원본을 꼭 하나씩 찾지 못해 멈춤: ${bad.join(' ')}`); const at = [TOP, nf(arg('--rawdir') || '오즈모_원본')]; if (/[\\/:*?"<>|]/.test(at[1])) throw new Error('폴더 이름에 쓸 수 없는 글자가 있음');
  return out.map(f => { const n = nf(path.basename(f.p)); return { r: `${at[1]}/${n}`, n, at, d: at.join('/'), p: f.p, z: f.z }; });
}
async function main() {
  const S = walk(SRC).map(f => { const at = [TOP, DIR, ...f.r.split('/').slice(0, -1)]; return { r: [...at.slice(1), nf(path.basename(f.p))].join('/'), n: nf(path.basename(f.p)), at, d: at.join('/'), p: f.p, z: f.z }; }).concat(raw()), want = +arg('--count'), dirs = [...new Set(S.flatMap(f => f.at.slice(1).map((_, i) => f.at.slice(0, i + 2).join('/'))))].sort((a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : 1));
  say(`PC에 있는 영상 ${sum(S)}${want && want !== S.length ? ` (전에 센 것은 ${want}개)` : ''}`); for (const d of dirs) say(`  ${d}: ${sum(S.filter(f => f.d === d))}`); if (!S.length) return false;
  if (!await U.login(1)) { say('로그인이 필요해요.'); return false; } const p = await W.open();
  try {
    await show(p); const q = await E.quota(p, () => E.reload(p)), free = (q.basic || {})['result.unusedQuota'], K = A.kidsOf([]), have = new Map();
    const look = async d => { const l = (await X.folder(p, d.split('/'), true)).l; K.delete(d); if (l.length) K.set(d, new Set(l.map(x => x.n))); for (const x of l) if (x.dir) K.keys.set(d + '/' + x.n, String(x.raw.resourceKey)); have.set(d, l); return l; };
    const lack = () => { const bad = [], left = S.filter(f => { const x = (have.get(f.d) || []).find(x => !x.dir && x.n.toLowerCase() === f.n.toLowerCase()); if (x && x.z !== f.z) bad.push(f.r); return !x; }); if (bad.length) throw new Error(`MYBOX에 이름은 같고 크기가 다른 것이 ${bad.length}개 있어 멈춤: ${bad.slice(0, 3)}`); return left; };
    const has = d => { const i = d.lastIndexOf('/'), l = have.get(d.slice(0, i)); return !!l && l.some(x => x.dir && x.n === d.slice(i + 1)); }; await look(TOP); for (const d of dirs) if (has(d)) await look(d);
    let todo = lack(); const need = todo.reduce((a, f) => a + f.z, 0); say(`이미 있는 것 ${S.length - todo.length}개, 올릴 것 ${sum(todo)}, MYBOX 남은 자리 ${free === undefined ? '모름' : g2(free)}`); if (free === undefined || free < need + (+process.env.UP_SPARE || 2e8)) { say('자리가 모자라거나 알 수 없어 올리지 않았어요.'); return false; }
    await L.again(p); for (const d of dirs) if (!has(d)) { const at = d.split('/'); await A.mkdir(p, at.slice(0, -1), at[at.length - 1], K); await look(at.slice(0, -1).join('/')); if (!has(d)) throw new Error('만든 폴더가 안 보임: ' + d); have.set(d, []); say(`폴더를 만들었어요: ${d}`); }
    for (let pass = 1; todo.length && pass <= 3; pass++) {
      const B = []; for (const d of dirs) { let b = null; for (const f of todo.filter(f => f.d === d).sort((a, b) => a.z - b.z)) { if (b && b.reduce((a, x) => a + x.z, 0) + f.z <= LIM) b.push(f); else B.push(b = [f]); } }
      for (const [i, b] of B.entries()) { const t = Date.now(), d = b[0].d; say(`[${i + 1}/${B.length}] ${d}: ${sum(b)}`); let bad = ''; try { bad = await A.put(p, { at: b[0].at, files: b }, K); } catch (e) { say('    ' + e.message); await L.again(p); } if (bad) say('    올리다 실패한 것이 있어요: ' + bad); await look(d); say(`    ${Math.round((Date.now() - t) / 1000)}초, 이름과 크기가 맞는 것 ${S.length - lack().length} / ${S.length}개`); }
      todo = lack();
    }
    const q2 = await E.quota(p, () => E.reload(p)); fs.writeFileSync(path.join(D, '오즈모올리기결과.json'), JSON.stringify({ 끝: new Date().toISOString(), 모두: S.length, 맞음: S.length - todo.length, 못올린것: todo.map(f => f.r), 용량: q2 }, null, 1)); say(todo.length ? `못 올린 것 ${sum(todo)}` : `모두 올렸고 이름과 크기가 맞아요: ${sum(S)}`, JSON.stringify(q2)); await U.home(p).catch(() => { }); return !todo.length;
  } finally { p.close(); }
}
if (require.main === module) main().then(v => process.exit(v ? 0 : 2), e => { say('멈췄어요: ' + (e && e.message || e)); process.exit(1); });
