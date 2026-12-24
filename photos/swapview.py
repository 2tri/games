"""마지막에 올린 사진과, 더 좋은 것으로 바꾼 사진을 눈으로 보는 화면을 만든다. 사진은 읽기만 한다. 이 화면에는 지우는 단추가 없다
python -I swapview.py <사진정리 폴더> <사진분류 폴더> <폴더,폴더…>      폴더: 보여 줄 것만(예: 2_폰사진/2020/2020-01). 적지 않으면 더한 것 모두
결과: 기록\\바꾼사진보기.html (그림은 기록\\바꾼사진보기 폴더)"""
import html, importlib.util, json, subprocess, sys, unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageOps

HERE = Path(__file__).resolve().parent
def mod(n): s = importlib.util.spec_from_file_location(n, HERE / (n + '.py')); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
J = mod('junk'); S = J.mod('similar'); low = lambda s: unicodedata.normalize('NFC', str(s)).replace('\\', '/').lower()
mb = lambda z: f'{z / 1e6:.1f}MB' if z >= 1e5 else f'{max(1, round(z / 1e3))}KB'
CSS = '''*{box-sizing:border-box}body{margin:0 auto;max-width:1280px;padding:20px 16px 80px;font:16px/1.55 "Noto Sans KR","Malgun Gothic",sans-serif;color:#111;background:#fff;word-break:keep-all}h1{font-size:30px;line-height:1.25;margin:0 0 8px}h2{font-size:22px;margin:36px 0 4px}h3{font-size:16px;margin:22px 0 8px}nav a{display:inline-block;margin:6px 10px 6px 0;padding:8px 14px;border:2px solid #111;color:#111;text-decoration:none}.p{border-top:1px solid #ccc;padding:14px 0 18px}.p>b{font-size:20px}.two{display:flex;flex-wrap:wrap;gap:16px;margin-top:8px}.two figure{flex:1 1 340px;margin:0;max-width:600px}.two img{width:100%;height:440px;object-fit:contain;background:#eee;display:block}figcaption{font-size:15px;margin-top:6px}.l{display:flex;flex-wrap:wrap;gap:10px}.l figure{margin:0;width:200px;font-size:13px}.l img,.l i{width:200px;height:200px;object-fit:contain;background:#eee;display:block}.l figcaption{font-size:13px;overflow-wrap:anywhere}.no{color:#c40024;font-weight:700}a{color:#0645ad}'''


def big(p, t):
    """긴 쪽 900칸 그림. 이미 있으면 다시 쓴다"""
    if t.exists(): return True
    try:
        if p.suffix.lower() in ('.heic', '.heif'):
            w, h = S.heic_size(p); sc = 'scale=900:900:force_original_aspect_ratio=decrease'
            for how in (['-filter_complex', '[0:g:0]' + sc], ['-vf', sc]):
                q = t.with_name(t.stem + '.tmp.jpg'); x = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(p), *how, '-frames:v', '1', '-q:v', '3', str(q)], stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
                if x.returncode or not q.exists(): continue
                with Image.open(q) as im: ok = not w or abs(min(im.size) / max(im.size) - min(w, h) / max(w, h)) < .02
                if ok: q.replace(t); return True
                q.unlink()
        elif p.suffix.lower() in J.VID: subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-ss', '0', '-i', str(p), '-frames:v', '1', '-vf', 'scale=900:900:force_original_aspect_ratio=decrease', str(t)], stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
        else:
            with Image.open(p) as im: im.draft('RGB', (1800, 1800)); im = ImageOps.exif_transpose(im).convert('RGB'); im.thumbnail((900, 900)); im.save(t, quality=85)
    except Exception: pass
    return t.exists()
def dim(p):
    try:
        if p.suffix.lower() in ('.heic', '.heif'): return S.heic_size(p)
        with Image.open(p) as im: return im.size
    except Exception: return 0, 0


