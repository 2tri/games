"""웨딩 사진에서 비슷한 컷끼리 묶고 묶음마다 또렷한 것을 먼저 골라 둔 화면을 만든다. 사진은 읽기만 한다.
python -I wedding.py <웨딩 폴더> <기록 폴더> [초]      초 안에 못 끝내면 멈추고, 다시 돌리면 이어서 한다
- 또렷함과 밝기만 본다. 눈을 감았는지, 표정이 좋은지는 가리지 못하므로 사람이 고른다"""
import csv, hashlib, html, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps

EXT = {'.jpg', '.jpeg', '.png'}; Image.MAX_IMAGE_PIXELS = None


def one(p, th):
    z = p.stat().st_size; t = th / (hashlib.sha1(f'{p}|{z}'.encode()).hexdigest()[:20] + '.jpg')
    with Image.open(p) as im:
        ex = im.getexif(); i = ex.get_ifd(0x8769); s = str(i.get(0x9003) or ''); w, h = im.size; cam = str(ex.get(0x110) or '').strip('\0 ')
        try: when = datetime.strptime(s[:19], '%Y:%m:%d %H:%M:%S').timestamp() + float('0.' + (''.join(c for c in str(i.get(0x9291) or '') if c.isdigit()) or '0'))
        except ValueError: when = None
        im.draft('RGB', (1500, 1500)); im = ImageOps.exif_transpose(im).convert('RGB'); im.thumbnail((1500, 1500))
    g = np.asarray(im.convert('L'), dtype=np.float32); d = np.abs(g[1:-1, 1:-1] * 4 - g[:-2, 1:-1] - g[2:, 1:-1] - g[1:-1, :-2] - g[1:-1, 2:]); H, W = (d.shape[0] // 12) * 12, (d.shape[1] // 12) * 12
    tile = np.sort(d[:H, :W].reshape(12, H // 12, 12, W // 12).mean((1, 3)).ravel()); sharp = float(tile[-22:].mean())      # 배경이 흐린 사진도 있어 가장 또렷한 칸들만 본다
    clip = float((g > 252).mean()), float((g < 6).mean()); b = np.asarray(im.convert('L').resize((17, 16), Image.LANCZOS), dtype=np.int16); bits = np.packbits((b[:, 1:] > b[:, :-1]).ravel()).tobytes().hex()
    if not t.exists(): im.thumbnail((440, 440)); im.save(t, quality=82)
    return dict(p=str(p), z=z, t=t.name, when=when, w=w, h=h, cam=cam, sharp=round(sharp, 3), clip=[round(c, 4) for c in clip], mean=round(float(g.mean()), 1), bits=bits)


far = lambda a, b: (int(a, 16) ^ int(b, 16)).bit_count()
def group(L):
    """찍은 순서대로 보며 바로 앞 컷과 비슷하면 같은 묶음. 묶음의 첫 컷과도 견줘 줄줄이 이어지지 않게 한다"""
    L.sort(key=lambda x: (str(Path(x['p']).parent), x['cam'], x['when'] or 0, x['p'])); G = []
    for x in L:
        a = G[-1][-1] if G else None; near = a and Path(a['p']).parent == Path(x['p']).parent and a['cam'] == x['cam'] and (abs((x['when'] or 0) - (a['when'] or 0)) <= 20)
        if near and far(a['bits'], x['bits']) <= 52 and far(G[-1][0]['bits'], x['bits']) <= 72: G[-1].append(x)
        else: G.append([x])
    return G


def score(v):
    m = max(x['sharp'] for x in v) or 1
    for x in v: x['s'] = x['sharp'] / m - 1.5 * min(.3, x['clip'][0]) - .8 * min(.3, x['clip'][1])
    return max(v, key=lambda x: (x['s'], x['z']))


PAGE = r'''<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>웨딩 고르기</title><style>*{box-sizing:border-box}body{margin:0 auto;max-width:1500px;padding:20px 16px 110px;font:16px/1.5 "Noto Sans KR","Malgun Gothic",sans-serif;color:#111;background:#fff;word-break:keep-all}h1{margin:0 0 6px;font-size:30px}nav{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}button{font:inherit;min-height:44px;padding:8px 14px;border:2px solid #111;background:#fff;color:#111;cursor:pointer}nav button[aria-pressed=true],button.k{background:#111;color:#fff}section{border-top:1px solid #ccc;padding:12px 0}section p{margin:0 0 8px;color:#555}.l{display:flex;flex-wrap:wrap;gap:10px}figure{margin:0;font-size:13px;color:#555}figure button{display:block;padding:0;border:4px solid #ddd;background:#eee;position:relative;min-height:0}figure img{height:260px;display:block;opacity:.5}figure button[aria-pressed=true]{border-color:#0a6b2d}figure button[aria-pressed=true] img{opacity:1}figure button[aria-pressed=true]:after{content:"고름";position:absolute;left:0;bottom:0;background:#0a6b2d;color:#fff;font-weight:700;padding:2px 10px}figcaption a{color:#111}footer{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:3px solid #111;padding:12px 16px;display:flex;flex-wrap:wrap;gap:10px;align-items:center}footer span{flex:1;min-width:200px}</style>
<h1>웨딩 고르기</h1><p>비슷한 컷끼리 묶고, 묶음마다 가장 또렷한 한 장을 먼저 골라 두었습니다. 사진을 누르면 고르거나 풀 수 있습니다. 눈을 감았는지, 표정이 좋은지는 프로그램이 가리지 못하니 직접 봐 주세요. <b>이 화면은 목록만 저장하고 사진은 건드리지 않습니다.</b></p><nav id="n"></nav><main id="m"></main><footer><span id="s" aria-live="polite"></span><button id="b">이전</button><button id="f">다음</button><button class="k" id="v">목록 저장</button></footer>
<script>const D=__DATA__,KEY='웨딩고르기1',N=40,$=i=>document.getElementById(i),all=D.flatMap(t=>t.g.flatMap(g=>g.map(x=>x.p)));let on;try{on=new Set(JSON.parse(localStorage.getItem(KEY)||'x'))}catch(e){on=new Set(D.flatMap(t=>t.g.flatMap(g=>g.filter(x=>x.b).map(x=>x.p))))}let c=0,pg=0;
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify([...on]))}catch(e){}const t=D[c],q=Math.ceil(t.g.length/N);$('s').textContent=`고른 것 ${all.filter(p=>on.has(p)).length.toLocaleString()}장 / ${all.length.toLocaleString()}장 · ${pg+1} / ${q}쪽`;$('b').disabled=!pg;$('f').disabled=pg>=q-1;[...$('n').children].forEach((b,i)=>b.setAttribute('aria-pressed',i===c))};
const show=()=>{const m=$('m');m.textContent='';D[c].g.slice(pg*N,pg*N+N).forEach(g=>{const s=document.createElement('section'),p=document.createElement('p'),l=document.createElement('div');l.className='l';p.textContent=`${g[0].a||'찍은 시각 없음'} · 비슷한 컷 ${g.length}장`;for(const x of g){const f=document.createElement('figure'),b=document.createElement('button'),k=document.createElement('figcaption');b.setAttribute('aria-pressed',on.has(x.p));b.setAttribute('aria-label',x.f);b.append(Object.assign(new Image,{src:'웨딩/축소판/'+x.t,loading:'lazy',alt:''}));b.onclick=()=>{on.has(x.p)?on.delete(x.p):on.add(x.p);b.setAttribute('aria-pressed',on.has(x.p));save()};k.append(Object.assign(document.createElement('a'),{href:x.u,target:'_blank',textContent:'크게 보기'}),x.b?' · 가장 또렷함':'');f.append(b,k);l.append(f)}s.append(p,l);m.append(s)});save();scrollTo(0,0)};
D.forEach((t,i)=>{const b=document.createElement('button');b.textContent=`${t.t} ${t.g.length}묶음`;b.onclick=()=>{c=i;pg=0;show()};$('n').append(b)});$('b').onclick=()=>{pg--;show()};$('f').onclick=()=>{pg++;show()};
$('v').onclick=()=>{const d=new Date,z=n=>String(n).padStart(2,'0'),v=all.filter(p=>on.has(p)),a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff파일\r\n'+v.map(p=>'"'+p.replace(/"/g,'""')+'"').join('\r\n')+'\r\n'],{type:'text/csv'}));a.download=`웨딩고름_${d.getFullYear()}${z(d.getMonth()+1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}.csv`;a.click();$('s').textContent=`다운로드 폴더에 저장했습니다: ${a.download} (${v.length}장)`};show()</script></html>'''


def main(src, rec, limit=0):
    t0 = time.time(); until = t0 + float(limit) if limit else None; src, rec = Path(src), Path(rec); th = rec / '웨딩' / '축소판'; th.mkdir(parents=True, exist_ok=True); keep = rec / '웨딩' / '읽은것.jsonl'; had = {}
    if keep.exists():
        for l in open(keep, encoding='utf-8'):
            try: x = json.loads(l); had[(x['p'], x['z'])] = x
            except ValueError: pass
    ps = [p for p in sorted(src.rglob('*')) if p.is_file() and p.suffix.lower() in EXT]; L, bad, left = [], [], 0
    def go(p):
        x = had.get((str(p), p.stat().st_size))
        if x and (th / x['t']).exists(): return x, False
        if until and time.time() > until: return None, False
        try: return one(p, th), True
        except Exception as e: return (p, e), False
    with ThreadPoolExecutor(10) as ex, open(keep, 'a', encoding='utf-8') as f:
        for n, (r, new) in enumerate(ex.map(go, ps), 1):
            if r is None: left += 1
            elif isinstance(r, tuple): bad.append(r)
            else:
                L.append(r)
                if new: f.write(json.dumps(r, ensure_ascii=False) + '\n')
            if n % 1000 == 0: print(f'{n:,} / {len(ps):,}  {time.time() - t0:.0f}초', flush=True)
    if left: print(f'시간이 다 되어 멈춤: {left:,}장 남음. 다시 돌리면 이어서 한다'); return 3
    G = group(L); tab = {}; best = 0
    for v in G:
        b = score(v); best += 1; k = Path(v[0]['p']).relative_to(src).parts[0]; tab.setdefault(k, []).append([dict(p=x['p'], f=Path(x['p']).name, t=x['t'], u=Path(x['p']).resolve().as_uri(), b=x is b, a=datetime.fromtimestamp(x['when']).strftime('%m월 %d일 %H:%M:%S') if x['when'] else '') for x in v])
    (rec / '웨딩고르기.html').write_text(PAGE.replace('__DATA__', json.dumps([dict(t=k, g=v) for k, v in tab.items()], ensure_ascii=False).replace('</', '<\\/')), encoding='utf-8')
    for k, v in tab.items():
        n = [len(g) for g in v]; print(f'{k}: {sum(n):,}장, {len(n):,}묶음, 한 장뿐인 묶음 {n.count(1):,}, 가장 큰 묶음 {max(n)}장, 찍은 시각 없는 것 {sum(not x["a"] for g in v for x in g):,}')
    print(f'모두 {len(L):,}장 → 묶음마다 한 장이면 {best:,}장, 못 연 것 {len(bad)}장, {time.time() - t0:.0f}초\n만듦: {rec / "웨딩고르기.html"}'); return 0


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); sys.exit(main(*sys.argv[1:4]))
