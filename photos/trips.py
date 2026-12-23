"""여행 찾기. 사진과 영상에 적힌 위치와 찍은 날로 「사는 곳에서 멀리 간 기간」을 찾아 여행 후보를 만든다. 읽기만 한다.
python -I trips.py <사진정리 폴더>
- 위치는 이 PC 안에서만 견준다. 밖으로 보내지 않는다. 도시 이름 자료(GeoNames, CC BY 4.0)만 한 번 내려받아 「도시」 폴더에 둔다
- 결과: 기록/여행후보.csv, 기록/여행후보.html"""
import csv, glob, hashlib, html, io, json, os, re, struct, sys, time, urllib.request, zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent; LOG, SRC = '기록', ('1_카메라', '2_폰사진', '3_영상', '5_받은사진'); FAR, NEAR, GAP = 60, 30, 3      # km(이보다 멀면 나들이), km(사는 곳 둘레), 날(이보다 오래 비면 다른 여행)
CC = dict((x[:2], x[2:]) for x in 'AD안도라|AE아랍에미리트|AF아프가니스탄|AG앤티가 바부다|AI앵귈라|AL알바니아|AM아르메니아|AO앙골라|AQ남극 대륙|AR아르헨티나|AS아메리칸 사모아|AT오스트리아|AU오스트레일리아|AW아루바|AX올란드 제도|AZ아제르바이잔|BA보스니아 헤르체고비나|BB바베이도스|BD방글라데시|BE벨기에|BF부르키나파소|BG불가리아|BH바레인|BI부룬디|BJ베냉|BL생바르텔레미|BM버뮤다|BN브루나이|BO볼리비아|BQ네덜란드령 카리브|BR브라질|BS바하마|BT부탄|BV부베섬|BW보츠와나|BY벨라루스|BZ벨리즈|CA캐나다|CC코코스 제도|CD콩고-킨샤사|CF중앙 아프리카 공화국|CG콩고-브라자빌|CH스위스|CI코트디부아르|CK쿡 제도|CL칠레|CM카메룬|CN중국|CO콜롬비아|CR코스타리카|CU쿠바|CV카보베르데|CW퀴라소|CX크리스마스섬|CY키프로스|CZ체코|DE독일|DJ지부티|DK덴마크|DM도미니카|DO도미니카 공화국|DZ알제리|EC에콰도르|EE에스토니아|EG이집트|EH서사하라|ER에리트리아|ES스페인|ET에티오피아|FI핀란드|FJ피지|FK포클랜드 제도|FM미크로네시아|FO페로 제도|FR프랑스|GA가봉|GB영국|GD그레나다|GE조지아|GF프랑스령 기아나|GG건지|GH가나|GI지브롤터|GL그린란드|GM감비아|GN기니|GP과들루프|GQ적도 기니|GR그리스|GS사우스조지아 사우스샌드위치 제도|GT과테말라|GU괌|GW기니비사우|GY가이아나|HK홍콩|HM허드 맥도널드 제도|HN온두라스|HR크로아티아|HT아이티|HU헝가리|ID인도네시아|IE아일랜드|IL이스라엘|IM맨섬|IN인도|IO영국령 인도양 지역|IQ이라크|IR이란|IS아이슬란드|IT이탈리아|JE저지|JM자메이카|JO요르단|JP일본|KE케냐|KG키르기스스탄|KH캄보디아|KI키리바시|KM코모로|KN세인트키츠 네비스|KP북한|KR한국|XK코소보|KW쿠웨이트|KY케이맨 제도|KZ카자흐스탄|LA라오스|LB레바논|LC세인트루시아|LI리히텐슈타인|LK스리랑카|LR라이베리아|LS레소토|LT리투아니아|LU룩셈부르크|LV라트비아|LY리비아|MA모로코|MC모나코|MD몰도바|ME몬테네그로|MF생마르탱|MG마다가스카르|MH마셜 제도|MK북마케도니아|ML말리|MM미얀마|MN몽골|MO마카오|MP북마리아나제도|MQ마르티니크|MR모리타니|MS몬트세라트|MT몰타|MU모리셔스|MV몰디브|MW말라위|MX멕시코|MY말레이시아|MZ모잠비크|NA나미비아|NC뉴칼레도니아|NE니제르|NF노퍽섬|NG나이지리아|NI니카라과|NL네덜란드|NO노르웨이|NP네팔|NR나우루|NU니우에|NZ뉴질랜드|OM오만|PA파나마|PE페루|PF프랑스령 폴리네시아|PG파푸아뉴기니|PH필리핀|PK파키스탄|PL폴란드|PM생피에르 미클롱|PN핏케언 제도|PR푸에르토리코|PS팔레스타인 지구|PT포르투갈|PW팔라우|PY파라과이|QA카타르|RE레위니옹|RO루마니아|RS세르비아|RU러시아|RW르완다|SA사우디아라비아|SB솔로몬 제도|SC세이셸|SD수단|SS남수단|SE스웨덴|SG싱가포르|SH세인트헬레나|SI슬로베니아|SJ스발바르제도-얀마웬섬|SK슬로바키아|SL시에라리온|SM산마리노|SN세네갈|SO소말리아|SR수리남|ST상투메 프린시페|SV엘살바도르|SX신트마르턴|SY시리아|SZ에스와티니|TC터크스 케이커스 제도|TD차드|TF프랑스령 남방 지역|TG토고|TH태국|TJ타지키스탄|TK토켈라우|TL동티모르|TM투르크메니스탄|TN튀니지|TO통가|TR튀르키예|TT트리니다드 토바고|TV투발루|TW대만|TZ탄자니아|UA우크라이나|UG우간다|UM미국령 해외 제도|US미국|UY우루과이|UZ우즈베키스탄|VA바티칸 시국|VC세인트빈센트그레나딘|VE베네수엘라|VG영국령 버진아일랜드|VI미국령 버진아일랜드|VN베트남|VU바누아투|WF왈리스-푸투나 제도|WS사모아|YE예멘|YT마요트|ZA남아프리카|ZM잠비아|ZW짐바브웨|CS세르비아|AN퀴라소'.split('|')); PORT = [(37.46, 126.44), (37.558, 126.80), (35.18, 128.94)]      # 인천·김포·김해 공항
han = re.compile(r'^([가-힣]+)(?: ([시군]))?$'); FIX = {'Dededo Village': '괌', 'Tamuning': '괌', 'Tongyeong': '통영', 'Tongyeong-si': '통영'}; METRO = {'01': '제주', '10': '부산', '11': '서울', '12': '인천', '15': '대구', '18': '광주', '19': '대전', '21': '울산', '22': '세종'}


