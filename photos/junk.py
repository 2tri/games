"""필요 없는 사진(회사 사진, 쓸데없는 캡처) 고르기. 사진은 읽기만 한다. 지우거나 옮기지 않는다
python -I junk.py 모음판 <사진정리 폴더> <일할 폴더> [첫날~끝날 ...]     화면캡처와 받은사진 전부, 그리고 적은 날짜에 찍은 사진을 번호 붙인 그림으로 만든다. 후보.csv(번호, 갈래, 날짜, 파일, 크기)도 만든다
python -I junk.py 화면 <사진정리 폴더> <일할 폴더>                      분류.csv(번호, 종류, 지움)를 읽어 고르기 화면을 만든다. 번호는 12 또는 12-30, 지움은 예 또는 빈칸
- 분류.csv에 없는 번호는 「아직 안 본 것」으로 보여 주고 미리 고르지 않는다. 고른 목록은 「지울것_날짜.csv」로 저장되고 start.js가 옮긴다"""
import csv, glob, hashlib, importlib.util, json, re, subprocess, sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

HERE = Path(__file__).resolve().parent; VID = {'.mov', '.mp4', '.m4v', '.avi', '.3gp', '.mkv'}; PIC = {'.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp', '.bmp', '.gif'}; CAP, GOT, WORK = '화면캡처', '받은사진', '적은 날짜'
def mod(n): s = importlib.util.spec_from_file_location(n, HERE / (n + '.py')); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
def table(p):
    with open(p, encoding='utf-8-sig', newline='') as f: return list(csv.DictReader(f))
key = lambda p, z: hashlib.sha1(f'{p}|{z}'.encode()).hexdigest()[:20] + '.jpg'      # similar.py 와 같은 이름


def thumb(p, th, S):
    t = th / key(p, p.stat().st_size)
    if t.exists(): return t
    try:
        if p.suffix.lower() in VID:
            for at in ('1', '0'):
                subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-ss', at, '-i', str(p), '-frames:v', '1', '-vf', 'scale=240:240:force_original_aspect_ratio=decrease', str(t)], stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
                if t.exists(): break
        else: S.one(p, th)
    except Exception: pass
    return t if t.exists() else None


