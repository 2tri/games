#!/usr/bin/env python3
"""녹음 곡 여러 개를 디지골드 롬에 한 번에 넣는다(inject_rec_song.py 의 방식: 녹음 한 덩어리 = 악기 소리 하나).
python rec_songs_build.py <입력롬> <출력롬> [--speed 3] [--rate 8000] [--sec 18.5] [--extra "곡파일=SEQ_A,SEQ_B"]
- 배정은 아래 SONGS 표(장면 이름 규칙은 hg_song.py 와 같음, SEQ_SE·SEQ_ME 짧은 소리는 안 건드림).
- 곡마다 가장 힘찬 구간(후렴 근처) --sec 초를 골라 반복. 8000Hz·18.5초 ≈ 72KB: 필드에서 75KB 까지 들어가는 것을 에뮬레이터로 확인함(92KB 는 안 됨).
- 빨리감기 --speed 배에서 원래 빠르기·음높이로 들리게 1/speed 속도로 넣는다(델타 DS 최대 3배)."""
import argparse, os, sys
import numpy as np
H = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(H)
sys.path.insert(0, H); sys.path.insert(0, ROOT)
import hg1, hg_song
import ndspy.soundArchive as sa
from inject_rec_song import load_audio, add_song, SDAT_PATH

MUSIC = os.path.join(ROOT, '디지로그', '음악')
# 전투 중에는 필드 곡이 메모리에 남아 있어서 「필드 곡 + 전투 곡」이 약 81KB 안이어야 한다(에뮬레이터로 확인).
# 그래서 필드 녹음 40KB·전투 녹음 38KB(8000Hz 에서 약 10초·9.5초). 원래 악보 곡은 필드 약 34KB·전투 약 19KB.
FIELD_KB, BATTLE_KB = 50, 60
SONGS = [   # (곡 파일, 장면 규칙(hg_song.py 와 같음), 종류)
    ('안녕디지몬.aup4', ['WAKABA', 'STARTING', 'MOTHER', 'MAMA', 'ENDING', 'STAFF', 'CREDIT',
                       'T_', 'RABO', 'UTSUGI', 'OOKIDO', 'YOSHINO', 'KIKYOU', 'ASAGI', 'TANBA', 'CHOUJI', 'FUSUBE', 'HOUSE', 'SHOP',
                       'HIWADA', 'KOGANE', 'ENJU', 'POKECEN', 'CENTER', 'PC_',
                       'KANTO', 'MASARA', 'TOKIWA', 'NIBI', 'HANADA', 'KUCHIBA', 'SHION', 'TAMAMUSHI', 'YAMABUKI', 'SEKICHIKU', 'GUREN'], 'field'),
    ('최후.aup4', ['VS_GYM', 'VS_LEADER', 'VS_RIVAL', 'VS_ROCKET', 'VS_SHITENNOU', 'VS_RED', 'VS_BOSS'], 'battle'),
    ('볼레로.aup4', ['VS_CHAMP', 'VS_DENSETSU', 'VS_HOUOU', 'VS_LUGIA', 'VS_RUGIA', 'VS_SUICUNE', 'VS_SUIKUN', 'VS_ENTEI', 'VS_RAIKOU', 'VS_KODAI'], 'battle'),
    ('찬란한 빛.mp3', ['VS_'], 'battle'),       # 나머지 전투(야생·트레이너). 위 줄이 먼저 잡음
    # 진화(SEQ_GS_SHINKA)는 안 됨: 게임이 켜질 때 GROUP_GLOBAL 로 미리 올려 계속 붙잡는 곡이라 녹음을 넣으면 소리 메모리가 늘 가득 차 멈춤
    # 승리(WIN)는 그대로: 전투 곡이 남은 채로 올라오는지 확인 못 함(지금 곡은 4.7KB 로 작음)
]


def chorus(x, rate, sec):
    """가장 힘찬 sec 초 구간의 시작(초). 1초 간격으로 찾음"""
    w = int(rate * sec)
    if len(x) <= w:
        return 0.0
    e = np.cumsum(x.astype(np.float64) ** 2)
    best = max(range(0, len(x) - w, rate), key=lambda s: e[s + w] - e[s])
    return best / rate


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('rom'); ap.add_argument('out')
    ap.add_argument('--speed', type=float, default=3); ap.add_argument('--rate', type=int, default=8000)
    ap.add_argument('--sec', type=float, default=18.5)
    ap.add_argument('--extra', action='append', default=[], help='곡파일=SEQ_이름,SEQ_이름 (시험용으로 더 바꿀 곡)')
    A = ap.parse_args()
    nds = hg1.NDS(open(A.rom, 'rb').read())
    sdat = sa.SDAT(bytes(nds.get(SDAT_PATH)))
    names = [n for n, _ in sdat.sequences]
    # 그룹(특히 GROUP_GLOBAL)으로 미리 올리는 곡 — 녹음을 넣으면 메모리를 늘 차지함
    preloaded = {sdat.sequences[e.id][0] for gn, g in sdat.groups if gn == 'GROUP_GLOBAL' for e in (g or []) if int(e.type) == 0}
    plan = []
    taken = set()
    for f, pats, kind in SONGS:
        got = [n for n in names if n and n not in taken and not n.upper().startswith(('SEQ_SE', 'SEQ_ME')) and hg_song.match(n, pats)]
        got = [n for n in got if n not in preloaded and 'SILENCE' not in n and 'DUMMY' not in n]
        if kind == 'field':                              # 마을 규칙(KANTO 등)이 전투·승리 곡을 잡지 않게
            got = [n for n in got if 'VS_' not in n and 'WIN' not in n]
        taken.update(got)
        plan.append((f, got, FIELD_KB if kind == 'field' else BATTLE_KB))
    for e in A.extra:
        f, s = e.split('='); plan.append((f, [x for x in s.split(',') if x], BATTLE_KB))
    for i, (f, seqs, kb) in enumerate(plan):
        if not seqs:
            continue
        path = os.path.join(MUSIC, f)
        sec = (kb * 1024 - 8) * 2 / A.rate                 # ADPCM 4비트 = 1초에 rate/2 바이트
        full = load_audio(path, 0, None, A.rate)
        st = chorus(full, A.rate, sec)
        info = add_song(sdat, path, seqs, st, sec, A.rate, A.speed, 'REC%02d' % i)
        print('%-16s %5.1f~%5.1f초 %3dKB 곡 %3d개: %s' % (f, st, st + sec, info['kb'], len(seqs), ', '.join(s.replace('SEQ_GS_', '') for s in seqs[:8]) + (' …' if len(seqs) > 8 else '')))
    nds.put(SDAT_PATH, sdat.save())
    open(A.out, 'wb').write(bytes(nds.d))
    print('저장:', A.out)


if __name__ == '__main__':
    main()
