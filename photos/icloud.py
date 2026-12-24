"""iCloud에서 받은 원본 압축을 챙긴다. iCloud와 폰에는 아무것도 하지 않고, 다운로드 폴더에 들어온 압축만 읽는다(지우지 않음).
   python -I icloud.py [집 폴더] [--photos 1342] [--videos 47] [--phone 5187,345] [--check] [--once] [--no-open]
   로그인과 받기는 사람이 한다. 이 프로그램은 ① 들어온 압축을 「아이클라우드_원본\\묶음_01」로 풀고 ② 개수를 세고
   ③ PC에 내용까지 똑같은 것이 있는지 본다. 겹쳐 받아도 한 번만 세고, 껐다 켜도 이어서 한다."""
import csv, hashlib, json, os, re, shutil, subprocess, sys, threading, time, unicodedata, webbrowser, zipfile, zlib
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PIC, VID = {'.heic', '.heif', '.jpg', '.jpeg', '.png', '.dng', '.gif', '.webp', '.tif', '.tiff', '.bmp'}, {'.mov', '.mp4', '.m4v', '.avi', '.3gp'}
SIDE = {'.aae', '.xmp', '.csv', '.json', '.txt'}; nfc = lambda s: unicodedata.normalize('NFC', str(s)); ext = lambda n: os.path.splitext(n)[1].lower(); stem = lambda n: os.path.splitext(n)[0].upper(); gb = lambda b: f'{b / 1e9:.2f}GB'
DAY = re.compile(rb'((?:19|20)\d\d):([01]\d):([0-3]\d) ([0-2]\d):([0-5]\d):([0-5]\d)\0'); KEEP = 5e9      # C 드라이브에 꼭 남길 자리


def clean(n):
    """압축 속 이름에서 폴더를 떼고 윈도우에서 못 쓰는 글자를 바꾼다"""
    n = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', nfc(n).replace('\\', '/').rsplit('/', 1)[-1]).rstrip(' .'); return '_' + n if re.match(r'(?i)(con|prn|aux|nul|com\d|lpt\d)(\.|$)', n) or not n else n


def looks(z, name, fresh):
    """iCloud에서 온 압축인지. 이름에 iCloud가 있거나, 켜 둔 뒤에 들어왔고 사진과 영상만 들어 있을 때"""
    E = [ext(i.filename) for i in z.infolist() if not i.is_dir()]; media = [e for e in E if e in PIC | VID]
    return bool(media) and ('icloud' in name.lower() or fresh and not name.lower().startswith('mybox') and all(e in PIC | VID | SIDE for e in E))


def unpack(z, tmp):
    """압축 하나를 풀면서 내용 지문과 찍은 시각을 적는다. 압축이 상했으면 여기서 오류가 난다"""
    out, used = [], set()
    for i in z.infolist():
        if i.is_dir(): continue
        n = clean(i.filename); a, b = os.path.splitext(n); k = 1
        while n.lower() in used: k += 1; n = f'{a} ({k}){b}'
        used.add(n.lower()); h = hashlib.sha1(); size = 0; t = ''; tail = b''
        with z.open(i) as r, open(tmp / n, 'xb') as w:
            while c := r.read(1 << 20):
                h.update(c); w.write(c); size += len(c)
                if not t and ext(n) in PIC and (m := DAY.search(tail + c)): g = [x.decode() for x in m.groups()]; t = f'{g[0]}-{g[1]}-{g[2]} {g[3]}:{g[4]}:{g[5]}'
                tail = c[-32:]
        out.append(dict(n=n, o=nfc(i.filename).rsplit('/', 1)[-1], z=size, h=h.hexdigest(), t=t))
    return out


def settle(a, b):
    """백신이 새 파일을 살피는 동안에는 이름을 못 바꿀 수 있어 잠깐씩 기다렸다 다시 한다"""
    for i in range(40):
        try: return os.rename(a, b)
        except PermissionError:
            if i == 39: raise
            time.sleep(.5)