def tiff_gps(b):
    e = Image.Exif(); e.load(b'Exif\0\0' + b); g = e.get_ifd(0x8825)
    return dms(g)
def dms(g):
    if not g or 2 not in g or 4 not in g: return None
    f = lambda v: sum(float(x) / 60 ** i for i, x in enumerate(v)); a, o = f(g[2]) * (-1 if str(g.get(1, 'N'))[:1] == 'S' else 1), f(g[4]) * (-1 if str(g.get(3, 'E'))[:1] == 'W' else 1)
    return (a, o) if a == a and o == o and abs(a) <= 90 and abs(o) <= 180 and (abs(a) > .01 or abs(o) > .01) else None
XIF = re.compile(rb'Exif\0\0(?=II\*\0|MM\0\*)'); XYZ = re.compile(rb'([+-]\d{2}\.\d{2,8})([+-]\d{3}\.\d{2,8})(?:[+-]\d+(?:\.\d+)?)?(?:CRS[^/]{0,20})?/')
def gps(p):
    x = p.suffix.lower()
    try:
        if x in ('.jpg', '.jpeg'):
            with Image.open(p) as im: return dms(im.getexif().get_ifd(0x8825))
        if x in ('.heic', '.heif'):
            with open(p, 'rb') as f:
                b = f.read(1 << 18); m = XIF.search(b)
                if not m or len(b) - m.end() < 1 << 16: b += f.read(); m = XIF.search(b)
            return tiff_gps(b[m.end():m.end() + (1 << 16)]) if m else None
        if x in ('.mov', '.mp4', '.m4v'):
            with open(p, 'rb') as f:
                o, z = 0, p.stat().st_size
                while o + 8 <= z:
                    f.seek(o); h = f.read(16); n, t = struct.unpack('>I4s', h[:8])
                    if n == 1: n = struct.unpack('>Q', h[8:])[0]
                    elif n == 0: n = z - o
                    if t == b'moov': f.seek(o); m = XYZ.search(f.read(min(n, 1 << 26))); return dms({1: 'N', 2: (float(m[1]),), 3: 'E', 4: (float(m[2]),)}) if m else None
                    if n < 8: return None
                    o += n
    except Exception: return None


