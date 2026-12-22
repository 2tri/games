"""MYBOX에서 폴더째 받은 압축 파일을 푼다.  python -I unpack.py <압축.zip> <풀 폴더> [MYBOX목록.csv]
- 라이브 포토(.livephoto.zip)는 속의 사진과 영상으로 바로 푼다. 이미 있는 파일은 덮어쓰지 않는다. 압축 파일은 그대로 둔다.
- 푸는 동안 내용이 온전한지(CRC) 검사하고, 목록이 있으면 크기로 견줘 빠진 것을 센다."""
import csv, io, os, sys, time, zipfile
from collections import Counter
from pathlib import Path, PurePosixPath

PIC = {'.jpg', '.jpeg', '.png', '.heic', '.heif', '.gif', '.webp', '.bmp', '.dng', '.tif', '.tiff', '.mov', '.mp4', '.m4v', '.avi', '.3gp', '.mkv'}
BAD = str.maketrans({c: '_' for c in '<>:"|?*'})


def place(root, name):
    parts = [p.translate(BAD).rstrip(' .') for p in PurePosixPath(name.replace('\\', '/')).parts if p not in ('/', '.', '')]
    if not parts or '..' in PurePosixPath(name.replace('\\', '/')).parts: raise ValueError('이상한 이름: ' + name)
    return root.joinpath(*parts)


def save(src, info, dest, st):
    """dest에 쓴다. 같은 이름·같은 크기가 있으면 이미 푼 것으로 본다. 크기가 다르면 번호를 붙인다"""
    base, n = dest, 1
    while dest.exists():
        if dest.stat().st_size == info.file_size: st['이미 있음'] += 1; return
        n += 1; dest = base.with_name(f'{base.stem} ({n}){base.suffix}')
    dest.parent.mkdir(parents=True, exist_ok=True); part = dest.with_name(dest.name + '.푸는중')
    with src.open(info) as i, open(part, 'wb') as o:
        while b := i.read(1 << 20): o.write(b)
    if part.stat().st_size != info.file_size: raise IOError('크기가 다름')
    os.utime(part, (t := time.mktime((*info.date_time, 0, 0, -1)), t)); os.replace(part, dest); st['푼 파일'] += 1


def main(zp, out, lst=None):
    st, bad, sizes = Counter(), [], Counter(); out = Path(out)
    with zipfile.ZipFile(zp) as z:
        for f in z.infolist():
            if f.is_dir(): continue
            try:
                if f.filename.lower().endswith('.livephoto.zip'):
                    with zipfile.ZipFile(io.BytesIO(z.read(f))) as l:
                        for g in l.infolist():
                            if not g.is_dir(): save(l, g, place(out, f.filename).parent / place(Path(), PurePosixPath(g.filename).name), st)
                    st['라이브 포토'] += 1; sizes[f.file_size] += 1
                else:
                    save(z, f, place(out, f.filename), st)
                    if PurePosixPath(f.filename).suffix.lower() in PIC: sizes[f.file_size] += 1; st['사진·영상'] += 1
                    else: st['그 밖의 파일'] += 1
            except Exception as e: bad.append(f'{f.filename}: {type(e).__name__} {e}')
    print(', '.join(f'{k} {v:,}' for k, v in st.items()), '/ 문제', len(bad))
    for b in bad[:20]: print('  문제', b)
    if lst:
        with open(lst, encoding='utf-8-sig', newline='') as h: want = Counter(int(r['크기(바이트)']) for r in csv.DictReader(h))
        print(f'MYBOX 목록 {sum(want.values()):,}건 가운데 크기가 맞은 것 {sum((want & sizes).values()):,}건, 목록에 없는 것 {sum((sizes - want).values()):,}건')
    return 1 if bad else 0


if __name__ == '__main__': sys.exit(main(*sys.argv[1:4]))
