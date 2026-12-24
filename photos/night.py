"""밤새 이어서 하기: ① 휴지통에서 정한 폴더 것만 되살리고 나머지 비우기(empty.js) ② 오즈모 편집본 올리기(osmoup.js). 둘 다 멈추면 처음부터 다시 돌려도 남은 것만 한다
   python -I night.py <집 폴더> <되살릴 폴더> <개수> <영상 개수>      도는 동안만 PC가 절전으로 넘어가지 않게 한다. 기록: 사진분류\\밤새.log, 밤새결과.json"""
import ctypes, json, os, subprocess, sys, time
from pathlib import Path


def main(H, back, count, videos, tries=4, rest=20):
    D = H / '사진분류'; here = Path(__file__).resolve().parent; R = {'시작': time.strftime('%Y-%m-%d %H:%M:%S')}; keep = lambda: (D / '밤새결과.json').write_text(json.dumps(R, ensure_ascii=False, indent=1), encoding='utf-8'); keep()
    os.environ.setdefault('UP_STALL', '3600000')
    if os.name == 'nt': ctypes.windll.kernel32.SetThreadExecutionState(0x80000001)
    with open(D / '밤새.log', 'ab', buffering=0) as log:
        for name, a in (('휴지통', ['empty.js', '--back', back, '--count', count, '--go']), ('오즈모', ['osmoup.js', '--count', videos])):
            if name == '휴지통' and back == '-': continue      # 이미 끝난 단계는 건너뛴다
            for i in range(1, tries + 1):
                log.write(f'== {name} {i}번째 {time.strftime("%H:%M:%S")}\n'.encode()); c = subprocess.run(['node', str(here / a[0]), *a[1:], '--home', str(H)], stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, creationflags=0x08000000 if os.name == 'nt' else 0).returncode
                R[name] = {'됨': c == 0, '번째': i, '때': time.strftime('%H:%M:%S')}; keep()
                if c == 0: break
                time.sleep(rest)
    if os.name == 'nt': ctypes.windll.kernel32.SetThreadExecutionState(0x80000000)
    R['끝'] = time.strftime('%Y-%m-%d %H:%M:%S'); keep(); return R


if __name__ == '__main__': main(Path(sys.argv[1]), *sys.argv[2:5])
