"""MYBOX에서 지울 목록 만들기. 목록만 만들고 아무것도 지우지 않는다.
   python clean.py [집 폴더]
   옛 파일마다 PC로 받은 파일이 지금 어디에 있는지 정리 기록으로 따라가서 가른다. 확인되지 않으면 모두 「남김」이다.
   지울 것: ① 정리한 새 폴더에 이미 올라간 것(크기까지 MYBOX 목록에서 확인) ② 사용자가 「지울것」으로 고른 것 ③ 더 좋은 판이 남아 있는 같은 사진 ④ 시험올리기
   남길 것: 라이브 포토(「지울것」으로 고른 것만 뺀다), 웨딩, 빈 파일, 짝을 찾지 못한 것
   결과: 사진분류\\MYBOX지울목록.json(프로그램용), MYBOX지울목록.csv(보기용)"""
import csv, json, re, sys, unicodedata
from collections import Counter, defaultdict
from pathlib import Path

NEW, TEST, ZIP, PIC = '사진정리', '시험올리기', '.livephoto.zip', ('.heic', '.heif', '.jpg', '.jpeg')
nfc = lambda s: unicodedata.normalize('NFC', s)
low = lambda p: nfc(str(Path(p))).lower()
def table(p):
    with open(p, encoding='utf-8-sig', newline='') as f: return list(csv.DictReader(f))
load = lambda p: json.loads(Path(p).read_text(encoding='utf-8'))


def near(text, z):
    """줄에 보이는 크기(예: 2.3MB)와 실제 크기가 맞는지. 보이는 자리까지만 견준다"""
    m = re.search(r' ([\d.,]+) ?([KMG]?)B (?=\d{4}\. |오늘|어제)', text + ' ')
    if not m: return False
    u = 1024 ** ' KMG'.index(m[2] or ' '); v = float(m[1].replace(',', '')); return abs(z / u - v) <= (0.051 if '.' in m[1] else 0.51)


