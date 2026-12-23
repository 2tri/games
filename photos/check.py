"""폰과 PC를 비우기 전 확인. 사진과 영상은 읽기만 한다(지우기, 옮기기 없음). 결과 표만 「사진정리\\기록\\확인_날짜」에 쓴다.
   python -I check.py [집 폴더]
   1. 지울 목록 가운데 「새 폴더에 이미 있음」이 정말 같은 파일인지(옮긴 기록, 크기, 찍은 시각, 내용)
   2. 폰에서 받은 파일마다 내용이 똑같은 것이 PC와 MYBOX에 남아 있는지
   3. 영상이 열리는지, 해상도와 용량이 이상하지 않은지
   --pairs  1만 한다     --hold  확인되지 않은 것을 지울 목록에서 빼 둔다(원래 목록은 「_원래」로 남긴다)"""
import csv, hashlib, importlib.util, json, os, re, shutil, subprocess, sys, time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent; s = importlib.util.spec_from_file_location('clean', HERE / 'clean.py'); C = importlib.util.module_from_spec(s); s.loader.exec_module(C); low, nfc, load, table = C.low, C.nfc, C.load, C.table
gb = lambda b: f'{b / 1e9:.2f}GB'; PIC, VID = {'.heic', '.heif', '.jpg', '.jpeg', '.png', '.dng', '.gif', '.webp'}, {'.mov', '.mp4', '.m4v', '.avi', '.3gp'}; ext = lambda p: Path(p).suffix.lower()


def digest(p, how):
    h = hashlib.new(how)
    with open(p, 'rb') as f:
        while b := f.read(1 << 22): h.update(b)
    return h.hexdigest()


def gap(a, b):
    """두 시각이 몇 초 다른지. MYBOX가 1초 아래를 버리거나 올려서 같은 파일도 1초가 다를 수 있다"""
    if a == b: return 0
    try: return abs((datetime.strptime(a, '%Y-%m-%d %H:%M:%S') - datetime.strptime(b, '%Y-%m-%d %H:%M:%S')).total_seconds())
    except ValueError: return 1e9


class Trail:
    """받은 파일이 정리하면서 어디로 갔는지 기록을 시간 순서로 따라간다"""
    def __init__(self, H):
        self.TO = TO = H / '사진정리'; REC, BIN = TO / '기록', TO / '지울것'; self.D = D = H / '사진분류'; when = lambda f: ''.join(re.findall(r'\d', f.stem))[:14].ljust(14, '0'); self.log = []; self.sha = {}; self.best = {}; self.src = {}
        for f in REC.glob('이동기록_*.json'): self.log.append((when(f), '옮김', {low(m['from']): m['to'] for m in load(f)['moves']}))
        for f in BIN.glob('옮긴기록_*.json'): self.log.append((when(f), '지울것', {low(a): b for a, b in load(f)}))
        for f in BIN.glob('지운기록_*.csv'): t = table(f); self.log.append((when(f), '같은 파일', {low(r['지운 파일']): r['남아 있는 똑같은 파일'] for r in t})); self.sha.update({low(r['지운 파일']): r['SHA-256'] for r in t})
        self.log.sort(key=lambda x: x[0])
        for f in sorted(REC.glob('계획_*.csv')):
            for r in table(f): self.src[low(r['지금 자리'])] = r['지금 자리']; self.best[low(r['지금 자리'])] = (r.get('남긴 쪽') or '', when(f))
        for f in BIN.glob('옮긴기록_*.json'):
            for a, b in load(f): self.src.setdefault(low(a), a)
        M = load(D / '올린목록_20261223.json'); self.t0 = M['t0']; self.up = {low(x['p']): x for x in M['up']}; self.live = {low(x['p']) for x in M['inbox']}
    def go(self, p, since=''):
        st = []
        for t, k, m in self.log:
            if t > since and (q := m.get(low(p))): st.append((k, p, q)); p = q
        return Path(p), st
    def part(self, p): return Path(p).relative_to(self.TO).parts[0] if Path(p).is_relative_to(self.TO) else ''
    def where(self, p):
        if not p.is_file(): return '없음'
        t = self.part(p); return '지울것' if t == '지울것' else '웨딩' if t.startswith('0_') else '새 폴더' if low(p) in self.up else '라이브' if low(p) in self.live else '작은 판' if t.startswith('7_') else '그 밖'


