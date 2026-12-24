"""나중에 받은 사진(더하기계획.json의 새것과 더 좋은 것)을 살펴보고 고르기. 사진은 읽기만 한다. 지우거나 옮기지 않는다
python -I newpick.py 모음판 <사진정리 폴더> <일할 폴더> [초] [첫 번호]     번호 붙인 모음판(PDF)과 후보.csv를 만든다. 정리된 사진과 그림이 거의 같은 것도 찾는다(닮은것.csv). 시간이 다 되면 멈추고, 다시 돌리면 이어서 한다
python -I newpick.py 화면 <사진정리 폴더> <일할 폴더>           분류.csv(번호, 종류, 지움)를 읽어 「새사진고르기.html」을 만든다"""
import csv, glob, importlib.util, json, sys, time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageOps

HERE = Path(__file__).resolve().parent; LIM = 2_300_000; WANT = ('새것', '같은 사진인데 이번 것이 더 좋음')
def mod(n): s = importlib.util.spec_from_file_location(n, HERE / (n + '.py')); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
J = mod('junk'); CAP = '4_화면캡처'


def bits(t):
    with Image.open(t) as im: ratio = min(im.size) / max(im.size); g = np.asarray(im.convert('L').resize((17, 16), Image.LANCZOS), dtype=np.int16)
    b = (g[:, 1:] > g[:, :-1]).ravel(); return np.packbits(b), ratio, bool(g.std() < 6 or not 40 <= b.sum() <= 216)


