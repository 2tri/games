#!/usr/bin/env python3
"""디지몬 울음소리: 디지몬 칸(cry/{번호}.m4a)에 타입·종족값·단계가 비슷한 포켓몬 울음소리를 복사해 넣는다.
원래 파일은 처음 한 번 .orig 로 보관하고, 고를 때는 늘 원래 소리(.orig)에서 가져온다. 여러 번 돌려도 같은 결과.
결과 표: data/cry_map.json (디지몬 칸 → 쓰인 포켓몬 번호)"""
import json, os, re, glob, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SRC = os.path.join(ROOT, 'src')
CRY = os.path.join(SRC, 'assets/audio/cry')
TYPES = ['NORMAL', 'FIGHTING', 'FLYING', 'POISON', 'GROUND', 'ROCK', 'BUG', 'GHOST', 'STEEL', 'FIRE', 'WATER', 'GRASS',
         'ELECTRIC', 'PSYCHIC', 'ICE', 'DRAGON', 'DARK', 'FAIRY']
recs = json.loads(re.search(r'DIGIMON_RECORDS: DigimonRecord\[\] = (\[.*?\]);\n',
                            open(os.path.join(SRC, 'src/data/balance/digimon-data.ts'), encoding='utf-8').read(), re.S).group(1))
digi = {r['id'] for r in recs}
# 포켓몬 원래 자료(타입·종족값·키·전설) — 종 데이터 파일에서 읽기
enum = {}; v = 0
for line in open(os.path.join(SRC, 'src/enums/species-id.ts'), encoding='utf-8'):
    m = re.match(r'\s*([A-Z0-9_]+)\s*(?:=\s*(\d+))?\s*,', line)
    if m: v = int(m.group(2)) if m.group(2) else v + 1; enum[m.group(1)] = v
mons = {}
for p in glob.glob(os.path.join(SRC, 'src/data/balance/species/generation-*.ts')):
    t = open(p, encoding='utf-8').read()
    for m in re.finditer(r'new PokemonSpecies\(\{\s*id: SpeciesId\.(\w+),(.*?)baseTotal: (\d+)', t, re.S):
        body = m.group(2); sid = enum[m.group(1)]
        if sid > 1025: continue
        t1 = re.search(r'type1: PokemonType\.(\w+)', body).group(1); t2 = re.search(r'type2: (?:PokemonType\.(\w+)|null)', body)
        h = float(re.search(r'height: ([\d.]+)', body).group(1))
        mons[sid] = {'t1': TYPES.index(t1), 't2': TYPES.index(t2.group(1)) if t2 and t2.group(1) else None,
                     'bst': int(m.group(3)), 'h': h, 'leg': bool(re.search(r'(subLegendary|legendary|mythical): true', t[m.end():m.end() + 1500].split('new PokemonSpecies')[0]))}
def src_file(sid):
    p = os.path.join(CRY, '%d.m4a' % sid)
    return p + '.orig' if os.path.exists(p + '.orig') else p
pool = [s for s in mons if os.path.exists(src_file(s))]
STAGE_H = {'성장기': 0.6, '아머체': 1.2, '성숙기': 1.4, '완전체': 2.0, '궁극체': 3.0, '유년기Ⅱ': 0.3}
used = {}; out = {}
for r in sorted(recs, key=lambda r: -r['bst']):   # 센 디지몬부터(전설 울음 우선 배정)
    best = None
    for s in pool:
        m = mons[s]; sc = abs(m['bst'] - r['bst']) / 10
        types = {m['t1'], m['t2']}
        sc += 0 if m['t1'] == r['type1'] else 6 if r['type1'] in types else 14
        if r['type2'] is not None and r['type2'] in types: sc -= 3
        sc += abs(m['h'] - STAGE_H.get(r['stage'], 1.5)) * 3
        if m['leg'] != (r['stage'] == '궁극체' and r['bst'] >= 600): sc += 12
        sc += used.get(s, 0) * 25
        if best is None or sc < best[0]: best = (sc, s)
    s = best[1]; used[s] = used.get(s, 0) + 1; out[r['id']] = s
for sid, s in out.items():
    dst = os.path.join(CRY, '%d.m4a' % sid)
    if os.path.exists(dst) and not os.path.exists(dst + '.orig'): shutil.copyfile(dst, dst + '.orig')
for sid, s in out.items():
    shutil.copyfile(src_file(s), os.path.join(CRY, '%d.m4a' % sid))
json.dump({str(k): v for k, v in sorted(out.items())}, open(os.path.join(ROOT, 'data/cry_map.json'), 'w'), indent=0)
print('포켓몬 자료', len(mons), '울음 배치', len(out), '겹친 소리', sum(1 for c in used.values() if c > 1))
