"""final.py 시험: 가짜 폴더로 갈래마다 하나씩.  python3 final.test.py"""
import csv, hashlib, importlib.util, json, os, tempfile
from pathlib import Path
s = importlib.util.spec_from_file_location('final', Path(__file__).resolve().parent / 'final.py'); F = importlib.util.module_from_spec(s); s.loader.exec_module(F)
H = Path(tempfile.mkdtemp(prefix='final_')); TO, D, REC = H / '사진정리', H / '사진분류', H / '사진정리' / '기록'; BIN = TO / '지울것'; P, I = H / '아이폰사진_원본', H / '아이클라우드_원본' / '묶음_01'
def w(p, b): p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(b); return p
def j(p, o): w(p, json.dumps(o, ensure_ascii=False).encode())
def c(p, rows): p.parent.mkdir(parents=True, exist_ok=True); f = open(p, 'w', encoding='utf-8-sig', newline=''); csv.writer(f).writerows(rows); f.close()
box, up, inbox, mv, phone, ic, plan = [], [], [], [], [], [], []
def ph(d, n, b): phone.append([d, n, len(b), hashlib.sha1(b).hexdigest(), '2024-01-01 10:00:00', '사진']); return P / d / n
def moved(a, r, b, mybox=True):
    mv.append({'from': str(a), 'to': str(TO / r)}); w(TO / r, b); up.append({'r': r, 'p': str(TO / r), 'z': len(b)})
    if mybox: box.append({'p': ['사진정리', *r.split('/')], 'z': len(b)})
A = lambda n: bytes([n]) * (100 + n)
moved(ph('a', 'IMG_1.HEIC', A(1)), '2_폰사진/2024/2024-01/IMG_1.HEIC', A(1)); moved(ph('a', 'IMG_2.HEIC', A(2)), '2_폰사진/2024/2024-01/IMG_2.HEIC', A(2), False)      # 2: 올렸다고 적혔지만 MYBOX에 없음
for e, n in (('HEIC', 3), ('MOV', 4)): a = ph('a', 'IMG_3.' + e, A(n)); mv.append({'from': str(a), 'to': str(TO / '2_폰사진/2024/2024-01' / ('P3.' + e))}); w(TO / '2_폰사진/2024/2024-01' / ('P3.' + e), A(n)); inbox.append({'p': str(TO / '2_폰사진/2024/2024-01' / ('P3.' + e))})
box.append({'p': ['자동 올리기', 'P3.livephoto.zip'], 'z': 900})
a = ph('a', 'IMG_5.JPG', A(5)); mv.append({'from': str(a), 'to': str(TO / '7_같은사진_다른파일/IMG_5.JPG')}); w(TO / '7_같은사진_다른파일/IMG_5.JPG', A(5)); c(REC / '계획_20261223_100000.csv', [['지금 자리', '옮길 자리', '날짜', '기기', '남긴 쪽'], [str(a), '', '', '', str(TO / '2_폰사진/2024/2024-01/IMG_1.HEIC')]])
a = ph('a', 'IMG_6.JPG', A(6)); mv.append({'from': str(a), 'to': str(TO / '4_화면캡처/IMG_6.JPG')}); w(BIN / '직접고른것' / 'IMG_6.JPG', A(6)); j(BIN / '옮긴기록_20261223_120000.json', [[str(TO / '4_화면캡처/IMG_6.JPG'), str(BIN / '직접고른것' / 'IMG_6.JPG')]])
gone = [['지운 파일', '남아 있는 똑같은 파일', 'SHA-256']]
for e, n in (('HEIC', 7), ('MOV', 8)):      # MYBOX에서는 이름이 다른 라이브 포토
    a = ph('a', 'IMG_7.' + e, A(n)); q = TO / '2_폰사진/2024/2024-02' / ('IMG_7.' + e); mv.append({'from': str(a), 'to': str(q)}); w(q, A(n)); inbox.append({'p': str(q)}); gone.append([str(H / 'MYBOX_원본/사진/자동 올리기' / ('P7.' + e)), str(a), hashlib.sha256(A(n)).hexdigest()])
c(BIN / '지운기록_20261223_105000.csv', gone); box.append({'p': ['자동 올리기', 'P7.livephoto.zip'], 'z': 214})
phone.append(['a', 'IMG_9.HEIC', 10, '', '2024-01-01 10:00:00', '사진'])
def cloud(n, b, st, mate=None, files=None):
    ic.append([1, n, '사진', '2025-01-01 10:00:00', len(b), hashlib.sha1(b).hexdigest(), '예', '']); f = w(I / n, b); (files if files is not None else plan.append({'st': st, 'mate': mate and {'p': str(mate), 'z': 1}, 'files': (x := [])}) or x).append({'p': str(f), 'z': len(b)}); return f
