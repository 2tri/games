#!/usr/bin/env python3
"""녹음한 곡을 디지골드(하트골드 DS) 곡 자리에 넣는다 — 악보 대신 「녹음 한 덩어리를 악기 소리 하나로」.
python inject_rec_song.py <입력롬> <출력롬> --audio <곡 파일> --seq SEQ_GS_TITLE[,SEQ_…] [--start 초] [--len 초] [--rate 11025] [--speed 3]
- 곡 파일(mp3·wav·Audacity 프로젝트)에서 --start 부터 --len 초를 모노·--rate Hz 로 뽑아 DS ADPCM(4비트)으로 압축한다.
- 빨리감기 배속 --speed: 재생 속도를 1/speed 로 넣어, 에뮬레이터를 speed 배로 돌리면 원래 곡 빠르기·음높이로 들린다.
- SDAT 끝에 새 악기 뱅크·파형 묶음을 하나씩 더하고(기존 칸은 안 건드림), 고른 곡들이 그 뱅크를 쓰게 바꾼다.
  악보는 「그 소리를 길게 한 번 누르고, 끝나면 처음으로」 — 곡이 끝나면 처음부터 다시.
- DS 소리 메모리가 작아서(전체 763KB, 늘 올라가 있는 기본 악기 431KB) 길이는 짧게(수십 초). 크기는 끝에 찍는다.
원본 롬은 고치지 않는다."""
import argparse, os, struct, subprocess, sys, shutil
import numpy as np
import ndspy.rom, ndspy.soundArchive as sa, ndspy.soundBank as sb, ndspy.soundWave as sw, ndspy.soundWaveArchive as swa
import ndspy.soundSequence as ss

FF = shutil.which('ffmpeg') or r'C:\Users\skagn\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.0.2-full_build\bin\ffmpeg.exe'
SDAT_PATH = 'data/sound/gs_sound_data.sdat'
CLOCK = 16756991
TICKS_PER_SEC = 120 * 48 / 60 * (1 / (64 * 2728 / 33513982)) / 192   # 템포 120 → 약 95.98틱/초

IMA_STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
            130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166,
            1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845,
            8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767]
IMA_INDEX = [-1, -1, -1, -1, 2, 4, 6, 8]


