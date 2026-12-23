"""사진을 번호 붙인 모음판(그림)으로 만든다. 눈으로 보고 고르거나 이름을 붙일 때 쓴다. 원본은 읽기만 한다.
python -I look.py 시기 <사진정리 폴더> <모음판 폴더>          날짜가 이어지는 묶음마다 한 줄씩. 시기후보.csv 도 만든다
python -I look.py 웨딩 <사진정리 폴더> <모음판 폴더>          비슷한 컷 묶음마다 한 장씩(번호 = 묶음 번호). 웨딩묶음.csv 도 만든다
python -I look.py 묶음 <사진정리 폴더> <모음판 폴더> 3,7,12    그 묶음의 비슷한 컷을 크게 나란히 놓는다(번호 = 묶음-순서)"""
import csv, glob, hashlib, importlib.util, json, sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

HERE = Path(__file__).resolve().parent; VID = {'.mov', '.mp4', '.m4v', '.avi', '.3gp', '.mkv'}
def mod(n): s = importlib.util.spec_from_file_location(n, HERE / (n + '.py')); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
def font(n):
    for f in ('C:/Windows/Fonts/malgunbd.ttf', '/usr/share/fonts/truetype/noto/NotoSansKR-Bold.ttf', *glob.glob('/usr/share/fonts/**/*CJK*Bold*', recursive=True)):
        try: return ImageFont.truetype(f, n)
        except OSError: pass
    return ImageFont.load_default(n)
def clean(d, pre):
    d.mkdir(parents=True, exist_ok=True); (d / '.gitignore').write_text('*\n', encoding='utf-8')      # 사진이 저장소에 올라가지 않게 한다
    for p in d.glob(pre + '_*.jpg'): p.unlink()       # 이 프로그램이 만든 모음판만 지운다
def table(p, head, rows):
    with open(p, 'w', encoding='utf-8-sig', newline='') as f: w = csv.writer(f); w.writerow(head); w.writerows(rows)


