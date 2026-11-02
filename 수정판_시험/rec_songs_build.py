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
SONGS = [   # (곡 파일, 장면 규칙)
    ('안녕디지몬.aup4', ['WAKABA', 'STARTING', 'MOTHER', 'MAMA', 'ENDING', 'STAFF', 'CREDIT']),
    ('찬란한 빛.mp3', ['WIN']),
    # 진화(SEQ_GS_SHINKA)는 안 됨: 게임이 켜질 때 GROUP_GLOBAL 로 미리 올려 계속 붙잡는 곡이라, 녹음을 넣으면 소리 메모리가 늘 가득 차 게임이 멈춤(에뮬레이터 확인)
    ('볼레로.aup4', ['VS_CHAMP']),
    ('최후.aup4', ['VS_GYMREADER']),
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
    for f, pats in SONGS:
        got = [n for n in names if n and not n.upper().startswith(('SEQ_SE', 'SEQ_ME')) and hg_song.match(n, pats)]
        assert not set(got) & preloaded, '게임이 미리 올려 두는 곡은 녹음으로 못 바꿈: %s' % (set(got) & preloaded)
        plan.append((f, got))
    for e in A.extra:
        f, s = e.split('='); plan.append((f, [x for x in s.split(',') if x]))
    for i, (f, seqs) in enumerate(plan):
        path = os.path.join(MUSIC, f)
        full = load_audio(path, 0, None, A.rate)
        st = chorus(full, A.rate, A.sec)
        info = add_song(sdat, path, seqs, st, A.sec, A.rate, A.speed, 'REC%02d' % i)
        print('%-16s %5.1f~%5.1f초 %3dKB → %s' % (f, st, st + A.sec, info['kb'], ', '.join(seqs)))
    nds.put(SDAT_PATH, sdat.save())
    open(A.out, 'wb').write(bytes(nds.d))
    print('저장:', A.out)


if __name__ == '__main__':
    main()
