/* 나중에 받은 사진(아이클라우드_원본)을 이미 정리한 「사진정리」에 더하기. 지우는 기능은 없다
   node add.js --plan [--home 폴더]    무엇이 새것인지 가려 「기록\더하기계획.json」과 표를 만든다(아무것도 옮기지 않는다)
   node add.js --go [--picked] [--dry] 그 계획대로 새것만 제자리로 옮긴다(이동기록을 남긴다. 되돌리기로 되돌릴 수 있다). 고르기 화면에서 고른 것과 이미 있는 것(더하기가르기.json)은 넣지 않는다
                                       --src 폴더  다른 받은 폴더(집 폴더 안의 이름, 예: 아이폰사진_원본)
                                       --picked 고른 목록이 없으면 멈춘다  --dry 몇 장인지만 보여 준다
   가르는 차례: ① 내용이 똑같은 것이 있음 ② 지우기로 고른 것과 같음 ③ 같은 때 찍은 같은 사진(파일만 다름) ④ 새것 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), S = require('./sort.js'), C = require('./core.js');
const has = a => process.argv.includes(a), at = process.argv.indexOf('--home'), H = at > 0 ? path.resolve(process.argv[at + 1]) : os.homedir(), si = process.argv.indexOf('--src'), SRC = path.join(H, si > 0 ? process.argv[si + 1] : '아이클라우드_원본'), TO = path.join(H, '사진정리'), REC = path.join(TO, S.LOG), PLAN = path.join(REC, '더하기계획.json'), DL = path.join(H, 'Downloads');
const n0 = n => n.toLocaleString('ko-KR'), gb = b => b >= 1e9 ? (b / 1e9).toFixed(2) + 'GB' : (b / 1e6).toFixed(1) + 'MB', files = u => [u.main, ...u.extra, ...(u.live || [])], size = l => l.reduce((a, u) => a + files(u).reduce((b, f) => b + f.size, 0), 0), day = t => t == null ? '' : C.fmtTime(t).slice(0, 10), top = f => f.folder.normalize('NFC').split('/')[0];
const BOXY = /^[pv]\d{8}_\d{9}_[0-9a-f-]{8,}/i, px = f => (f.w || 0) * (f.h || 0), shape = f => f.w && f.h ? Math.min(f.w, f.h) / Math.max(f.w, f.h) : null, near = (a, b) => a == null || b == null || Math.abs(a - b) < 0.02, put = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v);
const BIN = '지울것', EVENT = '8_여행과행사', SMALL = '7_같은사진_다른파일', tally = l => [...l.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n0(n)}`).join(', ');

/* 찍은 때를 모르는 것: 압축에 적힌 시각이 믿을 만하면 그것, 아니면 앞뒤 IMG 번호의 사진이 찍힌 날 사이로 짐작한다 */
function guess(U, all) {
  const num = f => { const m = /^IMG_E?(\d{4})\b/i.exec(f.name); return m ? +m[1] : null; }, known = all.filter(f => f.when != null && f.from === '촬영 정보' && num(f) != null).map(f => [num(f), f.when]).sort((a, b) => a[0] - b[0]);
  for (const u of U) if (u.main.when == null && num(u.main) != null) {
    const n = num(u.main), lo = known.filter(k => k[0] < n && n - k[0] <= 40), hi = known.filter(k => k[0] > n && k[0] - n <= 40); let best = null;
    for (const a of lo) for (const b of hi) { const gap = b[1] - a[1]; if (gap >= 0 && gap < 45 * 86400 && (!best || b[0] - a[0] < best.w)) best = { w: b[0] - a[0], t: a[1] + gap * (n - a[0]) / (b[0] - a[0]) }; }
    if (best) { u.main.when = Math.round(best.t); u.main.from = '번호로 짐작'; }
  }
}