def load_audio(path, start, length, rate):
    src = path
    if path.lower().endswith(('.aup3', '.aup4')):
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '디지로그', 'tools'))
        from user_bgm import aup_to_wav
        src = aup_to_wav(path)
    # 앞 무음 자르기 → 구간 → 크기 맞추기(조금 크게: 작은 스피커)
    af = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,loudnorm=I=-14:TP=-1:LRA=11'
    cmd = [FF, '-v', 'error', '-i', src, '-af', af, '-ss', str(start)] + (['-t', str(length)] if length else []) + \
          ['-ac', '1', '-ar', str(rate), '-f', 's16le', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<i2').astype(np.int32)


def adpcm_encode(x):
    """DS(IMA) ADPCM. 앞 4바이트 = 시작값(s16)·단계 번호(u8)·0. 글자 하나에 4비트, 아래 4비트가 먼저"""
    pred = int(x[0]); idx = 0
    out = bytearray(struct.pack('<hBB', pred, idx, 0))
    nib = []
    for s in x:
        step = IMA_STEP[idx]; diff = int(s) - pred; n = 0
        if diff < 0:
            n = 8; diff = -diff
        d = step >> 3
        if diff >= step: n |= 4; diff -= step; d += step
        if diff >= step >> 1: n |= 2; diff -= step >> 1; d += step >> 1
        if diff >= step >> 2: n |= 1; d += step >> 2
        pred = max(-32767, pred - d) if n & 8 else min(32767, pred + d)
        idx = min(88, max(0, idx + IMA_INDEX[n & 7]))
        nib.append(n)
    if len(nib) % 8:
        nib += [0] * (8 - len(nib) % 8)                   # 4바이트(8개) 단위로
    for i in range(0, len(nib), 2):
        out.append(nib[i] | (nib[i + 1] << 4))
    return bytes(out)


def make_sseq(ticks, volume=127):
    """트랙 하나: 악기 0, 음 60(원래 높이)을 ticks 동안 누르고 처음으로"""
    body = bytearray()
    body += b'\xE1' + struct.pack('<H', 120)               # 템포 120
    body += b'\x81\x00'                                     # 악기 0
    body += b'\xC1' + bytes([volume]) + b'\xC0\x40'        # 볼륨·가운데
    body += b'\xD3\x7F'                                     # 놓으면 바로 끝
    loop_at = len(body)
    vl = bytearray(); n = ticks
    vl.insert(0, n & 0x7F); n >>= 7
    while n:
        vl.insert(0, 0x80 | (n & 0x7F)); n >>= 7
    body += bytes([60, 127]) + vl                           # 음 60 세기 127 길이 ticks (음 기다림 켜짐)
    body += b'\x94' + struct.pack('<I', loop_at)[:3]       # 처음으로
    body += b'\xFF'
    size = 0x1C + len(body)
    return b'SSEQ' + struct.pack('<HHIHH', 0xFEFF, 0x0100, size, 0x10, 1) + b'DATA' + struct.pack('<II', size - 0x10, 0x1C) + bytes(body)


def add_song(sdat, audio, names, start, length, rate, speed, tag):
    """sdat 에 새 뱅크·파형 묶음을 더하고 names 곡들이 그것을 쓰게 바꾼다 → 정보 dict"""
    x = load_audio(audio, start, length, rate)
    adp = adpcm_encode(x)
    play_rate = rate / speed                                # 1배속에서의 재생 속도
    timer = max(16, min(65535, round(CLOCK / play_rate)))
    wav = sw.SWAV.fromData(adp, waveType=sw.WaveType.ADPCM, isLooped=False, sampleRate=int(round(play_rate)),
                           time=timer, loopOffset=0, totalLength=len(adp) // 4)
    warc = swa.SWAR(); warc.waves = [wav]
    nd = sb.NoteDefinition(0, 0, 60, 127, 127, 127, 127, 64, 1)
    bank = sb.SBNK(); bank.instruments = [sb.SingleNoteInstrument(nd)]
    warc_id = len(sdat.waveArchives); bank_id = len(sdat.banks)
    bank.waveArchiveIDs = [warc_id]
    sdat.waveArchives.append(('WAVE_ARC_' + tag, warc))
    sdat.banks.append(('BANK_' + tag, bank))
    sec = len(x) / rate
    ticks = int(round(sec * speed * TICKS_PER_SEC)) + 1    # 1배속에서 한 바퀴 틱 수
    data = make_sseq(ticks); done = []
    for i, (n, seq) in enumerate(sdat.sequences):
        if n in names and seq is not None:
            new = ss.SSEQ(data)
            new.bankID = bank_id; new.volume = 127; new.channelPressure = seq.channelPressure
            new.polyphonicPressure = seq.polyphonicPressure; new.playerID = seq.playerID
            sdat.sequences[i] = (n, new); done.append(n)
    missing = set(names) - set(done)
    assert not missing, '못 찾은 곡: %s' % missing
    return {'done': done, 'kb': len(adp) / 1024, 'sec': sec, 'play_rate': play_rate, 'timer': timer, 'bank': bank_id, 'warc': warc_id}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('rom'); ap.add_argument('out')
    ap.add_argument('--audio', required=True); ap.add_argument('--seq', required=True)
    ap.add_argument('--start', type=float, default=0); ap.add_argument('--len', type=float, default=30)
    ap.add_argument('--rate', type=int, default=11025); ap.add_argument('--speed', type=float, default=3)
    ap.add_argument('--name', default='REC')
    A = ap.parse_args()
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
    import hg1                                              # 롬 파일 바꿔 넣기는 기존 빌드와 같은 도구로(크기 그대로)
    nds = hg1.NDS(open(A.rom, 'rb').read())
    sdat = sa.SDAT(bytes(nds.get(SDAT_PATH)))

    info = add_song(sdat, A.audio, [n.strip() for n in A.seq.split(',') if n.strip()], A.start, A.len, A.rate, A.speed, A.name)
    nds.put(SDAT_PATH, sdat.save())
    open(A.out, 'wb').write(bytes(nds.d))
    print('곡 %s ← %s' % (','.join(info['done']), os.path.basename(A.audio)))
    print('  구간 %.1f~%.1f초, %dHz 모노 ADPCM %.0fKB, 1배속 재생 %.0fHz(타이머 %d), 한 바퀴 1배속 %.1f초 / %g배속 %.1f초' % (
        A.start, A.start + info['sec'], A.rate, info['kb'], info['play_rate'], info['timer'], info['sec'] * A.speed, A.speed, info['sec']))
    print('  새 뱅크 %d, 파형 묶음 %d' % (info['bank'], info['warc']))


if __name__ == '__main__':
    main()