def cities():
    d = HERE / '도시'; f = d / 'cities5000.txt'
    if not f.exists():
        d.mkdir(exist_ok=True); b = urllib.request.urlopen('https://download.geonames.org/export/dump/cities5000.zip', timeout=60).read(); f.write_bytes(zipfile.ZipFile(io.BytesIO(b)).read('cities5000.txt'))
    P, I = [], []
    for l in open(f, encoding='utf-8'):
        c = l.rstrip('\n').split('\t'); ko = [m[1] + (m[2] or '' if c[8] == 'KR' else '') for n in c[3].split(',') if (m := han.match(n))]
        if c[8] == 'KR':
            ko = [METRO[c[10]]] if c[10] in METRO else [n for n in ko if n[-1] in '시군'] or ko
            if not ko: continue
        P.append((float(c[4]), float(c[5]), max(int(c[14] or 0), 1000))); I.append((c[8], FIX.get(c[1]) or (min(ko, key=len) if ko else c[1])))
    return np.array(P), I
xyz = lambda a: np.stack([np.cos(np.radians(a[..., 0])) * np.cos(np.radians(a[..., 1])), np.cos(np.radians(a[..., 0])) * np.sin(np.radians(a[..., 1])), np.sin(np.radians(a[..., 0]))], -1)
def km(a, b): return 6371 * 2 * np.arcsin(np.clip(np.linalg.norm(xyz(np.asarray(a, float)) - xyz(np.asarray(b, float)), axis=-1) / 2, 0, 1))
class Place:
    def __init__(s): s.P, s.I = cities(); s.X = xyz(s.P); s.memo = {}
    def __call__(s, a, o):
        k = (round(a, 2), round(o, 2))
        if k not in s.memo:
            d = 6371 * 2 * np.arcsin(np.clip(np.linalg.norm(s.X - xyz(np.array(k)), axis=1) / 2, 0, 1)); i = int(d.argmin()); near = np.nonzero(d < 40)[0]; near = [j for j in near if s.I[j][0] == s.I[i][0]] or [i]
            s.memo[k] = (s.I[i][0], s.I[max(near, key=lambda j: s.P[j, 2] / (1 + (d[j] / 8) ** 2) if s.I[i][0] != 'KR' else -d[j])][1])       # 가까우면서 이름난 도시
        return s.memo[k]


def homes(pts):
    """날마다 사는 곳: 앞뒤 반년 동안 사진 찍은 날이 가장 많은 자리(약 10km 칸)"""
    day = defaultdict(set)
    for t, a, o in pts: day[t.date()].add((round(a, 1), round(o, 1)))
    out = {}
    for d in day:
        c = Counter()
        for e, v in day.items():
            if abs((e - d).days) <= 180:
                for x in v: c[x] += 1
        out[d] = c.most_common(1)[0][0]
    return out


def find(pts, place):
    """pts: (시각, 위도, 경도) 시간순 → 여행 [시작, 끝, 나라 세기, 도시 세기, 장수]"""
    hm = homes(pts); runs, cur = [], None
    for t, a, o in pts:
        cc, city = place(a, o); far = km((a, o), hm[t.date()]) > FAR
        if not far:
            if cur and t - cur['b'] > timedelta(hours=20): cur = None
            elif cur: cur['back'] = cur.get('back') or t
            continue
        if cur and (t - cur['b'] > timedelta(days=GAP) or cur.get('back') and (t.date() - cur['b'].date()).days >= 1 and (cc != 'KR') != cur['abroad']): cur = None
        if cur and cur.get('back') and cc == 'KR' and t.date() != cur['b'].date(): cur = None
        if not cur: cur = dict(a=t, b=t, cc=Counter(), city=Counter(), n=0, abroad=cc != 'KR'); runs.append(cur)
        elif cc != 'KR' and not cur['abroad'] and not cur.get('back'): cur['abroad'] = True
        cur['b'] = t; cur['cc'][cc] += 1; cur['city'][(cc, city)] += 1; cur['n'] += 1; cur.pop('back', None)
    return runs, hm