def main(root, D, only=''):
    root, D = Path(root), Path(D); rec = root / '기록'; out = rec / '바꾼사진보기'; out.mkdir(exist_ok=True); th = rec / '비슷한사진' / '축소판'; th.mkdir(parents=True, exist_ok=True)
    f = sorted(rec.glob('더하기기록_*.json'))[-1]; R = json.loads(f.read_text(encoding='utf-8')); mv = {low(m['from']): m['to'] for m in json.loads((rec / f.name.replace('더하기', '이동')).read_text(encoding='utf-8'))['moves']}; back = {low(b): a for a, b in mv.items()}
    M = json.loads((D / 'MYBOX남은목록.json').read_text(encoding='utf-8')); box = {low('/'.join(x['p'])): x['z'] for x in M}
    def have(r, z): return any(box.get(low('사진정리/' + k)) == z for k in (r, '라이브영상/' + r.split('/', 1)[-1]))
    rows = []
    for i, o in enumerate(R['out'], 1):
        a, b = Path(mv[low(root / o['old'])]), Path(mv[low(o['neu'])]); rows.append((i, o, a, b, out / f'{i:02d}_옛것.jpg', out / f'{i:02d}_새것.jpg'))
    want = [low(x) for x in only.split(',') if x]; L = [x for x in R['add'] if not want or low(x['r']).rsplit('/', 1)[0] in want]
    def small(x):
        p = root / x['r']; t = th / J.key(back.get(low(p), p), x['z']); return t if t.exists() else J.thumb(p, th, S)      # 옮기기 전 이름으로 만들어 둔 축소판이 있으면 다시 쓴다
    with ThreadPoolExecutor(8) as ex: list(ex.map(lambda r: (big(r[2], r[4]), big(r[3], r[5])), rows)); T = list(ex.map(small, L))
    e = html.escape; rel = lambda t: '바꾼사진보기/' + t.name; ok = [have(x['r'], x['z']) for x in L]; n2 = 0; H = []
    for i, o, a, b, ta, tb in rows:
        (w1, h1), (w2, h2) = dim(a), dim(b); y = have(Path(b).relative_to(root).as_posix(), b.stat().st_size); n2 += y; z1, z2 = a.stat().st_size, b.stat().st_size; pic = lambda t: f'<img src="{e(rel(t))}" alt="">' if t.exists() else '<p>그림을 열지 못했습니다. 아래 「원본 보기」를 눌러 주세요.</p>'
        H.append(f'<div class=p><b>{i}번</b> · {e(o["old"].rsplit("/", 1)[0])}<div class=two><figure>{pic(ta)}<figcaption><b>옛 사진</b>(휴지통으로 보낼 것)<br>{w1}×{h1}, {mb(z1)}<br>{e(a.name)} <a href="{e(a.resolve().as_uri())}" target=_blank>원본 보기</a></figcaption></figure><figure>{pic(tb)}<figcaption><b>새 사진</b>(남길 것) · {"MYBOX에 있음" if y else "<span class=no>MYBOX에 안 보임</span>"}<br>{w2}×{h2}, {mb(z2)}<br>{e(b.name)} <a href="{e(b.resolve().as_uri())}" target=_blank>원본 보기</a></figcaption></figure></div></div>')
        print(f'{i}번 옛 {w1}x{h1} {mb(z1)} {a.suffix} → 새 {w2}x{h2} {mb(z2)} {b.suffix} | {"MYBOX에 있음" if y else "MYBOX에 안 보임"} | {o["old"].rsplit("/", 1)[0]}')
    G = {}
    for x, t, y in zip(L, T, ok): G.setdefault(x['r'].rsplit('/', 1)[0], []).append((x, t, y))
    K = ''.join(f'<h3>{e(g)} · {len(v)}개</h3><div class=l>' + ''.join(f'<figure><a href="{e((root / x["r"]).resolve().as_uri())}" target=_blank>' + (f'<img loading=lazy src="비슷한사진/축소판/{t.name}" alt="">' if t else '<i></i>') + f'</a><figcaption>{"" if y else "<span class=no>MYBOX에 안 보임</span> "}{"영상 " if Path(x["r"]).suffix.lower() in J.VID else ""}{e(Path(x["r"]).name[:26])} {mb(x["z"])}</figcaption></figure>' for x, t, y in v) + '</div>' for g, v in sorted(G.items()))
    s = f'<!DOCTYPE html><html lang=ko><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>올린 사진 보기</title><style>{CSS}</style><h1>마지막에 올린 {len(L)}개와 바꾼 사진 {len(rows)}장</h1><p>마지막에 올린 {len(L)}개 가운데 MYBOX에 이름과 크기가 맞게 있는 것은 <b>{sum(ok)}개</b>입니다. {"빠진 것은 없습니다." if all(ok) else f"<span class=no>안 보이는 것이 {len(ok) - sum(ok)}개 있습니다.</span>"} 이 화면은 보기만 합니다.</p><nav><a href="#a">바꾼 사진 {len(rows)}장</a><a href="#b">올린 {len(L)}개</a></nav><h2 id=a>바꾼 사진 {len(rows)}장</h2><p>왼쪽 옛 사진을 MYBOX 휴지통으로 보내려고 합니다. 남기고 싶은 옛 사진이 있으면 번호를 알려 주세요.</p>{"".join(H)}<h2 id=b>마지막에 올린 {len(L)}개</h2>{K}</html>'
    p = rec / '바꾼사진보기.html'; p.write_text(s, encoding='utf-8'); print(f'마지막에 올린 것 {len(L)}개 가운데 MYBOX에 있음 {sum(ok)}개 | 바꾼 새 사진 {n2}/{len(rows)}개 있음 | 그림 없는 것 {sum(t is None for t in T)}개'); [print('  안 보임:', x['r']) for x, y in zip(L, ok) if not y]; print('만듦:', p); return p


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(*sys.argv[1:4])