def look(root, out, sec=420, first=1):
    t0 = time.time(); rec = root / '기록'; th = rec / '비슷한사진' / '축소판'; th.mkdir(parents=True, exist_ok=True); out.mkdir(parents=True, exist_ok=True); (out / '.gitignore').write_text('*\n', encoding='utf-8'); S, FT = J.mod('similar'), J.mod('look').font(18)
    U = [u for u in json.loads((rec / '더하기계획.json').read_text(encoding='utf-8')) if u['st'] in WANT]; U.sort(key=lambda u: (u['cat'] != CAP, u['cat'], u['when'] or '9', u['files'][0]['p'])); N = [Path(u['files'][0]['p']) for u in U]; back = {}
    for f in sorted(glob.glob(str(rec / '이동기록_*.json'))):
        for m in json.loads(Path(f).read_text(encoding='utf-8'))['moves']: back[m['to']] = m['from']
    O = [p for d in root.iterdir() if d.is_dir() and d.name != '기록' and not d.name.startswith('0_') for p in d.rglob('*') if p.is_file() and p.suffix.lower() in J.PIC and p.stat().st_size]
    def one(p):
        z = p.stat().st_size; q, n = str(p), 0
        while q and n < 9:                                    # 옮기기 전 이름으로 만들어 둔 축소판이 있으면 다시 쓴다
            if (t := th / J.key(q, z)).exists(): break
            q, n = back.get(q), n + 1
        else: t = J.thumb(p, th, S) if time.time() - t0 < sec else 0
        try: return (t, bits(t)) if t else (t, None)
        except Exception: return None, None
    with ThreadPoolExecutor(10) as ex: A = list(ex.map(one, N)); B = list(ex.map(one, O))
    left = sum(t == 0 for t, _ in A + B); print(f'새 사진 {len(N):,}개, 정리된 사진 {len(O):,}장, 그림을 못 연 것 {sum(t is None for t, _ in A)} / {sum(t is None for t, _ in B)}, {time.time() - t0:.0f}초', flush=True)
    if left: print(f'시간이 다 되어 멈춤: {left:,}장 남음. 다시 돌리면 이어서 한다'); return False
    pop = np.array([bin(i).count('1') for i in range(256)], dtype=np.uint16); ok = [i for i, (_, b) in enumerate(B) if b and not b[2]]; M = np.stack([B[i][1][0] for i in ok]) if ok else np.zeros((0, 32), np.uint8); R = np.array([B[i][1][1] for i in ok]); like = {}
    for i, (_, b) in enumerate(A):
        if not b or b[2] or N[i].suffix.lower() not in J.PIC or not ok: continue
        d = pop[M ^ b[0]].sum(1).astype(int); d[abs(R - b[1]) >= .02] = 999; k = int(d.argmin())
        if d[k] <= S.SAME: like[i] = (ok[k], int(d[k]))
    where = lambda i: O[like[i][0]].relative_to(root).parts[0]
    with open(out / '후보.csv', 'w', encoding='utf-8-sig', newline='') as f: w = csv.writer(f); w.writerow(['번호', '갈래', '날짜', '파일', '크기']); w.writerows([i + 1, u['cat'], u['when'], p, p.stat().st_size] for i, (u, p) in enumerate(zip(U, N)))
    with open(out / '닮은것.csv', 'w', encoding='utf-8-sig', newline='') as f: w = csv.writer(f); w.writerow(['번호', '다른 칸', '판정', '새 사진', '새 크기', '정리된 사진', '정리된 크기']); w.writerows([i + 1, d, U[i]['st'], N[i], N[i].stat().st_size, O[k], O[k].stat().st_size] for i, (k, d) in like.items())
    def fit(p, size):
        try:
            with Image.open(p) as im: im.draft('RGB', (700, 700)); return ImageOps.contain(ImageOps.exif_transpose(im).convert('RGB'), size)
        except Exception: return None
    def sheet(a):
        v, cap = a; c, w, h = (10, 156, 380) if cap else (12, 130, 152); im = Image.new('RGB', (1560, h * -(-len(v) // c)), 'white'); d = ImageDraw.Draw(im)
        for j, i in enumerate(v):
            x, y = j % c * w, j // c * h; b = (cap and N[i].suffix.lower() in ('.png', '.jpg', '.jpeg') and fit(N[i], (w - 4, h - 22))) or (A[i][0] and fit(A[i][0], (w - 4, h - 22))); s = f'{i + 1}' + ('▶' if N[i].suffix.lower() in J.VID else '') + ('' if i not in like else '×' if where(i) == '지울것' else '=')
            if b: im.paste(b, (x + (w - b.width) // 2, y + 20))
            d.text((x + 2, y - 2), s, 'red' if i in like else 'black', font=FT)
        return im
    jobs = []
    for c in dict.fromkeys(u['cat'] for u in U): v = [i for i, u in enumerate(U) if u['cat'] == c]; n = 30 if c == CAP else 108; jobs += [(v[j:j + n], c == CAP) for j in range(0, len(v), n)]
    with ThreadPoolExecutor(6) as ex: I = list(ex.map(sheet, jobs))
    v = list(like); pairs = []                                  # 닮은 짝을 나란히: 왼쪽 새 사진, 오른쪽 정리된 사진
    for s in range(0, len(v), 54):
        im = Image.new('RGB', (1560, 9 * 152), 'white'); d = ImageDraw.Draw(im)
        for j, i in enumerate(v[s:s + 54]):
            x, y = j % 6 * 260, j // 6 * 152; d.text((x + 2, y - 2), f'{i + 1} | {where(i)[:7]} {like[i][1]}', 'black', font=FT)
            for q, dx in ((A[i][0], 0), (B[like[i][0]][0], 128)):
                if b := fit(q, (124, 130)): im.paste(b, (x + dx, y + 20))
        pairs.append(im)
    for p in out.glob('모음_*.pdf'): p.unlink()
    done, k = [x for x, (v, _) in zip(I, jobs) if v[-1] + 1 >= first] + pairs, 0
    while done:                                                 # 한 번에 열 수 있게 10쪽, 2.3MB 아래로 나눈다
        n = 10
        while True:
            f = out / f'모음_{k + 1:02d}.pdf'; x = [y.copy() for y in done[:n]]; x[0].save(f, save_all=True, append_images=x[1:], quality=62, resolution=100)      # 그대로 쓰면 앞서 저장한 묶음이 그림에 남아 뒤 파일에 섞인다
            if f.stat().st_size < LIM or n == 1: break
            n -= 1
        print(f'  {f.name}: {len(done[:n])}쪽 {f.stat().st_size / 1e6:.1f}MB'); done, k = done[n:], k + 1
    print('갈래별 번호:', ', '.join(f'{c} {min(v) + 1}-{max(v) + 1}' for c in dict.fromkeys(u['cat'] for u in U) if (v := [i for i, u in enumerate(U) if u['cat'] == c]))); print('정리된 사진과 그림이 거의 같은 것', len(like), dict(Counter((U[i]['st'][:3], where(i)) for i in like)), f'모음판 {len(I)}쪽, 짝 {len(pairs)}쪽, {time.time() - t0:.0f}초'); return True


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); a = sys.argv[1:]
    if a[0] == '모음판': look(Path(a[1]), Path(a[2]), *map(float, a[3:5]))
    else: J.page(Path(a[1]), Path(a[2]), '새 사진 고르기', '새사진고르기.html')
