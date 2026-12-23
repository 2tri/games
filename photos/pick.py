"""지울 것을 눌러서 고르는 화면을 만든다. 사진은 읽기만 한다. 고른 것은 「지울것_날짜.csv」로 저장될 뿐, 이 화면은 아무것도 지우지 않는다.
python -I pick.py <사진정리 폴더> <기록 폴더>      (정리가 끝난 폴더. 기록 폴더에 비슷한사진/비슷한사진.csv 가 있어야 한다)"""
import csv, hashlib, importlib.util, json, subprocess, sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

rows = lambda p: list(csv.DictReader(open(p, encoding='utf-8-sig', newline='')))
last = lambda p: p.replace('\\', '/').split('/')
VID = {'.mov', '.mp4', '.m4v', '.avi', '.3gp', '.mkv'}
PAGE = r'''<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>지울 것 고르기</title>
<style>:root{--r:#c40024}*{box-sizing:border-box}body{margin:0 auto;max-width:1280px;padding:20px 16px 120px;font:16px/1.5 "Noto Sans KR","Malgun Gothic",sans-serif;color:#111;background:#fff;word-break:keep-all}h1{font-size:32px;line-height:1.2;margin:0 0 6px}nav{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}button{font:inherit;min-height:44px;padding:8px 14px;border:2px solid #111;background:#fff;color:#111;cursor:pointer}button[aria-pressed=true],button.k{background:#111;color:#fff}section{border-top:1px solid #ccc;padding:10px 0 14px}section p{margin:0 0 8px;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}section p button{min-height:36px;padding:2px 10px;border-width:1px;font-size:14px}.l{display:flex;flex-wrap:wrap;gap:10px}figure{margin:0;width:168px;font-size:13px;color:#444}figure button{display:block;width:168px;height:168px;padding:0;border:4px solid #eee;background:#eee;position:relative}figure img{width:100%;height:100%;object-fit:contain;display:block}figure button[aria-pressed=true]{border-color:var(--r);background:#eee}figure button[aria-pressed=true] img{opacity:.35}figure button[aria-pressed=true]:after{content:"지움";position:absolute;inset:0;display:grid;place-items:center;font-size:26px;font-weight:700;color:var(--r)}figcaption{overflow-wrap:anywhere}figcaption a{color:#111}.w{color:var(--r);font-weight:700}footer{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:3px solid #111;padding:12px 16px;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:center}</style>
<h1>지울 것 고르기</h1><p>사진을 누르면 「지움」이 붙고, 다시 누르면 풀립니다. 고른 것은 이 브라우저에 남습니다. <b>이 화면은 아무것도 지우지 않고 목록만 저장합니다.</b></p><nav id="n"></nav><p id="d"></p><main id="m"></main><footer><span id="s" aria-live="polite"></span><button id="c">이 칸 모두 풀기</button><button class="k" id="v">목록 저장</button></footer>
<script>const T=__DATA__,KEY='지울것고르기2',$=i=>document.getElementById(i),all=new Map();T.forEach(t=>t.g.forEach(g=>g.i.forEach(x=>{const o=all.get(x.p);if(o)x=o;else all.set(x.p,x)})));
let del;try{del=new Set(JSON.parse(localStorage.getItem(KEY)))}catch(e){del=null}if(!del||!localStorage.getItem(KEY))del=new Set(T.flatMap(t=>t.g.flatMap(g=>g.i.filter(x=>x.d).map(x=>x.p))));let cur=0;const mb=z=>z>=1e9?(z/1e9).toFixed(1)+'GB':z>=1e5?(z/1e6).toFixed(1)+'MB':Math.ceil(z/1e3)+'KB';
function save(){try{localStorage.setItem(KEY,JSON.stringify([...del]))}catch(e){}const v=[...del].filter(p=>all.has(p));$('s').textContent=`고른 것 ${v.length.toLocaleString()}개, ${mb(v.reduce((a,p)=>a+all.get(p).z,0))}`;[...$('n').children].forEach((b,i)=>{const ps=new Set(T[i].g.flatMap(g=>g.i.map(x=>x.p)));b.textContent=`${T[i].t} ${[...ps].filter(p=>del.has(p)).length} / ${ps.size}`;b.setAttribute('aria-pressed',i===cur)})}
function mark(){document.querySelectorAll('figure button').forEach(b=>b.setAttribute('aria-pressed',del.has(b.dataset.p)));document.querySelectorAll('section').forEach(s=>{const b=[...s.querySelectorAll('figure button')],w=s.querySelector('.w');if(w)w.textContent=b.length&&b.every(x=>del.has(x.dataset.p))?'이 묶음은 한 장도 안 남습니다':''});save()}
function show(i){cur=i;const t=T[i],m=$('m');$('d').textContent=t.n;m.textContent='';for(const g of t.g){const s=document.createElement('section'),p=document.createElement('p'),l=document.createElement('div');l.className='l';p.append(Object.assign(document.createElement('b'),{textContent:g.t}));if(t.pair){const b=Object.assign(document.createElement('button'),{textContent:'가장 큰 것만 남기기'});b.onclick=()=>{g.i.forEach(x=>x.b?del.delete(x.p):del.add(x.p));mark()};const c=Object.assign(document.createElement('button'),{textContent:'모두 남기기'});c.onclick=()=>{g.i.forEach(x=>del.delete(x.p));mark()};p.append(b,c,Object.assign(document.createElement('span'),{className:'w'}))}if(t.all){const q=(n,h)=>{const b=Object.assign(document.createElement('button'),{textContent:n});b.onclick=()=>{g.i.forEach(h);mark()};p.append(b)};q('여기 모두 지움',x=>del.add(x.p));q('여기 모두 남기기',x=>del.delete(x.p))}s.append(p,l);for(const x of g.i){const f=document.createElement('figure'),b=document.createElement('button'),c=document.createElement('figcaption'),a=Object.assign(document.createElement('a'),{href:x.u,target:'_blank',textContent:'원본 보기'});b.dataset.p=x.p;b.setAttribute('aria-label',x.f);if(x.h)b.append(Object.assign(new Image,{src:x.h,loading:'lazy',alt:''}));else b.append(x.f.split('.').pop());b.onclick=()=>{del.has(x.p)?del.delete(x.p):del.add(x.p);mark()};c.append(`${mb(x.z)}${x.b?' · 가장 큼':''} · `,a,document.createElement('br'),x.f.length>30?x.f.slice(0,18)+'…'+x.f.slice(-9):x.f);f.append(b,c);l.append(f)}m.append(s)}mark();scrollTo(0,0)}
T.forEach((t,i)=>{const b=document.createElement('button');b.onclick=()=>show(i);$('n').append(b)});$('c').onclick=()=>{T[cur].g.forEach(g=>g.i.forEach(x=>del.delete(x.p)));mark()};
$('v').onclick=()=>{const q=s=>'"'+String(s).replace(/"/g,'""')+'"',v=[...del].filter(p=>all.has(p)),d=new Date,z=n=>String(n).padStart(2,'0'),a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff파일,크기(바이트)\r\n'+v.map(p=>q(p)+','+all.get(p).z).join('\r\n')+'\r\n'],{type:'text/csv'}));a.download=`지울것_${d.getFullYear()}${z(d.getMonth()+1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}.csv`;a.click();$('s').textContent=`다운로드 폴더에 저장했습니다: ${a.download} (${v.length}개)`};show(0)</script></html>'''


