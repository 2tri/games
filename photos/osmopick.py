"""오즈모 영상 가르기: 편집할 것 / 지워도 되는 것 / 원본 그대로 둘 것. 영상과 그림은 읽기만 하고, 지우거나 옮기지 않는다
python -I osmopick.py 모음판 <오즈모고르기 폴더> <만들 PDF> [번호,번호…]      영상마다 장면 5장을 한 줄로 놓은 모음판과, 밝기·또렷함·움직임 숫자"""
import json, sys, site
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
try: from PIL import Image, ImageDraw, ImageFont, ImageOps
except ImportError: sys.path.append(site.getusersitepackages()); from PIL import Image, ImageDraw, ImageFont, ImageOps
import numpy as np


def scenes(B):
    ix = defaultdict(list)
    for p in (B / '그림').glob('*.jpg'): n, _, t = p.stem.partition('_'); ix[n].append((int(t) / 10, p))
    return {n: sorted(v) for n, v in ix.items()}


def font(z):
    for f in (r'C:\Windows\Fonts\malgunbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        if Path(f).exists(): return ImageFont.truetype(f, z)
    return ImageFont.load_default()


def pick(v, k): return v if len(v) <= k else [v[round((i + .5) * (len(v) - 1) / k)] for i in range(k)]


def stat(v):
    """어두운 장면 비율, 또렷함(가운데 값), 이웃 장면 차이(가운데 값). 10초 간격이라 움직임은 어림이다"""
    A = []
    for _, p in v:
        with Image.open(p) as im: A.append(np.asarray(im.convert('L').resize((160, 160)), dtype=np.float32))
    lap = [float((np.abs(np.diff(a, axis=0)).mean() + np.abs(np.diff(a, axis=1)).mean())) for a in A]; d = [float(np.abs(a - b).mean()) for a, b in zip(A, A[1:])]
    return round(100 * sum(a.mean() < 35 for a in A) / len(A)), round(float(np.median(lap)), 1), round(float(np.median(d))) if d else -1


def sheet(B, out, only=None, lim=2_300_000):
    L = {v['no']: v for v in json.loads((B / '영상목록.json').read_text(encoding='utf-8'))}; ix = scenes(B); N = [n for n in (only or L) if n in L]; F = font(17); W, H, R, C = 778, 130, 12, 2
    def row(n):
        im = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(im); v = L[n]; s = v['sec'] or 0; x = 0; d.rectangle((0, 0, W, 19), fill=(225, 232, 242)); d.text((3, -3), f"{n} {v['day'][2:]} {v['at']} {int(s // 60)}:{int(s % 60):02d}", 'black', font=F)
        for t, p in pick(ix.get(n, []), 5):
            with Image.open(p) as q: q = ImageOps.contain(q.convert('RGB'), (154, 109))
            im.paste(q, (x, 20)); x += q.width + 2
        return im
    with ThreadPoolExecutor(6) as ex: I = list(ex.map(row, N)); S = list(ex.map(lambda n: stat(ix[n]) if ix.get(n) else None, N))
    P = []
    for i in range(0, len(I), R * C):
        g = I[i:i + R * C]; M = Image.new('RGB', (W * C + 4, H * min(R, len(g))), 'white')
        for j, im in enumerate(g): M.paste(im, (j // R * (W + 4), j % R * H))
        P.append(M)
    for q in (72, 62, 54, 46, 40, 34):
        x = [y.copy() for y in P]; x[0].save(out, save_all=True, append_images=x[1:], quality=q, resolution=100)
        if out.stat().st_size < lim: break
    print(f'모음판 {out} {len(P)}쪽 {out.stat().st_size / 1e6:.2f}MB 화질 {q}, 영상 {len(N)}개, 그림 없는 것 {[n for n in N if not ix.get(n)]}'); print('번호 초 MB 장수 어두운% 또렷함 움직임')
    print(' / '.join(f"{n} {L[n]['sec'] or 0:.0f} {(L[n].get('mp4_size') or L[n].get('lrf_size') or 0) / 1e6:.0f} {len(ix.get(n, []))} {' '.join(map(str, s or ()))}" for n, s in zip(N, S)))


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == '모음판': sheet(Path(a[1]), Path(a[2]), a[3].split(',') if len(a) > 3 else None)
