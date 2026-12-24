"""icloud.py 시험: 가짜 집 폴더와 가짜 iCloud 압축으로 돌린다. python3 icloud.test.py"""
import csv, hashlib, io, json, os, shutil, subprocess, sys, tempfile, time, zipfile
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent; W = Path(tempfile.mkdtemp(prefix='icloud_')); n = 0


def ok(what, cond, more=''):
    global n; n += 1; print('  통과' if cond else '  실패', what, more if not cond else '')
    if not cond: sys.exit(1)


def jpg(i, day='2021:05:06 07:08:09'):
    e = Image.Exif(); e[0x132] = day; b = io.BytesIO(); Image.new('RGB', (64, 48), (i * 7 % 256, i * 13 % 256, i * 29 % 256)).save(b, 'JPEG', exif=e, comment=str(i).encode()); return b.getvalue()


def heic(i): return b'\0\0\0\x18ftypheic\0\0\0\0mif1heic' + b'2022:01:02 03:04:05\0' + str(i).encode() * 50


def mov(i, d, live):
    p = W / f'v{i}.mov'; subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'lavfi', '-i', f'testsrc=s=64x48:r=10:d={d}', '-c:v', 'mpeg4', '-metadata', f'comment=n{i}', *(['-metadata', f'com.apple.quicktime.content.identifier=ID{i}'] if live else []), '-movflags', 'use_metadata_tags', str(p)], check=True); return p.read_bytes()


def pack(p, files, how=zipfile.ZIP_STORED):
    with zipfile.ZipFile(p, 'w', how) as z:
        for a, b in files:
            import warnings
            with warnings.catch_warnings(): warnings.simplefilter('ignore'); z.writestr(a, b)


H = W / '집'; D = H / 'Downloads'; P = H / '아이폰사진_원본'; S = H / '사진정리' / '2_폰사진'; [x.mkdir(parents=True) for x in (D, P / '202105_a', S, H / 'MYBOX_원본')]
sha = lambda b: hashlib.sha1(b).hexdigest().upper(); cab = [('IMG_0001.JPG', jpg(1)), ('IMG_0002.HEIC', heic(2)), ('IMG_0002.MOV', mov(2, 2, True)), ('IMG_E0001.JPG', jpg(90)), ('IMG_0003.MOV', mov(3, 5, False))]
with open(D / '아이폰_받은파일목록_20261223.csv', 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['폴더', '파일 이름', '크기(바이트)', 'SHA-1', '찍은 시각', '종류'])
    for a, b in cab: w.writerow(['202105_a', a, len(b), sha(b), '2021-05-06 07:08:09', '']); (S / a).write_bytes(b)
    w.writerow(['추가_202105', 'IMG_0099.JPG', 10, sha(b'x'), '', '']); w.writerow(['202105_a', 'IMG_0098.JPG', 10, '', '', ''])
