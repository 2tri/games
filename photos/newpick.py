"""나중에 받은 사진(더하기계획.json의 새것과 더 좋은 것)을 살펴보고 고르기. 사진은 읽기만 한다. 지우거나 옮기지 않는다
python -I newpick.py 모음판 <사진정리 폴더> <일할 폴더> [초] [첫 번호]     번호 붙인 모음판(PDF)과 후보.csv를 만든다. 정리된 사진과 그림이 거의 같은 것도 찾는다(닮은것.csv). 시간이 다 되면 멈추고, 다시 돌리면 이어서 한다
python -I newpick.py 화면 <사진정리 폴더> <일할 폴더> [「나머지」 칸의 안내글]           분류.csv(번호, 종류, 판정)를 읽어 「새사진고르기.html」을 만든다"""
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



def pick(root, out, note='달별로 모았습니다. 안 보셔도 됩니다. 그대로 두면 모두 남습니다.'):
    """분류.csv: 번호, 종류, 판정(지움 / 볼것 / 있음 / 다름). 있음은 정리된 사진과 같은 그림이라 넣지 않는 것, 다름은 닮아 보이지만 다른 사진"""
    rec = root / '기록'; th = rec / '비슷한사진' / '축소판'; P, S = J.mod('pick'), J.mod('similar'); C = {int(r['번호']): r for r in J.table(out / '후보.csv')}; plan = {u['files'][0]['p']: u for u in json.loads((rec / '더하기계획.json').read_text(encoding='utf-8'))}; like = {int(r['번호']): r for r in J.table(out / '닮은것.csv')}; mark, bad = {}, []
    for r in J.table(out / '분류.csv'):
        a, _, b = r['번호'].partition('-')
        for i in range(int(a), int(b or a) + 1): (mark.__setitem__(i, (r['종류'], r['판정'])) if i in C and r['판정'] in ('지움', '볼것', '있음', '다름') else bad.append((i, r['판정'])))
    skip, swap, tab, left = [], [], {k: defaultdict(list) for k in ('지울 후보', '보고 정할 것', '나머지')}, []
    for i, r in C.items():
        p, z, u = Path(r['파일']), int(r['크기']), plan[r['파일']]; t = J.key(p, z); k, how = mark.get(i, ('', '')); m = u['mate'] or (like.get(i) and how != '다름' and {'p': like[i]['정리된 사진'], 'z': int(like[i]['정리된 크기']), 'w': None, 'h': None}) or None
        x = dict(p=str(p), f=p.name, z=z, u=p.resolve().as_uri(), h=f'비슷한사진/축소판/{t}' if (th / t).exists() else '', d=how == '지움')
        if m and how != '지움':                               # 이미 있는 사진: 이번 것이 눈에 띄게 좋을 때만(칸 수가 많거나 크기가 1.2배) 바꾸고, 아니면 넣지 않는다
            far = m['p'].startswith(str(root / '지울것')); big = u['w'] and m['w'] and u['w'] * u['h'] > m['w'] * m['h'] * 1.01; (swap.append({'new': str(p), 'old': m['p'], 'oldz': m['z']}) if not far and (big or z > m['z'] * 1.2) else skip.append(str(p))); continue
        if how in ('지움', '볼것'): tab['지울 후보' if how == '지움' else '보고 정할 것'][k].append(x); continue
        left.append((i, x, u))
    L = []
    for i, x, u in left:
        if Path(x['p']).suffix.lower() in J.PIC and x['h']: b, q, f = bits(rec / x['h']); L.append(dict(x=x, p=Path(x['p']), when=S.datetime.strptime(u['when'], '%Y-%m-%d %H:%M:%S').timestamp() if u['when'] and u['from'] in ('촬영 정보', '파일 이름') else None, w=u['w'] or 0, h=u['h'] or 0, z=x['z'], bits=b, ratio=q, flat=f))
    G = S.group(L) if L else []; near = []
    for _, v in G: b = max(v, key=lambda y: (y['w'] * y['h'], y['z'])); near.append(dict(t=f"{S.datetime.fromtimestamp(v[0]['when']):%Y-%m-%d %H:%M} · {len(v)}장" if v[0]['when'] else f'날짜 모름 · {len(v)}장', i=[dict(y['x'], b=y is b) for y in v]))
    for i, x, u in left: tab['나머지'][u['when'][:7] or '날짜 모름'].append(x)
    many = lambda d: [dict(t=f'{k} · {len(v)}장', i=v) for k, v in d.items()]; T = [dict(t='지울 후보', n='회사 설비 사진과 지난 캡처로 보여 미리 골라 두었습니다. 남길 것만 눌러서 「지움」을 풀어 주세요.', all=1, g=many(tab['지울 후보'])), dict(t='비슷한 사진', n='이어서 찍은 비슷한 사진입니다. 처음에는 아무것도 고르지 않았습니다. 그대로 두면 모두 남습니다.', pair=1, g=near), dict(t='보고 정할 것', n='중요할 수 있어 고르지 않은 것입니다. 필요 없으면 눌러 주세요.', all=1, g=many(tab['보고 정할 것'])), dict(t='나머지', n=note, all=1, g=many(dict(sorted(tab['나머지'].items()))))]
    T = [t for t in T if t['g']]; data = json.dumps(T, ensure_ascii=False).replace('</', '<\\/'); h = P.PAGE
    for a, b in (("KEY='지울것고르기2'", f"KEY='새사진_{J.hashlib.sha1(data.encode()).hexdigest()[:8]}'"), ('<title>지울 것 고르기</title>', '<title>새 사진 고르기</title>'), ('<h1>지울 것 고르기</h1>', '<h1>새 사진 고르기</h1>')): assert h.count(a) == 1, a; h = h.replace(a, b)
    f = rec / '새사진고르기.html'; f.write_text(h.replace('__DATA__', data), encoding='utf-8'); (rec / '더하기가르기.json').write_text(json.dumps({'skip': skip, 'swap': swap}, ensure_ascii=False), encoding='utf-8')
    for t in T: v = list({x['p']: x for g in t['g'] for x in g['i']}.values()); print(f"{t['t']}: {len(t['g'])}묶음 {len(v)}개 {sum(x['z'] for x in v) / 1e9:.2f}GB |", ', '.join(g['t'] for g in t['g'][:14]))
    print(f'이미 있어 넣지 않음 {len(skip)}, 더 좋아 바꿀 것 {len(swap)}', [(Path(x['new']).name, Path(x['old']).name[:18]) for x in swap][:20], '| 못 읽은 줄', bad[:5]); print('만듦:', f); return f


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); a = sys.argv[1:]
    if a[0] == '모음판': look(Path(a[1]), Path(a[2]), *map(float, a[3:5]))
    else: pick(Path(a[1]), Path(a[2]), *a[3:4])