def make(H):
    D, TO, BOX = H / '사진분류', H / '사진정리', H / 'MYBOX_원본' / '사진'; REC, BIN = TO / '기록', TO / '지울것'; log, src, best = [], {}, {}; when = lambda f: ''.join(re.findall(r'\d', f.stem))[:14].ljust(14, '0')
    # 옮기고 지운 기록을 시간 순서로 따라간다. 갔다가 제자리로 돌아온 파일이 있어서 순서 없이 이으면 돌고 돈다
    for f in REC.glob('이동기록_*.json'): log.append((when(f), {low(m['from']): m['to'] for m in load(f)['moves']}))
    for f in BIN.glob('옮긴기록_*.json'): log.append((when(f), {low(a): b for a, b in load(f)}))
    for f in BIN.glob('지운기록_*.csv'): log.append((when(f), {low(r['지운 파일']): r['남아 있는 똑같은 파일'] for r in table(f)}))
    log.sort(key=lambda x: x[0])
    def end(p, since=''):
        for t, m in log:
            if t > since: p = m.get(low(p), p)
        return Path(p)
    box = low(BOX)
    for f in sorted(REC.glob('계획_*.csv')):
        for r in table(f):
            if low(r['지금 자리']).startswith(box): src[low(r['지금 자리'])] = r['지금 자리']; best[low(r['지금 자리'])] = (r.get('남긴 쪽') or '', when(f))
    for f in BIN.glob('옮긴기록_*.json'):
        for a, b in load(f):
            if low(a).startswith(box): src.setdefault(low(a), a)
    name = defaultdict(list)
    for k, p in src.items(): name[Path(k).name].append(p)
    M = load(D / '올린목록_20261223.json'); up = {low(x['p']): x for x in M['up']}; live = {low(x['p']) for x in M['inbox']}; L = load(D / 'MYBOX사진목록.json'); size = {str(f[5]): int(f[0]) for f in L}
    day = lambda v: re.sub(r'^(\d{4})(\d\d)(\d\d)T?(\d\d)(\d\d)(\d\d).*', r'\1-\2-\3 \4:\5:\6', str(v or '')); fresh = Counter(int(f[0]) for f in L if day(f[3]) >= M['t0'])
    part = lambda p: Path(p).relative_to(TO).parts[0] if Path(p).is_relative_to(TO) else ''
    def where(p):
        """PC에서 지금 있는 곳: 지울것 / 새 폴더 / 라이브 / 웨딩 / 작은 판 / 그 밖"""
        if not p.is_file(): return '없음'
        t = part(p)
        return '지울것' if t == '지울것' else '웨딩' if t.startswith('0_') else '새 폴더' if low(p) in up else '라이브' if low(p) in live else '작은 판' if t.startswith('7_') else '그 밖'
    def judge(at, n, text, key, byte=None):
        if at[:1] == [TEST]: return True, '시험올리기', None
        if at[:1] == ['웨딩']: return False, '웨딩', None
        zipped = nfc(n).lower().endswith(ZIP); stem = nfc(n)[:-len(ZIP)].lower() if zipped else ''; names = [stem + e for e in PIC] if zipped else [nfc(n).lower()]
        c = [src[k] for k in (low(BOX.joinpath(*at, x)) for x in names) if k in src] or [p for x in names for p in name.get(x, [])]
        if len(c) != 1: return False, 'PC에서 짝을 못 찾음' if not c else '같은 이름이 여럿', None
        k = low(c[0]); own = end(c[0]); kept = end(*best[k]) if best.get(k, ('',))[0] else own
        if zipped: return (True, '지울것으로 고름(라이브 포토)', kept) if where(kept) == '지울것' else (False, '라이브 포토', kept)
        w = where(own)
        if w == '없음': return False, 'PC에서 짝을 못 찾음', own
        z = own.stat().st_size; s = size.get(str(key), int(byte) if byte not in (None, '') else None)
        if not z: return False, '빈 파일', own
        if (s != z) if s is not None else not near(text, z): return False, '크기가 달라 확인 못 함', own
        if w == '지울것': return True, '지울것으로 고름', own
        if w == '새 폴더': return (True, '새 폴더에 있음', own) if fresh[up[low(own)]['z']] else (False, '새 폴더에서 확인 못 함', own)
        if w == '작은 판':
            v = where(kept) if kept != own else '없음'; ok = v in ('라이브', '웨딩', '지울것') or v == '새 폴더' and fresh[up[low(kept)]['z']]; return (True, '더 좋은 판이 있음', own) if ok else (False, '좋은 판을 확인 못 함', own)
        return False, w, own
    R, part_read = [], []
    for x in load(D / 'MYBOX폴더목록.json'):
        at = x['at']
        if x.get('bad') or x.get('part'): part_read.append('/'.join(at) or '(맨 위)')
        if at[:1] == [NEW]: continue
        for y in x.get('L', []):
            if not y['dir']: ok, why, p = judge(at, y['n'], y['t'], y['d'].get('resourceKey'), y.get('z')); s = size.get(str(y['d'].get('resourceKey')), y.get('z')); R.append(dict(at=at, n=y['n'], go=ok, why=why, pc=str(p or ''), t=y['t'], z=int(s) if s not in (None, '') else p.stat().st_size if p and p.is_file() else 0))
    split = {low(Path(r['pc']).with_suffix('')) for r in R if r['why'] == '라이브 포토' and r['pc'] and low(r['pc']) in up}; cut = lambda p: low(Path(p).with_suffix(''))      # MYBOX에 라이브 포토로 있는데 사진과 영상으로 또 올라간 것
    for k, x in up.items():
        if cut(x['p']) in split and Path(x['p']).is_file() and fresh[x['z']]: q = re.split(r'[\\/]', x['r']); R.append(dict(at=[NEW, *q[:-1]], n=q[-1], go=True, why='라이브 포토로 이미 있음(새 폴더)', pc=x['p'], t='', z=x['z']))
    for k, x in up.items():                              # 새 폴더에 올린 뒤 「지울것」으로 고른 것
        p = end(x['p'], ''.join(re.findall(r'\d', M['t0'])))
        if not Path(x['p']).exists() and p.is_file() and part(p) == '지울것' and p.stat().st_size == x['z']: q = re.split(r'[\\/]', x['r']); R.append(dict(at=[NEW, *q[:-1]], n=q[-1], go=True, why='지울것으로 고름(새 폴더)', pc=str(p), t='', z=x['z']))
    return R, part_read


def main(H):
    R, part = make(H); D = H / '사진분류'; g = defaultdict(list)
    for r in R:
        if r['go']: g[tuple(r['at'])].append(dict(n=r['n'], why=r['why']))
    (D / 'MYBOX지울목록.json').write_text(json.dumps([dict(at=list(k), files=v) for k, v in g.items()], ensure_ascii=False), encoding='utf-8')
    with open(D / 'MYBOX지울목록.csv', 'w', encoding='utf-8-sig', newline='') as f: w = csv.writer(f); w.writerow(['지움', '까닭', 'MYBOX 폴더', '이름', 'PC에 있는 곳']); w.writerows(['예' if r['go'] else '아니요', r['why'], '/'.join(r['at']), r['n'], r['pc']] for r in R)
    for t, b in (('지울 것', True), ('남길 것', False)):
        c = Counter(r['why'] for r in R if r['go'] is b); gb = lambda f: f"{sum(r['z'] for r in R if f(r)) / 2 ** 30:.2f}GB"; print(f'{t} {sum(c.values()):,}개 {gb(lambda r: r["go"] is b)}'); [print(f'   {k}: {v:,}개 {gb(lambda r: r["go"] is b and r["why"] == k)}') for k, v in c.most_common()]
    for r in [r for r in R if not r['go'] and r['why'] not in ('라이브 포토', '웨딩')][:25]: print('   남김:', r['why'], '/'.join(r['at']) or '(맨 위)', r['n'])
    if part: print('다 읽지 못한 폴더:', ', '.join(part))


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home())