def probe(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration:format_tags', '-of', 'json', str(p)], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=60)
    try: j = json.loads(r.stdout or '{}')
    except ValueError: j = {}
    F = j.get('format', {}); t = {k.lower(): v for k, v in (F.get('tags') or {}).items()}; v = next((s for s in j.get('streams', []) if s.get('codec_type') == 'video'), None)
    return dict(ok=bool(v and F.get('duration')), d=float(F.get('duration') or 0), live='com.apple.quicktime.content.identifier' in t, t=re.sub(r'T', ' ', t.get('com.apple.quicktime.creationdate') or t.get('creation_time') or '')[:19])


def kinds(E, D):
    """사진 / 비디오 / 라이브 포토의 짧은 영상으로 가른다"""
    pics = {stem(e['o']) for e in E if ext(e['n']) in PIC}; V = [e for e in E if ext(e['n']) in VID]
    with ThreadPoolExecutor(6) as X: Q = list(X.map(lambda e: probe(D / e['n']), V))
    for e in E: e['k'] = '사진' if ext(e['n']) in PIC else '비디오' if ext(e['n']) in VID else '딸린 파일'
    for e, q in zip(V, Q):
        e['ok'] = q['ok']; e['t'] = q['t']
        if q['live'] and q['d'] <= 6 or re.sub(r'_HEVC$', '', stem(e['o'])) in pics and q['d'] <= 4: e['k'] = '라이브 영상'
    for e in E:
        if ext(e['n']) in PIC: b = (D / e['n']).open('rb').read(12); e['ok'] = e['z'] > 0 and (b[:2] == b'\xff\xd8' or b[:4] in (b'\x89PNG', b'GIF8', b'RIFF', b'II*\0', b'MM\0*') or b[:2] == b'BM' or b[4:8] == b'ftyp')


class Box:
    def __init__(self, H, start):
        self.H, self.down, self.to, self.start = H, H / 'Downloads', H / '아이클라우드_원본', start; self.J = self.to / '받은기록.json'; self.seen = {}; self.said = set()
        self.B = json.loads(self.J.read_text(encoding='utf-8')) if self.J.exists() else []
    def save(self): t = self.J.with_suffix('.tmp'); t.write_text(json.dumps(self.B, ensure_ascii=False), encoding='utf-8'); os.replace(t, self.J)
    def once(self, k, *a):
        if k not in self.said: self.said.add(k); print(*a, flush=True)
    def look(self):
        """다운로드 폴더를 한 번 훑어 새 압축이 있으면 푼다"""
        done = {(b['zip'], b['size']) for b in self.B}; new = 0
        for p in sorted(self.down.glob('*.zip'), key=lambda p: p.stat().st_mtime):
            s = p.stat(); key = (nfc(p.name), s.st_size)
            if key in done or key in self.said or not s.st_size: continue
            if self.seen.get(key[0]) != s.st_size: self.seen[key[0]] = s.st_size; continue      # 크기가 두 번 같을 때만 연다
            try:
                with zipfile.ZipFile(p) as z:
                    if not looks(z, key[0], max(s.st_ctime, s.st_mtime) >= self.start): self.said.add(key); continue
                    need = sum(i.file_size for i in z.infolist())
                    if shutil.disk_usage(self.to).free - need < KEEP: self.once(('자리', key), f'  ! PC에 자리가 모자라 「{key[0]}」을 풀지 못했습니다. {gb(need)}가 더 필요합니다.'); continue
                    n = 1 + max([b['no'] for b in self.B], default=0); D = self.to / f'묶음_{n:02d}'; tmp = self.to / f'_푸는중_{os.getpid()}_{n:02d}'; tmp.mkdir(); print(f'  받은 압축 「{key[0]}」 {gb(s.st_size)} 푸는 중…', flush=True)
                    try: E = unpack(z, tmp); kinds(E, tmp); settle(tmp, D)
                    except BaseException: shutil.rmtree(tmp, ignore_errors=True); raise      # 방금 풀던 것만 치운다. 받은 압축은 그대로 있다
            except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, RuntimeError) as e: self.once(('깨짐', key), f'  ! 「{key[0]}」이 상했거나 덜 받아졌습니다({str(e)[:80]}). 그 묶음만 다시 받아 주세요.'); continue
            except PermissionError: continue      # 아직 받는 중이면 다음에 다시 본다
            self.B.append(dict(no=n, zip=key[0], size=s.st_size, E=E)); self.save(); new += 1; T = sorted(e['t'] for e in E if e['t']); c = Counter(e['k'] for e in E); print(f'    묶음 {n}: 사진 {c["사진"]:,}장, 비디오 {c["비디오"]:,}개, 라이브 포토 영상 {c["라이브 영상"]:,}개' + (f', {T[0][:10]} ~ {T[-1][:10]}' if T else ''), flush=True)
        return new
    def items(self):
        """겹쳐 받은 것을 한 번만 센다. 한 묶음 안에 똑같은 것이 둘이면 iCloud에 둘 있는 것이라 둘로 센다"""
        best = {}
        for b in self.B:
            g = defaultdict(list)
            for e in b['E']: g[e['h'], e['k']].append({**e, 'no': b['no']})
            for k, v in g.items():
                if len(v) > len(best.get(k, [])): best[k] = v
        return [e for v in best.values() for e in v]


