"""비슷한 사진 찾기. 읽기만 한다.  python similar.py <사진 폴더> <결과 폴더> [--skip 폴더1,폴더2]
- 연속: 1분 안에 찍었고 그림이 비슷한 것   - 같은 그림: 찍은 때와 상관없이 그림이 거의 똑같은 것(크기를 줄여 다시 저장한 것 등)
- 결과: 비슷한사진.html(눈으로 고르는 화면), 비슷한사진.csv. 축소판은 결과 폴더의 「축소판」에 둔다(다시 돌리면 이어서 한다). HEIC는 ffmpeg로 연다."""
import csv, hashlib, html, os, re, subprocess, sys, time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps

EXT = {'.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp', '.bmp'}
NEAR, BURST, SAME = 60, 60, 10      # 초, 256칸 가운데 다른 칸 수(연속), 다른 칸 수(같은 그림)
NAME = re.compile(r'(?:^|\D)(20[0-3]\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])[-_. T]+([01]\d|2[0-3])[-_.]?([0-5]\d)[-_.]?([0-5]\d)(\d{3}(?=_))?')


def name_time(n):
    m = NAME.search(n)
    try: return datetime(*map(int, m.groups()[:6])).timestamp() + int(m[7] or 0) / 1000 if m else None
    except ValueError: return None


def heic_size(p):
    """HEIC 머리에 적힌 그림 크기 가운데 가장 큰 것(조각 크기가 아니라 전체 크기)"""
    with open(p, 'rb') as f: b = f.read(1 << 17)
    l = [(int.from_bytes(b[m.end() + 4:m.end() + 8], 'big'), int.from_bytes(b[m.end() + 8:m.end() + 12], 'big')) for m in re.finditer(b'ispe', b)]
    if not l:
        o = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', str(p)], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=30).stdout
        l = [(int(a), int(b)) for a, b in re.findall(r'(\d+),(\d+)', o)]
    return max(l, key=lambda x: x[0] * x[1], default=(0, 0))


def one(p, thumbs):
    """축소판을 만들고 (시각, 가로, 세로, 256칸 지문)을 돌려준다"""
    st = p.stat(); t = thumbs / (hashlib.sha1(f'{p}|{st.st_size}'.encode()).hexdigest()[:20] + '.jpg'); when, w, h = name_time(p.name), 0, 0
    if p.suffix.lower() in ('.heic', '.heif'):
        w, h = heic_size(p); sc = 'scale=240:240:force_original_aspect_ratio=decrease'
        for how in (['-filter_complex', '[0:g:0]' + sc], ['-vf', sc]):       # 폰 HEIC는 조각을 이어 붙여 열고, 조각이 없는 HEIC는 그냥 연다
            if t.exists(): break
            q = t.with_name(t.stem + '.tmp.jpg'); x = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(p), *how, '-frames:v', '1', str(q)], stdin=subprocess.DEVNULL, capture_output=True, timeout=30)
            if x.returncode or not q.exists(): continue
            with Image.open(q) as im: ok = not w or abs(min(im.size) / max(im.size) - min(w, h) / max(w, h)) < .02
            if ok: q.replace(t)
            else: q.unlink()
        if not t.exists(): raise ValueError('그림 전체를 펴지 못함')
    else:
        with Image.open(p) as im:
            w, h = im.size; ex = im.getexif() if when is None else {}; d = ex and (ex.get_ifd(0x8769).get(0x9003) or ex.get(0x132))
            if d:
                try: when = datetime.strptime(str(d)[:19], '%Y:%m:%d %H:%M:%S').timestamp()
                except ValueError: pass
            if not t.exists():
                im.draft('RGB', (480, 480)); im = ImageOps.exif_transpose(im)
                if im.mode in ('RGBA', 'LA', 'P'): im = im.convert('RGBA'); bg = Image.new('RGBA', im.size, 'white'); bg.alpha_composite(im); im = bg
                im = im.convert('RGB'); im.thumbnail((240, 240)); im.save(t, quality=82)
    with Image.open(t) as im:
        ratio = min(im.size) / max(im.size); g = np.asarray(im.convert('L').resize((17, 16), Image.LANCZOS), dtype=np.int16); bits = (g[:, 1:] > g[:, :-1]).ravel()
    return dict(p=p, t=t, when=when, w=w, h=h, z=st.st_size, ratio=ratio, bits=np.packbits(bits), flat=g.std() < 6 or not 40 <= bits.sum() <= 216)


