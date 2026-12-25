"""오즈모 받기 줄 세우기: 앞에서 돌고 있는 받기가 끝나면 이어서 고른 것을 받고, 모두 있는지 견준다. 덜 받았으면 다시 한다(모두 3번까지). 카메라는 읽기만 한다
   python -I osmoq.py <앞 프로그램 번호, 없으면 0> <카메라 드라이브> <받을 폴더> <고른 것>        기록: 받기.log, 받기결과.json"""
import json, os, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); import osmo


def wait(pid):
    if not pid: return
    if os.name == 'nt':
        import ctypes; from ctypes import wintypes as w; k = ctypes.WinDLL('kernel32'); k.OpenProcess.restype = w.HANDLE; k.WaitForSingleObject.argtypes = [w.HANDLE, w.DWORD]
        h = k.OpenProcess(0x00100000, False, pid); h and k.WaitForSingleObject(h, 0xFFFFFFFF); return
    while os.path.exists(f'/proc/{pid}'): time.sleep(.2)


def lack(src, dst, only):
    have = {p.name.lower(): p for p in (Path(src) / 'DCIM').rglob('*') if p.is_file()}; out = []
    for x in only.split(','):
        g = [p for n, p in have.items() if n.endswith('_' + x.lower().replace('.', '_d.'))]; q = Path(dst) / g[0].relative_to(Path(src) / 'DCIM') if g else None
        if not g or not q.is_file() or q.stat().st_size != g[0].stat().st_size: out.append(x)
    return out


def main(pid, src, dst, only, rest=30):
    wait(int(pid)); R = Path(dst) / '받기결과.json'
    for i in range(1, 4):
        osmo.main(src, dst, only); l = lack(src, dst, only); R.write_text(json.dumps({'때': time.strftime('%Y-%m-%d %H:%M:%S'), '번째': i, '고른것': len(only.split(',')), '없는것': l}, ensure_ascii=False), encoding='utf-8')
        if not l: break
        time.sleep(rest)


if __name__ == '__main__': main(*sys.argv[1:5])
