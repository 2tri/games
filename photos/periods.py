"""시기별 폴더로 모으기. 이름을 정한 시기의 사진과 영상을 「8_여행과행사/<이름>」으로 옮긴다. 옮기기만 하고, 「되돌리기」로 되돌릴 수 있다
python -I periods.py <사진정리 폴더> <사진고르기 폴더> [번호=첫날~끝날 ...] [--run]       --run 이 없으면 무엇을 옮길지 보여 주기만 한다
- 읽는 것: 시기후보.csv(번호, 첫날, 끝날), 시기이름.csv(번호, 이름. 「평소」는 옮기지 않는다), 웨딩보정본.csv(있으면 「0_…/스튜디오보정본」으로 모은다)
- 라이브 포토의 사진과 짧은 영상은 늘 함께 옮긴다. 이름이 겹치면 뒤에 번호를 붙인다
- 「비슷한사진_…_N장」 폴더는 남은 장수에 맞춰 이름을 고치고, 한 장만 남았으면 폴더를 푼다"""
import csv, glob, importlib.util, json, os, re, sys, time
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent; SRC, LOG, TO, FIX, TAG = ('1_카메라', '2_폰사진', '3_영상'), '기록', '8_여행과행사', '스튜디오보정본', re.compile(r'^(비슷한사진_.+)_\d+장( \(\d+\))?$')
def mod(n): s = importlib.util.spec_from_file_location(n, HERE / (n + '.py')); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
def table(p):
    with open(p, encoding='utf-8-sig', newline='') as f: return list(csv.DictReader(f))
count = lambda root: (lambda v: (len(v), sum(p.stat().st_size for p in v)))([p for d in root.iterdir() if d.is_dir() and d.name != LOG for p in d.rglob('*') if p.is_file()])


def plan(root, pick, cut):
    rec, shot = root / LOG, {}
    for f in sorted(glob.glob(str(rec / '이동기록_*.json'))):
        for m in json.loads(Path(f).read_text(encoding='utf-8'))['moves']: shot[m['to']] = m.get('shot') or shot.get(m['from'], '')
    name = {r['번호']: r['이름'].strip() for r in table(pick / '시기이름.csv')}; P = [(r['번호'], name[r['번호']], *cut.get(r['번호'], (r['첫날'], r['끝날'])), int(r['장수'])) for r in table(pick / '시기후보.csv')]
    for _, n, *_ in P: assert n and not re.search(r'[\\/:*?"<>|]|[ .]$', n), f'폴더 이름으로 쓸 수 없음: {n}'
    fixed = {Path(r['파일']) for r in table(pick / '웨딩보정본.csv')} if (pick / '웨딩보정본.csv').exists() else set(); wed = next((d for d in sorted(root.iterdir()) if d.is_dir() and d.name.startswith('0_')), None); lost = [p for p in fixed if not p.is_file()]
    unit = defaultdict(list)                                  # 같은 자리, 같은 이름(확장자만 다름)은 한 덩어리: 라이브 포토가 갈라지지 않게
    for d in root.iterdir():
        if d.is_dir() and d.name not in (LOG, '지울것') and not d.name.startswith(('0_', '6_', '7_')):
            for p in d.rglob('*'):
                if p.is_file(): unit[(p.parent, p.stem.lower())].append(p)
    got, home = defaultdict(list), {}
    for (d, s), v in unit.items():
        base = d.parent if TAG.match(d.name) else d; top = d.relative_to(root).parts[0]; t = max(shot.get(str(p), '') for p in v)[:10]; to = base
        if any(p in fixed for p in v) and wed: to = wed / FIX
        elif top in SRC and t:
            for i, n, a, b, _ in P:
                if n != '평소' and a <= t <= b: to = root / TO / n; got[i].append((t, v)); break
        home[(d, s)] = to
    grp = defaultdict(list)
    for (d, s), v in unit.items():
        if TAG.match(d.name): grp[(home[(d, s)], d)].append((d, s))
    final = dict(home); names = defaultdict(set)
    for (to, d), k in sorted(grp.items(), key=str):
        if to == d.parent and len(k) > 1 and d.name.endswith(f'_{len(k)}장') : names[to].add(d.name.lower())
    for (to, d), k in sorted(grp.items(), key=str):
        if to.name == FIX or len(k) < 2: continue            # 한 장만 남은 묶음은 푼다
        n = f'{TAG.match(d.name)[1]}_{len(k)}장'; x, j = n, 1
        if to == d.parent and d.name.startswith(n): x = d.name
        else:
            while x.lower() in names[to] or (to / x).exists(): j += 1; x = f'{n} ({j})'
        names[to].add(x.lower())
        for u in k: final[u] = to / x
    used, moves = defaultdict(set), []
    for (d, s), v in unit.items():
        if final[(d, s)] == d: used[d].add(s)
    for (d, s), v in sorted(unit.items(), key=str):
        to = final[(d, s)]
        if to == d: continue
        j, stem = 1, v[0].stem; new = stem
        while new.lower() in used[to] or any((to / (new + p.suffix)).exists() for p in v): j += 1; new = f'{stem} ({j})'
        used[to].add(new.lower()); moves += [dict(zip(('from', 'to', 'size'), (str(p), str(to / (new + p.suffix)), p.stat().st_size))) for p in sorted(v)]
    return P, got, moves, lost, fixed, grp


