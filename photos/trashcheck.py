"""MYBOX 휴지통에 전부터 있던 것(우리가 보내지 않은 것)이 다른 곳에도 있는지 본다. 읽기만 한다
   python -I trashcheck.py [집 폴더]     trash.js --look 이 만든 「휴지통목록.json」, MYBOX지운기록.jsonl, MYBOX남은목록.json, PC의 사진·압축을 견준다"""
import csv, json, os, re, sys, time, unicodedata, zipfile
from collections import Counter, defaultdict
from pathlib import Path
nfc = lambda s: unicodedata.normalize('NFC', str(s)); gb = lambda l: f'{len(l):,}개 {sum(x["z"] for x in l) / 1e9:.2f}GB'; EXT = re.compile(r'\.(jpe?g|png|heic|zip|mov|mp4)$', re.I)
when = lambda v: time.strftime('%Y-%m-%d %H시', time.gmtime(int(v) / 1000 + 9 * 3600)) if re.match(r'^\d{13}$', str(v)) else str(v)[:13]
def stem(n): n = nfc(n).lower(); m = re.match(r'^([pv]\d{8}_\d{9})', n); return m[1] if m else re.sub(r'(\(\d+\)|_\d)?\.\w+$', '', n).strip()


def split(T, rec):
    left = Counter(nfc(n).lower() for x in rec if x.get('ok') for n in x['n']); mine, other = [], []
    for x in T:
        k = nfc(x['n']).lower()
        if left[k] > 0: left[k] -= 1; mine.append(x)
        else: other.append(x)
    return mine, other, +left


def pc(roots):
    by = defaultdict(list)
    for r in roots:
        for d, ds, fs in os.walk(r):
            ds[:] = [x for x in ds if x not in ('AppData', '축소판', 'node_modules')]
            for f in fs:
                p = Path(d) / f
                if not EXT.search(f): continue
                try: z = p.stat().st_size
                except OSError: continue
                by[stem(f)].append((z, str(p)))
                if f.lower().endswith('.zip'):
                    try:
                        with zipfile.ZipFile(p) as q:
                            for i in q.infolist():
                                n = i.filename
                                if not i.flag_bits & 0x800:
                                    try: n = n.encode('cp437').decode('cp949')
                                    except UnicodeError: pass
                                if EXT.search(n): by[stem(Path(n).name)].append((i.file_size, f'{p} 안의 {n}'))
                    except (zipfile.BadZipFile, OSError): pass
    return by


def main(H):
    D = H / '사진분류'; J = lambda n: json.loads((D / n).read_text(encoding='utf-8')); T, M = J('휴지통목록.json'), J('MYBOX남은목록.json'); rec = [json.loads(l) for l in (D / 'MYBOX지운기록.jsonl').read_text(encoding='utf-8').splitlines() if l.strip()]
    mine, other, gone = split(T, rec); print('휴지통', gb(T), '| 우리가 보낸 것', gb(mine), '| 전부터 있던 것', gb(other), '| MYBOX에 남은 것', f'{len(M):,}개 {sum(x["z"] for x in M) / 1e9:.2f}GB')
    for (p, w), n in sorted(Counter((nfc(x['p']), when(x['d'].get('deleteDate', ''))) for x in other).items(), key=lambda a: -a[1])[:16]: print('  전부터:', p, '| 버린 때', w, '|', n)
    by = defaultdict(list)
    for x in M: by[stem(x['p'][-1])].append((x['z'], '/'.join(x['p'])))
    P = pc([H / 'Desktop', H / '바탕 화면', H / 'OneDrive', H / 'Pictures', H / 'Documents', H / 'Downloads', H / '사진정리', H / 'MYBOX_원본', H / '아이폰사진_원본', H / '아이클라우드_원본']); lost = []
    for g, L in (('웨딩', [x for x in other if nfc(x['p']).startswith('/웨딩')]), ('나머지', [x for x in other if not nfc(x['p']).startswith('/웨딩')])):
        c = defaultdict(list); eg = {}
        for x in L:
            k = stem(x['n']); a, b = by.get(k, []), P.get(k, [])
            w = 'MYBOX에 같은 이름·같은 크기' if any(z == x['z'] for z, _ in a) else 'PC에 같은 이름·같은 크기' if any(z == x['z'] for z, _ in b) else 'MYBOX에 같은 이름, 크기 다름' if a else 'PC에 같은 이름, 크기 다름' if b else '어디에도 없음'
            c[w].append(x); eg.setdefault(w, (x['n'], x['z'], (a or b)[:2]))
            if w.endswith('다름') or w == '어디에도 없음': lost.append(x)
        print(g, gb(L)); [print('   ', w, gb(l), '예:', eg[w]) for w, l in sorted(c.items())]
        print('    이름 처음과 끝:', [x['n'] for x in sorted(L, key=lambda x: x['n'])][:4], [x['n'] for x in sorted(L, key=lambda x: x['n'])][-3:])
    R = {}; [R.setdefault(nfc(n).lower(), ('/'.join(x['at']) or '맨 위', x.get('t', '')[:16])) for x in rec if x.get('ok') for n in x['n']]
    print('보냈는데 휴지통에 없는 것', sum(gone.values()), '폴더', Counter(R[k][0] for k in gone).most_common(5), '보낸 때', sorted(R[k][1] for k in gone)[:1], sorted(R[k][1] for k in gone)[-1:], '| MYBOX에 다시 있음', sum(any(q.lower().endswith('/' + k) or q.lower() == k for _, q in by.get(stem(k), [])) for k in gone)); print('    예:', list(gone)[:4]); return mine, other, lost


if __name__ == '__main__': main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home())