def name(r):
    ab = [c for c, _ in r['cc'].most_common() if c != 'KR']; who = ''.join(CC.get(c, c) + '·' for c in ab[:3])[:-1] if ab else ''
    top = [(c, n) for (cc, c), n in r['city'].most_common() if (cc != 'KR') == bool(ab)]; big = [c for c, n in top if n >= max(3, .12 * sum(n for _, n in top))][:3] or [top[0][0]]
    return (f"{r['a']:%Y년 %m월} {who}여행 ({'·'.join(big)})" if ab else f"{r['a']:%Y년 %m월} {'·'.join(re.sub('(?<=..)[시군]$', '', c) for c in big[:2])}여행")


def main(root):
    t0 = time.time(); root = Path(root); rec = root / LOG; shot = {}
    for f in sorted(glob.glob(str(rec / '이동기록_*.json'))):
        for m in json.loads(Path(f).read_text(encoding='utf-8'))['moves']: shot[m['to']] = m.get('shot') or shot.get(m['from'], '')
    fs = [p for c in SRC for p in sorted((root / c).rglob('*')) if p.is_file()]; P = Place()
    with ThreadPoolExecutor(8) as ex: G = list(ex.map(gps, fs))
    tm = lambda p: datetime.strptime(shot[str(p)], '%Y-%m-%d %H:%M:%S') if shot.get(str(p)) else None
    L = [(tm(p), g, p) for p, g in zip(fs, G)]; pts = sorted((t, *g) for t, g, _ in L if t and g); y = defaultdict(lambda: [0, 0])
    for t, g, p in L:
        if t: y[t.year][0] += 1; y[t.year][1] += bool(g)
    print(f'파일 {len(fs):,}개, 위치 있는 것 {sum(map(bool, G)):,}개, 찍은 시각 모르는 것 {sum(t is None for t, _, _ in L):,}개, {time.time() - t0:.0f}초'); print('해마다 위치 있는 비율', {k: f'{b}/{a}' for k, (a, b) in sorted(y.items())})
    if not pts: return print('위치가 있는 사진이 없음')
    R, hm = find(pts, P); c = Counter((d.year, P(*h)[1]) for d, h in hm.items()); print('해마다 주로 찍은 곳', {y: [n for (a, n), _ in c.most_common() if a == y][:2] for y in sorted({a for a, _ in c})}); out = []
    for r in R: r['files'] = []; r['z'] = 0; r['d0'], r['d1'] = r['a'].date(), r['b'].date()
    for t, g, p in L:
        if not t: continue
        hit = [r for r in R if r['d0'] <= t.date() <= r['d1']]
        if not hit or g and t.date() in hm and km(g, hm[t.date()]) < NEAR and not any(km(g, q) < 5 for q in PORT): continue
        r = min(hit, key=lambda r: max((r['a'] - t).total_seconds(), (t - r['b']).total_seconds(), 0)); r['files'].append((t, p, bool(g))); r['z'] += p.stat().st_size
    for r in R:
        ab = any(c != 'KR' for c in r['cc']); r['days'] = (r['d1'] - r['d0']).days + 1; r['kind'] = '해외' if ab else '국내 1박 이상' if r['days'] > 1 else '당일'; r['name'] = name(r)
    R.sort(key=lambda r: r['a']); used = Counter()
    for r in R:
        used[r['name']] += 1
        if used[r['name']] > 1: r['name'] += f" {used[r['name']]}"
    with open(rec / '여행후보.csv', 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f); w.writerow(['번호', '갈래', '이름', '첫날', '끝날', '날수', '파일 수', '위치 있는 것', '용량(바이트)', '도시']); w.writerows([i, r['kind'], r['name'], r['d0'], r['d1'], r['days'], len(r['files']), sum(g for *_, g in r['files']), r['z'], ' '.join(f'{c}{n}' for (_, c), n in r['city'].most_common(6))] for i, r in enumerate(R, 1))
    th = lambda p: f"비슷한사진/축소판/{hashlib.sha1(f'{p}|{p.stat().st_size}'.encode()).hexdigest()[:20]}.jpg"; e = html.escape; body = []
    for k in ('해외', '국내 1박 이상', '당일'):
        v = [(i, r) for i, r in enumerate(R, 1) if r['kind'] == k]; body.append(f'<h2>{k} {len(v)}번</h2>')
        for i, r in v:
            ph = [p for _, p, _ in sorted(r['files'], key=lambda x: x[0]) if (rec / th(p)).exists()]; ph = [ph[int((j + .5) * len(ph) / 8)] for j in range(8)] if len(ph) > 8 else ph
            body.append(f"<section><p><b>{i}. {e(r['name'])}</b><span>{r['d0']} ~ {r['d1']}, 파일 {len(r['files']):,}개</span></p><div>" + ''.join(f'<img loading=lazy alt="" src="{th(p)}">' for p in ph) + '</div></section>')
    (rec / '여행후보.html').write_text('<!DOCTYPE html><html lang=ko><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>여행 후보</title><style>body{max-width:1100px;margin:0 auto;padding:24px 16px 60px;font:16px/1.5 "Noto Sans KR","Malgun Gothic",sans-serif;color:#111;background:#fff;word-break:keep-all}h1{margin:0}h2{border-top:3px solid #111;padding-top:12px;margin-top:36px}section{border-bottom:1px solid #ddd;padding:10px 0 14px}p{margin:0 0 8px}section p{display:flex;flex-wrap:wrap;gap:2px 14px}span{color:#555}section div{display:flex;flex-wrap:wrap;gap:6px}img{height:120px;background:#eee}</style><h1>여행 후보</h1><p>사는 곳에서 60km 넘게 떨어져 찍은 기간을 모았습니다. 아직 아무것도 옮기지 않았습니다.</p>' + ''.join(body), encoding='utf-8')
    for k in ('해외', '국내 1박 이상', '당일'):
        v = [(i, r) for i, r in enumerate(R, 1) if r['kind'] == k]; print(f'\n## {k} {len(v)}번, 파일 {sum(len(r["files"]) for _, r in v):,}개')
        for i, r in (v if k != '당일' else sorted(v, key=lambda x: -len(x[1]['files']))[:25]): print(f"{i}. {r['name']} | {r['d0']}~{r['d1']:%m-%d} {r['days']}일 | {len(r['files'])}개(위치 {sum(g for *_, g in r['files'])}) {r['z'] / 1e9:.2f}GB | {' '.join(f'{c}{n}' for (_, c), n in r['city'].most_common(5))}")
    # 여행이 아닌데 하루에 사진이 몰린 날(행사·모임으로 보이는 날)
    busy = defaultdict(list); intrip = {p for r in R for _, p, _ in r['files']}
    for t, g, p in L:
        if t and p not in intrip and p.suffix.lower() != '.mov' and '5_받은사진' not in p.parts: busy[t.date()].append((t, g))
    B = sorted((d, v) for d, v in busy.items() if len(v) >= 25); print(f'\n## 사진이 몰린 날(25장 이상) {len(B)}일')
    for d, v in B: c = Counter(P(*g)[1] for _, g in v if g); print(f"{d} | {len(v)}장 | {min(t for t, _ in v):%H:%M}~{max(t for t, _ in v):%H:%M} | {' '.join(f'{a}{n}' for a, n in c.most_common(2)) or '위치 없음'}")
    m = Counter(f'{d:%Y-%m}' for d, v in busy.items() for _ in v); print('\n## 여행 뺀 달별 장수', ' '.join(f'{k}:{n}' for k, n in sorted(m.items())))
    print(f'\n만듦: {rec / "여행후보.html"} {time.time() - t0:.0f}초')


if __name__ == '__main__': sys.stdout.reconfigure(encoding='utf-8'); main(sys.argv[1])