def pairs(T, out, say, hold=False):
    """5번: 새 폴더에 이미 있는 옛 사진"""
    R = [r for r in C.make(T.D.parent)[0] if r['go'] and r['why'] == '새 폴더에 있음']; HF = T.D / 'MYBOX지울목록_보류.json'; held = set(load(HF)) if HF.exists() else set(); path = lambda r: '/'.join([*r['at'], nfc(r['n'])]); R = [r for r in R if path(r) not in held]; L = load(T.D / 'MYBOX사진목록.json'); rec = {str(f[5]): f for f in L}; day = lambda v: re.sub(r'^(\d{4})(\d\d)(\d\d)T?(\d\d)(\d\d)(\d\d).*', r'\1-\2-\3 \4:\5:\6', str(v or ''))
    key = {(tuple(x['at']), nfc(y['n'])): str(y['d'].get('resourceKey')) for x in load(T.D / 'MYBOX폴더목록.json') for y in x.get('L', []) if not y['dir']}
    fresh = defaultdict(list); [fresh[int(f[0])].append(f) for f in L if day(f[3]) >= T.t0]
    box = T.D.parent / 'MYBOX_원본' / '사진'; b0 = low(box); name = defaultdict(list); [name[Path(k).name].append(p) for k, p in T.src.items() if k.startswith(b0)]
    rows = []; group = defaultdict(list)
    for r in R:
        k = low(box.joinpath(*r['at'], r['n'])); c = T.src.get(k) or (name[nfc(r['n']).lower()] or [None])[0]; p, st = T.go(c); f = rec.get(key.get((tuple(r['at']), nfc(r['n']))) or ''); u = T.up.get(low(p)); sha = next((T.sha.get(low(a)) for k2, a, b in reversed(st) if k2 == '같은 파일'), '')
        rows.append(dict(r=r, c=c, p=p, st=st, f=f, u=u, sha=sha, z=p.stat().st_size, same=re.sub(r' \(\d+\)$', '', nfc(p.stem).lower()) == nfc(Path(r['n']).stem).lower()))
    with ThreadPoolExecutor(5) as X: H = list(X.map(lambda x: digest(x['p'], 'sha256'), rows))
    bad = []; n = Counter()
    for x, h in zip(rows, H):
        x['h'] = h; f, z = x['f'], x['z']; dt = min([gap(day(g[2]), day(f[2])) for g in fresh.get(z, []) if f and g[1] == f[1]], default=1e9); why = []
        n['옮긴 기록으로 끝까지 이어짐'] += low(x['p']) == low(x['r']['pc']); n['이름이 같음'] += x['same']; n['정리 때 똑같은 파일로 합쳐짐'] += bool(x['sha'])
        if low(x['p']) != low(x['r']['pc']): why.append('기록이 이어지지 않음')
        if not f: why.append('MYBOX 사진 목록에 옛 것이 없음')
        elif int(f[0]) != z: why.append(f'옛 것과 크기 다름 {f[0]} / {z}')
        else: n['옛 것과 크기가 1바이트까지 같음'] += 1
        if not x['u'] or x['u']['z'] != z or not fresh.get(z): why.append('새로 올린 것과 크기 다름')
        else: n['새로 올린 것과 크기가 1바이트까지 같음'] += 1
        if f and dt > 2: why.append(f'새 것 가운데 찍은 시각까지 같은 것이 없음: 옛 {f[1]} {day(f[2])} / 새 ' + '; '.join(f'{g[1]} {day(g[2])}' for g in fresh.get(z, [])[:3]))
        elif f: n['종류와 찍은 시각까지 같은 새 파일이 있음' if not dt else '종류가 같고 찍은 시각이 1~2초 안인 새 파일이 있음'] += 1
        if x['sha'] and x['sha'].lower() != h: why.append('합친 뒤 내용이 달라짐')
        if why: bad.append((x, ' | '.join(why)))
        group[nfc(x['r']['n']).lower()].append(x)
    say(f'[5] 새 폴더에 이미 있는 옛 사진 {len(rows):,}개 {gb(sum(x["z"] for x in rows))}'); [say(f'   {k}: {v:,}') for k, v in n.items()]
    twin = [g for g in group.values() if len(g) > 1]; say(f'   옛 사진끼리 이름이 겹치는 묶음 {len(twin)}, 그 가운데 내용이 다른 묶음 {sum(len({x["h"] for x in g}) > 1 for g in twin)}, 그런데도 PC의 같은 파일로 이어진 것 {sum(len({x["h"] for x in g}) != len({low(x["p"]) for x in g}) for g in twin)}')
    byname = defaultdict(set); [byname[nfc(Path(u['p']).name).lower()].add(low(u['p'])) for u in T.up.values()]; say(f'   이름은 같은데 다른 파일이 새 폴더에 또 있는 것 {sum(len(byname[nfc(x["r"]["n"]).lower()] - {low(x["p"])}) > 0 for x in rows)}'); say(f'   서로 다른 PC 파일 {len({low(x["p"]) for x in rows}):,}개, 서로 다른 내용 {len({x["h"] for x in rows}):,}개'); say(f'   이상한 것 {len(bad)}개'); [say('     ', '/'.join([*x['r']['at'], x['r']['n']]), '|', w) for x, w in bad[:25]]
    if held: say(f'   보내지 않기로 빼 둔 것 {len(held)}개')
    with open(out / '5_새폴더와_짝맞춤.csv', 'w', encoding='utf-8-sig', newline='') as f: w = csv.writer(f); w.writerow(['MYBOX 옛 자리', '이름', '크기', 'PC에 있는 똑같은 파일', '새로 올린 자리', 'SHA-256', '이상']); B = {id(x): y for x, y in bad}; w.writerows(['/'.join(x['r']['at']), x['r']['n'], x['z'], x['p'], (x['u'] or {}).get('r', ''), x['h'], B.get(id(x), '')] for x in rows)
    if hold and bad:
        out2 = held | {path(x['r']) for x, _ in bad}; J, V = T.D / 'MYBOX지울목록.json', T.D / 'MYBOX지울목록.csv'; O = T.D / 'MYBOX지울목록_원래.json'
        if not O.exists(): shutil.copy2(J, O); shutil.copy2(V, T.D / 'MYBOX지울목록_원래.csv')
        G = load(J); a = sum(len(g['files']) for g in G)
        for g in G: g['files'] = [f for f in g['files'] if '/'.join([*g['at'], nfc(f['n'])]) not in out2]
        t = table(V)
        for r in t:
            if r['지움'] == '예' and '/'.join([*filter(None, r['MYBOX 폴더'].split('/')), nfc(r['이름'])]) in out2: r['지움'] = '아니요'; r['까닭'] = '확인이 덜 됨(보류)'
        J.write_text(json.dumps(G, ensure_ascii=False), encoding='utf-8'); HF.write_text(json.dumps(sorted(out2), ensure_ascii=False), encoding='utf-8')
        with open(V, 'w', encoding='utf-8-sig', newline='') as f: w = csv.DictWriter(f, t[0].keys()); w.writeheader(); w.writerows(t)
        say(f'   지울 목록에서 뺌: {a:,} → {sum(len(g["files"]) for g in G):,}개(표의 「예」 {sum(r["지움"] == "예" for r in t):,}개)')
    return len(bad)


