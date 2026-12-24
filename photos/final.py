"""폰과 PC를 비우기 전 마지막 확인. 읽기만 한다(지우기, 옮기기 없음).   python -I final.py [집 폴더]
   1. 폰에서 받은 것(케이블, iCloud) 하나하나가 지금 MYBOX에 있는지 정리 기록을 따라가 본다. MYBOX 쪽은 addup.js가 끝까지 읽은 「사진분류\\MYBOX남은목록.json」
   2. PC에서 지워도 되는 것(MYBOX에 있음, 고른 것, 겹치는 것)과 아직 안 되는 것을 나눠 「사진분류\\PC지울목록.json」에 적는다
   표는 「사진정리\\기록\\마지막확인_날짜」에 남긴다"""
import csv, importlib.util, json, os, re, sys, time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent; s = importlib.util.spec_from_file_location('check', HERE / 'check.py'); K = importlib.util.module_from_spec(s); s.loader.exec_module(K); low, nfc, load, table, ext = K.low, K.nfc, K.load, K.table, K.ext
SAME, LIVE, BEST, PICK, EMPTY, PART, NO = 'MYBOX에 같은 파일로 있음', 'MYBOX에 라이브 포토로 있음', '같은 사진의 더 좋은 판이 MYBOX에 있음', '지우기로 고르신 것', '빈 파일', '사진은 MYBOX에 있고 라이브의 짧은 영상만 없음', '확인 안 됨'
GOOD = (SAME, LIVE, BEST, PICK); gb = lambda b: f'{b / 1e9:.2f}GB'; stem = lambda p: nfc(Path(p).stem).lower(); show = lambda l: f'{len(l):,}개 {gb(sum(z for _, z in l))}'


