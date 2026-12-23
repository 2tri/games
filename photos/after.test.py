"""after.py 시험. 가짜 사진으로만 한다.  python after.test.py"""
import csv, importlib.util, io, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent; s = importlib.util.spec_from_file_location('after', HERE / 'after.py'); A = importlib.util.module_from_spec(s); s.loader.exec_module(A)
H = Path(tempfile.mkdtemp()); box, ph, to = H / 'MYBOX_원본' / '사진', H / '아이폰사진_원본', H / '사진정리'
def pic(seed, noise=0, t='2024:05:01 10:00:00', size=(800, 600), kind='JPEG'):
    r = np.random.default_rng(seed); g = Image.fromarray(r.integers(0, 255, (9, 12, 3), dtype=np.uint8)).resize(size, Image.BICUBIC); a = np.asarray(g, dtype=np.int16) + np.random.default_rng(seed * 99 + noise).integers(-6, 7, (size[1], size[0], 3)); e = Image.Exif(); e[0x10f] = 'Apple'; e[0x110] = 'iPhone 13'; e.get_ifd(0x8769)[0x9003] = t
    b = io.BytesIO(); Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(b, kind, quality=90, exif=e); return b.getvalue()
def put(p, b): p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(b)
def go(*c): r = subprocess.run(c, capture_output=True, text=True, encoding='utf-8'); assert r.returncode == 0, r.stdout + r.stderr; return r.stdout
rel = lambda: sorted(p.relative_to(to).as_posix() for p in to.rglob('*') if p.is_file() and p.relative_to(to).parts[0] != '기록')
try:
    same = pic(1)
    put(ph / '202405_a' / 'IMG_1.JPG', same); put(box / '자동' / 'P20240501_100000000_E1780179-1BC0-4A1F-A03F-395E70279698.JPG', same)                                         # 똑같은 파일
    put(ph / '202405_a' / 'IMG_2.JPG', pic(2, 1, '2024:05:02 10:00:00')); put(ph / '202405_a' / 'IMG_2.MOV', b'live'); put(ph / '202405_a' / 'IMG_3.JPG', pic(2, 2, '2024:05:02 10:00:05')); put(ph / '202405_a' / 'IMG_4.JPG', pic(2, 3, '2024:05:02 10:00:09'))      # 연속 3장
    put(ph / '202405_a' / 'IMG_5.JPG', pic(5, 0, '2024:05:02 10:00:20'))                                                                      # 같은 때지만 다른 그림
    for i in (1, 2): put(ph / '202406_a' / f'IMG_{i}.HEIC', pic(8, i, f'2024:06:03 09:00:0{i}', kind='AVIF'))                                   # 이름에 시각이 없는 HEIC: 파일 안의 찍은 시각을 써야 한다
    go('node', str(HERE / 'start.js'), '--home', str(H), '--yes', '--now'); lone = to / A.SAME / '짝없음.JPG'; put(lone, pic(7)); fake = to / A.SAME / '크기만같음.JPG'; b = bytearray(same); b[-9] ^= 1; put(fake, bytes(b)); put(to / A.SAME / '빈.JPG', b''); put(to / '2_폰사진' / '빈.JPG', b'')
    put(to / A.TRASH / '똑같은파일' / '예전.JPG', same); put(to / A.TRASH / '직접고른것' / '고름.JPG', same); n0 = len(rel())
    late = subprocess.run([sys.executable, '-I', str(HERE / 'after.py'), str(to), '0.0001'], capture_output=True, text=True); assert late.returncode == 3 and '남음' in late.stdout, late.stdout + late.stderr; n0 += 2 - 1 + 0; put(to / A.TRASH / '똑같은파일' / '예전.JPG', same); put(to / A.SAME / 'x.JPG', same)
    o = go(sys.executable, '-I', str(HERE / 'after.py'), str(to)); r = rel(); print(o)
    assert '2개' in o.split('지움')[0].split('똑같은 파일:')[1], o; assert lone.exists() and fake.exists() and (to / A.SAME / '빈.JPG').exists(), '짝이 없는 것은 그대로'; assert (to / A.TRASH / '직접고른것' / '고름.JPG').exists(); assert not (to / A.TRASH / '똑같은파일').exists()
    assert any((to / x).read_bytes() == same for x in r if x[0] == '2'), r; assert '2_폰사진/2024/2024-05/IMG_1.JPG' in r, r; assert len(r) == n0 - 2 + 1                                       # 지운기록 한 개가 늘어난다
    rec = max((list(csv.DictReader(open(f, encoding='utf-8-sig'))) for f in (to / A.TRASH).glob('지운기록_*.csv')), key=len); assert len(rec) == 2 and all(Path(x['남아 있는 똑같은 파일']).exists() and not Path(x['지운 파일']).exists() for x in rec)
    d = '2_폰사진/2024/2024-05/비슷한사진_0502_100000_3장/'; assert [x for x in r if x.startswith(d)] == [d + n for n in ('IMG_2.JPG', 'IMG_2.MOV', 'IMG_3.JPG', 'IMG_4.JPG')], r; assert '2_폰사진/2024/2024-05/IMG_5.JPG' in r
    assert 'HEIC' in ''.join(x for x in r if '비슷한사진_0603_090001_2장' in x), r
    page = (to / '기록' / '지울것고르기.html').read_text(encoding='utf-8'); assert '비슷한사진_0502_100000_3장' in page
    o2 = go(sys.executable, '-I', str(HERE / 'after.py'), str(to)); assert '새로 묶을 것 없음' in o2, o2; assert rel() == r or len(rel()) == len(r) + 1, '두 번 돌려도 그대로'
    pick = to / '2_폰사진/2024/2024-05/비슷한사진_0502_100000_3장/IMG_2.JPG'; put(H / 'Downloads' / '지울것_20260101_1200.csv', ('\ufeff파일,크기(바이트)\r\n' + ''.join(f'"{p}",{p.stat().st_size}\r\n' for p in (pick, to / A.TRASH / '직접고른것' / '고름.JPG'))).encode())
    o3 = go('node', str(HERE / 'start.js'), '--home', str(H), '--yes', '--now'); assert '2개 가운데 지금 있는 것 1개' in o3 and '2개를 옮겼어요' in o3, o3; assert (to / A.TRASH / '직접고른것' / 'IMG_2.MOV').exists()
    print('시험 통과')
finally: shutil.rmtree(H, ignore_errors=True)