def main(src, rec):
    src, rec = Path(src), Path(rec); th = rec / '비슷한사진' / '축소판'; th.mkdir(parents=True, exist_ok=True)
    name = lambda p: hashlib.sha1(f'{p}|{p.stat().st_size}'.encode()).hexdigest()[:20] + '.jpg'      # similar.py 와 같은 이름이라 이미 만든 축소판을 다시 쓴다
    def item(p, big=False, pre=False):
        p = Path(p); n = name(p); return dict(p=str(p), f=p.name, z=p.stat().st_size, u=p.resolve().as_uri(), h=f'비슷한사진/축소판/{n}' if (th / n).exists() else '', b=big, d=pre)
    cat = lambda c: [(p, last(str(p.relative_to(src)))) for p in sorted((src / c).rglob('*')) if p.is_file()]; sp = importlib.util.spec_from_file_location('similar', Path(__file__).resolve().parent / 'similar.py'); S = importlib.util.module_from_spec(sp); sp.loader.exec_module(S)
    vids = [(p, d) for p, d in cat('3_영상') if p.suffix.lower() in VID]
    def shot(x):
        t = th / name(x[0])
        if t.exists(): return
        if x[0].suffix.lower() not in VID:
            try: S.one(x[0], th)
            except Exception: pass
            return
        for at in ('1', '0'):
            subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-ss', at, '-i', str(x[0]), '-frames:v', '1', '-vf', 'scale=240:240:force_original_aspect_ratio=decrease', str(t)], stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
            if t.exists(): return
    with ThreadPoolExecutor(6) as ex: list(ex.map(shot, vids + cat('4_화면캡처')))
    g = defaultdict(list)
    for r in rows(rec / '비슷한사진' / '비슷한사진.csv'):
        if Path(r['파일']).exists(): g[r['묶음']].append(r)
    grp = lambda same: [dict(t=f"{v[0]['찍은 시각']} · {len(v)}장", i=[item(r['파일'], r['가장 큰 파일'] == '예', same and r['가장 큰 파일'] != '예') for r in v]) for v in g.values() if (v[0]['까닭'] == '같은 그림') == same and len(v) > 1]
    vids.sort(key=lambda x: -x[0].stat().st_size); size = [('100MB 넘는 영상', 1e8, 1e18), ('30~100MB', 3e7, 1e8), ('30MB 아래', 0, 3e7)]
    year = defaultdict(list)
    for p, d in cat('4_화면캡처'): year[d[1] if len(d) > 2 else '날짜 모름'].append(p)
    tabs = [dict(t='연속 사진', n='1분 안에 찍은 비슷한 사진입니다. 처음에는 아무것도 고르지 않았습니다.', pair=1, g=grp(False)),
            dict(t='큰 영상', n='용량이 큰 것부터 보여 줍니다.', g=[dict(t=t, i=l) for t, a, b in size if (l := [item(p) for p, _ in vids if a <= p.stat().st_size < b])]),
            dict(t='화면 캡처', n='찍은 해별로 모았습니다.', g=[dict(t=y + '년' if y.isdigit() else y, i=[item(p) for p in sorted(year[y])]) for y in sorted(year)]),
            dict(t='같은 그림', n='크기를 줄여 다시 저장한 것으로 보입니다. 작은 쪽을 미리 골라 두었습니다. 보정한 사진이 섞여 있을 수 있으니 확인해 주세요.', pair=1, g=grp(True))]
    (rec / '지울것고르기.html').write_text(PAGE.replace('__DATA__', json.dumps(tabs, ensure_ascii=False).replace('</', '<\\/')), encoding='utf-8')
    for t in tabs: i = {x['p']: x for v in t['g'] for x in v['i']}.values(); print(f"{t['t']}: {len(t['g'])}묶음 {len(i)}개 {sum(x['z'] for x in i) / 1e9:.2f}GB, 그림 없는 것 {sum(not x['h'] for x in i)}, 미리 고른 것 {sum(x['d'] for x in i)}")
    print('만듦:', rec / '지울것고르기.html')


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(*sys.argv[1:3])