one = TO / '2_폰사진/2024/2024-01/IMG_1.HEIC'; cloud('SAME.HEIC', A(1), '똑같은 파일이 있음', one); cloud('BEST.HEIC', A(11), '같은 사진의 더 좋은 판이 있음', one); cloud('BEST.MOV', A(12), '', files=plan[-1]['files']); d = cloud('DROP.PNG', A(13), '새것'); k = cloud('LIKE.PNG', A(14), '새것'); cloud('LOST.PNG', A(15), '새것')
c(H / 'Downloads' / '지울것_20261224_2000.csv', [['파일', '크기'], [str(d), 1]]); c(H / 'home' / '새사진고르기' / '닮은것.csv', [['번호', '새 사진', '정리된 사진'], [1, str(k), str(one)]]); w(H / 'Downloads' / 'iCloud 사진.zip', A(20))
new = P.parent / '아이클라우드_원본' / '묶음_01' / 'NEW.JPG'; b = A(30); ic.append([1, 'NEW.JPG', '사진', '2025-02-02 10:00:00', len(b), 'x', '예', '']); j(REC / '더하기기록_20261224_201149.json', {'add': [], 'out': [{'old': '5_받은사진/OLD.JPG', 'z': 131, 'neu': str(new)}]})
r = '5_받은사진/NEW.JPG'; w(TO / r, b); up.append({'r': r, 'p': str(TO / r), 'z': len(b)}); box.append({'p': ['사진정리', *r.split('/')], 'z': len(b)}); w(TO / '7_같은사진_다른파일/OLD.JPG', A(31)); j(REC / '이동기록_20261224_201149.json', {'moves': [{'from': str(new), 'to': str(TO / r)}, {'from': str(TO / '5_받은사진/OLD.JPG'), 'to': str(TO / '7_같은사진_다른파일/OLD.JPG')}]})
w(TO / '0_웨딩/본식/JH_1.JPG', A(40)); box.append({'p': ['웨딩', '본식', 'JH_1.JPG'], 'z': 140}); w(TO / '0_웨딩/본식/JH_2.JPG', A(41)); w(H / 'MYBOX_원본/사진/내 문서/a.hwp', A(50)); box.append({'p': ['내 문서', 'a.hwp'], 'z': 150}); w(H / 'MYBOX_원본/사진/b.hwp', A(51)); w(H / 'MYBOX_원본/_낱개/c.amr', A(52)); box.append({'p': ['c.amr'], 'z': 152}); w(H / 'MYBOX_원본/사진/빈.jpg', b'')
j(REC / '이동기록_20261223_110000.json', {'moves': mv}); j(REC / '더하기계획.json', plan); j(D / '올린목록_20261223.json', {'t0': '2026-12-23 19:00:00', 'up': up, 'inbox': inbox}); j(D / 'MYBOX남은목록.json', box); c(H / 'Downloads' / '아이폰_받은파일목록_20261223.csv', [['폴더', '파일 이름', '크기(바이트)', 'SHA-1', '찍은 시각', '종류'], *phone]); c(REC / '아이클라우드_받은목록_20261224_175222.csv', [['묶음', '이름', '종류', '찍은 시각', '크기', 'SHA-1', '열림', 'PC에 있던 똑같은 파일'], *ic])
rows, go, keep = F.main(H); S = {r[1].name: r[4] for r in rows}
assert S == {'IMG_1.HEIC': F.SAME, 'IMG_2.HEIC': F.NO, 'IMG_3.HEIC': F.LIVE, 'IMG_3.MOV': F.LIVE, 'IMG_5.JPG': F.BEST, 'IMG_6.JPG': F.PICK, 'IMG_7.HEIC': F.LIVE, 'IMG_7.MOV': F.LIVE, 'SAME.HEIC': F.SAME, 'BEST.HEIC': F.BEST, 'BEST.MOV': F.PART, 'DROP.PNG': F.PICK, 'LIKE.PNG': F.BEST, 'LOST.PNG': F.NO, 'NEW.JPG': F.SAME}, S
G = {Path(p).name for l in go.values() for p, _, _ in l}; Q = {Path(p).name for l in keep.values() for p, _, _ in l}
assert Q == {'IMG_2.HEIC', 'BEST.MOV', 'LOST.PNG', 'JH_2.JPG', 'b.hwp', '빈.jpg', 'iCloud 사진.zip'}, Q; assert {'OLD.JPG', 'JH_1.JPG', 'a.hwp', 'c.amr', 'IMG_6.JPG', 'DROP.PNG'} <= G and not any('기록' in x for x in G | Q), G
assert (I / 'LOST.PNG').exists() and len(list(H.rglob('*.HEIC'))) == 6; print('모두 통과')
