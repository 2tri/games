"""사용자가 승인한 뒤의 마무리. MYBOX 전체는 다시 읽지 않는다
   python -I close.py [집 폴더] --ok <승인받은 개수> [--keep <번호,번호…>]      번호는 lastlook.py 화면의 번호
   1. 남기라고 한 사진을 정리 폴더로 되돌려 MYBOX에 올린다(폰에서 받은 같은 사진이 더 좋으면 그것으로)
   2. 더 좋은 것으로 바꾼 옛 사진을 MYBOX 휴지통으로 보낸다
   3. 나머지를 PC에서 지운다(pcdel.py). 승인받은 개수에서 남기는 것을 뺀 수와 다르면 지우지 않는다"""
import importlib.util, json, re, shutil, subprocess, sys, time
from pathlib import Path
HERE = Path(__file__).resolve().parent
def mod(n): s = importlib.util.spec_from_file_location(n, HERE / (n + '.py')); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
K = mod('check'); V = mod('swapview'); low, nfc, load = K.low, K.nfc, K.load; NW = 0x08000000 if sys.platform == 'win32' else 0


def main(H, ok, keep=()):
    TO, D = H / '사진정리', H / '사진분류'; REC = TO / '기록'; J = load(D / 'PC지울목록.json'); A = J['지울것']; say = lambda *a: print(*a, flush=True)
    if len(A) != ok: say(f'멈춤: 승인받은 개수({ok:,})와 목록({len(A):,})이 다릅니다. 아무것도 하지 않았습니다.'); return None
    X = [x for g in load(REC / '지우기전볼것.json') for x in g['i']]; mine = {low(x['p']) for x in A}; BOX = D / 'MYBOX남은목록.json'; like = [r for f in (H / 'home' / '새사진고르기').rglob('닮은것.csv') for r in K.table(f)]; moves, add = [], []
    node = lambda *a: subprocess.run(['node', *map(str, a), '--home', str(H)], stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding='utf-8', errors='replace', creationflags=NW, timeout=150)
    for i in keep:
        p = Path(X[i - 1]['p']); area = lambda q: (lambda d: d[0] * d[1])(V.dim(q)); assert low(p) in mine and p.is_file(), f'{i}번을 찾지 못함'; q = [Path(r['새 사진']) for r in like if low(r['정리된 사진']) == low(p)]; q = [x for x in q if low(x) in mine and x.is_file() and x.stat().st_size > p.stat().st_size and area(x) >= area(p) > 0]; src = q[0] if q else p; y = re.match(r'[PV]?(\d{4})\d{4}', p.name)
        to = TO / '5_받은사진' / (y[1] if y else '날짜모름') / src.name; assert not to.exists(), f'같은 이름이 있음 {to}'; moves.append({'from': str(src), 'to': str(to), 'size': src.stat().st_size, 'shot': ''}); add.append({'r': to.relative_to(TO).as_posix(), 'z': src.stat().st_size}); say(f'{i}번을 남김: {to.relative_to(TO)} {src.stat().st_size / 1e6:.2f}MB' + (f' (폰에서 받은 같은 사진이 더 좋아 그것으로, 화면의 것은 {p.stat().st_size / 1e6:.2f}MB)' if q else ''))
    if moves:
        t = time.strftime('%Y%m%d_%H%M%S'); (REC / f'이동기록_{t}.json').write_text(json.dumps({'moves': moves}, ensure_ascii=False), encoding='utf-8'); (REC / f'더하기기록_{t}.json').write_text(json.dumps({'add': add, 'out': []}, ensure_ascii=False), encoding='utf-8')
        for m in moves: Path(m['to']).parent.mkdir(parents=True, exist_ok=True); shutil.move(m['from'], m['to'])
        try: r = node(HERE / 'addup.js', '--quick'); say('MYBOX에 올리기:', '됨' if '바로 올리기 끝' in r.stdout else '안 됨', '\n' + r.stdout[-700:], r.stderr[-300:])
        except subprocess.TimeoutExpired: say('MYBOX에 올리기: 시간이 다 되어 멈춤(사진은 PC에 남아 있음)')
    for i, x in enumerate(X):
        if not x['c'].startswith('옛것'): continue
        L = load(BOX); a, b = Path(x['p']), Path(X[i + 1]['p']); at = b.relative_to(TO).as_posix().rsplit('/', 1)[0]; path = lambda y: nfc('/'.join(y['p'])); hit = [y for y in L if path(y) == nfc(f'사진정리/{at}/{a.name}') and y['z'] == a.stat().st_size]; new = [y for y in L if path(y) == nfc(f'사진정리/{at}/{b.name}') and y['z'] == b.stat().st_size]
        if len(hit) != 1 or len(new) != 1: say('MYBOX 휴지통: 옛것이나 새것을 목록에서 찾지 못해 보내지 않음', len(hit), len(new)); continue
        f = D / 'MYBOX지울목록_바꾼것2.json'; f.write_text(json.dumps([{'at': hit[0]['p'][:-1], 'files': [{'n': hit[0]['p'][-1]}]}], ensure_ascii=False), encoding='utf-8')
        try: r = node(HERE / 'clean.js', '--list', f)
        except subprocess.TimeoutExpired: say('MYBOX 휴지통: 시간이 다 되어 멈춤'); continue
        y = '휴지통으로 보낸 것 1개, 안 보인 것 0개' in r.stdout; say('MYBOX 휴지통으로 보낸 옛 사진:', '1개' if y else '안 됨\n' + r.stdout[-700:] + r.stderr[-300:])
        if y: BOX.write_text(json.dumps([z for z in L if z is not hit[0]], ensure_ascii=False), encoding='utf-8')
    return mod('pcdel').main(H, ok - len(moves))


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); a = sys.argv[1:]; opt = lambda k: a[a.index(k) + 1] if k in a else ''; h = [x for x in a[:1] if not x.startswith('--')]; main(Path(h[0]) if h else Path.home(), int(opt('--ok')), [int(x) for x in opt('--keep').split(',') if x])
