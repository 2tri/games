"""오즈모 영상 가르기: 편집할 것 / 지워도 되는 것 / 원본 그대로 둘 것. 영상과 그림은 읽기만 하고, 지우거나 옮기지 않는다
python -I osmopick.py 모음판 <오즈모고르기 폴더> <만들 PDF> [번호,번호…]      영상마다 장면 5장을 한 줄로 놓은 모음판과, 밝기·또렷함·움직임 숫자
python -I osmopick.py 화면 <오즈모고르기 폴더> <PC에 받은 폴더> <카메라 드라이브> <MYBOX 남은 바이트>      판정.txt(번호 E/D/K 까닭), 묶음.txt(처음-끝 제목)로 「오즈모영상정하기.html」을 만든다. 정한 것은 목록(CSV)으로만 저장된다"""
import json, sys, site
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
try: from PIL import Image, ImageDraw, ImageFont, ImageOps
except ImportError: sys.path.append(site.getusersitepackages()); from PIL import Image, ImageDraw, ImageFont, ImageOps
import numpy as np


def scenes(B):
    ix = defaultdict(list)
    for p in (B / '그림').glob('*.jpg'): n, _, t = p.stem.partition('_'); ix[n].append((int(t) / 10, p))
    return {n: sorted(v) for n, v in ix.items()}


