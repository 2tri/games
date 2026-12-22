"""폰 목록과 받은 MYBOX 파일을 견줘 폰에서 꼭 받아야 할 것만 고른다. 읽기만 한다.
python -I phone_need.py <아이폰_사진목록.csv> <MYBOX 사진 폴더> <이미 받은 폰 폴더> <결과.csv>
- 똑같음: 확장자와 크기(바이트)가 같고 찍은 시각이 2초 안(또는 9시간 어긋남)이거나 MYBOX 쪽 시각을 모를 때
- MYBOX 것이 다름: 같은 때(1초 안) 찍은 같은 종류가 있지만 크기가 다름 → 폰 것이 더 크면 받는다"""
import csv, os, re, sys
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

NAME = re.compile(r'(?:^|\D)(20[0-3]\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])[-_. T]+([01]\d|2[0-3])[-_.]?([0-5]\d)[-_.]?([0-5]\d)')
VID = {'.mov', '.mp4', '.m4v', '.3gp', '.avi'}; PIC = {'.jpg', '.jpeg', '.png', '.heic', '.heif', '.gif', '.webp', '.bmp', '.dng', '.tif', '.tiff'}


def ts(s, f='%Y-%m-%d %H:%M:%S'):
    try: return int((datetime.strptime(s, f) - datetime(1970, 1, 1)).total_seconds())
    except ValueError: return None


def main(phone, box, got, out):
    B = []; bysize, bytime = defaultdict(list), defaultdict(list)
    for d, _, fs in os.walk(box):
        for n in fs:
            e = os.path.splitext(n)[1].lower()
            if e not in VID | PIC: continue
            m = NAME.search(n); b = dict(e=e, k=e in VID, z=os.path.getsize(os.path.join(d, n)), t=ts('-'.join(m.groups()), '%Y-%m-%d-%H-%M-%S') if m else None, used=False); B.append(b); bysize[e.replace('jpeg', 'jpg'), b['z']].append(b)
            if b['t'] is not None: bytime[b['k'], b['t']].append(b)
    have = Counter()
    for d, ds, fs in os.walk(got):
        ds[:] = [x for x in ds if not x.startswith('_')]
        for n in fs: have[n.lower(), os.path.getsize(os.path.join(d, n))] += 1
    R = list(csv.DictReader(open(phone, encoding='utf-8-sig', newline='')))
    for r in R:
        r['z'], r['t'], r['e'] = int(r['크기(바이트)']), ts(r['찍은 시각']), os.path.splitext(r['파일 이름'])[1].lower(); r['k'] = r['e'] in VID; r['why'] = ''
        c = [b for b in bysize[r['e'].replace('jpeg', 'jpg'), r['z']] if not b['used']]
        hit = next((b for b in c if b['t'] is not None and r['t'] is not None and min(abs(b['t'] - r['t']), abs(abs(b['t'] - r['t']) - 32400)) <= 2), None) or next((b for b in c if b['t'] is None or r['t'] is None), None)
        if hit: hit['used'] = True; r['why'] = '똑같음'
    for r in R:
        if r['why']: continue
        c = [b for x in (0, 1, -1) for b in bytime[r['k'], (r['t'] or -9) + x] if not b['used']]
        if c: b = c[0]; b['used'] = True; r['why'] = 'MYBOX 것이 더 작음' if b['z'] < r['z'] else 'MYBOX 것이 더 큼'
        else: r['why'] = 'MYBOX에 없음'
    n, z, nd, zd = Counter(), Counter(), Counter(), Counter()
    for r in R:
        k = (r['파일 이름'].lower(), r['z']); r['done'] = have[k] > 0; have[k] -= r['done']; n[r['why']] += 1; z[r['why']] += r['z']; nd[r['why']] += r['done']; zd[r['why']] += r['z'] * r['done']
    # 라이브 포토는 사진과 영상 가운데 하나라도 필요하면 둘 다 받는다
    st = lambda r: (r['폴더'], os.path.splitext(r['파일 이름'])[0].lower()); WANT = {'MYBOX에 없음', 'MYBOX 것이 더 작음'}; need = {st(r) for r in R if r['why'] in WANT}; todo = [r for r in R if st(r) in need and not r['done']]
    with open(out, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f); w.writerow(['파일 이름', '찍은 시각', '크기(바이트)', '종류', '폴더', '까닭']); w.writerows([r['파일 이름'], r['찍은 시각'], r['z'], '영상' if r['k'] else '사진', r['폴더'], r['why'] if r['why'] in WANT else '라이브 포토 짝'] for r in todo)
    print(f'폰 파일 {len(R):,}개 {sum(z.values()) / 1e9:.1f}GB, 받은 MYBOX 파일 {len(B):,}개')
    for k in n: print(f'  {k}: {n[k]:,}개 {z[k] / 1e9:.2f}GB (이미 받은 것 {nd[k]:,}개 {zd[k] / 1e9:.2f}GB)')
    left = [r for r in R if not r['done']]; print(f'아직 안 받은 것 전체 {len(left):,}개 {sum(r["z"] for r in left) / 1e9:.1f}GB → 꼭 받을 것 {len(todo):,}개 {sum(r["z"] for r in todo) / 1e9:.1f}GB'); return R, todo


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(*sys.argv[1:5])
