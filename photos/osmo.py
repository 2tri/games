"""오즈모(카메라)에서 사진과 영상을 PC로 받기. 카메라에서는 읽기만 한다. 지우거나 옮기지 않는다
python -I osmo.py <카메라 드라이브> <받을 폴더>        멈춰도 다시 돌리면 이어서 받는다
   python -I osmo.py <카메라> <받을 폴더> 0045.MP4,0192.LRF      번호와 확장자로 고른 것만 받는다. 카드에 하나씩 있어야 받는다
- 사진과 작은 파일(미리보기용 LRF 포함)을 먼저 받고, 영상은 PC에 자리가 넉넉할 때만 받는다(받은 뒤 15GB가 남아야 한다)
- 받으면서 센 값(SHA-256)과 PC에 쓴 파일을 다시 읽은 값이 같아야 받은 것으로 친다. 기록: 받은기록.csv, 받기.log"""
import csv, hashlib, os, shutil, sys, time
from collections import Counter, defaultdict
from pathlib import Path
VID, KEEP = {'.mp4', '.mov'}, float(os.environ.get('OSMO_KEEP', 15e9)); gb = lambda b: f'{b / 1e9:.2f}GB'


def main(src, dst, only=''):
    src, dst = Path(src) / 'DCIM', Path(dst); dst.mkdir(parents=True, exist_ok=True); lg = open(dst / '받기.log', 'a', encoding='utf-8'); rec = dst / '받은기록.csv'; t0 = time.time()
    def say(*a):
        s = time.strftime('%H:%M:%S ') + ' '.join(map(str, a)); lg.write(s + '\n'); lg.flush()
        if sys.stdout: print(s, flush=True)
    if os.name == 'nt':
        import ctypes; ctypes.windll.kernel32.SetThreadExecutionState(0x80000001)      # 받는 동안 PC가 절전으로 들어가지 않게
    say(f'시작 {os.getpid()}')
    try:
        L = [(p, (s := p.stat()).st_size, s.st_mtime) for p in sorted(src.rglob('*')) if p.is_file()]; k = defaultdict(lambda: [0, 0])
        for p, z, _ in L: k[p.suffix.lower()][0] += 1; k[p.suffix.lower()][1] += z
        say(f'카메라에 있는 것 {len(L):,}개 {gb(sum(z for _, z, _ in L))} |', ' '.join(f'{e}:{n}개 {gb(z)}' for e, (n, z) in sorted(k.items())))
        if only:
            W = [x.lower() for x in only.split(',')]; got = {w: [x for x in L if x[0].name.lower().endswith('_' + w.replace('.', '_d.'))] for w in W}; odd = [f'{w}({len(g)}개)' for w, g in got.items() if len(g) != 1]
            if odd: return say('멈춤: 카드에 하나씩 있지 않음', ' '.join(odd))
            L = [g[0] for g in got.values()]; say(f'고른 것 {len(L)}개 {gb(sum(z for _, z, _ in L))}')
        had = {r['파일']: int(r['크기']) for r in csv.DictReader(open(rec, encoding='utf-8-sig', newline=''))} if rec.exists() else {}
        todo = [x for x in L if not (had.get(x[0].relative_to(src).as_posix()) == x[1] and (dst / x[0].relative_to(src)).is_file() and (dst / x[0].relative_to(src)).stat().st_size == x[1])]
        small, big = [x for x in todo if x[0].suffix.lower() not in VID], [x for x in todo if x[0].suffix.lower() in VID]; free = shutil.disk_usage(dst).free; need = sum(z for _, z, _ in todo); say(f'이미 받은 것 {len(L) - len(todo):,}개, 받을 것 {len(todo):,}개 {gb(need)}, PC 빈 자리 {gb(free)}')
        if free - need < KEEP: say(f'PC에 자리가 모자라 영상 {len(big):,}개 {gb(sum(z for _, z, _ in big))}는 받지 않음. 사진과 미리보기만 받음'); todo = small
        else: todo = small + big
        if free - sum(z for _, z, _ in todo) < KEEP: return say('자리가 모자라 받지 않음')
        new = not rec.exists(); f = open(rec, 'a', encoding='utf-8-sig' if new else 'utf-8', newline=''); w = csv.writer(f); new and w.writerow(['파일', '크기', 'SHA-256', '카메라에 적힌 시각']); ok = done = 0; bad = []; told = time.time()
        for p, z, m in todo:
            r = p.relative_to(src); q = dst / r; tmp = q.with_name(q.name + '.받는중'); q.parent.mkdir(parents=True, exist_ok=True)
            if q.exists(): q = next(x for i in range(2, 999) if not (x := q.with_name(f'{q.stem} ({i}){q.suffix}')).exists()) if q.stat().st_size != z else q      # 크기가 다른 같은 이름은 덮어쓰지 않는다
            try:
                a, b = hashlib.sha256(), hashlib.sha256()
                with open(p, 'rb') as i, open(tmp, 'wb') as o:
                    while c := i.read(1 << 22): a.update(c); o.write(c)
                    o.flush(); os.fsync(o.fileno())
                with open(tmp, 'rb') as i:
                    while c := i.read(1 << 22): b.update(c)
                if a.digest() != b.digest() or tmp.stat().st_size != z: raise OSError('내용이 다름')
                os.utime(tmp, (m, m)); os.replace(tmp, q); w.writerow([r.as_posix(), z, a.hexdigest(), time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(m))]); f.flush(); ok += 1; done += z
            except OSError as e:
                tmp.unlink(missing_ok=True); bad.append(r.as_posix()); say('  못 받음:', r.as_posix(), e)
                if not src.exists(): say('멈춤: 카메라 연결이 끊겼음. 다시 꽂고 다시 돌리면 이어서 받음'); return
            if time.time() - told > 20: told = time.time(); say(f'  {ok:,}/{len(todo):,}개 {gb(done)} (1초에 {done / (time.time() - t0) / 1e6:.0f}MB)')
        say(f'끝: 받은 것 {ok:,}개 {gb(done)}, 못 받은 것 {len(bad)}개, {time.time() - t0:.0f}초')
    except Exception as e: say('멈춤:', type(e).__name__, e)


if __name__ == '__main__': main(*sys.argv[1:4])
