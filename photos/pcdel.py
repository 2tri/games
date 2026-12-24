"""PC에서 지우기. final.py가 만든 「사진분류\\PC지울목록.json」의 「지울것」만 지운다. 되살릴 수 없으므로 사용자가 개수와 용량을 보고 좋다고 한 뒤에만 --go
   python -I pcdel.py [집 폴더]          무엇을 지울지 보여 주기만 한다
   python -I pcdel.py [집 폴더] --go <개수>   보여 준 개수와 같을 때만 지운다        --keep <파일>  한 줄에 하나씩 적힌 파일은 남긴다
   지우는 곳은 아래 다섯 자리뿐이고, 크기가 목록과 다른 파일과 기록은 건드리지 않는다. 지운 것은 「사진정리\\기록\\PC지운기록_날짜.csv」에 적는다"""
import csv, json, os, re, shutil, sys, time, unicodedata
from collections import defaultdict
from pathlib import Path
nfc = lambda s: unicodedata.normalize('NFC', str(s)); low = lambda p: nfc(p).lower(); gb = lambda b: f'{b / 1e9:.2f}GB'; HOURS = 24


def main(H, go=None, keep=()):
    D, TO = H / '사진분류', H / '사진정리'; J = json.loads((D / 'PC지울목록.json').read_text(encoding='utf-8')); age = (time.time() - time.mktime(time.strptime(J['만든때'], '%Y-%m-%d %H:%M:%S'))) / 3600; roots = [TO, H / '아이클라우드_원본', H / '아이폰사진_원본', H / 'MYBOX_원본']; keep = {low(k) for k in keep}; L, odd, held = [], [], 0
    def fine(p):
        if '..' in p.parts or re.match(r'^(옮긴기록|지운기록|이동기록|더하기)', nfc(p.name)): return False
        if p.parent == H / 'Downloads': return bool(re.match(r'^icloud 사진.*\.zip$', low(p.name)))
        return any(p.is_relative_to(r) for r in roots) and not p.is_relative_to(TO / '기록')
    for x in J['지울것']:
        p = Path(x['p'])
        if low(p) in keep: held += 1
        elif not p.is_file(): odd.append((x['p'], '이미 없음'))
        elif not fine(p): odd.append((x['p'], '지울 수 있는 자리가 아님'))
        elif p.stat().st_size != x['z']: odd.append((x['p'], '크기가 달라짐'))
        else: L.append(x)
    G = defaultdict(lambda: [0, 0])
    for x in L: g = G[x['w']]; g[0] += 1; g[1] += x['z']
    for k, (n, z) in sorted(G.items()): print(f'   {k} | {n:,}개 {gb(z)}')
    print(f'지울 것 {len(L):,}개 {gb(sum(x["z"] for x in L))}, 남기라고 한 것 {held}, 건드리지 않는 것 {len(odd)}', odd[:5]); print(f'목록을 만든 때 {J["만든때"]}, 빈 자리 {gb(shutil.disk_usage(H).free)}')
    if go is None: return L
    if go != len(L): print(f'멈춤: 말한 개수({go:,})와 지금 지울 개수({len(L):,})가 다릅니다. 아무것도 지우지 않았습니다.'); return None
    if age > HOURS: print(f'멈춤: 목록이 {age:.0f}시간 지났습니다. final.py를 다시 돌려 주세요. 아무것도 지우지 않았습니다.'); return None
    f = TO / '기록' / time.strftime('PC지운기록_%Y%m%d_%H%M%S.csv'); n = z = 0; bad = []
    with open(f, 'w', encoding='utf-8-sig', newline='') as h:
        w = csv.writer(h); w.writerow(['지운 파일', '크기', '까닭'])
        for x in L:
            try: os.remove(x['p']); w.writerow([x['p'], x['z'], x['w']]); n += 1; z += x['z']
            except OSError as e: bad.append((x['p'], str(e)))
    dirs = 0
    for r in roots:                                            # 비게 된 폴더만 치운다
        for d, _, _ in os.walk(r, topdown=False):
            if Path(d) != r and not Path(d).is_relative_to(TO / '기록'):
                try: os.rmdir(d); dirs += 1
                except OSError: pass
    print(f'지움 {n:,}개 {gb(z)}, 못 지운 것 {len(bad)}', bad[:5], f'| 빈 폴더 {dirs:,}개 치움 | 빈 자리 {gb(shutil.disk_usage(H).free)} | 기록 {f}'); return n


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); a = sys.argv[1:]; opt = lambda k: a[a.index(k) + 1] if k in a else None; k = opt('--keep'); vals = {opt('--go'), k}; home = [x for x in a if not x.startswith('--') and x not in vals]
    main(Path(home[0]) if home else Path.home(), int(opt('--go')) if '--go' in a else None, [l.strip() for l in Path(k).read_text(encoding='utf-8-sig').splitlines() if l.strip()] if k else ())