class Now:
    def __init__(self, H):
        self.H, self.T = H, K.Trail(H); T = self.T; TO, D = T.TO, T.D; REC = TO / '기록'; self.box = {nfc('/'.join(x['p'])).lower(): x['z'] for x in load(D / 'MYBOX남은목록.json')}
        self.zips = {k.split('/')[-1][:-len('.livephoto.zip')]: z for k, z in self.box.items() if k.endswith('.livephoto.zip')}; self.wed = {(k.split('/')[-1], z) for k, z in self.box.items() if k.startswith('웨딩/')}
        self.name = {(k.split('/')[-1], z) for k, z in self.box.items()}; self.alias = defaultdict(list); self.h2 = {}      # 라이브 포토는 MYBOX에서 이름이 다르다. 정리할 때 내용이 같아 합친 기록으로 짝을 찾는다
        for t, k, m in T.log:
            for a, b in m.items() if k == '같은 파일' else ():
                if stem(a) in self.zips and T.sha.get(a): self.alias[low(T.go(b, t)[0])].append((stem(a), T.sha[a].lower()))
        self.kept = {}                                         # 작은 판이 지금 있는 자리 → 남긴 쪽이 지금 있는 자리
        for k, (b, t) in T.best.items():
            if b: self.kept[low(T.go(k)[0])] = T.go(b, t)[0]
        for f in REC.glob('더하기기록_*.json'):
            t = re.sub(r'\D', '', f.stem); early = ''.join(sorted([x[0] for x in T.log if x[0] < t])[-1:])
            for o in load(f)['out']: self.kept[low(T.go(TO / o['old'], early)[0])] = T.go(o['neu'])[0]
        self.unit, self.like, self.drop = {}, {}, set(); H2 = H / 'home' / '새사진고르기'
        for f in REC.glob('더하기계획*.json'):
            t = time.strftime('%Y%m%d%H%M%S', time.localtime(f.stat().st_mtime))
            for u in load(f):
                for i, x in enumerate(u['files']): self.unit[low(x['p'])] = (u, i, t)
        for f in H2.rglob('닮은것.csv'):
            for r in table(f): self.like[low(r['새 사진'])] = r['정리된 사진']
        L = sorted((p for p in (H / 'Downloads').glob('*.csv') if nfc(p.name).startswith('지울것_')), key=lambda p: -p.stat().st_mtime); self.src = [H / '아이폰사진_원본', H / '아이클라우드_원본']
        for d in self.src:
            for f in L:
                with open(f, encoding='utf-8-sig', newline='') as h: l = {low(r[0]) for r in list(csv.reader(h))[1:] if r and low(r[0]).startswith(low(d) + os.sep)}
                if l: self.drop |= l; break
        self.size = defaultdict(list); self.pc = {}
        for r, _, fs in os.walk(TO):
            for n in fs:
                p = Path(r) / n
                if T.part(p) != '기록': z = p.stat().st_size; self.pc[p] = z; self.size[z].append(p)
        self.h = {}

    def sha(self, p):
        if p not in self.h: self.h[p] = K.digest(p, 'sha1')
        return self.h[p]

    def warm(self):
        """라이브 포토 짝의 지문을 한꺼번에 읽어 둔다. 사진과 짧은 영상이 같은 묶음으로 이어지는지도 센다"""
        l = [p for p in self.pc if low(p) in self.alias]
        with ThreadPoolExecutor(5) as X: self.h2.update(zip(map(low, l), X.map(lambda p: K.digest(p, 'sha256'), l)))
        G = defaultdict(list); [G[(low(p.parent), stem(p))].append((p, {s for s, h in self.alias[low(p)] if h == self.h2[low(p)]})) for p in l]; ok = odd = 0; used = Counter()
        for v in G.values():
            c = set.intersection(*(s for _, s in v)); n = min(c) if c else ''; tot = sum(self.pc[p] for p, _ in v); good = len(v) == 2 and n and 0.9 < self.zips[n] / tot < 1.01; ok += bool(good); odd += not good; used[n] += 1
        return len(l), ok, odd, sum(v > 1 for k, v in used.items() if k)

    def state(self, p, deep=0):
        """「사진정리」 안에 있는 파일이 MYBOX에 있는지"""
        T = self.T; p = Path(p); k = low(p); t = nfc(T.part(p)); u = T.up.get(k)
        if not p.is_file(): return NO, f'파일이 없음 {p}'
        z = p.stat().st_size
        if not z: return EMPTY, ''
        if u and self.box.get(nfc('사진정리/' + u['r'].replace('\\', '/')).lower()) == z: return SAME, ''
        if (k in T.live or u) and self.zips.get(stem(p), -1) >= z: return LIVE, ''
        if any(self.zips[n] >= z and h == self.h2.get(k) for n, h in self.alias.get(k, [])): return LIVE, ''
        if t.startswith('0_') and (nfc(p.name).lower(), z) in self.wed: return SAME, ''
        if t == '지울것' and '똑같은파일' not in nfc(str(p)): return PICK, ''
        if t.startswith('7_') and (q := self.kept.get(k)) and deep < 4: r, w = self.state(q, deep + 1); return (BEST if r in (SAME, LIVE, BEST) else r), w
        if q := self.twin(p, z, deep): return q
        return NO, 'PC에만 있음: ' + t

    def twin(self, p, z, deep=0):
        """내용이 똑같은 다른 파일이 「사진정리」에 있으면 그 파일의 상태"""
        if deep > 2: return None
        got = [self.state(q, deep + 3) for q in self.size.get(z, []) if low(q) != low(p) and self.sha(q) == self.sha(p)]; got = [g for g in got if g[0] in GOOD]; return min(got, key=lambda g: GOOD.index(g[0])) if got else None

    def judge(self, a):
        """받은 자리로 적힌 파일이 지금 어떤 상태인지"""
        p, _ = self.T.go(a)
        if not p.is_file(): return NO, 'PC에 없음', p
        if p.is_relative_to(self.T.TO): return *self.state(p), p
        z = p.stat().st_size; u, i, t = self.unit.get(low(p), (None, 0, ''))
        if not z: return EMPTY, '', p
        if u and low(u['files'][0]['p']) in self.drop: return PICK, '', p
        if q := self.twin(p, z): return *q, p
        if not u: return NO, '기록에 없음', p
        m = u['mate'] and u['mate']['p'] or self.like.get(low(u['files'][0]['p']))
        if not m: return NO, u['st'], p
        q = self.T.go(m, t)[0]; r, w = self.state(q) if q.is_relative_to(self.T.TO) else (NO, '짝이 정리 폴더에 없음')
        if r in (SAME, LIVE, BEST): r = BEST if not i else PART
        return r, w, p


