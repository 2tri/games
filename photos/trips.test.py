"""trips.py, wedding.py 시험. 가짜 사진으로만 한다.  python trips.test.py [남길 폴더]"""
import csv, importlib.util, io, json, shutil, struct, subprocess, sys, tempfile
from datetime import datetime, timedelta
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent; s = importlib.util.spec_from_file_location('trips', HERE / 'trips.py'); T = importlib.util.module_from_spec(s); s.loader.exec_module(T); H = Path(tempfile.mkdtemp()); to = H / '사진정리'; mv = []
def pic(seed, t, at=None, kind='JPEG', size=(600, 400), blur=0, cam='iPhone 13', shift=0):
    a = np.random.default_rng(seed).integers(0, 255, (9, 13, 3), dtype=np.uint8); im = Image.fromarray(a).resize((size[0] + 40, size[1]), Image.NEAREST).crop((shift, 0, shift + size[0], size[1])); im = im.filter(ImageFilter.GaussianBlur(blur)) if blur else im
    e = Image.Exif(); e[0x110] = cam; e.get_ifd(0x8769)[0x9003] = t.strftime('%Y:%m:%d %H:%M:%S')
    if at: d = lambda v: (int(abs(v)), int(abs(v) * 60 % 60), round(abs(v) * 3600 % 60, 2)); g = e.get_ifd(0x8825); g[1] = 'N' if at[0] >= 0 else 'S'; g[2] = d(at[0]); g[3] = 'E' if at[1] >= 0 else 'W'; g[4] = d(at[1])
    b = io.BytesIO(); im.save(b, kind, quality=90, exif=e); return b.getvalue()
def put(rel, b, t=None):
    p = to / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(b)
    if t: mv.append({'from': 'x', 'to': str(p), 'size': len(b), 'shot': t.strftime('%Y-%m-%d %H:%M:%S')})
box = lambda k, b: struct.pack('>I', 8 + len(b)) + k + b
def mov(at): return box(b'ftyp', b'qt  ') + box(b'mdat', b'0' * 5000) + box(b'moov', box(b'udta', b'\xa9xyz\x00\x12\x15\xc7' + f'{at[0]:+08.4f}{at[1]:+09.4f}+010.0/'.encode()))
HOME, OSA, KYO, JEJU, BUSAN, ICN = (37.27, 127.00), (34.67, 135.50), (35.00, 135.77), (33.50, 126.53), (35.16, 129.16), (37.46, 126.44)
assert T.gps is not None
try:
    n = 0
    def shot(t, at, kind='JPEG', cat='2_폰사진'):
        global n; n += 1; put(f"{cat}/{t:%Y/%Y-%m}/IMG_{n}.{ {'JPEG': 'JPG', 'AVIF': 'HEIC'}[kind] }", pic(n, t, at, kind), t)
    d0 = datetime(2019, 3, 1, 12)
    for i in range(0, 200, 4): shot(d0 + timedelta(days=i), HOME)                                     # 평소
    d = datetime(2019, 5, 3, 9); shot(d, ICN); trip = [d]
    for i in range(12): shot(d + timedelta(hours=5 + i * 5), OSA if i < 7 else KYO, 'AVIF' if i % 2 else 'JPEG')
    shot(d + timedelta(days=1), None); t = d + timedelta(days=1, hours=1); put('3_영상/2019/V1.MOV', mov(OSA), t); shot(d + timedelta(days=2, hours=2), None, cat='1_카메라'); shot(datetime(2019, 5, 3, 7), HOME)
    d = datetime(2019, 6, 10, 10); [shot(d + timedelta(hours=9 * i), JEJU) for i in range(6)]          # 제주 3일
    d = datetime(2019, 7, 14, 10); [shot(d + timedelta(minutes=20 * i), BUSAN) for i in range(5)]      # 부산 당일
    d = datetime(2019, 8, 4, 18); [shot(d + timedelta(minutes=2 * i), HOME) for i in range(30)]        # 몰린 날
    rec = to / '기록'; rec.mkdir(parents=True); (rec / '이동기록_1.json').write_text(json.dumps({'moves': mv}), encoding='utf-8')
    assert T.gps(to / '3_영상/2019/V1.MOV')[1] == 135.5; h = next(to.rglob('*.HEIC')); assert min(abs(T.gps(h)[0] - q[0]) for q in (OSA, KYO)) < .01, T.gps(h)
    r = subprocess.run([sys.executable, '-I', str(HERE / 'trips.py'), str(to)], capture_output=True, text=True); assert not r.returncode, r.stderr; print(r.stdout)
    R = list(csv.DictReader(open(rec / '여행후보.csv', encoding='utf-8-sig'))); assert [(x['갈래'], x['이름'], x['파일 수']) for x in R] == [('해외', '2019년 05월 일본여행 (오사카·교토)', '16'), ('국내 1박 이상', '2019년 06월 제주여행', '6'), ('당일', '2019년 07월 부산여행', '5')], R; assert '2019-08-04 | 31장' in r.stdout
    w = to / '0_웨딩' / '본식'; w0 = datetime(2026, 1, 10, 12)
    for g in range(3):
        for k in range(4): put(f'0_웨딩/본식/W_{g}{k}.JPG', pic(500 + g, w0 + timedelta(seconds=60 * g + 2 * k), size=(1800, 1200), blur=0 if k == 2 else 3 + k, cam='ILCE-7M4', shift=k))
    c = [sys.executable, '-I', str(HERE / 'wedding.py'), str(to / '0_웨딩'), str(rec)]; r = subprocess.run([*c, '0.0001'], capture_output=True, text=True); assert r.returncode == 3, r; r = subprocess.run(c, capture_output=True, text=True); assert not r.returncode, r.stderr; print(r.stdout)
    assert '12장, 3묶음' in r.stdout; pg = (rec / '웨딩고르기.html').read_text(encoding='utf-8'); D = json.loads(pg.split('const D=')[1].split(",KEY='웨딩")[0].replace('<\\/', '</')); assert [x['f'] for g in D[0]['g'] for x in g if x['b']] == ['W_02.JPG', 'W_12.JPG', 'W_22.JPG']
    A = importlib.util.spec_from_file_location('sim', HERE / 'similar.py'); sim = importlib.util.module_from_spec(A); A.loader.exec_module(sim); th = rec / '비슷한사진' / '축소판'; th.mkdir(parents=True); [sim.one(p, th) for p in to.rglob('*.JPG') if '0_웨딩' not in p.parts]; o = H / '모음판'
    for a in (['시기'], ['웨딩'], ['묶음', '1,3']): r = subprocess.run([sys.executable, '-I', str(HERE / 'look.py'), a[0], str(to), str(o), *a[1:]], capture_output=True, text=True); assert not r.returncode, r.stderr; print(r.stdout)
    assert '비교 모음판 2장, 8컷' in r.stdout; R = list(csv.DictReader(open(o / '시기후보.csv', encoding='utf-8-sig'))); assert [(x['첫날'], x['장수'], x['위치']) for x in R] == [('2019-08-04', '31', '수원시31')], R; assert (o / '.gitignore').exists() and (o / '웨딩_001.jpg').exists()
    if len(sys.argv) > 1: shutil.copytree(o, Path(sys.argv[1]) / '모음판', dirs_exist_ok=True)
    if len(sys.argv) > 1: shutil.copytree(rec, sys.argv[1], dirs_exist_ok=True)
    print('시험 통과')
finally: shutil.rmtree(H, ignore_errors=True)
