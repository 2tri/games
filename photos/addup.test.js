/* node addup.test.js  더 올리기: 없는 것 고르기와 묶기 */
'use strict';
const A = require('assert'), path = require('path'), { lack, group, kidsOf } = require('./addup.js'); let n = 0; const t = (s, f) => { f(); n++; console.log('통과', s); };
const f = (r, z = 10) => ({ r: r.split('/').join(path.sep), p: path.resolve('/pc', r), z }), box = (p, z = 10) => ({ p: ('사진정리/' + p).split('/'), z }), mine = l => new Set(l.map(x => x.p.normalize('NFC').toLowerCase()));
const all = [box('2_폰사진/2020/2020-01/a.jpg'), box('2_폰사진/2020/2020-01/b.jpg', 11), box('5_받은사진/2020/한글.jpg')]; all.dirs = new Set(['사진정리', '사진정리/2_폰사진', '사진정리/2_폰사진/2020', '사진정리/2_폰사진/2020/2020-01', '사진정리/5_받은사진', '사진정리/5_받은사진/2020']);
t('있는 것은 빼고, 크기가 다른 것과 이번 것이 아닌 것은 따로', () => { const l = ['2_폰사진/2020/2020-01/A.JPG', '2_폰사진/2020/2020-01/b.jpg', '2_폰사진/2020/2020-01/c.jpg', '1_카메라/x.jpg'].map(r => f(r)), r = lack(l, all, mine(l.slice(0, 3))); A.deepEqual([r.ok, r.todo.length, r.clash.length, r.other.length], [1, 1, 1, 1]); A.equal(r.todo[0].p, l[2].p); });
t('풀어 쓴 한글 이름도 같은 이름으로 본다', () => { const l = [f('5_받은사진/2020/한글.jpg'.normalize('NFD'))]; A.equal(lack(l, all, mine(l)).ok, 1); });
t('있는 폴더에는 파일로, 없는 폴더는 폴더째', () => { const B = group(['2_폰사진/2020/2020-01/c.jpg', '2_폰사진/2021/2021-01/d.jpg', '2_폰사진/2021/2021-02/e.jpg', '8_여행/봄/g.jpg'].map(r => f(r)), all.dirs); A.deepEqual(B.map(b => [b.at.join('/'), b.dir, b.files.length]), [['사진정리/2_폰사진/2020/2020-01', null, 1], ['사진정리/2_폰사진', '2021', 2], ['사진정리', '8_여행', 1]]); });
t('MYBOX에 「사진정리」가 없으면 멈춘다', () => A.throws(() => group([f('1_카메라/x.jpg')], new Set())));
t('많으면 나누고, 새 폴더는 두 번 만들지 않는다', () => { const B = group([...Array(1300)].flatMap((_, i) => [f(`2_폰사진/2020/2020-01/n${i}.jpg`), f(`2_폰사진/2022/m${i}.jpg`)]), all.dirs); A.deepEqual(B.filter(b => !b.dir).map(b => b.files.length), [600, 600, 100]); A.deepEqual(B.filter(b => b.dir).map(b => [b.dir, b.files.length]), [['2022', 1300]]); A.deepEqual(group(B.find(b => b.dir).files, new Set([...all.dirs, '사진정리/2_폰사진/2022'])).map(b => [b.dir, b.files.length]), [[null, 600], [null, 600], [null, 100]]); });
t('폴더마다 보여야 할 이름', () => { all.dirs.add('사진정리/2_폰사진/2022'); const K = kidsOf(all); A.ok(K.get('사진정리/2_폰사진').has('2022') && !K.has('사진정리/2_폰사진/2022')); A.deepEqual([...K.get('사진정리')].sort(), ['2_폰사진', '5_받은사진']); K.put(['사진정리', '8_여행', 'z.jpg']); A.ok(K.get('사진정리').has('8_여행')); });
console.log(n + '가지 모두 통과');
