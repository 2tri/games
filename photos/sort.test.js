/* node photos/sort.test.js — 임시 폴더에 가짜 사진을 만들어 옮기고 되돌려 본다 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), assert = require('assert'), S = require('./sort.js'), C = require('./core.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sort-')); let n = 0; const ok = async (name, f) => { await f(); n++; };
/* 촬영 정보가 든 가장 작은 JPG */
function jpg({ t, make, model, soft, w = 4032, h = 3024, pad = '' }) {
  const ent = [], exif = [], A = (list, tag, s) => s && list.push([tag, 2, Buffer.from(s + '\0')]);
  A(ent, 0x010f, make); A(ent, 0x0110, model); A(ent, 0x0131, soft); A(exif, 0x9003, t);
  const size = l => 2 + l.length * 12 + 4 + l.reduce((a, e) => a + (e[2].length > 4 ? e[2].length + e[2].length % 2 : 0), 0);
  const dir = (l, at) => { const b = Buffer.alloc(size(l)); b.writeUInt16LE(l.length, 0); let d = 2 + l.length * 12 + 4; l.forEach(([tag, ty, v], i) => { const o = 2 + i * 12; b.writeUInt16LE(tag, o); b.writeUInt16LE(ty, o + 2); b.writeUInt32LE(ty === 4 ? 1 : v.length, o + 4); if (v.length <= 4) v.copy(b, o + 8); else { b.writeUInt32LE(at + d, o + 8); v.copy(b, d); d += v.length + v.length % 2; } }); return b; };
  const ptr = Buffer.alloc(4); ent.push([0x8769, 4, ptr]); ptr.writeUInt32LE(8 + size(ent), 0);
  const head = Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0]), body = Buffer.concat([Buffer.from('Exif\0\0'), head, dir(ent, 8), dir(exif, 8 + size(ent))]), len = Buffer.alloc(2); len.writeUInt16BE(body.length + 2);
  const sof = Buffer.from([0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...(t || make || soft ? [Buffer.from([0xff, 0xe1]), len, body] : []), sof, Buffer.from([0xff, 0xda]), Buffer.from(pad), Buffer.from([0xff, 0xd9])]);
}
const put = (p, b, when) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); if (when) fs.utimesSync(p, when, when); };
const all = d => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath || e.path, e.name)).filter(p => !p.includes(path.sep + '기록' + path.sep)) : [];
const sums = d => all(d).map(p => crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex')).sort();
const rel = (d, name) => all(d).filter(p => path.basename(p) === name).map(p => path.relative(d, p).split(path.sep).join('/'));

(async () => {
  const src = path.join(root, '받은사진들'), to = path.join(root, '사진정리'), list = path.join(root, 'MYBOX목록_x.csv');
  const I = { make: 'Apple', model: 'iPhone 13' }, cam = jpg({ t: '2025:02:15 14:00:01', make: 'SONY', model: 'ILCE-7M4', w: 7008, h: 4672 }), one = jpg({ t: '2024:03:01 10:00:00', ...I, pad: 'one' }), unk = jpg({ w: 1080, h: 1440, pad: 'unknown' });
  put(path.join(src, 'DSC0001.JPG'), cam);
  put(path.join(src, 'IMG_0001.JPG'), one); put(path.join(src, 'IMG_0001 (1).JPG'), one); put(path.join(src, '다른폴더/IMG_0001.JPG'), jpg({ t: '2024:03:02 10:00:00', ...I, pad: 'two' }));
  put(path.join(src, 'IMG_0002.JPG'), jpg({ t: '2024:04:01 10:00:00', ...I, pad: 'live' })); put(path.join(src, 'IMG_0002.MOV'), Buffer.from('not a real movie'));
  put(path.join(src, 'edit.jpg'), jpg({ t: '2024:10:02 18:00:00', soft: 'Adobe Photoshop Lightroom Classic', w: 3360, h: 5040 }));
  put(path.join(src, 'KakaoTalk_20230405_121314.jpg'), jpg({ w: 1080, h: 1440, pad: 'k' })); put(path.join(src, 'IMG_9000.PNG'), jpg({ w: 1170, h: 2532, pad: 's' }));
  put(path.join(src, 'unknown.jpg'), unk); put(path.join(src, 'nodate.jpg'), jpg({ w: 900, h: 700 })); put(path.join(src, '메모.txt'), Buffer.from('x')); put(path.join(src, '2019.zip'), Buffer.from('PK'));
  put(list, C.toCsv([['찍은 시각', '올린 시각', '크기(바이트)', '종류', '가로', '세로', '바꾼 시각'], ['2016-05-06 07:08:09', '', unk.length, '사진', 1080, 1440, ''], ['2024-03-01 10:00:00', '', one.length, '사진', 4032, 3024, ''], ['2019-01-01 00:00:00', '', 123456, '사진', 4032, 3024, '']]));
  const before = sums(src), pl = await S.plan(src, to, list), rc = S.received(pl);
  await ok('계획만으로는 아무것도 옮기지 않는다', () => { assert.deepEqual(sums(src), before); assert(!fs.existsSync(to)); });
  await ok('미리보기 파일을 만든다', () => { const h = fs.readFileSync(S.report(pl, rc, 't'), 'utf8'); assert(h.includes('ILCE-7M4') && h.includes('압축 파일 1개')); assert.deepEqual(sums(src), before); });
  await ok('목록과 견줘 못 받은 것을 센다', () => { assert.equal(rc.all, 3); assert.equal(rc.miss.length, 1); assert.equal(rc.miss[0].size, 123456); });
  const r = S.run(pl, '20260101_000000');
  await ok('옮긴 뒤 한 개도 빠지지 않는다', () => { assert.deepEqual(r.bad, []); assert.deepEqual([...sums(src), ...sums(to)].sort(), before); assert.equal(all(src).length, 2); });
  await ok('카메라는 찍은 날로', () => { assert.deepEqual(rel(to, 'DSC0001.JPG'), ['1_카메라/2025-02-15/DSC0001.JPG']); assert.deepEqual(rel(to, 'edit.jpg'), ['1_카메라/2024-10-02/edit.jpg']); });
  await ok('이름이 같은 다른 사진은 둘 다 남는다', () => assert.deepEqual(all(path.join(to, '2_폰사진/2024/2024-03')).map(p => path.basename(p)).sort(), ['IMG_0001 (2).JPG', 'IMG_0001.JPG']));
  await ok('똑같은 파일은 (1)이 붙은 쪽을 따로 둔다', () => assert.deepEqual(rel(to, 'IMG_0001 (1).JPG'), ['6_똑같은파일/IMG_0001 (1).JPG']));
  await ok('라이브 포토는 함께', () => { assert.deepEqual(rel(to, 'IMG_0002.JPG'), ['2_폰사진/2024/2024-04/IMG_0002.JPG']); assert.deepEqual(rel(to, 'IMG_0002.MOV'), ['2_폰사진/2024/2024-04/IMG_0002.MOV']); });
  await ok('받은 사진·캡처·날짜 모름', () => { assert.deepEqual(rel(to, 'KakaoTalk_20230405_121314.jpg'), ['5_받은사진/2023/KakaoTalk_20230405_121314.jpg']); assert.deepEqual(rel(to, 'IMG_9000.PNG'), ['4_화면캡처/날짜모름/IMG_9000.PNG']); assert.deepEqual(rel(to, 'nodate.jpg'), ['5_받은사진/날짜모름/nodate.jpg']); });
  await ok('촬영 정보가 없으면 MYBOX 목록의 날짜를 쓴다', () => assert.deepEqual(rel(to, 'unknown.jpg'), ['5_받은사진/2016/unknown.jpg']));
  await ok('두 번째로 넣은 폴더도 이미 정리한 것과 견준다', async () => {
    const s2 = path.join(root, '둘째'); put(path.join(s2, 'IMG_7777.JPG'), one); put(path.join(s2, 'IMG_0001.JPG'), jpg({ t: '2024:03:05 10:00:00', ...I, pad: 'three' }));
    const b2 = [...sums(s2), ...sums(to)].sort(), p2 = await S.plan(s2, to, list), r2 = S.run(p2, '20260102_000000'); assert.deepEqual(r2.bad, []); assert.deepEqual([...sums(s2), ...sums(to)].sort(), b2);
    assert.deepEqual(rel(to, 'IMG_7777.JPG'), ['6_똑같은파일/IMG_7777.JPG']); assert.deepEqual(rel(to, 'IMG_0001 (3).JPG'), ['2_폰사진/2024/2024-03/IMG_0001 (3).JPG']);
    const u = S.undo(to); assert.deepEqual([u.ok, u.bad.length], [2, 0]); assert.equal(all(s2).length, 2);
  });
  await ok('되돌리면 처음 그대로', () => { const u = S.undo(to); assert.deepEqual(u.bad, []); assert.deepEqual(sums(src), before); assert.equal(rel(src, 'IMG_0001.JPG').length, 2); assert.equal(all(to).length, 0); assert.equal(S.undo(to), null); });
  await ok('있는 파일을 덮어쓰지 않는다', async () => { const p3 = await S.plan(src, to, list), m = p3.moves[0]; put(m.to, Buffer.from('먼저 있던 것')); const r3 = S.run(p3, '20260103_000000'); assert.equal(r3.bad.length, 1); assert(fs.existsSync(m.from)); assert.equal(fs.readFileSync(m.to, 'utf8'), '먼저 있던 것'); });
  await ok('폰과 MYBOX의 같은 사진: 좋은 쪽만 남기고, 되돌리면 처음 그대로', async () => {
    const box = path.join(root, 'b', 'MYBOX'), ph = path.join(root, 'b', '아이폰'), out = path.join(root, 'b', '사진정리'), T = '2022:05:06 07:08:09', J = (o) => jpg({ t: T, ...I, ...o });
    put(path.join(box, 'IMG_1.JPG'), J({ w: 640, h: 480, pad: 'small' })); put(path.join(ph, '202205_a/IMG_1.JPG'), J({ pad: 'big' }));                 // 폰이 크다
    put(path.join(box, 'IMG_2.JPG'), jpg({ t: '2022:05:07 07:08:09', ...I, pad: 'bigger one' })); put(path.join(ph, '202205_a/IMG_2.JPG'), jpg({ t: '2022:05:07 07:08:09', ...I, pad: 'b' }));   // MYBOX가 크다
    put(path.join(box, 'IMG_3.JPG'), jpg({ t: '2022:05:08 07:08:09', ...I, pad: 'live2' })); put(path.join(box, 'IMG_3.MOV'), Buffer.from('mov-a')); put(path.join(ph, '202205_a/IMG_3.JPG'), jpg({ t: '2022:05:08 07:08:09', ...I, pad: 'live2' })); put(path.join(ph, '202205_a/IMG_3.MOV'), Buffer.from('mov-bb'));
    put(path.join(box, 'IMG_4.JPG'), jpg({ t: '2022:05:09 07:08:09', ...I, pad: '4' })); put(path.join(ph, '202205_a/IMG_5.JPG'), jpg({ t: '2022:05:09 07:08:09', ...I, pad: '5' }));               // 같은 초, 다른 이름
    put(path.join(ph, '202205_a/IMG_6.PNG'), jpg({ w: 1170, h: 2532, pad: '6' })); const pcsv = path.join(root, 'b', '아이폰_사진목록_x.csv'), z6 = fs.statSync(path.join(ph, '202205_a/IMG_6.PNG')).size;
    put(pcsv, C.toCsv([['파일 이름', '찍은 시각', '크기(바이트)', '종류(사진/영상)', '폴더', '시각 출처'], ['IMG_6.PNG', '2022-06-01 01:02:03', '' + z6, '사진', '202206_a', '파일 날짜']]));
    const b1 = sums(box), b2 = sums(ph), a = await S.plan(box, out, null, pcsv); assert.deepEqual(S.run(a, '20260101_000000').bad, []);
    const q = await S.plan(ph, out, null, pcsv); assert.equal(q.unsure, 1); S.report(q, S.received(q), 't'); assert.deepEqual(S.run(q, '20260102_000000').bad, []);
    const d = '2_폰사진/2022/2022-05/', w = '7_같은사진_다른파일/2022/';
    assert.deepEqual(all(out).map(p => path.relative(out, p).split(path.sep).join('/')).sort(), [d + 'IMG_1.JPG', d + 'IMG_2.JPG', d + 'IMG_3.JPG', d + 'IMG_3.MOV', d + 'IMG_4.JPG', d + 'IMG_5.JPG', '4_화면캡처/2022/IMG_6.PNG', w + 'IMG_1.JPG', w + 'IMG_2.JPG', w + 'IMG_3.JPG', w + 'IMG_3.MOV'].sort());
    assert(fs.readFileSync(path.join(out, d + 'IMG_1.JPG')).includes('big')); assert(fs.readFileSync(path.join(out, d + 'IMG_2.JPG')).includes('bigger one')); assert(fs.readFileSync(path.join(out, w + 'IMG_1.JPG')).includes('small'));
    assert.deepEqual(sums(out), [...b1, ...b2].sort()); assert.deepEqual(S.undo(out).bad, []); assert.deepEqual(sums(ph), b2); assert.deepEqual(sums(out), b1); assert.deepEqual(S.undo(out).bad, []); assert.deepEqual(sums(box), b1);
  });
  await ok('MYBOX가 이름을 바꾼 사진도 폰 것과 짝을 찾는다', async () => {
    const box = path.join(root, 'c', 'MYBOX'), ph = path.join(root, 'c', '아이폰'), out = path.join(root, 'c', '사진정리'), U = '_E1780179-1BC0-4A1F-A03F-395E70279698', at = s => `2024:11:14 19:18:${s}`;
    const live = jpg({ t: at('57'), ...I, pad: 'L' }), mov = Buffer.from('same movie');
    put(path.join(ph, 'IMG_10.JPG'), live); put(path.join(ph, 'IMG_10.MOV'), mov); put(path.join(box, 'P20241114_191857385' + U + '.JPG'), live); put(path.join(box, 'P20241114_191857385' + U + '.MOV'), mov);     // 내용까지 같음
    put(path.join(ph, 'IMG_11.JPG'), jpg({ t: '2024:11:12 14:33:20', w: 1400, h: 1050, pad: 'original' })); put(path.join(box, 'P20241112_143320758' + U + '.JPG'), jpg({ w: 1050, h: 1400, pad: 's' }));               // 줄어든 사본, 촬영 정보 없음
    for (const i of [1, 2]) { put(path.join(ph, `IMG_2${i}.JPG`), jpg({ t: '2024:11:13 10:00:00', ...I, pad: 'burst' + i })); put(path.join(box, `P20241113_100000${i}00${U}.JPG`), jpg({ t: '2024:11:13 10:00:00', ...I, w: 2016, h: 1512, pad: 'b' + i })); }   // 같은 초 두 장씩
    for (const i of [1, 2]) put(path.join(ph, `IMG_3${i}.JPG`), jpg({ t: '2024:11:13 11:00:00', ...I, pad: 'x' + i })); put(path.join(box, `P20241113_110000100${U}.JPG`), jpg({ t: '2024:11:13 11:00:00', ...I, w: 2016, h: 1512 }));     // 장수가 다르면 그대로
    put(path.join(ph, 'IMG_41.JPG'), jpg({ t: '2024:11:13 12:00:00', ...I })); put(path.join(box, `P20241113_120000100${U}.JPG`), jpg({ t: '2024:11:13 12:00:00', ...I, w: 1000, h: 1000 }));     // 비율이 다르면 그대로
    const b0 = [...sums(box), ...sums(ph)].sort(), csv = path.join(root, 'c', 'MYBOX목록_y.csv'); put(csv, C.toCsv([['찍은 시각', '올린 시각', '크기(바이트)', '종류', '가로', '세로', '바꾼 시각'], ['2024-11-14 19:18:57', '', '99999', '라이브 포토', 4032, 3024, '']]));
    for (const [i, d] of [box, ph].entries()) { const q = await S.plan(d, out, csv, null); if (!i) assert.equal(S.received(q).miss.length, 0); else assert.equal(q.unsure, 2); assert.deepEqual(S.run(q, '2026010' + (i + 1) + '_000000').bad, []); }
    const main = all(out).map(p => path.relative(out, p).split(path.sep).join('/')).filter(p => !/^[67]_/.test(p)).map(p => path.basename(p)).sort();
    assert.deepEqual(main.filter(n => /^IMG/.test(n)), ['IMG_11.JPG', 'IMG_21.JPG', 'IMG_22.JPG', 'IMG_31.JPG', 'IMG_32.JPG', 'IMG_41.JPG']);
    assert.deepEqual(main.filter(n => /^P/.test(n)).map(n => n.slice(0, 18)), ['P20241113_11000010', 'P20241113_12000010', 'P20241114_19185738', 'P20241114_19185738']);
    assert.deepEqual([...sums(box), ...sums(ph), ...sums(out)].sort(), b0); S.undo(out); assert.deepEqual(S.undo(out).bad, []); assert.deepEqual([...sums(box), ...sums(ph)].sort(), b0);
  });
  await ok('명령에 적은 목록 파일을 그대로 쓴다', async () => {
    const src = path.join(root, 'd', '사진'), csv = path.join(root, 'd', '폰.csv'); put(path.join(src, 'IMG_1.PNG'), Buffer.from('x')); put(csv, C.toCsv([['파일 이름', '찍은 시각', '크기(바이트)', '종류'], ['IMG_1.PNG', '2020-01-02 03:04:05', '1', '사진']]));
    const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'sort.js'), src, '--preview', '--now', '--phone', csv], { encoding: 'utf8' });
    assert.match(r.stdout, /아이폰 목록: .*폰\.csv/); const d = path.join(root, 'd', '사진정리', '기록'); assert.match(fs.readFileSync(path.join(d, fs.readdirSync(d).find(n => /^계획/.test(n))), 'utf8'), /아이폰 목록/);
  });
  await ok('통째로 둘 폴더는 나누지 않는다', async () => {
    const src = path.join(root, 'e', '사진'), out = path.join(root, 'e', '사진정리'), a = jpg({ t: '2026:01:10 12:00:00', make: 'SONY', model: 'ILCE-7M4', w: 7008, h: 4672, pad: 'w1' });
    put(path.join(src, '행사', 'W_1.JPG'), a); put(path.join(src, '행사', '하위', 'W_2.JPG'), jpg({ t: '2026:01:10 12:00:00', make: 'SONY', model: 'ILCE-7M4', w: 7008, h: 4672, pad: 'w2' })); put(path.join(src, '낱개', 'W_1.JPG'), a); put(path.join(src, '낱개', 'IMG_5.JPG'), jpg({ t: '2026:01:10 12:00:00', ...I, pad: 'p' }));
    const b0 = [...sums(src)].sort(), q = await S.plan(src, out, null, null, '웨딩=행사'); assert.equal(q.unsure, 0); assert.deepEqual(S.sums(q).filter(x => x.n).map(x => [x.t, x.n]), [['0_웨딩', 2], ['2_폰사진', 1], ['6_똑같은파일', 1]]);
    assert.deepEqual(S.run(q, '20260103_000000').bad, []); assert.ok(fs.existsSync(path.join(out, '0_웨딩', '행사', '하위', 'W_2.JPG'))); assert.ok(fs.existsSync(path.join(out, '0_웨딩', '행사', 'W_1.JPG')));
    put(path.join(src, '또', 'x.JPG'), a); assert.equal((await S.plan(src, out, null, null)).units[0].cat, '6_똑같은파일');
    await assert.rejects(S.plan(src, out, null, null, '웨딩=없는폴더')); fs.rmSync(path.join(src, '또'), { recursive: true }); assert.deepEqual(S.undo(out).bad, []); assert.deepEqual([...sums(src)].sort(), b0);
  });
  await ok('시작 파일: 폰과 MYBOX를 함께 정리하고 되돌린다', async () => {
    const h = path.join(root, 'h'), box = path.join(h, 'MYBOX_원본', '사진'), ph = path.join(h, '아이폰사진_원본'), to = path.join(h, '사진정리'), U = '_E1780179-1BC0-4A1F-A03F-395E70279698', go = (...a) => { const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'start.js'), '--home', h, ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); assert.doesNotMatch(r.stdout, /멈췄어요/, r.stdout); return r.stdout; };
    const a = jpg({ t: '2024:05:01 10:00:00', ...I, pad: 'a' }), wed = p => jpg({ t: '2026:01:10 12:00:00', make: 'SONY', model: 'ILCE-7M4', w: 7008, h: 4672, pad: p });
    put(path.join(box, '행사1', 'W_1.JPG'), wed('1')); put(path.join(box, '행사2', 'S_1.JPG'), wed('2')); put(path.join(box, '낱개', 'P20240501_100000000' + U + '.JPG'), a); put(path.join(box, '낱개', '빈.JPG'), Buffer.alloc(0));
    put(path.join(box, '낱개', '사본1.JPG'), jpg({ t: '2024:06:01 10:00:00', ...I, pad: 's' })); put(path.join(box, '낱개', '사본1 (1).JPG'), jpg({ t: '2024:06:01 10:00:00', ...I, pad: 's' })); const pk = path.join(box, '낱개', 'P20240701_100000000' + U + '.HEIC'); put(pk, Buffer.from('heic')); put(pk.replace('.HEIC', '.MOV'), Buffer.from('movie'));
    put(path.join(ph, '202405_a', 'IMG_1.JPG'), a); put(path.join(ph, '202405_a', 'IMG_2.JPG'), jpg({ t: '2024:05:02 10:00:00', ...I, pad: 'b' })); put(path.join(ph, '_staging', 'IMG_3.JPG'), Buffer.from('받는 중')); put(path.join(ph, '추가_a', 'IMG_8.JPG'), jpg({ t: '2024:05:03 10:00:00', ...I, pad: 'x' }));
    put(path.join(h, 'Downloads', '아이폰_꼭받을것_20260101.csv'), C.toCsv([['파일 이름', '찍은 시각', '크기(바이트)', '종류', '폴더', '까닭'], ['IMG_2.JPG', '', String(fs.statSync(path.join(ph, '202405_a', 'IMG_2.JPG')).size), '', '', ''], ['IMG_3.JPG', '', '5', '', '', '']]));
    put(path.join(h, 'Downloads', '지울것_20260101_1200.csv'), C.toCsv([['파일', '크기(바이트)'], [pk, '4'], [path.join(h, 'Downloads', '아이폰_꼭받을것_20260101.csv'), '1']]));
    put(path.join(h, '사진분류', '설정.json'), JSON.stringify({ '통째로': { '이름': '웨딩', '폴더': ['행사1', '행사2', '없는폴더'] } }));
    const b0 = sums(h), before = all(h).sort(); assert.match(go('--check', '--now'), /2개 가운데 1개 받음, 안 받은 것 1개[^]*2개 가운데 지금 있는 것 1개[^]*빈\.JPG/); assert.deepEqual(all(h).sort(), before); assert.match(go('--check'), /방금 전까지/);
    assert.match(go('--same-now'), /똑같은 파일 1개/); assert.deepEqual(rel(to, '사본1 (1).JPG'), ['지울것/똑같은파일/사본1 (1).JPG']); go('--undo-trash'); assert.deepEqual(all(h).filter(p => !/옮긴기록/.test(p)).sort(), before); go('--same-now');
    const o = go('--yes', '--now'); assert.match(o, /2개를 옮겼어요/); assert.deepEqual(rel(to, 'IMG_1.JPG'), ['2_폰사진/2024/2024-05/IMG_1.JPG']); assert.equal(rel(to, 'P20240501_100000000' + U + '.JPG')[0].split('/')[0], '6_똑같은파일'); assert.deepEqual(rel(to, 'W_1.JPG'), ['0_웨딩/행사1/W_1.JPG']); assert.deepEqual(rel(to, path.basename(pk).replace('.HEIC', '.MOV')), ['지울것/직접고른것/' + path.basename(pk).replace('.HEIC', '.MOV')]); assert.ok(fs.existsSync(path.join(ph, '_staging', 'IMG_3.JPG')));
    assert.deepEqual(rel(ph, 'IMG_8.JPG'), ['추가_a/IMG_8.JPG']); assert.match(go('--check', '--now'), /추가_」 폴더\): 1개[^]*정리할 사진이 없어요/); put(path.join(ph, 'z', 'IMG_4.JPG'), jpg({ t: '2024:05:04 10:00:00', ...I, pad: 'z' })); put(path.join(h, 'Downloads', '아이폰_받은파일목록_20260101.csv'), C.toCsv([['파일 이름', '크기(바이트)'], ['IMG_3.JPG', '5']])); assert.match(go('--check', '--now'), /안 받은 것 0개, 폰에 없어서 못 받은 것 1개/); fs.rmSync(path.join(ph, 'z'), { recursive: true }); fs.rmSync(path.join(h, 'Downloads', '아이폰_받은파일목록_20260101.csv')); assert.deepEqual(S.undo(to).bad, []); const left = all(h).filter(p => !/옮긴기록/.test(p)).map(p => crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex')).sort(); assert.deepEqual(left, b0);
  });
  await ok('받는 중인 폴더를 알아본다', () => assert.equal(S.fresh(src), true));
  await ok('넓은 폴더와 정리한 폴더는 거절한다', () => { const h = os.homedir(); for (const d of [path.parse(h).root, h, path.dirname(h)]) assert(S.refuse(d, path.join(root, 'x')), d); assert(S.refuse(to, to)); assert(S.refuse(path.join(root, '없는폴더'), to)); assert.equal(S.refuse(src, to), ''); });
  await ok('파일 이름에서 날짜', () => { const d = s => { const t = S.nameDate(s); return t == null ? null : C.fmtTime(t); }; assert.equal(d('Screenshot_2024-03-01-12-34-56.png'), '2024-03-01 12:34:56'); assert.equal(d('20210102_030405.jpg'), '2021-01-02 03:04:05'); assert.equal(d('IMG_1234.JPG'), null); assert.equal(d('1612345678901.jpg'), null); });
  console.log(`${n}가지 모두 통과`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