def group(L):
    par = list(range(len(L)))
    def root(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    pop = np.array([bin(i).count('1') for i in range(256)], dtype=np.uint16); B = np.stack([x['bits'] for x in L]); why = defaultdict(set)
    for i in range(len(L)):
        d = pop[B[i + 1:] ^ B[i]].sum(1)
        for k in np.nonzero(d <= BURST)[0]:
            j = i + 1 + int(k); a, b = L[i], L[j]; near = a['when'] is not None and b['when'] is not None and abs(a['when'] - b['when']) <= NEAR; same = d[k] <= SAME and not a['flat'] and not b['flat'] and abs(a['ratio'] - b['ratio']) < .02
            if near or same: par[root(i)] = root(j); why[j].add('같은 그림' if same and not near else '연속'); why[i] |= why[j]
    g = defaultdict(list)
    for i in range(len(L)): g[root(i)].append(i)
    out = []
    for v in g.values():
        if len(v) > 1: out.append((' + '.join(sorted(set().union(*(why[i] for i in v)))), sorted((L[i] for i in v), key=lambda x: (x['when'] is None, x['when'] or 0, x['p'].name))))
    return sorted(out, key=lambda x: (x[1][0]['when'] is None, x[1][0]['when'] or 0))


def main(src, out, skip='', shot=None, until=None):
    t0 = time.time(); src, out = Path(src), Path(out); th = out / '축소판'; th.mkdir(parents=True, exist_ok=True); no = {s for s in skip.split(',') if s}
    ps = [p for p in sorted(src.rglob('*')) if p.is_file() and p.suffix.lower() in EXT and p.relative_to(src).parts[0] not in no]; L, bad, left = [], [], 0
    def go(p):
        if until and time.time() > until: return None
        try:
            r = one(p, th); s = (shot or {}).get(str(p))       # 정리할 때 읽은 찍은 시각(HEIC 안쪽 시각 포함)이 있으면 그것을 쓴다
            if s: r['when'] = datetime.strptime(s, '%Y-%m-%d %H:%M:%S').timestamp()
            return r
        except Exception as e: return (p, e)
    with ThreadPoolExecutor(8) as ex:
        for n, r in enumerate(ex.map(go, ps), 1):
            if r is None: left += 1
            else: (bad if isinstance(r, tuple) else L).append(r)
            if n % 500 == 0: print(f'{n:,} / {len(ps):,}  {time.time() - t0:.0f}초', flush=True)
    if left: print(f'시간이 다 되어 멈춤: {left:,}장 남음. 다시 돌리면 이어서 한다'); return None
    G = group(L) if L else []; big = lambda v: max(v, key=lambda x: (x['w'] * x['h'], x['z'])); extra = sum(len(v) - 1 for _, v in G); size = sum(x['z'] for _, v in G for x in v) - sum(big(v)['z'] for _, v in G)
    tm = lambda x: datetime.fromtimestamp(x['when']).strftime('%Y-%m-%d %H:%M:%S') if x['when'] is not None else '날짜 모름'; e = html.escape
    with open(out / '비슷한사진.csv', 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f); w.writerow(['묶음', '까닭', '찍은 시각', '크기(바이트)', '가로', '세로', '가장 큰 파일', '파일'])
        for n, (y, v) in enumerate(G, 1): b = big(v); w.writerows([n, y, tm(x), x['z'], x['w'] or '', x['h'] or '', '예' if x is b else '', x['p']] for x in v)
    body, yr = [], None
    for n, (y, v) in enumerate(G, 1):
        if tm(v[0])[:4] != yr: yr = tm(v[0])[:4]; body.append(f'<h2>{"날짜 모름" if yr == "날짜 모" else yr + "년"}</h2>')
        b = big(v); body.append(f'<section><p><b>{n}</b> {tm(v[0])} · {len(v)}장 · {y}</p><div>' + ''.join(f'<figure{" class=b" if x is b else ""}><a href="{e(x["p"].resolve().as_uri())}"><img loading=lazy src="축소판/{x["t"].name}"></a><figcaption>{x["z"] / 1e6:.1f}MB{" · 가장 큼" if x is b else ""}</figcaption></figure>' for x in v) + '</div></section>')
    (out / '비슷한사진.html').write_text(f'<!DOCTYPE html><html lang=ko><meta charset=utf-8><meta name=viewport content="width=device-width"><title>비슷한 사진</title><style>body{{max-width:1200px;margin:0 auto;padding:24px 16px;font:16px/1.5 "Noto Sans KR","Malgun Gothic",sans-serif;color:#111;background:#fff}}h1{{font-size:32px;margin:0}}h2{{border-top:4px solid #111;padding-top:12px;margin-top:36px}}section{{border-bottom:1px solid #ddd;padding:6px 0 12px}}section p{{margin:4px 0}}section div{{display:flex;flex-wrap:wrap;gap:8px}}figure{{margin:0;font-size:13px;color:#555}}img{{height:150px;display:block;background:#eee}}.b img{{outline:3px solid #111}}</style><h1>비슷한 사진 {len(G):,}묶음</h1><p>{len(L):,}장을 견줬습니다. 묶음마다 한 장만 남긴다면 {extra:,}장, {size / 1e9:.1f}GB가 줄어듭니다. 보여 주기만 하고 지우지 않습니다. 사진을 누르면 원본이 열립니다. 테두리는 가장 큰 파일입니다.</p>{"".join(body)}</html>', encoding='utf-8')
    k = Counter(y for y, _ in G); print(f'견준 사진 {len(L):,}장, 못 연 것 {len(bad)}장, {time.time() - t0:.0f}초\n비슷한 묶음 {len(G):,}개, 한 장만 남기면 줄어드는 것 {extra:,}장 {size / 1e9:.2f}GB, 까닭별 {dict(k)}')
    for p, x in bad[:8]: print('  못 엶', p.name, type(x).__name__, (getattr(x, 'stderr', b'') or b'').decode('utf-8', 'replace')[-120:].strip())
    print('끝'); return G


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); a = sys.argv[1:]; sk = a[a.index('--skip') + 1] if '--skip' in a else ''; main(a[0], a[1], sk)
