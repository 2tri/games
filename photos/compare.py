"""PC 정리본과 MYBOX를 개수와 크기로 견준다. 읽기만 한다.  python -I compare.py [집 폴더]
   MYBOX 쪽은 finish.js가 끝까지 읽은 「사진분류\\MYBOX남은목록.json」. 한쪽에만 있는 파일은 「사진정리\\기록\\한쪽에만있는파일_날짜.csv」에 적는다"""
import csv, importlib.util, json, os, re, sys, time
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent; s = importlib.util.spec_from_file_location('check', HERE / 'check.py'); K = importlib.util.module_from_spec(s); s.loader.exec_module(K); low, nfc = K.low, K.nfc
size = lambda l: sum(z for _, z in l); show = lambda l: f'{len(l):,}개 {size(l) / 2 ** 30:.2f}GB'


def main(H):
    T = K.Trail(H); L = json.loads((T.D / 'MYBOX남은목록.json').read_text(encoding='utf-8')); box = {}; again = []
    for x in L:
        k = nfc('/'.join(x['p'])).lower(); again.append((k, x['z'])) if k in box else box.__setitem__(k, x['z'])
    pc = {}; [pc.__setitem__(low(Path(r) / n), (Path(r) / n).stat().st_size) for r, _, fs in os.walk(T.TO) for n in fs if T.part(Path(r) / n) not in ('지울것', '기록')]
    left, mine = dict(box), dict(pc); G = []; wrong = []; gone = []
    # 1. 올린 파일: 자리와 크기가 같은지. 올린 뒤 「지울것」으로 고른 것은 MYBOX에 없어야 맞다
    a, b, still = [], [], []
    for u in T.up.values():
        k = nfc('사진정리/' + u['r'].replace('\\', '/')).lower(); p = low(u['p']); z = left.pop(k, None)
        if p in mine and Path(u['p']).is_file():
            y = mine.pop(p); a.append((u['p'], y))
            if z is None: gone.append((u['p'], y))
            elif z != y: wrong.append((k, z, y))
            else: b.append((k, z))
        elif z is not None: still.append((k, z))
    # 라이브 포토인데 사진과 영상으로 또 올라가 휴지통으로 보낸 것은 라이브 포토 쪽에서 센다
    zips = {k.split('/')[-1][:-len('.livephoto.zip')] for k in box if k.endswith('.livephoto.zip')}; fix = [x for x in gone if re.sub(r'\.[^.\\/]+$', '', Path(low(x[0])).name) in zips]; gone = [x for x in gone if x not in fix]; a = [x for x in a if x not in fix]
    for p, y in fix: mine[low(p)] = y; T.live.add(low(p))
    G.append(('올린 사진과 영상', a, b))
    # 2. 라이브 포토: MYBOX는 묶음 하나, PC는 사진+영상 두 개
    stem = defaultdict(list); [stem[re.sub(r'\.[^.\\/]+$', '', Path(p).name)].append(p) for p in mine if p in T.live or re.search(r'\.(heic|heif|jpe?g|mov)$', p)]
    a, b, odd = [], [], []
    for k in [k for k in left if k.endswith('.livephoto.zip')]:
        n = k.split('/')[-1][:-len('.livephoto.zip')]; q = [p for p in stem.get(n, []) if p in mine and p in T.live]
        if len(q) >= 2: z = left.pop(k); y = [(p, mine.pop(p)) for p in q]; a += y; b.append((k, z)); 0 <= z - size(y) < 5000 or odd.append((k, z, size(y)))
    G.append(('라이브 포토(MYBOX는 하나, PC는 사진+짧은 영상)', a, b)); pairs = len(b)
    # 3. 웨딩: 이름과 크기로
    a, b = [], []; W = defaultdict(list); [W[(Path(p).name, z)].append(p) for p, z in mine.items() if T.part(p).startswith('0_')]
    for k in [k for k in left if k.startswith('웨딩/')]:
        l = W.get((k.split('/')[-1], left[k]))
        if l: p = l.pop(); a.append((p, mine.pop(p))); b.append((k, left.pop(k)))
    G.append(('웨딩 원본', a, b))
    print('| 묶음 | PC | MYBOX | 크기 차이 |'); [print(f'| {n} | {show(a)} | {show(b)} | {(size(a) - size(b)) / 1e6:+.2f}MB |') for n, a, b in G]
    A, B = [x for _, a, _ in G for x in a], [x for _, _, b in G for x in b]; print(f'| 합계 | {show(A)} | {show(B)} | {(size(A) - size(B)) / 1e6:+.2f}MB |'); print(f'라이브 포토 {pairs:,}쌍 가운데 크기가 안 맞는 것 {len(odd)}, 자리는 같은데 크기가 다른 것 {len(wrong)}, 라이브 포토와 겹쳐서 새 폴더에서 뺀 것 {len(fix)}'); print(f'올렸는데 MYBOX에 안 보이는 것 {len(gone)}, 「지울것」으로 골랐는데 새 폴더에 아직 있는 것 {len(still)}, MYBOX에서 자리와 이름이 똑같은 것이 둘인 것 {len(again)}')
    why = lambda p: '더 좋은 판이 MYBOX에 있음' if T.part(p).startswith('7_') else '라이브 포토 조각' if p in T.live else '빈 파일' if not pc[p] else '확인할 것'; c = Counter(why(p) for p in mine); z = defaultdict(int)
    for p, y in mine.items(): z[why(p)] += y
    print(f'PC에만 있는 것 {show(list(mine.items()))}:', ', '.join(f'{k} {v:,}개 {z[k] / 2 ** 30:.2f}GB' for k, v in c.most_common()) or '없음'); top = Counter(k.split('/')[0] if '/' in k else '(맨 위)' for k in left); print(f'MYBOX에만 있는 것 {show(list(left.items()))}:', ', '.join(f'{k} {v:,}개' for k, v in top.most_common()) or '없음'); print('   종류:', dict(Counter(Path(k).suffix for k in left).most_common(10)))
    f = T.TO / '기록' / time.strftime('한쪽에만있는파일_%Y%m%d_%H%M%S.csv')
    with open(f, 'w', encoding='utf-8-sig', newline='') as h: w = csv.writer(h); w.writerow(['어디에만 있나', '까닭', '자리', '크기']); w.writerows([['PC', why(p), p, y] for p, y in mine.items()] + [['PC', '올렸는데 MYBOX에 안 보임', p, y] for p, y in gone] + [['MYBOX', '정리본에 없는 파일', k, y] for k, y in left.items()] + [['MYBOX', '지울것으로 골랐는데 남아 있음', k, y] for k, y in still])
    print('MYBOX 전체', show(list(box.items())), '| 목록 파일', f)


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home())