async function plan() {
  const got = si > 0 ? fs.readdirSync(SRC, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('_')).flatMap(e => S.walk(path.join(SRC, e.name), '').files) : S.walk(SRC, path.resolve(TO)).files, base = fs.readdirSync(TO, { withFileTypes: true }).filter(e => e.isDirectory() && e.name.normalize('NFC') !== S.LOG).map(e => path.join(TO, e.name)), old = base.flatMap(d => S.walk(d, '').files), wed = old.filter(p => /^0_/.test(path.relative(TO, p))), rest = old.filter(p => !/^0_/.test(path.relative(TO, p))); console.log(`받은 것 ${n0(got.length)}개, 정리된 것 ${n0(old.length)}개를 읽는 중…`);
  const N = await S.readAll(got, SRC, '새 사진'), O = await S.readAll(rest, TO, '정리된 사진'), bySize = new Map(), list = f => f && fs.existsSync(f) ? C.rowsToFiles(C.parseCsv(C.decodeText(fs.readFileSync(f)))).files : []; for (const m of list(S.findListIn(DL, /^MYBOX목록_.*\.csv$/))) put(bySize, m.kind + m.size, m);
  const byName = new Map(list(S.findListIn(DL, /^아이폰_?사진목록_.*\.csv$/)).filter(m => m.wall != null).map(m => [m.name.toLowerCase() + '|' + m.size, m.wall])); let zt = {}; try { zt = JSON.parse(fs.readFileSync(path.join(SRC, '압축시각.json'), 'utf8')); } catch { }
  for (const f of N) { S.setDate(f, bySize, byName); const z = zt[(f.folder + '/' + f.name).normalize('NFC')]; if (z && (f.when == null || f.from === '파일 날짜')) { f.when = C.parseTime(z).wall; f.from = '압축에 적힌 때'; } else if (f.from === '파일 날짜') { f.when = null; f.from = ''; } } for (const f of O) S.setDate(f, bySize, byName);
  const tOf = f => f.src === 'file' ? null : f.kst, U = C.makeUnits(N, tOf), K = C.makeUnits(O, tOf); guess(U, [...N, ...O]);
  /* ① 내용 */
  const zs = new Set(N.map(f => f.size)), byHash = new Map(), hash = f => f.hash ??= S.hash(f.path); for (const u of K) for (const f of files(u)) if (zs.has(f.size)) put(byHash, hash(f), { f, u }); for (const p of wed) { const z = fs.statSync(p).size; if (zs.has(z)) put(byHash, S.hash(p), { f: { path: p, folder: path.relative(TO, p).split(path.sep).slice(0, -1).join('/'), size: z }, u: null }); }
  const seen = new Map();
  for (const u of U) {
    const h = byHash.get(hash(u.main)) || [], keep = h.find(x => top(x.f) !== BIN), gone = h.find(x => top(x.f) === BIN);
    if (keep) { u.st = '똑같은 파일이 있음'; u.mate = keep.f; u.more = files(u).slice(1).filter(f => !(byHash.get(hash(f)) || []).length); } else if (gone) { u.st = '지우기로 고른 것과 같음'; u.mate = gone.f; }
    else if (seen.has(u.main.hash)) { u.st = '받은 것끼리 겹침'; u.mate = seen.get(u.main.hash).main; } else seen.set(u.main.hash, u);
  }
  /* ③ 같은 때(1초 안) 찍은 같은 사진: 이름이 같거나, MYBOX가 이름을 바꾼 것이면서 모양이 같고 그 초에 하나뿐일 때만 */
  const T = new Map(); for (const u of K) if (u.main.when != null && u.main.from !== '파일 날짜') put(T, u.main.kind + u.main.when, u); const at1 = f => [0, -1, 1].flatMap(d => T.get(f.kind + (f.when + d)) || []); let unsure = [];
  const N1 = new Map(); for (const u of U) if (u.main.when != null) put(N1, u.main.kind + u.main.when, u);
  for (const u of U) if (!u.st && u.main.when != null && u.main.from !== '번호로 짐작') {
    const c = at1(u.main), a = c.filter(x => (x.main.stem || x.main.name) === (u.main.stem || u.main.name) && near(shape(x.main), shape(u.main))), b = c.filter(x => BOXY.test(x.main.name) && near(shape(x.main), shape(u.main))), solo = (N1.get(u.main.kind + u.main.when) || []).length === 1, hit = a.length ? a : solo && b.length && new Set(b.map(x => x.main.when)).size === b.length ? [b.sort((x, y) => Math.abs(x.main.when - u.main.when) - Math.abs(y.main.when - u.main.when))[0]] : [];
    if (!hit.length) { if (c.length) { u.may = c.map(x => x.main); unsure.push(u); } continue; }
    const k = hit.find(x => top(x.main) !== BIN && top(x.main) !== SMALL) || hit[0], w = top(k.main); u.mate = k.main; u.mateLive = !!k.live;
    u.st = w === BIN ? '지우기로 고른 것과 같음' : files(k).length > files(u).length || px(k.main) > px(u.main) * 1.01 || px(k.main) >= px(u.main) * 0.99 && k.main.size >= u.main.size && !u.live ? '같은 사진의 더 좋은 판이 있음' : '같은 사진인데 이번 것이 더 좋음';
  }
  /* ④ 새것과 더 좋은 것의 자리: 이미 만든 시기 폴더의 날짜 안이면 그 폴더, 아니면 종류와 달 */
  const span = new Map(); for (const u of K) if (top(u.main) === EVENT && u.main.when != null && u.main.from !== '파일 날짜') { const k = u.main.folder.normalize('NFC').split('/')[1], d = day(u.main.when), s = span.get(k); span.set(k, s ? [d < s[0] ? d : s[0], d > s[1] ? d : s[1]] : [d, d]); }
  for (const u of U) { u.st ||= '새것'; u.cat = S.classify(u); const d = day(u.main.when), e = u.main.from !== '번호로 짐작' && /^[123]_/.test(u.cat) ? [...span].filter(([, [a, b]]) => d && d >= a && d <= b) : []; u.dir = e.length === 1 ? path.join(EVENT, e[0][0]) : S.folderOf(u.cat, u.main.when); }
  return { U, K, unsure, span };
}
/* 고르기 화면에서 저장한 목록 가운데 이번에 받은 사진이 들어 있는 가장 새것 */
function chosen() {
  let L = []; try { L = fs.readdirSync(DL).filter(n => /^지울것_.*\.csv$/.test(n.normalize('NFC'))).map(n => path.join(DL, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs); } catch { }
  for (const f of L) { const l = C.parseCsv(C.decodeText(fs.readFileSync(f))).slice(1).map(r => r[0]).filter(p => p && path.resolve(p).toLowerCase().startsWith(SRC.toLowerCase() + path.sep)); if (l.length) return { f, list: l }; } return null;
}
function show({ U, unsure }) {
  const say = (...a) => console.log(...a); say(`\n받은 것 ${n0(U.length)}장(라이브 포토는 한 장으로 셈) ${gb(size(U))}`); const st = [...new Set(U.map(u => u.st))].sort();
  for (const s of st) { const l = U.filter(u => u.st === s); say(`  ${s}: ${n0(l.length)}장 ${gb(size(l))} (사진 ${n0(l.filter(u => u.main.kind === 'p').length)}, 비디오 ${n0(l.filter(u => u.main.kind === 'v').length)})` + (l[0].mate ? ` | 짝이 있는 곳: ${tally(l.map(u => top(u.mate) || '받은 것'))}` : '')); }
  const F = U.filter(u => u.st === '새것'), B = U.filter(u => u.st === '같은 사진인데 이번 것이 더 좋음'); say('새것의 자리:', tally(F.map(u => u.dir.split(path.sep).slice(0, 2).join('/')))); say('새것의 날짜 근거:', tally(F.map(u => u.main.from || '모름'))); say('새것의 기기:', tally(F.map(u => u.main.model || u.main.make || '표시 없음')).slice(0, 300)); say('새것의 종류:', tally(F.map(u => u.main.ext))); say('새것의 달:', tally(F.map(u => day(u.main.when).slice(0, 7) || '모름').sort()).slice(0, 900));
  if (B.length) say('더 좋은 것의 크기 견줌(이번 것 / 있던 것):', B.slice(0, 6).map(u => `${u.main.name} ${u.main.w}x${u.main.h} ${gb(u.main.size)} / ${u.mate.name.slice(0, 24)} ${u.mate.w}x${u.mate.h} ${gb(u.mate.size)}`).join(' | ')); say(`같은 때 찍었지만 같은 사진인지 확실하지 않은 것: ${n0(unsure.length)}장`, unsure.slice(0, 6).map(u => `${u.main.name}(${u.main.w}x${u.main.h}) ~ ${u.may.slice(0, 2).map(m => `${m.name.slice(0, 22)}(${m.w}x${m.h})`).join(',')}`).join(' | '));
}

async function main() {
  if (has('--plan')) {
    const p = await plan(); show(p); fs.mkdirSync(REC, { recursive: true }); const J = p.U.map(u => ({ st: u.st, cat: u.cat, dir: u.dir, when: u.main.when == null ? '' : C.fmtTime(u.main.when), from: u.main.from, model: u.main.model || u.main.make, kind: u.main.kind, w: u.main.w, h: u.main.h, files: files(u).map(f => ({ p: f.path, z: f.size })), mate: u.mate ? { p: u.mate.path, z: u.mate.size, w: u.mate.w, h: u.mate.h } : null, may: (u.may || []).map(m => m.path) }));
    fs.writeFileSync(PLAN, JSON.stringify(J)); fs.writeFileSync(path.join(REC, '더하기계획.csv'), C.toCsv([['판정', '종류', '찍은 시각', '날짜 근거', '기기', '넣을 자리', '받은 파일', '크기', '짝']].concat(J.map(u => [u.st, u.cat, u.when, u.from, u.model, u.dir, u.files[0].p, u.files[0].z, u.mate ? u.mate.p : ''])))); return console.log('표:', path.join(REC, '더하기계획.csv'));
  }
  if (has('--go')) {
    const cut = path.join(REC, '더하기가르기.json'), G = fs.existsSync(cut) ? JSON.parse(fs.readFileSync(cut, 'utf8')) : { skip: [], swap: [] }, low = p => path.resolve(p).normalize('NFC').toLowerCase(), skip = new Set(G.skip.map(low)), swap = new Map(G.swap.map(s => [low(s.new), s])), pick = chosen();
    if (!pick && has('--picked')) throw new Error('다운로드 폴더에 새 사진에서 고른 「지울것_….csv」가 없어요. 고르기 화면에서 「목록 저장」을 눌러 주세요.'); const drop = new Set((pick ? pick.list : []).map(low)); if (pick) console.log(`고르신 목록 ${path.basename(pick.f)}: ${n0(drop.size)}개는 넣지 않아요.`);
    const J = JSON.parse(fs.readFileSync(PLAN, 'utf8')).filter(u => { const p = low(u.files[0].p); return !drop.has(p) && !skip.has(p) && (u.st === '새것' || swap.has(p)); }), used = new Set(), moves = [], d = new Date(), p2 = n => String(n).padStart(2, '0'), id = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
    const out = []; for (const u of J) { const w = swap.get(low(u.files[0].p)); if (!w) continue; if (!fs.existsSync(w.old) || fs.statSync(w.old).size !== w.oldz) { console.log('  바꿀 옛 사진이 달라져 새 사진만 넣음:', w.old); continue; } u.dir = path.dirname(path.relative(TO, w.old)); const to = path.join(TO, SMALL, path.basename(w.old)); if (fs.existsSync(to) || used.has(to.toLowerCase())) { console.log('  옛 사진을 옮길 자리에 같은 이름이 있어 그대로 둠:', w.old); continue; } used.add(to.toLowerCase()); moves.push({ from: w.old, to, size: w.oldz, shot: '' }); out.push({ old: path.relative(TO, w.old).split(path.sep).join('/'), z: w.oldz, neu: u.files[0].p }); }
    for (const u of J) { if (u.files.some(f => !fs.existsSync(f.p) || fs.statSync(f.p).size !== f.z)) { console.log('  그사이 바뀌어 그대로 둠:', u.files[0].p); continue; } for (let n = 1; ; n++) { const to = u.files.map(f => { const e = path.extname(f.p), b = path.basename(f.p, e); return path.join(TO, u.dir, (n === 1 ? b : `${b} (${n})`) + e); }); if (to.some(t => used.has(t.toLowerCase()) || fs.existsSync(t))) continue; to.forEach((t, i) => { used.add(t.toLowerCase()); moves.push({ from: u.files[i].p, to: t, size: u.files[i].z, shot: u.from === '번호로 짐작' ? '' : u.when }); }); break; } }
    if (has('--dry')) { const z = l => l.reduce((a, m) => a + m.size, 0), add = moves.filter(m => m.from.startsWith(SRC)); return console.log(`넣을 것 ${n0(J.length)}장(파일 ${n0(add.length)}개 ${gb(z(add))}), 더 좋은 것으로 바꿀 것 ${out.length}장. 아무것도 옮기지 않았어요.`); }
    fs.writeFileSync(path.join(REC, `더하기기록_${id}.json`), JSON.stringify({ add: moves.filter(m => m.from.startsWith(SRC)).map(m => ({ r: path.relative(TO, m.to).split(path.sep).join('/'), z: m.size })), out }));
    const r = S.run({ src: SRC, to: TO, moves }, id); console.log(`${n0(r.ok)}개를 제자리로 옮겼어요. 못 옮긴 것 ${r.bad.length}개. 기록: ${r.log}`); r.bad.slice(0, 10).forEach(b => console.log('  ' + b)); return;
  }
  console.log('--plan 또는 --go 를 붙여 주세요.');
}
if (require.main === module) main().catch(e => { console.log('멈췄어요: ' + (e && e.stack || e)); process.exitCode = 1; });
module.exports = { plan, guess };