def phone(T, out, say):
    """6, 8번과 12번의 바탕: 폰에서 받은 파일이 지금 어디에 있고, 내용이 폰 것과 같은지"""
    P = T.D.parent / '아이폰사진_원본'; f0 = T.D.parent / 'Downloads' / '아이폰_받은파일목록_20261223.csv'; L = table(f0); fresh = Counter(int(f[0]) for f in load(T.D / 'MYBOX사진목록.json') if re.sub(r'^(\d{4})(\d\d)(\d\d)T?(\d\d)(\d\d)(\d\d).*', r'\1-\2-\3 \4:\5:\6', str(f[3] or '')) >= T.t0)
    R = []; kinds = defaultdict(set)
    for r in L: kinds[(r['폴더'], Path(r['파일 이름']).stem.upper())].add('영상' if ext(r['파일 이름']) in VID else '사진')
    for r in L:
        z = int(r['크기(바이트)']); a = P / r['폴더'] / r['파일 이름']; p, st = T.go(a); w = T.where(p) if r['SHA-1'] else '폰에 없어 못 받음'; live = len(kinds[(r['폴더'], Path(r['파일 이름']).stem.upper())]) > 1; R.append(dict(r=r, z=z, a=a, p=p, w=w, live=live, v=ext(r['파일 이름']) in VID, add=r['폴더'].startswith('추가_')))
    got = [x for x in R if x['r']['SHA-1']]; have = [x for x in got if x['p'].is_file()]
    with ThreadPoolExecutor(5) as X: H = dict(zip([low(x['p']) for x in have], X.map(lambda x: digest(x['p'], 'sha1'), have)))
    n = Counter(); lost = []
    for x in got:
        x['same'] = H.get(low(x['p']), '').lower() == x['r']['SHA-1'].lower(); b, t = T.best.get(low(x['a']), ('', '')); k = T.go(b, t)[0] if b else None; u = T.up.get(low(x['p']))
        x['box'] = 'MYBOX 새 폴더에 올림' if x['w'] == '새 폴더' and fresh[u['z']] else 'MYBOX에 라이브 포토로 있음' if x['w'] == '라이브' else '직접 지우기로 고름' if x['w'] == '지울것' else '더 좋은 판이 ' + T.where(k) if x['w'] == '작은 판' and k else '숨김·최근 삭제일 수 있는 85개(PC에만 있음)' if x['add'] else 'PC에만 있음: ' + x['w']
        if not x['same']: lost.append(x)
        n[x['box']] += 1; n['z ' + x['box']] += x['z']
    say(f'[폰] 목록 {len(R):,}줄, 받은 것 {len(got):,}개 {gb(sum(x["z"] for x in got))}, PC에 내용까지 똑같이 남아 있는 것 {sum(x["same"] for x in got):,}개, 아닌 것 {len(lost)}개'); [say('   PC에 똑같은 것이 없음:', x['r']['폴더'], x['r']['파일 이름'], x['w']) for x in lost[:10]]
    for k in [k for k in n if not k.startswith('z ')]: say(f'   {k}: {n[k]:,}개 {gb(n["z " + k])}')
    odd = [x for x in got if x['box'].startswith('PC에만 있음') or '없음' in x['box'] or '그 밖' in x['box']]; [say('   확인할 것:', x['r']['폴더'], x['r']['파일 이름'], x['box'], x['p']) for x in odd[:15]]
    core = [x for x in got if not x['add']]; s = lambda l: f'{len(l):,}개 {gb(sum(x["z"] for x in l))}'; V = [x for x in core if x['v'] and not x['live']]; M = [x for x in core if x['v'] and x['live']]; I = [x for x in core if not x['v']]; num = lambda x: re.match(r'IMG_(E?)(\d+)$', Path(x['r']['파일 이름']).stem.upper()); edit = lambda l: [x for x in l if (m := num(x)) and m[1]]
    say(f'[6] 비디오(라이브 포토가 아닌 영상) {s(V)}, 그 가운데 편집본(IMG_E…) {s(edit(V))}, 라이브 포토의 짧은 영상 {s(M)}'); say(f'    사진 {s(I)}, 그 가운데 편집본(IMG_E…) {s(edit(I))}, 라이브 포토 사진 {s([x for x in I if x["live"]])}, 화면 캡처로 보이는 PNG {s([x for x in I if ext(x["r"]["파일 이름"]) == ".png"])}'); add = [x for x in got if x['add']]; say(f'    따로 둔 85개: 사진 {s([x for x in add if not x["v"]])}, 비디오 {s([x for x in add if x["v"] and not x["live"]])}, 라이브 짧은 영상 {s([x for x in add if x["v"] and x["live"]])}')
    say('    비디오 이름과 종류:', dict(Counter(re.sub(r'\d+', '#', Path(x['r']['파일 이름']).stem)[:16] + ext(x['r']['파일 이름']) for x in V).most_common(8))); say('    비디오 연도:', dict(sorted(Counter(x['r']['찍은 시각'][:4] for x in V).items())))
    n = Counter(x['box'] for x in M); say('[8] 라이브 포토의 짧은 영상이 지금 있는 곳:', '; '.join(f'{k} {v:,}개' for k, v in n.most_common())); c = [u for u in T.up.values() if nfc(u['r']).startswith('라이브영상')]; say(f'    MYBOX 「라이브영상」 폴더에 올린 것 {len(c):,}개 {gb(sum(u["z"] for u in c))}, 그 가운데 PC에 그대로 있는 것 {sum(Path(u["p"]).is_file() for u in c):,}개')
    with open(out / '폰파일_지금있는곳.csv', 'w', encoding='utf-8-sig', newline='') as f: w = csv.writer(f); w.writerow(['폰 폴더', '이름', '찍은 시각', '크기', '종류', '라이브 포토', 'PC에 내용까지 같음', 'MYBOX', 'PC 자리']); w.writerows([x['r']['폴더'], x['r']['파일 이름'], x['r']['찍은 시각'], x['z'], x['r']['종류'], '예' if x['live'] else '', {True: '예', False: '아니요'}.get(x.get('same'), ''), x.get('box', x['w']), x['p']] for x in R)
    return V + [x for x in add if x['v'] and not x['live']], M