def tell(c, want): return ', '.join(f'{k} {c[k]:,}/{w:,}' + (' (다 받음)' if c[k] == w else f' ({w - c[k]:,} 남음)' if c[k] < w else f' ({c[k] - w:,} 많음)') for k, w in want.items())


def have(H, I):
    """크기가 같은 PC 파일만 골라 내용 지문까지 견준다"""
    Z = {e['z'] for e in I}; size = defaultdict(list)
    for d in ('사진정리', '아이폰사진_원본', 'MYBOX_원본'):
        for r, _, fs in os.walk(H / d):
            for n in fs:
                p = Path(r) / n
                if ext(n) in PIC | VID and (z := p.stat().st_size) in Z: size[z].append(p)
    def sha(p):
        h = hashlib.sha1()
        with open(p, 'rb') as f:
            while b := f.read(1 << 22): h.update(b)
        return h.hexdigest(), str(p)
    with ThreadPoolExecutor(5) as X: return dict(X.map(sha, [p for v in size.values() for p in v]))


def cable(H):
    """케이블로 받은 폰 목록: 사진 앱이 세는 방법대로 사진 수, 비디오 수, 지문"""
    f = H / 'Downloads' / '아이폰_받은파일목록_20261223.csv'
    if not f.exists(): return None
    L = [r for r in csv.DictReader(open(f, encoding='utf-8-sig', newline='')) if r['SHA-1'] and not r['폴더'].startswith('추가_')]; L = [r for r in L if not re.match(r'IMG_E\d', r['파일 이름'].upper())]
    pics = {(r['폴더'], stem(r['파일 이름'])) for r in L if ext(r['파일 이름']) in PIC}; P = [r for r in L if ext(r['파일 이름']) in PIC]; V = [r for r in L if ext(r['파일 이름']) in VID and (r['폴더'], stem(r['파일 이름'])) not in pics]
    return {'사진': len(P), '비디오': len(V), 'h': {r['SHA-1'].lower() for r in P + V}}


def finish(B, want, phone):
    """마지막 대조. 결과는 화면과 「사진정리\\기록」에 남긴다"""
    I = B.items(); O = []; say = lambda *a: (O.append(' '.join(map(str, a))), print(*a, flush=True)); c = Counter(e['k'] for e in I); print('\nPC에 있는 사진과 내용을 견주는 중입니다. 몇 분 걸릴 수 있습니다…', flush=True)
    G = have(B.H, I); new = [e for e in I if e['h'] not in G]; z = lambda l: gb(sum(e['z'] for e in l)); pick = lambda l, k: [e for e in l if e['k'] == k]
    say('\n[iCloud에서 받은 것]', tell(c, want)); say(f'  라이브 포토의 짧은 영상 {c["라이브 영상"]:,}개, 모두 {z(I)}')
    bad = [e for e in I if e.get('ok') is False]; say(f'  안 열리는 것 {len(bad)}개', *[e['n'] for e in bad[:10]])
    say('[PC에 있는 것과 견줌]'); say(f'  내용까지 똑같은 것이 이미 있음: 사진 {c["사진"] - len(pick(new, "사진")):,}장, 비디오 {c["비디오"] - len(pick(new, "비디오")):,}개'); say(f'  PC에 없던 것: 사진 {len(pick(new, "사진")):,}장, 비디오 {len(pick(new, "비디오")):,}개, {z(new)}'); say('  PC에 없던 것의 해:', ', '.join(f'{y}년 {n:,}' for y, n in sorted(Counter(e['t'][:4] or '모름 ' for e in new if e['k'] in want).items())) or '없음')
    P = cable(B.H); ok = all(c[k] == w for k, w in want.items()) and not bad
    if P:
        tot = {k: P[k] + sum(e['h'] not in P['h'] for e in pick(I, k)) for k in want}; say('[폰과 견줌]'); [say(f'  {k}: 폰 {phone[k]:,} / PC에 있는 것 {tot[k]:,}(케이블 {P[k]:,} + iCloud에만 {tot[k] - P[k]:,})' + (' → 맞음' if tot[k] == phone[k] else f' → {phone[k] - tot[k]:,} 모자람' if tot[k] < phone[k] else f' → {tot[k] - phone[k]:,} 많음')) for k in want]; ok = ok and all(tot[k] == phone[k] for k in want)
    he, jp = (sum(e['k'] == '사진' and ext(e['n']) in s for e in I) for s in ({'.heic', '.heif'}, {'.jpg', '.jpeg'}))
    if jp > 100 and not he: say('  ! HEIC 사진이 하나도 없습니다. 「무수정 원본」이 아니라 「가장 호환성 높음」으로 받으신 것 같습니다. 원본으로 다시 받아 주세요.'); ok = False
    if c['사진'] > 300 and not c['라이브 영상']: say('  ! 라이브 포토의 움직이는 부분이 하나도 없습니다. 받을 때 고른 방식을 확인해 주세요.')
    say('\n판정:', '개수가 모두 맞습니다. 이 화면을 클로드에게 알려 주세요.' if ok else '아직 맞지 않는 것이 있습니다. 위의 숫자를 클로드에게 알려 주세요.'); say('폰과 iCloud의 사진은 아직 지우지 마세요.')
    R = B.H / '사진정리' / '기록'; R.mkdir(parents=True, exist_ok=True); s = time.strftime('%Y%m%d_%H%M%S'); (R / f'아이클라우드_결과_{s}.txt').write_text('\n'.join(O), encoding='utf-8')
    with open(R / f'아이클라우드_받은목록_{s}.csv', 'w', encoding='utf-8-sig', newline='') as f: w = csv.writer(f); w.writerow(['묶음', '이름', '종류', '찍은 시각', '크기', 'SHA-1', '열림', 'PC에 있던 똑같은 파일']); w.writerows([e['no'], e['n'], e['k'], e['t'], e['z'], e['h'], {True: '예', False: '아니요'}.get(e.get('ok'), ''), G.get(e['h'], '')] for e in I)
    return ok


