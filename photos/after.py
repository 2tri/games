"""정리한 뒤에 하는 일.  python -I after.py <사진정리 폴더>      여러 번 돌려도 된다(이미 한 일은 건너뛴다). 뒤에 초를 적으면 그 안에 못 끝낼 때 멈추고, 다시 돌리면 이어서 한다
1. 똑같은 파일 지우기: 「6_똑같은파일」과 「지울것/똑같은파일」만 본다. 내용이 완전히 같은 파일이 다른 폴더에 남아 있는 것만 지우고, 지운 기록을 남긴다
2. 비슷한 사진 묶기: 같은 폴더 안에서 비슷한 사진끼리 「비슷한사진_날짜_시각_장수」 폴더에 모은다. 옮기기만 하고 「되돌리기」로 되돌릴 수 있다
3. 지울 것 고르기 화면 다시 만들기"""
import csv, glob, hashlib, importlib.util, json, os, re, sys, time
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent; SAME, TWIN, TRASH, LOG, TAG = '6_똑같은파일', '7_같은사진_다른파일', '지울것', '기록', '비슷한사진_'


def mod(n):
    s = importlib.util.spec_from_file_location(n, HERE / (n + '.py')); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m


def digest(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        while b := f.read(1 << 20): h.update(b)
    return h.digest()


thumb = lambda p, z: hashlib.sha1(f'{p}|{z}'.encode()).hexdigest()[:20] + '.jpg'      # similar.py 와 같은 이름
def carry(th, moves):
    """자리가 바뀐 사진의 축소판 이름을 새 자리에 맞춘다(다시 만들지 않게)"""
    n = 0
    for m in moves:
        a, b = th / thumb(m['from'], m['size']), th / thumb(m['to'], m['size'])
        if a.exists() and not b.exists(): os.replace(a, b); n += 1
    return n


def drop_same(root):
    out = [p for d in (root / SAME, root / TRASH / '똑같은파일') if d.is_dir() for p in d.rglob('*') if p.is_file()]
    if not out: return print('똑같은 파일: 지울 것 없음')
    sizes = defaultdict(list); want = {p.stat().st_size for p in out}
    for d in root.iterdir():
        if d.is_dir() and d.name not in (SAME, TRASH, LOG):
            for p in d.rglob('*'):
                if p.is_file() and (z := p.stat().st_size) in want: sizes[z].append(p)
    memo, sure, keep = {}, [], []
    def dg(p):
        if p not in memo: memo[p] = digest(p)
        return memo[p]
    for p in out:
        z = p.stat().st_size; q = next((q for q in sizes[z] if dg(q) == dg(p)), None) if z else None
        sure.append((p, z, q)) if q else keep.append(p)
    f = root / TRASH / f'지운기록_{time.strftime("%Y%m%d_%H%M%S")}.csv'; f.parent.mkdir(exist_ok=True); n = 1
    while f.exists(): n += 1; f = f.with_name(re.sub(r'( \(\d+\))?$', f' ({n})', f.stem) + '.csv')      # 앞의 기록을 덮어쓰지 않는다
    with open(f, 'w', encoding='utf-8-sig', newline='') as h: w = csv.writer(h); w.writerow(['지운 파일', '크기(바이트)', '남아 있는 똑같은 파일', 'SHA-256']); w.writerows([p, z, q, memo[p].hex()] for p, z, q in sure)
    n = size = 0
    for p, z, q in sure:
        if q.is_file() and q.stat().st_size == z: p.unlink(); n += 1; size += z
    for d in (root / SAME, root / TRASH / '똑같은파일'):
        for x in sorted((x for x in d.rglob('*') if x.is_dir()), key=lambda x: -len(x.parts)) + [d] if d.is_dir() else []:
            if not any(x.iterdir()): x.rmdir()
    print(f'똑같은 파일: {n:,}개 {size / 1e9:.2f}GB 지움, 짝을 확인하지 못해 그대로 둔 것 {len(keep):,}개, 기록 {f.name}')


def bundle(root, rec):
    f = rec / '비슷한사진' / '비슷한사진.csv'; R = list(csv.DictReader(open(f, encoding='utf-8-sig', newline=''))); g = defaultdict(list); moves, new = [], {}
    for r in R:
        p = Path(r['파일'])
        if p.is_file(): g[(r['묶음'], p.parent)].append(r)
    for (k, d), v in g.items():
        if len(v) < 2 or d.name.startswith(TAG): continue
        t = re.sub(r'\D', '', v[0]['찍은 시각']); base = f'{TAG}{t[4:8]}_{t[8:14]}_{len(v)}장' if len(t) == 14 else f'{TAG}{int(k):04d}_{len(v)}장'; to = d / base; n = 1
        while to.exists() or str(to) in new: n += 1; to = d / f'{base} ({n})'
        new[str(to)] = 1; stem = {Path(r['파일']).stem.lower() for r in v}; mine = {Path(r['파일']) for r in v}
        files = sorted(mine | {p for p in d.iterdir() if p.is_file() and p.suffix.lower() == '.mov' and p.stem.lower() in stem})      # 라이브 포토의 짧은 영상도 함께
        moves += [dict(zip(('from', 'to', 'size'), (str(p), str(to / p.name), p.stat().st_size))) for p in files]
    if not moves: return print('비슷한 사진: 새로 묶을 것 없음')
    (rec / f'이동기록_{time.strftime("%Y%m%d_%H%M%S")}.json').write_text(json.dumps(dict(src=str(root), to=str(root), moves=moves), ensure_ascii=False), encoding='utf-8'); ok, bad = 0, []
    for m in moves:
        try:
            if os.path.exists(m['to']): raise FileExistsError(m['to'])
            Path(m['to']).parent.mkdir(exist_ok=True); os.rename(m['from'], m['to']); ok += 1
        except OSError as x: bad.append(m); print('  못 옮김:', m['from'], type(x).__name__)
    moves = [m for m in moves if m not in bad]; carry(rec / '비슷한사진' / '축소판', moves); at = {m['from']: m['to'] for m in moves}
    with open(f, 'w', encoding='utf-8-sig', newline='') as h: w = csv.DictWriter(h, list(R[0])); w.writeheader(); w.writerows({**r, '파일': at.get(r['파일'], r['파일'])} for r in R)
    split = len({k for k, _ in g}) - len({k for (k, d), v in g.items() if len(v) > 1}); print(f'비슷한 사진: {len(new):,}묶음 {sum(len(v) for v in g.values() if len(v) > 1):,}장을 폴더로 모음(파일 {ok:,}개). 서로 다른 폴더에 있어 고르기 화면에만 묶은 것 {split:,}묶음')


def main(root, limit=0):
    t = time.time(); until = t + float(limit) if limit else None; root = Path(root); rec = root / LOG; th = rec / '비슷한사진' / '축소판'; th.mkdir(parents=True, exist_ok=True); step = lambda s: print(f'\n[{s}] {time.time() - t:.0f}초', flush=True)
    step('똑같은 파일 지우기'); drop_same(root)
    step('비슷한 사진 찾기'); log = [m for f in sorted(glob.glob(str(rec / '이동기록_*.json'))) for m in json.loads(Path(f).read_text(encoding='utf-8'))['moves']]; n = carry(th, log); shot = {}
    for m in log: shot[m['to']] = m.get('shot') or shot.get(m['from'], '')
    print('다시 쓰는 축소판', n)
    G = mod('similar').main(root, rec / '비슷한사진', ','.join([*(d.name for d in root.iterdir() if d.name.startswith('0_')), '3_영상', '4_화면캡처', SAME, TWIN, TRASH, LOG]), shot, until)
    if G is None: return 3
    step('비슷한 사진 묶기'); bundle(root, rec); step('고르기 화면 만들기'); mod('pick').main(root, rec); step('끝')


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); sys.exit(main(*sys.argv[1:3]) or 0)