def probe(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,avg_frame_rate,duration:format=duration,bit_rate:format_tags', '-of', 'json', str(p)], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=60)
    try: j = json.loads(r.stdout or '{}')
    except ValueError: j = {}
    v = next((s for s in j.get('streams', []) if s.get('codec_type') == 'video'), None); F = j.get('format', {}); t = {k.lower(): v for k, v in (F.get('tags') or {}).items()}
    if not v or not F.get('duration'): return dict(ok=False, err=' '.join((r.stderr or '화면이 없음').split())[-120:])
    a, b = (v.get('avg_frame_rate') or '0/1').split('/'); fps = float(a) / float(b) if float(b) else 0; return dict(ok=True, c=v['codec_name'], w=int(v['width']), h=int(v['height']), fps=fps, d=float(F['duration']), br=float(F.get('bit_rate') or 0), a=any(s.get('codec_type') == 'audio' for s in j['streams']), who=(t.get('com.apple.quicktime.model') or t.get('model') or ''), err='')


def play(p, d):
    e = ''      # 「…to muxer」는 초당 장수가 바뀌는 영상에서 시험 출력 쪽이 내는 알림이라 영상 오류가 아니다
    for at in sorted({0, max(0, d / 2 - 1), max(0, d - 2.5)}): r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-ss', f'{at:.2f}', '-t', '2', '-i', str(p), '-map', '0:v:0', '-map', '0:a:0?', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=120); e += '\n'.join(l for l in (r.stderr or '').splitlines() if 'to muxer' not in l) + ('' if r.returncode == 0 else ' 끝남 %d' % r.returncode)
    return e.strip()[-200:]


def video(V, M, out, say):
    """7번: 열리는지, 해상도와 용량"""
    def one(x):
        try: q = probe(x['p']); q['play'] = play(x['p'], q['d']) if q['ok'] else ''; return q
        except Exception as e: return dict(ok=False, err=str(e)[-160:])
    with ThreadPoolExecutor(6) as X: Q = list(X.map(one, V)); m = list(X.map(lambda x: probe(x['p']) if x['p'].is_file() else dict(ok=False, err='없음'), M))
    rows = []
    for x, q in zip(V, Q):
        why = []
        if not q['ok']: why.append('안 열림: ' + q['err'])
        else:
            if q['play']: why.append('재생 중 오류: ' + q['play'])
            if min(q['w'], q['h']) < 720: why.append(f'해상도 낮음 {q["w"]}x{q["h"]}')
            bpp = q['br'] / max(1, q['w'] * q['h'] * (q['fps'] or 30))
            if bpp < 0.03: why.append(f'해상도에 견줘 용량이 작음(1초에 {q["br"] / 1e6:.1f}Mb)')
        rows.append((x, q, why))
    ok = [r for r in rows if r[1]['ok']]; say(f'[7] 비디오 {len(rows)}개: 안 열림 {len(rows) - len(ok)}, 앞·가운데·끝 재생 중 오류 {sum(bool(q["play"]) for _, q, _ in ok)}'); say('    해상도:', dict(Counter(f'{max(q["w"], q["h"])}x{min(q["w"], q["h"])}' for _, q, _ in ok).most_common(12))); say('    찍은 기기 표시:', dict(Counter(q['who'] or '표시 없음' for _, q, _ in ok).most_common(8))); own = [r for r in ok if 'iphone' in r[1]['who'].lower()]; say(f'    아이폰으로 찍었다는 표시가 있는 것 {len(own)}개, 그 가운데 해상도가 낮거나 용량이 작은 것 {sum(bool(w) for _, _, w in own)}개'); say(f'    소리 없음 {sum(not q["a"] for _, q, _ in ok)}개, 모두 {sum(q["d"] for _, q, _ in ok) / 60:.0f}분')
    odd = [r for r in rows if r[2]]; say('    까닭별(아이폰 표시 있음/없음):', dict(Counter(re.sub(r'[ :(].*', '', re.sub('해상도에 견줘 용량', '용량', y)) + ('/아이폰' if 'iphone' in (q.get('who') or '').lower() else '/표시없음') for _, q, w in odd for y in w))); say(f'    살펴볼 것 {len(odd)}개(아이폰으로 찍은 것 먼저)')
    for x, q, w in sorted(odd, key=lambda r: (r[1]['ok'], 'iphone' not in (r[1].get('who') or '').lower(), r[0]['r']['찍은 시각']))[:28]: say(f'      {x["r"]["파일 이름"][:34]} {x["r"]["찍은 시각"][:10]} {x["z"] / 1e6:.1f}MB', f'{q["d"]:.0f}초' if q['ok'] else '', (q.get('who') or '표시 없음')[:14], '|', '; '.join(w)[:150])
    say(f'    라이브 포토 짧은 영상 {len(m):,}개 가운데 안 열림 {sum(not q["ok"] for q in m)}'); [say('      안 열림:', x['r']['폴더'], x['r']['파일 이름'], q['err'][:100]) for x, q in zip(M, m) if not q['ok']][:5]
    with open(out / '7_비디오_확인.csv', 'w', encoding='utf-8-sig', newline='') as f: w = csv.writer(f); w.writerow(['이름', '찍은 시각', '크기', '가로', '세로', '초당 장수', '길이(초)', '1초에 Mb', '코덱', '소리', '찍은 기기', '살펴볼 것', 'PC 자리']); w.writerows([x['r']['파일 이름'], x['r']['찍은 시각'], x['z'], q.get('w'), q.get('h'), round(q.get('fps', 0), 2), round(q.get('d', 0), 1), round(q.get('br', 0) / 1e6, 2), q.get('c'), '있음' if q.get('a') else '없음', q.get('who'), '; '.join(y), x['p']] for x, q, y in rows)


def main(H, only=False, hold=False):
    T = Trail(H); out = T.TO / '기록' / time.strftime('확인_%Y%m%d_%H%M%S'); out.mkdir(parents=True, exist_ok=True); t = time.time(); lg = open(out / '확인.txt', 'w', encoding='utf-8')
    def say(*a): s = ' '.join(map(str, a)); print(s, flush=True); lg.write(s + '\n'); lg.flush()
    bad = pairs(T, out, say, hold)
    if only: return bad
    say(f'   ({time.time() - t:.0f}초)'); V, M = phone(T, out, say); say(f'   ({time.time() - t:.0f}초)'); video(V, M, out, say); say(f'   ({time.time() - t:.0f}초)')
    S = defaultdict(lambda: [0, 0])
    for r, _, fs in os.walk(T.TO):
        for n in fs: k = nfc(T.part(Path(r) / n)); S[k][0] += 1; S[k][1] += (Path(r) / n).stat().st_size
    say('[PC 정리본]', ' / '.join(f'{k} {n:,}개 {gb(z)}' for k, (n, z) in sorted(S.items()))); say('결과 표:', out); return bad


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); A = [a for a in sys.argv[1:] if not a.startswith('--')]; main(Path(A[0]) if A else Path.home(), '--pairs' in sys.argv, '--hold' in sys.argv)
