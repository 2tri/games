/* node photos/core.test.js — 맞추기 규칙 시험 (모두 만든 자료) */
const C = require('./core.js'), assert = require('assert');
const F = (name, t, size, o = {}) => C.makeFile({ name, kind: C.kindOf(C.nameParts(name).ext), t: C.parseTime(t), size, src: o.src || (t ? 'exif' : ''), folder: o.folder ?? 'D', alt: o.alt ?? null });
const run = (p, b, opt) => C.match(p, b, opt);
const st = (r, name) => { const u = r.units.find(u => u.main.name === name || u.extra.some(f => f.name === name)); return u && u.st; };
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const T = i => C.fmtTime(C.parseTime('2024-05-01 10:00:00').wall + i * 137);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('통과', name); };

t('시각 읽기', () => {
  assert.equal(C.fmtTime(C.toKst(C.parseTime('2024-03-01T03:34:56.000Z'))), '2024-03-01 12:34:56');
  assert.equal(C.fmtTime(C.toKst(C.parseTime('2024-03-01T12:34:56+0900'))), '2024-03-01 12:34:56');
  assert.equal(C.fmtTime(C.toKst(C.parseTime('1709264096000'))), '2024-03-01 12:34:56');
  assert.equal(C.fmtTime(C.parseTime('2024. 3. 1. 오후 12:34:56').wall), '2024-03-01 12:34:56');
  assert.equal(C.fmtTime(C.parseTime('2024:03:01 12:34:56').wall), '2024-03-01 12:34:56');
  assert.equal(C.parseTime('2024-03-01 12:34').sec, false);
  assert.equal(C.parseTime('0000:00:00 00:00:00'), null);
});
t('시각이 같으면 있음 (형식이 바뀌어 크기가 달라도)', () => { const r = run([F('IMG_1.HEIC', T(1), 100)], [F('IMG_1.JPG', T(1), 250)]); assert.equal(st(r, 'IMG_1.HEIC'), 'ok'); });
t('이름과 크기가 같으면 있음', () => { const r = run([F('IMG_1.HEIC', T(1), 100)], [F('IMG_1.HEIC', '', 100)]); assert.equal(st(r, 'IMG_1.HEIC'), 'ok'); });
t('이름만 같으면 애매함', () => { const r = run([F('IMG_1.HEIC', T(1), 100)], [F('IMG_1.HEIC', '', 90)]); assert.equal(st(r, 'IMG_1.HEIC'), 'maybe'); });
t('이름만 같고 날이 다르면 없음 (예전 폰 사진)', () => { const r = run([F('IMG_1.HEIC', T(1), 100)], [F('IMG_1.HEIC', '2019-05-01 10:00:00', 90)]); assert.equal(st(r, 'IMG_1.HEIC'), 'no'); assert.match(r.units[0].why, /2019-05-01/); });
t('아무것도 안 맞으면 없음', () => { const r = run([F('IMG_1.HEIC', T(1), 100)], [F('IMG_2.HEIC', T(2), 90)]); assert.equal(st(r, 'IMG_1.HEIC'), 'no'); });
t('세계 표준시 목록은 9시간 더해 맞춤', () => {
  const p = many(20, i => F(`IMG_${i}.HEIC`, T(i) + '+09:00', 100 + i)), utc = i => C.fmtTime(C.parseTime(T(i)).wall - 9 * 3600);
  let r = run(p, many(20, i => F(`x${i}.jpg`, utc(i), 5000 + i))); assert.equal(r.shift, 9 * 3600); assert.equal(r.ok, 20);
  r = run(p, many(20, i => F(`x${i}.jpg`, utc(i) + 'Z', 5000 + i))); assert.equal(r.shift, 0); assert.equal(r.ok, 20);
  r = run(p, many(20, i => F(`IMG_${i}.HEIC`, T(i), 100 + i))); assert.equal(r.shift, 0); assert.equal(r.ok, 20);
});
t('해외에서 찍은 사진: 그 자리 시각으로도, 한국 시각으로도 맞음', () => {
  const p = [F('IMG_1.HEIC', '2024-05-01 10:00:00+01:00', 100)];
  assert.equal(run(p, [F('a.jpg', '2024-05-01 10:00:00', 1)]).ok, 1); assert.equal(run(p, [F('a.jpg', '2024-05-01 18:00:00', 1)]).ok, 1);
});
t('라이브 포토는 한 장으로 세고, 짧은 영상이 없으면 따로 알림', () => {
  const p = [F('IMG_1.HEIC', T(1), 100), F('IMG_1.MOV', T(1), 900), F('IMG_2.HEIC', T(2), 101), F('IMG_2.MOV', T(2), 901)];
  const r = run(p, [F('IMG_1.HEIC', T(1), 100), F('IMG_1.MOV', T(1), 900), F('IMG_2.HEIC', T(2), 101)]);
  assert.equal(r.total, 2); assert.equal(r.lives, 2); assert.equal(r.ok, 2); assert.equal(r.liveMiss, 1); assert.equal(r.boxUnits, 2);
});
t('같은 이름의 다른 날 영상은 라이브 포토로 묶지 않음', () => { const r = run([F('IMG_1.HEIC', T(1), 100), F('IMG_1.MOV', '2023-01-01 00:00:00', 900)], []); assert.equal(r.total, 2); });
t('고친 사진(IMG_E)은 원본과 한 장', () => { const r = run([F('IMG_1.HEIC', T(1), 100), F('IMG_E1.JPG', T(1), 200)], [F('IMG_1.HEIC', T(1), 100)]); assert.equal(r.total, 1); assert.equal(r.ok, 1); assert.equal(r.edited, 1); });
t('같은 초에 여러 장인데 MYBOX에 모자라면 애매함', () => {
  const p = [F('IMG_1.HEIC', T(1), 100), F('IMG_2.HEIC', T(1), 101), F('IMG_3.HEIC', T(1), 102)];
  const r = run(p, [F('20240501.jpg', T(1), 7)]); assert.equal(r.ok, 0); assert.equal(r.maybe, 3);
  const q = run(p, [F('IMG_2.HEIC', T(1), 101)]); assert.equal(st(q, 'IMG_2.HEIC'), 'ok'); assert.equal(q.no, 2);
});
t('같은 사진이 두 번 올라가 있어도 다른 사진의 짝이 되지 않음', () => {
  const r = run([F('IMG_1.HEIC', T(1), 100), F('IMG_2.HEIC', T(1), 101)], [F('IMG_1.HEIC', T(1), 100), F('IMG_1(1).HEIC', T(1), 100)]);
  assert.equal(r.dup, 1); assert.equal(st(r, 'IMG_1.HEIC'), 'ok'); assert.equal(st(r, 'IMG_2.HEIC'), 'no');
});
t('MYBOX가 이름을 그대로 둘 때, 시각만 같고 이름이 다르면 애매함', () => {
  const p = many(20, i => F(`IMG_${i}.HEIC`, T(i), 100 + i)), b = p.slice(0, 19).map(f => F(f.name, C.fmtTime(f.wall), f.size)).concat(F('IMG_77.HEIC', T(19), 5));
  const r = run(p, b); assert.equal(r.keeps, true); assert.equal(st(r, 'IMG_19.HEIC'), 'maybe');
});
t('찍은 시각이 없는 사진은 파일 날짜만으로 있음이라 하지 않음', () => { const r = run([F('a.png', T(1), 100, { src: 'file' })], [F('b.png', T(1), 50)]); assert.equal(r.maybe, 1); });
t('영상: 녹화 시각이 몇 초 어긋나도 이름이 같으면 있음', () => { const r = run([F('IMG_9.MOV', T(9), 1000)], [F('IMG_9.MOV', C.fmtTime(C.parseTime(T(9)).wall + 3), 800)]); assert.equal(r.ok, 1); });
t('목록 기간 밖 사진 세기', () => { const r = run([F('IMG_1.HEIC', '2020-01-01 00:00:00', 1), F('IMG_2.HEIC', T(2), 2)], [F('IMG_2.HEIC', T(2), 2)]); assert.equal(r.before, 1); });
t('초가 없는 목록은 시각만으로 맞추지 않음', () => { const r = run([F('IMG_1.HEIC', T(0), 1)], [F('z.HEIC', '2024-05-01 10:00', 2)]); assert.equal(r.ok, 0); assert.equal(r.noSec, 1); });
t('CSV 저장하고 다시 읽기', () => {
  const a = [F('IMG_1, "봄".HEIC', T(1) + '+01:00', 100), F('IMG_2.MOV', T(2), 2e9, { alt: 1709264096 }), F('c.png', T(3), 5, { src: 'file' })];
  const r = C.rowsToFiles(C.parseCsv(C.decodeText(new TextEncoder().encode(C.filesToCsv(a)))));
  assert.equal(r.err, ''); assert.deepEqual(r.files, a);
});
t('달별 표 합계가 전체와 같음', () => {
  const p = many(300, i => F(`IMG_${i}.HEIC`, C.fmtTime(C.parseTime(T(0)).wall + i * 90000), 100 + i)), r = run(p, p.filter((_, i) => i % 7));
  const s = k => r.months.reduce((a, m) => a + m[k], 0); assert.equal(s('phone'), 300); assert.equal(s('no'), r.no); assert.equal(r.ok + r.maybe + r.no, 300); assert.equal(s('box'), r.boxUnits);
});
/* MYBOX 목록에는 파일 이름이 없다 */
const M = (t, size, o = {}) => C.makeFile({ name: '', kind: o.kind || 'p', t: C.parseTime(t), size, src: t ? 'exif' : '', w: o.w, h: o.h, live: o.live });
const base = many(20, i => F(`IMG_${100 + i}.HEIC`, T(50 + i), 3e6 + i)), baseM = base.map(f => M(C.fmtTime(f.wall), f.size));
t('이름 없는 목록: 시각과 크기로 맞춤', () => { const r = run(base, baseM.slice(1)); assert.equal(r.noName, true); assert.equal(r.renamed, false); assert.equal(r.ok, 19); assert.equal(r.no, 1); assert.equal(r.boxUnits, 19); });
t('이름 없는 목록: 크기를 그대로 두는데 시각만 같으면 애매함, 폰에서 고친 사진이면 있음', () => {
  const r = run([...base, F('IMG_1.HEIC', T(1), 4e6), F('IMG_2.HEIC', T(2), 4e6), F('IMG_E2.HEIC', T(2), 5e6)], [...baseM, M(T(1), 9e6), M(T(2), 6e6)]);
  assert.equal(st(r, 'IMG_1.HEIC'), 'maybe'); assert.equal(st(r, 'IMG_2.HEIC'), 'ok');
});
t('이름 없는 목록: 형식을 바꿔 올려 크기가 다 다르면 시각만으로 있음', () => { const r = run(base, baseM.map(m => M(C.fmtTime(m.wall), m.size + 777))); assert.equal(r.ok, 20); });
t('이름 없는 목록: 연사 가운데 크기가 다른 것은 없음', () => { const r = run([...base, F('IMG_1.HEIC', T(1), 4e6), F('IMG_2.HEIC', T(1), 4.1e6)], [...baseM, M(T(1), 4e6)]); assert.equal(st(r, 'IMG_1.HEIC'), 'ok'); assert.equal(st(r, 'IMG_2.HEIC'), 'no'); });
t('라이브 포토: 크기가 사진만이든 영상까지 더한 것이든 맞춤, 움직이는 부분도 있음', () => {
  const p = [F('IMG_1.HEIC', T(1), 3e6), F('IMG_1.MOV', T(1), 2e6), F('IMG_2.HEIC', T(2), 3e6 + 1), F('IMG_2.MOV', T(2), 2e6), F('IMG_3.HEIC', T(3), 3e6 + 2), F('IMG_3.MOV', T(3), 2e6)];
  const r = run(p, [M(T(1), 5e6, { live: true }), M(T(2), 3e6 + 1, { live: true }), M(T(3), 3e6 + 2)]);
  assert.equal(r.ok, 3); assert.equal(r.liveMiss, 1); assert.ok(r.units.filter(u => u.st === 'ok').every(u => /크기/.test(u.why)));
});
t('찍은 시각이 없는 캡처: 크기와 가로세로가 같으면 있음, 크기만 같으면 애매함', () => {
  const g = (n, size, w, h) => C.makeFile({ name: n, kind: 'p', t: C.parseTime(T(1)), size, w, h, src: 'file', folder: 'D' });
  const r = run([g('a.png', 5e5, 1179, 2556), g('b.png', 6e5, 1179, 2556), g('c.png', 7e5, 1179, 2556)], [M(T(9), 5e5, { w: 2556, h: 1179 }), M(T(9), 6e5, { w: 10, h: 20 })]);
  assert.equal(st(r, 'a.png'), 'ok'); assert.equal(st(r, 'b.png'), 'maybe'); assert.equal(st(r, 'c.png'), 'no');
});
t('찍은 시각이 둘 다 있고 크기만 같으면 있음이라 하지 않음', () => { const r = run([F('IMG_1.HEIC', T(1), 3e6)], [M('2019-05-05 01:02:03', 3e6)]); assert.equal(r.maybe, 1); });
t('이름 없는 목록도 세계 표준시·해외 사진을 맞춤', () => {
  const r = run(base, baseM.map(m => M(C.fmtTime(m.wall - 32400), m.size + 1))); assert.equal(r.shift, 32400); assert.equal(r.ok, 20);
  const q = run([F('IMG_1.HEIC', T(1), 3e6)], [M(C.fmtTime(C.parseTime(T(1)).wall + 7 * 3600), 3e6)]); assert.equal(q.ok, 1);
});
t('버튼이 만든 CSV 읽기', () => {
  const r = C.rowsToFiles(C.parseCsv('찍은 시각,올린 시각,크기(바이트),종류,가로,세로,바꾼 시각\r\n2026-12-20 10:39:43,2026-12-21 20:41:56,5980347,라이브 포토,4284,5712,\r\n,2026-12-21 20:41:56,99,영상,1,2,\r\n'));
  assert.equal(r.err, ''); assert.equal(r.files.length, 2); assert.equal(r.files[0].live, true); assert.equal(r.files[0].kind, 'p'); assert.equal(r.files[1].kind, 'v'); assert.equal(r.files[1].kst, null);
});
console.log(n + '가지 모두 통과');