def sheets(root, out, days):
    rec = root / '기록'; th = rec / '비슷한사진' / '축소판'; th.mkdir(parents=True, exist_ok=True); out.mkdir(parents=True, exist_ok=True); (out / '.gitignore').write_text('*\n', encoding='utf-8'); shot = {}; S, F = mod('similar'), mod('look').font(20)
    for f in sorted(glob.glob(str(rec / '이동기록_*.json'))):
        for m in json.loads(Path(f).read_text(encoding='utf-8'))['moves']: shot[m['to']] = m.get('shot') or shot.get(m['from'], '')
    span = [tuple(d.split('~')) if '~' in d else (d, d) for d in days]; L = []
    for c, k in (('4_화면캡처', CAP), ('5_받은사진', GOT), ('1_카메라', WORK), ('2_폰사진', WORK), ('3_영상', WORK)):
        fs = [p for p in (root / c).rglob('*') if p.is_file() and p.suffix.lower() in PIC | VID and p.stat().st_size]; pic = {p.with_suffix('') for p in fs if p.suffix.lower() in PIC}
        for p in fs:
            t = shot.get(str(p), '')
            if p.suffix.lower() == '.mov' and p.with_suffix('') in pic: continue                      # 라이브 포토의 짧은 영상은 사진을 따라간다
            if k != WORK or t and any(a <= t[:10] <= b for a, b in span): L.append((k, t, p))
    L.sort(key=lambda x: ((CAP, GOT, WORK).index(x[0]), x[1] or '9', str(x[2]))); 
    with open(out / '후보.csv', 'w', encoding='utf-8-sig', newline='') as f: w = csv.writer(f); w.writerow(['번호', '갈래', '날짜', '파일', '크기']); w.writerows([i, k, t, p, p.stat().st_size] for i, (k, t, p) in enumerate(L, 1))
    for p in out.glob('모음_*.jpg'): p.unlink()
    with ThreadPoolExecutor(8) as ex: T = list(ex.map(lambda x: thumb(x[2], th, S), L))
    def cell(x, t, size):                                     # 캡처는 글자가 보여야 해서 원본을 줄여 쓴다
        try:
            if x[0] == CAP and x[2].suffix.lower() in ('.png', '.jpg', '.jpeg'):
                with Image.open(x[2]) as im: im.draft('RGB', (700, 700)); return ImageOps.contain(ImageOps.exif_transpose(im).convert('RGB'), size)
            with Image.open(t) as im: return ImageOps.contain(im.convert('RGB'), size)
        except Exception: return None
    jobs = []
    for k in (CAP, GOT, WORK):
        v = [i for i, x in enumerate(L) if x[0] == k]; n = 30 if k == CAP else 60; jobs += [(k, j // n + 1, v[j:j + n]) for j in range(0, len(v), n)]
    def sheet(a):
        k, no, v = a; h = 390 if k == CAP else 190; im = Image.new('RGB', (1560, h * -(-len(v) // 10)), 'white'); d = ImageDraw.Draw(im)
        for j, i in enumerate(v):
            x, y = j % 10 * 156, j // 10 * h; b = cell(L[i], T[i], (152, h - 26)); d.text((x + 3, y), f'{i + 1}' + ('▶' if L[i][2].suffix.lower() in VID else ''), 'black', font=F)
            if b: im.paste(b, (x + (152 - b.width) // 2, y + 24))
            else: d.text((x + 3, y + 60), '못 엶', 'red', font=F)
        im.save(out / f"모음_{k.replace(' ', '')}_{no:02d}_{v[0] + 1}-{v[-1] + 1}.jpg", quality=85)
    with ThreadPoolExecutor(6) as ex: list(ex.map(sheet, jobs))
    print('후보', {k: f'{n}개 {sum(x[2].stat().st_size for x in L if x[0] == k) / 1e9:.2f}GB' for k, n in Counter(x[0] for x in L).items()}, f'모음판 {len(jobs)}장, 그림을 못 연 것 {sum(t is None for t in T)}개'); [print(' ', p.name) for p in sorted(out.glob('모음_*.jpg'))]


def page(root, out, title='회사 사진과 캡처 고르기', name='회사캡처고르기.html'):
    rec = root / '기록'; P = mod('pick'); C = {int(r['번호']): r for r in table(out / '후보.csv')}; kind, bad = {}, []
    for r in table(out / '분류.csv'):
        m = re.fullmatch(r'\s*(\d+)(?:\s*[-~]\s*(\d+))?\s*', r['번호'])
        if not m or r['지움'].strip() not in ('예', ''): bad.append(r); continue
        for i in range(int(m[1]), int(m[2] or m[1]) + 1):
            if i in C: kind[i] = (r['종류'].strip() or '기타', r['지움'].strip() == '예')
            else: bad.append(r)
    if bad: print('분류.csv에서 못 읽은 줄', len(bad), bad[:3])
    g = {'지울 후보': defaultdict(list), '남길 것': defaultdict(list), '아직 안 본 것': defaultdict(list)}; gone = 0
    for i, r in C.items():
        p = Path(r['파일'])
        if not p.is_file() or p.stat().st_size != int(r['크기']): gone += 1; continue
        k, d = kind.get(i, (r['갈래'], False)); t = key(p, r['크기']); tab = '아직 안 본 것' if i not in kind else '지울 후보' if d else '남길 것'
        g[tab][k].append(dict(p=str(p), f=p.name, z=int(r['크기']), u=p.resolve().as_uri(), h=f'비슷한사진/축소판/{t}' if (rec / '비슷한사진' / '축소판' / t).exists() else '', d=d))
    note = {'지울 후보': '필요 없어 보이는 것을 미리 골라 두었습니다. 남길 것만 눌러서 「지움」을 풀어 주세요.', '남길 것': '중요할 수 있어 남긴 것입니다. 지울 것이 있으면 누르세요.', '아직 안 본 것': '무엇인지 살펴보지 못한 것입니다. 미리 고르지 않았습니다.'}
    tabs = [dict(t=t, n=note[t], all=1, g=[dict(t=f'{k} · {len(v)}장', i=v) for k, v in sorted(x.items(), key=lambda a: -len(a[1]))]) for t, x in g.items() if x]; data = json.dumps(tabs, ensure_ascii=False).replace('</', '<\\/'); h = P.PAGE
    for a, b in (("KEY='지울것고르기2'", f"KEY='{name[:4]}_{hashlib.sha1(data.encode()).hexdigest()[:8]}'"), ('<title>지울 것 고르기</title>', f'<title>{title}</title>'), ('<h1>지울 것 고르기</h1>', f'<h1>{title}</h1>')): assert h.count(a) == 1, a; h = h.replace(a, b)
    f = rec / name; f.write_text(h.replace('__DATA__', data), encoding='utf-8')
    for t in tabs: v = [x for y in t['g'] for x in y['i']]; print(f"{t['t']}: {len(v)}개 {sum(x['z'] for x in v) / 1e9:.2f}GB |", ' '.join(y['t'].replace(' · ', ' ') + ',' for y in t['g'][:12]))
    print('그사이 없어진 것', gone, '| 만듦:', f)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); a = sys.argv[1:]; sheets(Path(a[1]), Path(a[2]), a[3:]) if a[0] == '모음판' else page(Path(a[1]), Path(a[2]))