live = mov(11, 2, True); A = [('iCloud 사진/IMG_0001.JPG', jpg(1)), ('iCloud 사진/IMG_0010.HEIC', heic(10)), ('iCloud 사진/IMG_0011.HEIC', heic(11)), ('iCloud 사진/IMG_0011.MOV', live), ('iCloud 사진/IMG_0010.HEIC', heic(12)), ('iCloud 사진/IMG_0012.MOV', mov(12, 5, False))]
B = [('IMG_0011.HEIC', heic(11)), ('IMG_0011.MOV', live), ('../../나쁜:이름.JPG', jpg(13)), ('IMG_0014.PNG', b'\x89PNG\r\n\x1a\n' + b'q' * 99), ('같은것.JPG', jpg(15)), ('같은것 복사.JPG', jpg(15)), ('IMG_0016_HEVC.MOV', mov(16, 2, True)), ('IMG_0016.HEIC', heic(16))]
before = {p: p.read_bytes() for p in H.rglob('*') if p.is_file()}
want = ['--photos', '9', '--videos', '1', '--phone', '10,2']      # 케이블 사진 2, 비디오 1 + iCloud에만 있는 사진 8, 비디오 1
run = lambda *a: subprocess.run([sys.executable, '-I', '-X', 'utf8', str(HERE / 'icloud.py'), str(H), *want, *a], capture_output=True, text=True, encoding='utf-8')
print('기다리면서 받기'); q = subprocess.Popen([sys.executable, '-I', '-X', 'utf8', str(HERE / 'icloud.py'), str(H), *want, '--no-open'], stdin=subprocess.PIPE, stdout=open(W / 'o.txt', 'w'), stderr=subprocess.STDOUT); time.sleep(3)
pack(W / 'a.zip', A); pack(W / 'b.zip', B, zipfile.ZIP_DEFLATED); raw = (W / 'a.zip').read_bytes()
(D / 'iCloud 사진.zip.crdownload').write_bytes(raw[:500]); pack(D / 'MYBOX.zip', [('P1.JPG', jpg(50))]); pack(D / '문서.zip', [('a.pdf', b'1'), ('b.JPG', jpg(51))]); (D / 'iCloud 사진 (9).zip').write_bytes(raw[:len(raw) // 2]); bad = bytearray(raw); k = raw.find(heic(11)); bad[k + 60] ^= 255; (D / 'iCloud 사진 (8).zip').write_bytes(bad); time.sleep(9)
os.remove(D / 'iCloud 사진.zip.crdownload'); shutil.copy(W / 'a.zip', D / 'iCloud 사진.zip'); time.sleep(10); q.kill(); q.wait(); o = (W / 'o.txt').read_text(encoding='utf-8'); T = H / '아이클라우드_원본'
ok('첫 묶음을 풀고 셈', '묶음 1: 사진 4장, 비디오 1개, 라이브 포토 영상 1개' in o, o); ok('찍은 날 범위를 보여 줌', '2021-05-06 ~ 2' in o, o); ok('상한 압축 두 개를 알려 줌', o.count('상했거나 덜 받아졌습니다') == 2, o); ok('상한 것의 자취가 없음', sorted(p.name for p in T.iterdir()) == ['묶음_01', '받은기록.json'], [p.name for p in T.iterdir()]); ok('이름이 같은 사진을 덮어쓰지 않음', (T / '묶음_01' / 'IMG_0010 (2).HEIC').read_bytes() == heic(12) and (T / '묶음_01' / 'IMG_0010.HEIC').read_bytes() == heic(10))
print('껐다 켜서 이어 받기, 겹쳐 받기'); r = subprocess.Popen([sys.executable, '-I', '-X', 'utf8', str(HERE / 'icloud.py'), str(H), *want, '--no-open'], stdin=subprocess.PIPE, stdout=open(W / 'o2.txt', 'w'), stderr=subprocess.STDOUT); time.sleep(2); shutil.copy(W / 'b.zip', D / '사진 모음.zip'); r.wait(timeout=60); o = (W / 'o2.txt').read_text(encoding='utf-8')
ok('지난번 것을 기억함', '지난번까지 받은 것: 사진 4/9 (5 남음), 비디오 1/1 (다 받음)' in o, o); ok('겹친 것은 한 번만 셈, 다 받으면 저절로 끝남', '[iCloud에서 받은 것] 사진 9/9 (다 받음), 비디오 1/1 (다 받음)' in o, o); ok('라이브 포토 영상을 따로 셈', '라이브 포토의 짧은 영상 2개' in o, o); ok('PC에 이미 있는 것을 가려냄', '이미 있음: 사진 1장, 비디오 0개' in o and 'PC에 없던 것: 사진 8장, 비디오 1개' in o, o); ok('폰의 수와 견줌', '사진: 폰 10 / PC에 있는 것 10(케이블 2 + iCloud에만 8) → 맞음' in o and '비디오: 폰 2 / PC에 있는 것 2(케이블 1 + iCloud에만 1) → 맞음' in o, o); ok('판정', '판정: 개수가 모두 맞습니다' in o, o)
ok('폴더 밖으로 나가지 않음', (T / '묶음_02' / '나쁜_이름.JPG').is_file() and not list(W.glob('나쁜*')) and not list(H.glob('나쁜*'))); ok('MYBOX와 다른 압축은 건드리지 않음', len(json.loads((T / '받은기록.json').read_text(encoding='utf-8'))) == 2)
ok('원래 파일은 그대로', all(p.read_bytes() == b for p, b in before.items())); ok('받은 압축을 지우지 않음', (D / 'iCloud 사진.zip').read_bytes() == raw and (D / '사진 모음.zip').is_file()); ok('표를 남김', len(list((H / '사진정리' / '기록').glob('아이클라우드_*'))) == 2)
want = ['--photos', '20', '--videos', '1', '--phone', '30,2']; o = run('--once').stdout; ok('모자라면 모자란 수를 말함', '사진 9/20 (11 남음)' in o and '→ 20 모자람' in o and '아직 맞지 않는 것이 있습니다' in o, o)
print(f'{n}가지 모두 통과'); shutil.rmtree(W)