def periods(root, out):
    rec = root / '기록'; th = rec / '비슷한사진' / '축소판'; shot = {}
    for f in sorted(glob.glob(str(rec / '이동기록_*.json'))):
        for m in json.loads(Path(f).read_text(encoding='utf-8'))['moves']: shot[m['to']] = m.get('shot') or shot.get(m['from'], '')
    day = defaultdict(list); T = mod('trips'); P = T.Place()
    for c in ('1_카메라', '2_폰사진', '3_영상'):
        for p in (root / c).rglob('*'):
            if p.is_file() and shot.get(str(p)): day[datetime.strptime(shot[str(p)][:10], '%Y-%m-%d').date()].append(p)
    uni = lambda v: {str(p.with_suffix('')) for p in v}; n = {d: len(uni(v)) for d, v in day.items()}; runs = []
    for d in sorted(n):                                       # 하루 8장 넘게 찍은 날이 이어지면 한 묶음(하루 쉬는 것까지)
        if n[d] < 8: continue
        if runs and (d - runs[-1][-1]).days <= 2: runs[-1].append(d)
        else: runs.append([d])
    runs = [r for r in runs if sum(n[d] for d in r) >= 20]; rows, L = [], []
    for i, r in enumerate(runs, 1):
        ds = [d for d in sorted(n) if r[0] <= d <= r[-1]]; fs = [p for d in ds for p in sorted(day[d], key=lambda p: shot[str(p)])]
        with ThreadPoolExecutor(8) as ex: c = Counter(P(*g)[1] for g in ex.map(T.gps, fs) if g)
        rows.append([i, r[0], r[-1], len(uni(fs)), ' '.join(f'{a}{b}' for a, b in c.most_common(3)), '']); t = [q for p in fs if (q := th / (hashlib.sha1(f'{p}|{p.stat().st_size}'.encode()).hexdigest()[:20] + '.jpg')).exists()]
        L.append((rows[-1], [t[int((j + .5) * len(t) / 10)] for j in range(10)] if len(t) > 10 else t))
    clean(out, '시기'); F = font(26); table(out / '시기후보.csv', ['번호', '첫날', '끝날', '장수', '위치', '이름'], rows)
    for k in range(0, len(L), 5):
        im = Image.new('RGB', (1560, 5 * 260), 'white'); d = ImageDraw.Draw(im)
        for y, (r, t) in enumerate(L[k:k + 5]):
            d.text((6, y * 260 + 4), f"{r[0]}.  {r[1]} ~ {r[2]}   {r[3]}장   {r[4]}", 'black', font=F)
            for j, q in enumerate(t):
                with Image.open(q) as a: a = ImageOps.contain(a.convert('RGB'), (152, 212)); im.paste(a, (j * 156 + 2 + (152 - a.width) // 2, y * 260 + 42))
        im.save(out / f'시기_{k // 5 + 1:02d}.jpg', quality=85)
    print(f'시기 묶음 {len(rows)}개, {sum(r[3] for r in rows):,}장 / 날짜 있는 {sum(n.values()):,}장, 모음판 {len(L[::5])}장'); [print(' ', *r[:5]) for r in rows]


def wed(root):
    W = mod('wedding'); had = {}
    for l in open(root / '기록' / '웨딩' / '읽은것.jsonl', encoding='utf-8'): x = json.loads(l); had[x['p']] = x
    G = W.group([x for x in had.values() if Path(x['p']).exists()]); return W, G, root / '기록' / '웨딩' / '축소판'
def wedding(root, out):
    W, G, th = wed(root); rows = []; clean(out, '웨딩'); F = font(20); best = [W.score(v) for v in G]
    for i, v in enumerate(G, 1): rows += [[i, j, '예' if x is best[i - 1] else '', x['p']] for j, x in enumerate(v, 1)]
    table(out / '웨딩묶음.csv', ['묶음', '순서', '가장 또렷함', '파일'], rows)
    def sheet(k):
        im = Image.new('RGB', (1560, 1350), 'white'); d = ImageDraw.Draw(im)
        for c, i in enumerate(range(k, min(k + 30, len(G)))):
            x, y = c % 6 * 260, c // 6 * 270
            with Image.open(th / best[i]['t']) as a: a = ImageOps.contain(a.convert('RGB'), (254, 240)); im.paste(a, (x + (258 - a.width) // 2, y + 26))
            d.text((x + 4, y), f'{i + 1}' + (f'  ({len(G[i])}장)' if len(G[i]) > 1 else ''), 'black', font=F)
        im.save(out / f'웨딩_{k // 30 + 1:03d}.jpg', quality=85)
    with ThreadPoolExecutor(8) as ex: list(ex.map(sheet, range(0, len(G), 30)))
    print(f'웨딩 {len(G):,}묶음 {len(rows):,}장, 모음판 {-(-len(G) // 30)}장'); c = Counter(Path(v[0]['p']).relative_to(root / '0_웨딩').parts[0] for v in G); k = 1
    for n, m in c.items(): print(f'  {n}: 묶음 {k}~{k + m - 1}'); k += m
def compare(root, out, ids):
    W, G, _ = wed(root); L = [(i, j, x) for i in map(int, ids.split(',')) for j, x in enumerate(G[i - 1], 1)]; clean(out, '비교'); F = font(24)
    def one(a):
        with Image.open(a[2]['p']) as im: im.draft('RGB', (1000, 1000)); return a, ImageOps.contain(ImageOps.exif_transpose(im).convert('RGB'), (512, 640))
    with ThreadPoolExecutor(8) as ex: R = list(ex.map(one, L))
    for k in range(0, len(R), 6):
        im = Image.new('RGB', (1560, 1350), 'white'); d = ImageDraw.Draw(im)
        for c, ((i, j, _), a) in enumerate(R[k:k + 6]): x, y = c % 3 * 520, c // 3 * 675; d.text((x + 4, y), f'{i}-{j}', 'black', font=F); im.paste(a, (x + (516 - a.width) // 2, y + 32))
        im.save(out / f'비교_{k // 6 + 1:03d}.jpg', quality=88)
    print(f'비교 모음판 {-(-len(R) // 6)}장, {len(R)}컷')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); a = sys.argv[1:]; {'시기': periods, '웨딩': wedding, '묶음': compare}[a[0]](Path(a[1]), Path(a[2]), *a[3:])