def main(H):
    t0 = time.time(); N = Now(H); T = N.T; out = T.TO / '기록' / time.strftime('마지막확인_%Y%m%d_%H%M%S'); out.mkdir(parents=True, exist_ok=True); O = []
    def say(*a): x = ' '.join(map(str, a)); print(x, flush=True); O.append(x)
    n, ok, odd, dup = N.warm(); say(f'[라이브 포토] 이름이 다른 짝: 파일 {n:,}개, 사진과 짧은 영상이 MYBOX의 같은 묶음 하나로 이어지고 크기도 맞는 것 {ok:,}쌍, 아닌 것 {odd}, 묶음 하나에 둘이 이어진 것 {dup}')
    # 1. 폰
    R = []; f1 = H / 'Downloads' / '아이폰_받은파일목록_20261223.csv'; f2 = sorted((T.TO / '기록').glob('아이클라우드_받은목록_*.csv'))[-1:]; none = []
    for r in table(f1):
        if r['SHA-1']: R.append(('케이블', H / '아이폰사진_원본' / r['폴더'] / r['파일 이름'], int(r['크기(바이트)']), r['찍은 시각']))
        else: none.append(r)
    for f in f2: R += [('iCloud', H / '아이클라우드_원본' / f"묶음_{int(r['묶음']):02d}" / r['이름'], int(r['크기']), r['찍은 시각']) for r in table(f)]
    rows = []
    for w, a, z, d in R:
        s, why, p = N.judge(a)
        if s != NO and p.is_file() and p.stat().st_size != z: s, why = NO, '크기가 받은 때와 다름'
        rows.append((w, a, z, d, s, why, p))
    say(f'[폰] 받은 파일 {len(rows):,}개 {gb(sum(r[2] for r in rows))}(케이블 {sum(r[0] == "케이블" for r in rows):,}, iCloud {sum(r[0] == "iCloud" for r in rows):,})')
    for s in (SAME, LIVE, BEST, PICK, PART, EMPTY, NO):
        l = [r for r in rows if r[4] == s]
        if l or s == NO: say(f'   {s}: {len(l):,}개 {gb(sum(r[2] for r in l))}')
    for r in [r for r in rows if r[4] in (PART, EMPTY, NO)][:40]: say('     ', r[4][:6], '|', r[1].parent.name, r[1].name, r[3], f'{r[2] / 1e6:.1f}MB |', r[5], '|', r[6] if r[6] != r[1] else '')
    late = {w: max((r[3] for r in rows if r[0] == w and r[3]), default='') for w in ('케이블', 'iCloud')}; say('   가장 늦게 찍은 것:', late)
    ic = defaultdict(list); [ic[stem(r[1])].append(r) for r in rows if r[0] == 'iCloud']
    for r in none: say('   케이블로 못 받은 것:', r['폴더'], r['파일 이름'], r['찍은 시각'], '| iCloud에서 같은 이름:', [(x[1].name, x[3], x[4]) for x in ic.get(stem(r['파일 이름']), [])][:3] or '없음')
    with open(out / '폰파일.csv', 'w', encoding='utf-8-sig', newline='') as h: w = csv.writer(h); w.writerow(['받은 곳', '받은 자리', '크기', '찍은 시각', '지금', '까닭', 'PC 자리']); w.writerows(rows)
    say(f'   ({time.time() - t0:.0f}초)')
    # 2. PC
    go, keep = defaultdict(list), defaultdict(list); box = H / 'MYBOX_원본' / '사진'; REC = re.compile(r'^(옮긴기록|지운기록)_')
    def put(name, p, z, s, why=''): (go if s in GOOD else keep)[(name, s)].append((str(p), z, why))
    for p, z in N.pc.items():
        if REC.match(nfc(p.name)): continue
        s, why = N.state(p); put('사진정리/' + nfc(T.part(p)), p, z, s, why)
    for d in N.src:
        for r, _, fs in os.walk(d):
            for n in fs:
                p = Path(r) / n
                if ext(p) in K.PIC | K.VID: put(d.name, p, p.stat().st_size, *N.judge(p)[:2])
                else: keep[(d.name, '사진이 아닌 것')].append((str(p), p.stat().st_size, ''))
    for r, _, fs in os.walk(H / 'MYBOX_원본'):
        for n in fs:
            p = Path(r) / n; z = p.stat().st_size; k = nfc(p.relative_to(box).as_posix()).lower() if p.is_relative_to(box) else ''; b = N.box.get(k, -1); b = z if b < 0 and (nfc(p.name).lower(), z) in N.name else b; s = EMPTY if not z else SAME if b == z else NO; put('MYBOX_원본', p, z, s, '' if s != NO else 'MYBOX에 없음' if b < 0 else 'MYBOX와 크기가 다름')
    I = [r for r in rows if r[0] == 'iCloud']; bad = [r for r in I if r[4] in (NO, EMPTY)]
    for p in (H / 'Downloads').glob('*.zip'):
        if re.match(r'^icloud 사진', nfc(p.name).lower()): (keep if bad or not I else go)[('다운로드', 'iCloud에서 받은 압축(이미 풀었음)')].append((str(p), p.stat().st_size, ''))
    sm = lambda G: [say(f'   {n} | {s} | {show([(p, z) for p, z, _ in l])}') for (n, s), l in sorted(G.items())]; tot = lambda G: sum(z for l in G.values() for _, z, _ in l); cnt = lambda G: sum(len(l) for l in G.values())
    say(f'\n[PC] 지워도 되는 것 {cnt(go):,}개 {gb(tot(go))}'); sm(go); say(f'[PC] 남길 것(아직 확인 안 된 것) {cnt(keep):,}개 {gb(tot(keep))}'); sm(keep)
    for (n, s), l in keep.items(): c = Counter((w, ext(p)) for p, _, w in l); say('     ', n, s, dict(c.most_common(8)), [Path(p).name for p, _, _ in l[:6]])
    (T.D / 'PC지울목록.json').write_text(json.dumps({'만든때': time.strftime('%Y-%m-%d %H:%M:%S'), '지울것': [{'p': p, 'z': z, 'w': f'{n} | {s}'} for (n, s), l in go.items() for p, z, _ in l], '남길것': [{'p': p, 'z': z, 'w': f'{n} | {s} | {w}'} for (n, s), l in keep.items() for p, z, w in l]}, ensure_ascii=False), encoding='utf-8'); say(f'표: {out} ({time.time() - t0:.0f}초)'); (out / '결과.txt').write_text('\n'.join(O), encoding='utf-8')
    return rows, go, keep


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home())