def font(z):
    for f in (r'C:\Windows\Fonts\malgunbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        if Path(f).exists(): return ImageFont.truetype(f, z)
    return ImageFont.load_default()


def pick(v, k): return v if len(v) <= k else [v[round((i + .5) * (len(v) - 1) / k)] for i in range(k)]


def stat(v):
    """어두운 장면 비율, 또렷함(가운데 값), 이웃 장면 차이(가운데 값). 10초 간격이라 움직임은 어림이다"""
    A = []
    for _, p in v:
        with Image.open(p) as im: A.append(np.asarray(im.convert('L').resize((160, 160)), dtype=np.float32))
    lap = [float((np.abs(np.diff(a, axis=0)).mean() + np.abs(np.diff(a, axis=1)).mean())) for a in A]; d = [float(np.abs(a - b).mean()) for a, b in zip(A, A[1:])]
    return round(100 * sum(a.mean() < 35 for a in A) / len(A)), round(float(np.median(lap)), 1), round(float(np.median(d))) if d else -1


def sheet(B, out, only=None, lim=2_300_000):
    L = {v['no']: v for v in json.loads((B / '영상목록.json').read_text(encoding='utf-8'))}; ix = scenes(B); N = [n for n in (only or L) if n in L]; F = font(17); W, H, R, C = 778, 130, 12, 2
    def row(n):
        im = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(im); v = L[n]; s = v['sec'] or 0; x = 0; d.rectangle((0, 0, W, 19), fill=(225, 232, 242)); d.text((3, -3), f"{n} {v['day'][2:]} {v['at']} {int(s // 60)}:{int(s % 60):02d}", 'black', font=F)
        for t, p in pick(ix.get(n, []), 5):
            with Image.open(p) as q: q = ImageOps.contain(q.convert('RGB'), (154, 109))
            im.paste(q, (x, 20)); x += q.width + 2
        return im
    with ThreadPoolExecutor(6) as ex: I = list(ex.map(row, N)); S = list(ex.map(lambda n: stat(ix[n]) if ix.get(n) else None, N))
    P = []
    for i in range(0, len(I), R * C):
        g = I[i:i + R * C]; M = Image.new('RGB', (W * C + 4, H * min(R, len(g))), 'white')
        for j, im in enumerate(g): M.paste(im, (j // R * (W + 4), j % R * H))
        P.append(M)
    for q in (72, 62, 54, 46, 40, 34):
        x = [y.copy() for y in P]; x[0].save(out, save_all=True, append_images=x[1:], quality=q, resolution=100)
        if out.stat().st_size < lim: break
    print(f'모음판 {out} {len(P)}쪽 {out.stat().st_size / 1e6:.2f}MB 화질 {q}, 영상 {len(N)}개, 그림 없는 것 {[n for n in N if not ix.get(n)]}'); print('번호 초 MB 장수 어두운% 또렷함 움직임')
    print(' / '.join(f"{n} {L[n]['sec'] or 0:.0f} {(L[n].get('mp4_size') or L[n].get('lrf_size') or 0) / 1e6:.0f} {len(ix.get(n, []))} {' '.join(map(str, s or ()))}" for n, s in zip(N, S)))


PAGE = r"""<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>오즈모 영상 정하기</title>
<style>:root{--r:#c40024;--g:#5b5b5b}[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0 auto;max-width:1280px;padding:20px 16px 150px;font:16px/1.5 "Noto Sans KR","Malgun Gothic",sans-serif;color:#111;background:#fff;word-break:keep-all}h1{font-size:32px;line-height:1.2;margin:0 0 8px}h2{font-size:20px;margin:0}ul{margin:0;padding-left:20px}button{font:inherit;min-height:44px;padding:6px 16px;border:2px solid #111;background:#fff;color:#111;cursor:pointer}button:focus-visible,input:focus-visible{outline:3px solid #0a58ca;outline-offset:2px}nav{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 10px}nav button[aria-pressed=true],.k{background:#111;color:#fff}label.o{display:inline-flex;gap:8px;align-items:center;min-height:44px}label.o input{width:20px;height:20px}section{border-top:3px solid #111;margin-top:26px;padding-top:12px}section>header{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between}article{border-top:1px solid #ccc;margin-top:14px;padding-top:12px}article h3{font-size:17px;margin:0}article p{margin:2px 0 8px}.n{color:var(--g);font-weight:400;font-size:15px}.s{display:flex;gap:4px;overflow-x:auto;padding-bottom:4px}.s button{padding:0;border:0;min-height:0;flex:none;position:relative;background:#eee;height:138px}.s img{height:138px;width:auto;display:block}.y button,.y img{height:236px}.s span{position:absolute;left:0;bottom:0;background:#111;color:#fff;font-size:13px;line-height:1.5;padding:0 6px}video{display:block;max-width:100%;max-height:70vh;margin:6px 0;background:#000}.c{display:flex;flex-wrap:wrap;gap:8px 24px;align-items:center;margin-top:8px}.c div{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.c b{font-weight:400;color:var(--g);font-size:15px}.c button{min-width:84px;border-width:1px}.c button.h{border:2px dashed #111}.c button[aria-pressed=true]{background:#111;color:#fff;border:2px solid #111}.c button.x[aria-pressed=true]{background:var(--r);border-color:var(--r)}.c input{font:inherit;min-height:44px;padding:6px 10px;border:1px solid #777;width:min(340px,100%)}.e{color:var(--r);overflow-wrap:anywhere}footer{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:3px solid #111;padding:10px 16px;display:flex;flex-wrap:wrap;gap:6px 24px;align-items:center;justify-content:center}footer span{font-variant-numeric:tabular-nums}.w{color:var(--r);font-weight:700}@media(min-width:601px){.s{flex-wrap:wrap}}@media(max-width:600px){h1{font-size:26px}.s button,.s img{height:104px}.y button,.y img{height:170px}footer{font-size:14px;gap:4px 14px}body{padding-bottom:210px}}</style>
<h1>오즈모 영상 정하기</h1><ul><li>영상마다 어떻게 할지 누르면 정해집니다. <b>점선은 추천일 뿐, 누르기 전에는 정한 것이 아닙니다.</b></li><li>장면 그림을 누르면 그 자리부터 재생됩니다.</li><li>「MYBOX」는 올릴 것(편집은 편집한 영상만), 「보관만」은 PC나 외장 SSD에만 둘 것입니다.</li><li>이 화면은 아무것도 지우거나 올리지 않습니다. 다 정하면 「목록 저장」을 눌러 주세요.</li></ul>
<nav id="n"></nav><label class="o"><input type="checkbox" id="f">아직 안 정한 것만 보기</label><main id="m"></main>
<footer><span id="a" aria-live="polite"></span><span id="b"></span><button class="k" id="v">목록 저장</button></footer>
<script>const V=__DATA__,FREE=__FREE__,KEY='오즈모정하기1',H={E:'편집',D:'지움',K:'원본 그대로'},P={M:'MYBOX',P:'보관만'},T=[['E','편집할 후보'],['D','지워도 되는 후보'],['K','원본 그대로 둘 후보']],$=i=>document.getElementById(i),el=(t,o={},...c)=>{const e=Object.assign(document.createElement(t),o);e.append(...c);return e};let S={},cur='E';try{S=JSON.parse(localStorage.getItem(KEY))||{}}catch(e){}
const gb=z=>z>=1e9?(z/1e9).toFixed(1)+'GB':Math.round(z/1e6)+'MB',mm=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'),sum=l=>l.reduce((a,x)=>a+x.z,0),num=n=>n.toLocaleString('ko-KR');
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}const d=V.filter(x=>S[x.n]),q=h=>d.filter(x=>S[x.n].h===h),box=q('K').filter(x=>S[x.n].p==='M'),z=sum(box);$('a').textContent=`정한 것 ${num(d.length)} / ${num(V.length)}개 · 편집 ${q('E').length} · 지움 ${q('D').length} (${gb(sum(q('D')))}) · 원본 ${q('K').length}`;$('b').textContent=`MYBOX에 넣을 원본 ${gb(z)} / 남은 자리 ${gb(FREE)}`+(z>FREE?' 넘침':'');$('b').className=z>FREE?'w':'';[...$('n').children].forEach((b,i)=>{const l=V.filter(x=>x.h===T[i][0]);b.textContent=`${T[i][1]} ${l.filter(x=>S[x.n]).length} / ${l.length}`;b.setAttribute('aria-pressed',T[i][0]===cur)})}
const set=(x,h,p)=>{const o=S[x.n]||{};S[x.n]={h,p:h==='D'?'':p||o.p||x.b,m:o.m||''}};
function paint(a,x){const o=S[x.n];a.querySelectorAll('[data-h]').forEach(b=>{b.setAttribute('aria-pressed',!!o&&o.h===b.dataset.h);b.classList.toggle('h',!o&&x.h===b.dataset.h)});a.querySelector('.q').hidden=!!o&&o.h==='D';a.querySelectorAll('[data-p]').forEach(b=>{b.setAttribute('aria-pressed',!!o&&o.p===b.dataset.p);b.classList.toggle('h',!o&&x.p===b.dataset.p)});a.querySelector('.t').hidden=!(o&&o.h==='E')}
function play(a,x,t,src,mute){const w=a.querySelector('.v');document.querySelectorAll('video').forEach(v=>{v.pause();v.removeAttribute('src');v.remove()});w.textContent='';const v=el('video',{controls:true,src:src||x.u});v.addEventListener('loadedmetadata',()=>{v.currentTime=Math.min(t,v.duration||t)});const bad=()=>{w.textContent='';w.append(el('p',{className:'e'},'여기서는 재생되지 않습니다. 아직 받는 중이면 다 받은 뒤 다시 눌러 주세요. VLC로 열 때: '+(src?decodeURI(src):x.f)))};v.addEventListener('error',bad);v.addEventListener('loadeddata',()=>{if(!v.videoWidth)bad()});w.append(v);v.play().catch(()=>{})}
function card(x){const a=el('article'),s=el('div',{className:x.y?'s y':'s'}),k=(o,d,c)=>{const b=el('button',{type:'button',className:c||''},o);Object.assign(b.dataset,d);return b};a.dataset.n=x.n;a.append(el('h3',{},`${x.n} `,el('span',{className:'n'},`${x.d} · ${mm(x.s)} · ${gb(x.z)}`+(x.l?' · 원본 없이 미리보기만 있음':''))),el('p',{},x.w));for(const [t,i] of x.i){const b=el('button',{type:'button',onclick:()=>play(a,x,t)},el('img',{src:i,loading:'lazy',alt:''}),el('span',{},mm(t)));b.setAttribute('aria-label',`${x.n} ${mm(t)}부터 재생`);s.append(b)}a.append(s,el('div',{className:'v'}));
const h=el('div',{},el('b',{},'어떻게')),p=el('div',{className:'q'},el('b',{},'어디에')),t=el('div',{className:'t'}),i=el('input',{type:'text',placeholder:'메모 (예: 0:20~0:50만)',value:(S[x.n]||{}).m||''});i.setAttribute('aria-label',x.n+' 메모');for(const c in H){const b=k(H[c],{h:c},c==='D'?'x':'');b.onclick=()=>{S[x.n]&&S[x.n].h===c?delete S[x.n]:set(x,c);paint(a,x);save()};h.append(b)}for(const c in P){const b=k(P[c],{p:c});b.onclick=()=>{set(x,(S[x.n]||x).h==='D'?'K':(S[x.n]||x).h,c);S[x.n].p=c;paint(a,x);save()};p.append(b)}i.oninput=()=>{if(S[x.n]){S[x.n].m=i.value;save()}};t.append(i);const c=el('div',{className:'c'},h,p,t);for(const [n,u] of x.e||[])c.append(el('button',{type:'button',onclick:()=>play(a,x,0,u)},'빠른 영상 보기: '+n));a.append(c);paint(a,x);return a}
function show(k,keep){cur=k;const m=$('m'),l=V.filter(x=>x.h===k&&(!$('f').checked||!S[x.n])),G=new Map();m.textContent='';l.forEach(x=>G.has(x.g)?G.get(x.g).push(x):G.set(x.g,[x]));for(const [g,v] of G){const s=el('section'),b=el('button',{type:'button'},`이 묶음 ${v.length}개 추천대로`);b.onclick=()=>{v.forEach(x=>{if(!S[x.n])set(x,x.h,x.p)});s.querySelectorAll('article').forEach((a,i)=>paint(a,v[i]));save()};s.append(el('header',{},el('h2',{},g+' ',el('span',{className:'n'},`${v.length}개 · ${gb(sum(v))}`)),b),...v.map(card));m.append(s)}if(!l.length)m.append(el('p',{},'이 칸은 모두 정했습니다.'));save();if(!keep)scrollTo(0,0)}
T.forEach(([k])=>$('n').append(el('button',{type:'button',onclick:()=>show(k)})));$('f').onchange=()=>show(cur);
$('v').onclick=()=>{const q=s=>'"'+String(s).replace(/"/g,'""')+'"',d=new Date,z=n=>String(n).padStart(2,'0'),R=V.map(x=>{const o=S[x.n];return[x.n,x.f,o?H[o.h]:'',o&&o.p?P[o.p]:'',o?'예':'아니요',o?o.m:'',x.z,H[x.h]].map(q).join(',')}),a=el('a',{href:URL.createObjectURL(new Blob(['\ufeff번호,파일,어떻게,어디에,정함,메모,크기(바이트),추천\r\n'+R.join('\r\n')+'\r\n'],{type:'text/csv'})),download:`오즈모정한것_${d.getFullYear()}${z(d.getMonth()+1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}.csv`});a.click();$('a').textContent=`다운로드 폴더에 저장했습니다: ${a.download} (정한 것 ${Object.keys(S).length}개)`};show('E')</script></html>"""


def page(B, dst, cam, free):
    L = {v['no']: v for v in json.loads((B / '영상목록.json').read_text(encoding='utf-8'))}; ix = scenes(B); D, files = [], {}
    J = [l.split(' ', 2) for l in (B / '판정.txt').read_text(encoding='utf-8').splitlines() if l.strip()]; R = [(*l.split(' ', 1)[0].split('-'), l.split(' ', 1)[1]) for l in (B / '묶음.txt').read_text(encoding='utf-8').splitlines() if l.strip()]
    for p in [*cam.glob('DCIM/*/*'), *dst.glob('DJI_*/*')]:      # PC에 있으면 PC 것을, 없으면 카메라 것을 재생한다
        if p.suffix.lower() in ('.mp4', '.lrf') and len(q := p.stem.split('_')) > 2: files[q[2], p.suffix.lower()] = p
    fast = B / '빠른영상.txt'      # 번호,번호|이름|파일
    for x in fast.read_text(encoding='utf-8').splitlines() if fast.exists() else []: a, n, p = x.split('|'); [files.setdefault((k, 'e'), []).append((n, Path(p).resolve().as_uri())) for k in a.split(',')]
    for n, h, w in sorted(J):
        v = L[n]; m = (v.get('mp4_size') or 0) > 5000; rel = lambda p: p.relative_to(cam / 'DCIM') if cam in p.parents else p.relative_to(dst); p = files.get((n, '.mp4' if m else '.lrf')); g = next((t for a, b, t in R if a <= n <= b), '그 밖'); s = ix.get(n, []); big = (v['sec'] or 0) > 300
        q = dst / rel(p) if p else None
        with Image.open(s[0][1]) as im: tall = int(im.height > im.width)
        D.append(dict(n=n, y=tall, h=h, w=w, g=g, d=f"{v['day']} {v['at']}", s=round(v['sec'] or 0), z=v['mp4_size'] if m else v['lrf_size'], l=0 if m else 1, p='' if h == 'D' else 'P' if h == 'K' and m and big else 'M', b='P' if m and big else 'M', f=str(q or ''), u=(p if h == 'D' and big and m else q).resolve().as_uri() if p else '', i=[(t, '그림/' + x.name) for t, x in pick(s, 10 if big else 5)], e=files.get((n, 'e'), [])))
    out = B / '오즈모영상정하기.html'; out.write_text(PAGE.replace('__DATA__', json.dumps(D, ensure_ascii=False).replace('</', '<\\/')).replace('__FREE__', str(int(free))), encoding='utf-8')
    for h, t in (('E', '편집할 후보'), ('D', '지워도 되는 후보'), ('K', '원본 그대로 둘 후보')): x = [d for d in D if d['h'] == h]; print(t, len(x), f"{sum(d['z'] for d in x) / 1e9:.2f}GB", f"MYBOX 추천 {sum(d['p'] == 'M' for d in x)}개 {sum(d['z'] for d in x if d['p'] == 'M') / 1e9:.2f}GB")
    print('파일을 못 찾은 것', [d['n'] for d in D if not d['f']], '그림 없는 것', [d['n'] for d in D if not d['i']], '묶음 없는 것', [d['n'] for d in D if d['g'] == '그 밖'], '| 만듦:', out); return out


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == '모음판': sheet(Path(a[1]), Path(a[2]), a[3].split(',') if len(a) > 3 else None)
    else: page(Path(a[1]), Path(a[2]), Path(a[3]), a[4])
