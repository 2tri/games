/* 사진 정리 시작 — 받은 폰 사진과 MYBOX 사진을 함께 견줘 정리한다. 「사진정리_시작.cmd」를 더블클릭하면 이것이 돈다. 완전히 지우는 기능은 없다.
   node start.js               차례로 묻고 진행한다
   node start.js --check       확인과 미리보기만 한다(아무것도 옮기지 않는다)
   node start.js --same-now    MYBOX 사진 가운데 내용이 똑같은 파일을 「지울것」으로 옮긴다
   node start.js --undo-trash  마지막에 「지울것」으로 옮긴 것을 제자리로 되돌린다
   덧붙이기: --home <폴더>(시험용), --yes(묻지 않음), --now(방금 받은 폴더여도 진행) */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), S = require('./sort.js'), C = require('./core.js');
const has = a => process.argv.includes(a), at = process.argv.indexOf('--home'), H = at > 0 ? path.resolve(process.argv[at + 1]) : os.homedir();
const BOX = path.join(H, 'MYBOX_원본', '사진'), PHONE = path.join(H, '아이폰사진_원본'), TO = path.join(H, '사진정리'), TRASH = path.join(TO, '지울것'), DL = path.join(H, 'Downloads'), SET = path.join(H, '사진분류', '설정.json');
const n0 = n => n.toLocaleString('ko-KR'), gb = b => b >= 1e9 ? (b / 1e9).toFixed(1) + 'GB' : (b / 1e6).toFixed(1) + 'MB', d2 = n => String(n).padStart(2, '0'), now = () => { const d = new Date(); return `${d.getFullYear()}${d2(d.getMonth() + 1)}${d2(d.getDate())}_${d2(d.getHours())}${d2(d.getMinutes())}${d2(d.getSeconds())}`; };
const media = d => fs.existsSync(d) ? S.walk(d, '').files : [], size = p => { try { return fs.statSync(p).size; } catch { return -1; } };
const newest = re => { try { return fs.readdirSync(DL).filter(n => re.test(n.normalize('NFC'))).map(n => path.join(DL, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || null; } catch { return null; } };
const table = f => { const [h, ...r] = C.parseCsv(C.decodeText(fs.readFileSync(f))).filter(x => x.length > 1); return r.map(x => Object.fromEntries(h.map((k, i) => [k, x[i]]))); };
const yes = async q => has('--yes') || (process.stdin.isTTY && /^(예|네|ㅇㅇ?|y|yes)$/i.test(await S.ask(q + ' (예 / 그냥 Enter는 아니요): ')));

/* 지울것으로 옮기기: 옮기기 전에 기록을 먼저 적는다. 덮어쓰지 않는다 */
function trash(list, name) {
  const dir = path.join(TRASH, name), used = new Set(), mv = [];
  for (const p of list) { const e = path.extname(p), b = path.basename(p, e); let t; for (let n = 1; ; n++) { t = path.join(dir, n === 1 ? b + e : `${b} (${n})${e}`); if (!used.has(t.toLowerCase()) && !fs.existsSync(t)) break; } used.add(t.toLowerCase()); mv.push([p, t]); }
  if (!mv.length) return 0; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(TRASH, `옮긴기록_${now()}.json`), JSON.stringify(mv)); let ok = 0;
  for (const [a, b] of mv) try { fs.renameSync(a, b); ok++; } catch (e) { console.log(`  못 옮김: ${a} (${e.code || e.message})`); }
  return ok;
}
function undoTrash() {
  const l = fs.existsSync(TRASH) ? fs.readdirSync(TRASH).filter(n => /^옮긴기록_.*\.json$/.test(n.normalize('NFC'))).sort() : []; if (!l.length) return console.log('되돌릴 기록이 없어요.');
  const f = path.join(TRASH, l[l.length - 1]); let ok = 0, bad = 0; for (const [a, b] of JSON.parse(fs.readFileSync(f, 'utf8'))) { if (!fs.existsSync(b) && fs.existsSync(a)) continue; if (!fs.existsSync(b) || fs.existsSync(a)) { bad++; continue; } fs.mkdirSync(path.dirname(a), { recursive: true }); fs.renameSync(b, a); ok++; }
  if (!bad) fs.renameSync(f, f.replace(/\.json$/, '.되돌림')); console.log(`「지울것」에서 ${n0(ok)}개를 제자리로 되돌렸어요.${bad ? ` 못 되돌린 것 ${bad}개` : ''}`);
}
/* 나누지 않고 통째로 둘 폴더는 이 PC의 설정.json에서 읽는다. 예: {"통째로":{"이름":"행사","폴더":["폴더1","폴더2"]}} */
const whole = () => { if (!fs.existsSync(SET)) return ''; const w = JSON.parse(fs.readFileSync(SET, 'utf8').replace(/^\ufeff/, ''))['통째로'] || {}, l = (w['폴더'] || []).filter(d => media(path.join(BOX, d)).length); return l.length ? w['이름'] + '=' + l.join(',') : ''; };

/* 내용이 똑같은 파일: 남는 쪽이 실제로 있고 내용이 같은지 옮기기 직전에 다시 확인한다 */
async function sameNow() {
  const pl = await S.plan(BOX, TO, null, null, whole()), files = u => [u.main, ...u.extra, ...(u.live || [])], out = pl.units.filter(u => u.same).flatMap(files).map(f => f.path), gone = new Set(out), stay = new Map();
  for (const p of media(BOX)) if (!gone.has(p)) { const z = size(p); (stay.get(z) || stay.set(z, []).get(z)).push(p); }
  const sure = out.filter(p => { const h = S.hash(p); return (stay.get(size(p)) || []).some(q => S.hash(q) === h); });
  const z = sure.reduce((a, p) => a + size(p), 0), k = trash(sure, '똑같은파일'); console.log(`내용이 똑같은 파일 ${n0(k)}개(${gb(z)})를 「지울것」으로 옮겼어요. 같은 파일이 하나씩 남아 있어요.${out.length > sure.length ? ` 확인이 안 돼 그대로 둔 것 ${out.length - sure.length}개` : ''}`);
}

/* 직접 고른 것 옮기기: 정리하기 전 폴더와 정리한 폴더 안의 것만 받는다 */
async function picked(check) {
  const pick = newest(/^지울것_\d{8}_\d{4}.*\.csv$/); if (pick) {
    const low = p => path.resolve(p).toLowerCase() + path.sep, roots = [BOX, PHONE, TO].map(low), no = [TRASH, path.join(TO, S.LOG)].map(low), l = table(pick), ok = l.filter(r => roots.some(q => low(r['파일']).startsWith(q)) && !no.some(q => low(r['파일']).startsWith(q)) && size(r['파일']) === +r['크기(바이트)']), set = new Set(ok.map(r => path.resolve(r['파일'])));
    for (const p of [...set]) { const e = path.extname(p), b = path.basename(p, e).toLowerCase(), d = path.dirname(p); if (/^\.(heic|jpe?g)$/i.test(e)) for (const n of fs.readdirSync(d)) if (/\.mov$/i.test(n) && path.basename(n, path.extname(n)).toLowerCase() === b) set.add(path.join(d, n)); }   // 라이브 포토의 짧은 영상도 함께
    console.log(`[2] 직접 고른 지울 것: ${path.basename(pick)}, ${n0(l.length)}개 가운데 지금 있는 것 ${n0(ok.length)}개 ${gb([...set].reduce((a, p) => a + size(p), 0))}`);
    if (set.size && !check && await yes('    「지울것」 폴더로 옮길까요? 완전히 지우지는 않아요.')) console.log(`    ${n0(trash([...set], '직접고른것'))}개를 옮겼어요.`);
  } else console.log('[2] 직접 고른 지울 것: 아직 없음 (「지울것고르기.html」에서 「목록 저장」을 누르면 여기서 옮겨요)');
}

async function main() {
  if (has('--undo-trash')) return undoTrash(); if (has('--same-now')) return sameNow();
  const check = has('--check'), box = media(BOX), ph = media(PHONE); console.log(`MYBOX 사진 폴더: ${n0(box.length)}개\n아이폰 사진 폴더: ${n0(ph.length)}개\n`);
  const aside = fs.existsSync(PHONE) ? fs.readdirSync(PHONE, { withFileTypes: true }).filter(e => e.isDirectory() && /^추가_/.test(e.name.normalize('NFC'))).reduce((a, e) => a + fs.readdirSync(path.join(PHONE, e.name), { recursive: true, withFileTypes: true }).filter(x => x.isFile()).length, 0) : 0; if (aside) console.log(`따로 둔 사진(「추가_」 폴더): ${n0(aside)}개는 섞지 않고 그대로 둬요.\n`);
  if (!box.length && !ph.length) { await picked(check); return console.log('정리할 사진이 없어요. 이미 정리했다면 「사진정리」 폴더를 열어 보세요.'); }
  if (ph.length && !has('--now') && S.fresh(PHONE)) return console.log('아이폰 사진이 방금 전까지 들어오고 있어요. 다 받고 3분쯤 지나서 다시 열어 주세요.');

  const need = newest(/^아이폰_꼭받을것_.*\.csv$/); if (need && ph.length + box.length) {
    const old = path.join(TO, '2_폰사진'), have = new Set([...ph, ...media(old), ...media(path.join(TO, '3_영상')), ...media(path.join(TO, '4_화면캡처')), ...media(path.join(TO, '5_받은사진')), ...media(path.join(TO, '1_카메라'))].map(p => path.basename(p).toLowerCase() + '|' + size(p))), l = table(need), key = r => r['파일 이름'].toLowerCase() + '|' + r['크기(바이트)'], lost = l.filter(r => !have.has(key(r))), fin = newest(/^아이폰_받은파일목록_.*\.csv$/), seen = new Set(fin ? table(fin).map(key) : []), miss = lost.filter(r => !seen.has(key(r)));      // 받은파일목록에 있는데 PC에 없으면 폰에 없어서 못 받은 것
    console.log(`[1] 아이폰에서 꼭 받을 것 ${n0(l.length)}개 가운데 ${n0(l.length - lost.length)}개 받음, 안 받은 것 ${n0(miss.length)}개${lost.length > miss.length ? `, 폰에 없어서 못 받은 것 ${n0(lost.length - miss.length)}개` : ''}`);
    if (miss.length && !check && !await yes('    아직 덜 받았어요. 받은 것까지만 먼저 정리할까요?')) return console.log('그만뒀어요. 다 받은 뒤 다시 열어 주세요.');
  }
  await picked(check);
  const src = [BOX, PHONE].filter(d => media(d).length), zero = src.flatMap(media).filter(p => size(p) === 0); console.log('[3] 견주는 중이에요. 몇 분 걸릴 수 있어요.');
  const pl = await S.plan(src, TO, S.findListIn(DL, /^MYBOX목록_.*\.csv$/), S.findListIn(DL, /^아이폰_?사진목록_.*\.csv$/), whole()), id = now(), page = S.report(pl, null, id);
  for (const s of S.sums(pl)) if (s.n) console.log(`    ${s.t}: ${n0(s.n)}장, ${gb(s.z)}`);
  if (pl.unsure) console.log(`    같은 때 찍었지만 같은 사진인지 확실하지 않아 그대로 둔 것 ${n0(pl.unsure)}장`); if (pl.unread) console.log(`    읽지 못해 그대로 둔 것 ${n0(pl.unread)}개`); if (pl.rest.n) console.log(`    사진이 아니라 그대로 둔 파일 ${n0(pl.rest.n)}개`); for (const p of zero) console.log(`    내용이 빈 파일: ${p}`);
  console.log(`    미리보기: ${page}`); if (check) return console.log('\n확인만 했어요. 아무것도 옮기지 않았어요.');
  if (process.platform === 'win32' && !has('--yes')) require('child_process').spawn('explorer.exe', [page], { detached: true, stdio: 'ignore' }).unref();
  if (!await yes('[4] 미리보기를 봤나요? 이대로 정리할까요?')) return console.log('옮기지 않았어요. 사진은 그대로예요.');
  const r = S.run(pl, id); console.log(`\n${n0(r.ok)}개를 정리했어요. ${TO}\n되돌리려면 「되돌리기.cmd」에 「사진정리」 폴더를 끌어다 놓으세요.`); r.bad.slice(0, 10).forEach(b => console.log('  못 옮김: ' + b));
}
main().catch(e => { console.log('멈췄어요: ' + (e && e.stack || e)); process.exitCode = 1; });
