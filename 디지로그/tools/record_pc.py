#!/usr/bin/env python3
"""컴퓨터에서 나오는 소리(스피커·헤드폰 출력)를 녹음해 디지로그/음악/ 에 mp3 로 저장한다.
음악/녹음하기.bat 을 더블클릭하면 실행된다. 곡 이름 입력 → 노래 틀기 → 끝나면 Enter."""
import os, shutil, sys, threading, subprocess, tempfile, wave, warnings
import numpy as np
import soundcard as sc

warnings.filterwarnings('ignore')
HERE = os.path.dirname(os.path.abspath(__file__)); MUSIC = os.path.join(os.path.dirname(HERE), '음악')
FF = shutil.which('ffmpeg') or r'C:\Users\skagn\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.0.2-full_build\bin\ffmpeg.exe'
RATE = 48000


def main():
    os.makedirs(MUSIC, exist_ok=True)
    sp = sc.default_speaker()
    mic = sc.get_microphone(id=str(sp.name), include_loopback=True)
    print('녹음할 소리: %s (지금 소리가 나오는 곳)' % sp.name)
    print('장면을 앞에 붙이면 그 자리에 들어가요: 시작_ 메뉴_ 마을_ 들판_ 어둠_ 전투_ 보스_ 최종_ 회복_ 만남_')
    name = input('곡 이름 (예: 전투_Brave Heart): ').replace('﻿', '').strip() or '녹음'
    for c in '\\/:*?"<>|':
        name = name.replace(c, '_')
    input('Enter 를 누르면 녹음을 시작해요. 시작한 뒤 노래를 트세요...')
    chunks = []; stop = threading.Event()

    def rec():
        with mic.recorder(samplerate=RATE, channels=2) as r:
            while not stop.is_set():
                chunks.append(r.record(numframes=RATE // 10))
    t = threading.Thread(target=rec, daemon=True); t.start()
    print('● 녹음 중... 노래가 끝나면 Enter')
    input()
    stop.set(); t.join()
    x = np.concatenate(chunks) if chunks else np.zeros((1, 2))
    peak = float(np.abs(x).max())
    sec = len(x) / RATE
    if peak < 1e-3:
        print('소리가 거의 안 잡혔어요. 노래가 이 PC 의 %s 로 나오고 있었는지 확인해 주세요.' % sp.name)
    tmp = os.path.join(tempfile.gettempdir(), 'digilog_rec.wav')
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
    out = os.path.join(MUSIC, name + '.mp3'); n = 2
    while os.path.exists(out):
        out = os.path.join(MUSIC, '%s (%d).mp3' % (name, n)); n += 1
    subprocess.run([FF, '-y', '-v', 'error', '-i', tmp, '-b:a', '192k', out], check=True)
    os.remove(tmp)
    print('저장했어요: %s (%.0f초)' % (out, sec))


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--test':
        sp = sc.default_speaker(); mic = sc.get_microphone(id=str(sp.name), include_loopback=True)
        with mic.recorder(samplerate=RATE, channels=2) as r:
            x = r.record(numframes=RATE // 2)
        print('시험 녹음', x.shape, '최대', float(np.abs(x).max()))
    else:
        main()
        input('Enter 를 누르면 창이 닫혀요.')