def main(a):
    run = '--run' in a; a = [x for x in a if x != '--run']; root, pick = Path(a[0]), Path(a[1]); cut = {x.split('=')[0]: tuple(x.split('=')[1].split('~')) for x in a[2:]}; P, got, moves, lost, fixed, grp = plan(root, pick, cut); z = 0
    for i, n, x, y, was in P:
        v = got.get(i, [])
        if n == '평소': continue
        s = sum(p.stat().st_size for _, u in v for p in u); z += s; print(f"{i}. {n} | {x}~{y[5:]} | {len(v)}장{'' if len(v) == was else f'(전에 센 것 {was})'} {s / 1e6:.0f}MB" + (' | ' + ' '.join(f'{d[5:]}:{c}' for d, c in sorted(Counter(t for t, _ in v).items())) if x != y else ''))
        if not v: print('   ※ 사진이 없음')
    one = sum(len(k) < 2 for k in grp.values()); print(f"\n시기 폴더 {len(got)}개, 사진과 영상 {sum(map(len, got.values())):,}장 {z / 1e9:.2f}GB | 평소로 둔 시기 {sum(p[1] == '평소' for p in P)}개 | 보정본 {len(fixed) - len(lost)}장 | 비슷한사진 묶음 {len(grp):,}개 가운데 한 장이라 푸는 것 {one}개 | 옮길 파일 {len(moves):,}개")
    if lost: print('보정본 목록에 있는데 없는 파일', len(lost), lost[:3])
    if not run: return print('보여 주기만 했음. 아무것도 옮기지 않음')
    if not moves: return print('옮길 것 없음')
    b = count(root); rec = root / LOG; (rec / f'이동기록_{time.strftime("%Y%m%d_%H%M%S")}.json').write_text(json.dumps(dict(src=str(root), to=str(root), moves=moves), ensure_ascii=False), encoding='utf-8'); ok = []
    for m in moves:                                           # 옮기기 전에 기록을 먼저 적었다. 덮어쓰지 않는다
        try:
            if os.path.exists(m['to']): raise FileExistsError(m['to'])
            Path(m['to']).parent.mkdir(parents=True, exist_ok=True); os.rename(m['from'], m['to']); ok.append(m)
        except OSError as x: print('  못 옮김:', m['from'], type(x).__name__)
    for c in (*SRC, '4_화면캡처', '5_받은사진'):
        for d in sorted((x for x in (root / c).rglob('*') if x.is_dir()), key=lambda x: -len(x.parts)):
            if not any(d.iterdir()): d.rmdir()                # 빈 폴더만
    f = rec / '비슷한사진' / '비슷한사진.csv'; mod('after').carry(rec / '비슷한사진' / '축소판', ok)
    if f.exists():
        at = {m['from']: m['to'] for m in ok}; R = table(f)
        with open(f, 'w', encoding='utf-8-sig', newline='') as h: w = csv.DictWriter(h, list(R[0])); w.writeheader(); w.writerows({**r, '파일': at.get(r['파일'], r['파일'])} for r in R)
    e = count(root); good = sum(os.path.isfile(m['to']) and os.path.getsize(m['to']) == m['size'] and not os.path.exists(m['from']) for m in ok); print(f'\n옮김 {len(ok):,}/{len(moves):,}개, 옮긴 자리에서 크기까지 확인한 것 {good:,}개 | 전체 앞 {b[0]:,}개 {b[1]:,}바이트, 뒤 {e[0]:,}개 {e[1]:,}바이트, {"같음" if b == e else "다름!"}')


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(sys.argv[1:])
