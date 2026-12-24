"""PC에서 지우기 전에 다시 볼 사진을 한 화면에 모은다. 읽기만 한다. 이 화면에는 지우는 단추가 없다
   python -I lastlook.py <집 폴더> <목록.json>     목록: [{"t": "제목", "n": "설명", "i": [{"p": 파일, "c": "글"}]}]   결과: 사진정리\\기록\\지우기전보기.html, 번호는 처음부터 이어서 붙인다"""
import importlib.util, json, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; s = importlib.util.spec_from_file_location('swapview', HERE / 'swapview.py'); V = importlib.util.module_from_spec(s); s.loader.exec_module(V); e = V.html.escape


def main(H, L):
    rec = H / '사진정리' / '기록'; out = rec / '지우기전보기'; out.mkdir(parents=True, exist_ok=True); n = 0; B = []; miss = 0
    for g in L:
        F = []
        for x in g['i']:
            n += 1; p = Path(x['p']); z = p.stat().st_size; t = out / V.J.key(p, z); t = t.with_suffix('.jpg'); ok = V.big(p, t); miss += not ok; w, h = V.dim(p)
            F.append(f'<figure>{f"""<img src="지우기전보기/{e(t.name)}" alt="">""" if ok else "<p>그림을 열지 못했습니다.</p>"}<figcaption><b>{n}번</b> · {e(x["c"])}<br>{w}×{h}, {V.mb(z)} <a href="{e(p.resolve().as_uri())}" target=_blank>원본 보기</a></figcaption></figure>')
        B.append(f'<h2>{e(g["t"])}</h2><p>{e(g["n"])}</p><div class=g>{"".join(F)}</div>')
    f = rec / '지우기전보기.html'; f.write_text(f'<!DOCTYPE html><html lang=ko><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>지우기 전에 볼 사진</title><style>{V.CSS}.g{{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px;align-items:start}}.g figure{{margin:0}}.g img{{width:100%;height:auto;display:block}}</style><h1>지우기 전에 볼 사진 {n}장</h1><p>남기고 싶은 사진이 있으면 번호를 클로드에게 알려 주세요. 이 화면에는 지우는 단추가 없습니다.</p>{"".join(B)}</html>', encoding='utf-8')
    print(f'{n}장, 그림 없는 것 {miss} | 만듦: {f}'); return f


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text(encoding='utf-8')))