def main(a):
    val = lambda k, d: a[a.index(k) + 1] if k in a else d; H = next((Path(x) for i, x in enumerate(a) if not x.startswith('--') and (not i or a[i - 1] not in ('--photos', '--videos', '--phone'))), Path.home()); want = {'사진': int(val('--photos', '1342')), '비디오': int(val('--videos', '47'))}; phone = dict(zip(want, map(int, val('--phone', '5187,345').split(',')))); B = Box(H, time.time())
    if '--check' in a: P = cable(H); return print('준비됨. 받는 곳', B.to, '/ 빈 자리', gb(shutil.disk_usage(H).free), '/ ffprobe', bool(shutil.which('ffprobe')), '/ 케이블로 받은 사진', P and P['사진'], '비디오', P and P['비디오'], '/ 이미 받은 묶음', len(B.B), '/ iCloud 이름의 압축', len([p for p in B.down.glob('*.zip') if 'icloud' in p.name.lower()]))
    B.to.mkdir(exist_ok=True); free = shutil.disk_usage(B.to).free
    print('iCloud 원본 받기\n\n1. 열리는 iCloud 사진 화면에 직접 로그인합니다.\n2. 사진을 1,000개까지 고릅니다. 겹쳐 골라도 됩니다.\n3. 오른쪽 위 「더 보기(…)」 → 「다운로드 옵션 더 보기」 → 「무수정 원본」 → 「다운로드」를 누릅니다.\n4. 나머지도 같은 방법으로 받습니다. 이 창은 켜 두세요. 들어오는 대로 제가 풀고 셉니다.\n\n iCloud에서 아무것도 지우지 마세요. 휴지통 단추는 누르지 않습니다.\n'); print(f'PC 빈 자리 {gb(free)}' + ('' if free > 16e9 else '  ! 16GB보다 적습니다. 자리를 먼저 비워 주세요.')); c = Counter(e['k'] for e in B.items())
    if B.B: print('지난번까지 받은 것:', tell(c, want))
    if '--once' in a: B.look(); B.look(); return finish(B, want, phone)
    if '--no-open' not in a: webbrowser.open('https://www.icloud.com/photos')
    end = threading.Event(); threading.Thread(target=lambda: (sys.stdin.readline(), end.set()), daemon=True).start(); print('\n기다리는 중… 다 받으면 저절로 마무리합니다. 중간에 끝내려면 Enter를 누르세요.', flush=True)
    while not end.wait(4):
        if B.look():
            c = Counter(e['k'] for e in B.items()); print('  지금까지:', tell(c, want), flush=True)
            if all(c[k] >= w for k, w in want.items()): break
    B.look(); B.look(); return finish(B, want, phone)


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(sys.argv[1:])
