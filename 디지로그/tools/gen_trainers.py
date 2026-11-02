#!/usr/bin/env python3
"""트레이너 이름·직함·분류를 디지몬 세계관으로(locales/ko). 원본(.orig)에서 다시 만들므로 여러 번 돌려도 같은 결과.
- 사람 이름: 디지골드(1부 수호자·2부 수호자·라이벌)
- 관장·사천왕·챔피언·악당: 원래 전문 타입에 맞는 디지몬 이름(디지골드 한글 표기)
- 직함: 관장 → 수호자, 사천왕 → 어둠의 4천왕, 악당 조직 → 군단 이름 / 분류: 트레이너 → 테이머
gen_ui.py 뒤에 돌린다(gen_ui 는 이 세 파일을 건드리지 않음)."""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); KO = os.path.join(ROOT, 'src/locales/ko')
NAMES = {
    'playerM': '태일', 'playerF': '태희', 'rival': '정우', 'rivalFemale': '나리', 'blue': '매튜', 'red': '마일도',
    # 관동(디지골드 2부 수호자) / 성도(1부 수호자)
    'brock': '쥬드몬', 'misty': '예지', 'ltSurge': '산해', 'erika': '릴리몬', 'janine': '재하', 'sabrina': '엔젤우몬', 'blaine': '스팅몬', 'giovanni': '묘티스몬',
    'falkner': '소라', 'bugsy': '한솔', 'whitney': '미나', 'morty': '가트몬', 'chuck': '레오몬', 'jasmine': '안드로몬', 'pryce': '정석', 'clair': '리키',
    # 호연
    'roxanne': '골레몬', 'brawly': '우가몬', 'wattson': '에렉몬', 'flannery': '메라몬', 'norman': '켄터스몬', 'winona': '버드라몬',
    'tate': '호루스몬', 'liza': '네페르티몬', 'juan': '시드라몬',
    # 신오
    'roark': '모노크로몬', 'gardenia': '로제몬', 'maylene': '에이프몬', 'crasherWake': '원뿔몬', 'fantina': '위자몬', 'byron': '가드로몬',
    'candice': '프리지몬', 'volkner': '번개드라몬',
    # 하나
    'cilan': '베지몬', 'chili': '티라노몬', 'cress': '개굴몬', 'cheren': '피콜로몬', 'lenora': '플롯트몬', 'roxie': '스카몬', 'burgh': '쿠가몬',
    'elesa': '번개콩알몬', 'clay': '드리모게몬', 'skyla': '에어드라몬', 'brycen': '맘몬', 'drayden': '메가드라몬', 'marlon': '돌핀몬',
    # 칼로스
    'viola': '플라이몬', 'grant': '트리케라몬', 'korrina': '미노타루몬', 'ramos': '우드몬', 'clemont': '메카노리몬', 'valerie': '블로섬몬',
    'olympia': '디지타마몬', 'wulfric': '바이킹몬',
    # 가라르
    'milo': '쥬레이몬', 'nessa': '다이버몬', 'kabu': '다크리자몬', 'bea': '고릴라몬', 'allister': '팬텀몬', 'opal': '페가수스몬', 'bede': '베이더몬',
    'gordie': '토우몬', 'melony': '모야몬', 'piers': '이비르몬', 'marnie': '레이디데블몬', 'raihan': '엑스브이몬',
    # 팔데아
    'katy': '오쿠와몬', 'brassius': '머슈룸몬', 'iono': '레볼몬', 'kofu': '고래몬', 'larry': '꼬끼몬', 'ryme': '머미몬', 'tulip': '파롯트몬', 'grusha': '가루몬',
    # 사천왕(성도 = 디지골드 어둠의 4천왕) · 챔피언
    'will': '메탈시드라몬', 'koga': '피노키몬', 'bruno': '파워드라몬', 'karen': '피에몬', 'lance': '아포카리몬',
    'lorelei': '워가루몬', 'agatha': '베놈묘티스몬',
    'sidney': '데블드라몬', 'phoebe': '스컬그레이몬', 'glacia': '블랙워가루몬', 'drake': '황제드라몬', 'steven': '하이안드몬', 'wallace': '메가시드라몬',
    'aaron': '헤라캅테몬', 'bertha': '황금아르마몬', 'flint': '데드메라몬', 'lucian': '마그나드몬', 'cynthia': '발키리몬',
    'shauntal': '펌프몬', 'marshal': '블랙워그레몬', 'grimsley': '마왕몬', 'caitlin': '실피드몬', 'alder': '오메가몬', 'iris': '화염드라몬',
    'malva': '호우오몬', 'siebold': '현무몬', 'wikstrom': '나이트몬', 'drasna': '청룡몬', 'diantha': '황제팔라딘',
    'hala': '사벨레오몬', 'molayne': '데이터몬', 'olivia': '울퉁몬', 'acerola': '다크퍼펫몬', 'kahili': '가루다몬', 'kukui': '겐나이', 'hau': '파닥몬',
    'rika': '디그몬', 'poppy': '톱니몬', 'hassel': '기가드라몬', 'geeta': '밀레니엄몬', 'nemona': '파일드라몬', 'kieran': '다크그레몬',
    'crispin': '주작몬', 'amarys': '슈퍼스타몬', 'lacey': '홀리엔젤몬', 'drayton': '황제파이터', 'leon': '워그레이몬', 'mustard': '나니몬',
    # 악당 우두머리·간부
    'maxie': '에테몬', 'archie': '다고몬', 'cyrus': '키메라몬', 'ghetsis': '데비타마몬', 'lysandre': '스컬사탄몬', 'lusamine': '리리스몬',
    'guzma': '아트라캅테몬', 'rose': '메탈에테몬', 'cassiopeia': '디아블로몬',
    'archer': '데블몬', 'ariana': '아르케니몬', 'proton': '고스몬', 'petrel': '피코데블몬', 'tabitha': '레어몬', 'courtney': '메탈티라몬',
    'shelly': '마린데블몬', 'matt': '게소몬', 'mars': '크리사리몬', 'jupiter': '도쿠구몬', 'saturn': '탱크몬', 'zinzolin': '스나이몬',
    'colress': '지로몬', 'xerosic': '콩알몬', 'bryony': '아마게몬', 'aliana': '레드베지몬', 'celosia': '플로라몬', 'mable': '스콜피오몬',
    'faba': '스타몬', 'plumeria': '가베지몬', 'oleana': '다크티라몬', 'giacomo': '퍼펫몬', 'mela': '왕개굴몬', 'atticus': '무사몬',
    'ortega': '옥토몬', 'eri': '아큐라몬',
    # 기타
    'buck': '키위몬', 'cheryl': '유니몬', 'marley': '데라몬', 'mira': '토코몬', 'riley': '백호몬',
    'victor': '아구몬', 'victoria': '피요몬', 'vivi': '팔몬', 'vicky': '츄몬', 'vito': '가지몬',
    'bugTypeSuperfan': '곤충타입 마니아', 'expertPokemonBreeder': '디지몬 전문 브리더', 'alternatePlayerM': '???', 'alternatePlayerF': '???',
}
TITLES = {
    'eliteFour': '어둠의 4천왕', 'eliteFourFemale': '어둠의 4천왕', 'gymLeader': '수호자', 'gymLeaderFemale': '수호자', 'gymLeaderDouble': '수호자 듀오',
    'frontierBrain': '시련의 수호자',
    'rocketBoss': '다크마스터즈 우두머리', 'magmaBoss': '화염 군단 우두머리', 'aquaBoss': '심해 군단 우두머리', 'galacticBoss': '우주 군단 우두머리',
    'plasmaBoss': '해커 군단 우두머리', 'flareBoss': '개조 군단 우두머리', 'aetherBoss': '데이터 연구소 대표', 'skullBoss': '해골 군단 우두머리',
    'macroBoss': '디지털 기업 사장', 'starBoss': '별빛 군단 우두머리',
    'rocketAdmin': '다크마스터즈 간부', 'rocketAdminFemale': '다크마스터즈 간부', 'magmaAdmin': '화염 군단 간부', 'magmaAdminFemale': '화염 군단 간부',
    'aquaAdmin': '심해 군단 간부', 'aquaAdminFemale': '심해 군단 간부', 'galacticCommander': '우주 군단 간부', 'galacticCommanderFemale': '우주 군단 간부',
    'plasmaSage': '해커 군단 현인', 'plasmaAdmin': '해커 군단 간부', 'flareAdmin': '개조 군단 간부', 'flareAdminFemale': '개조 군단 간부',
    'aetherAdmin': '데이터 연구소 지부장', 'skullAdmin': '해골 군단 간부', 'macroAdmin': '디지털 기업 간부', 'starAdmin': '별빛 군단 대장',
}
REP = [('포켓몬', '디지몬'), ('트레이너', '테이머'), ('몬스터볼', '디지볼')]


def load(name):
    p = os.path.join(KO, name)
    return p, json.load(open(p + '.orig', encoding='utf-8'))


def rep(s):
    for a, b in REP:
        s = s.replace(a, b)
    return s


p, names = load('trainer-names.json')
missing = [k for k, v in names.items() if ' & ' not in v and k not in NAMES]
assert not missing, '이름을 정하지 않은 칸: %s' % missing
out = {k: rep(NAMES[k]) for k, v in names.items() if ' & ' not in v}
for k, v in names.items():                        # 둘이 함께 나오는 칸은 바뀐 이름으로 다시 잇기
    if ' & ' in v:
        m = re.match(r'([a-z]+?)([A-Z][a-z]+)Double$', k)
        a, b = m.group(1), m.group(2)[0].lower() + m.group(2)[1:]
        out[k] = out[a] + ' & ' + out[b]
out = {k: out[k] for k in names}                  # 원래 순서
vals = [v for v in out.values() if v != '???']
dup = sorted({v for v in vals if vals.count(v) > 1})
assert not dup, '겹친 이름: %s' % dup
json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

p, titles = load('trainer-titles.json')
titles = {k: rep(TITLES.get(k, v)) for k, v in titles.items()}
json.dump(titles, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)

p, classes = load('trainer-classes.json')
classes = {k: rep(v) for k, v in classes.items()}
json.dump(classes, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('이름', len(out), '직함', len(titles), '분류', len(classes))

# ---------- 대사 속 이름(gen_ui.py 가 만든 파일 위에 덧씀) ----------
_, orig_names = load('trainer-names.json')
COMMON = {'이슬', '국화', '단풍', '자두', '라임', '멜론', '순무', '무청', '들국화', '망초', '바라', '피나', '비파', '마스', '그린', '레드',
          '알로에', '유채', '아이리스', '파키라', '포플러', '시즈', '로즈', '올리브', '마리', '바다', '하우', '테사'}
# 그린·레드는 보통 낱말과 겹치지만 대사에서 「그린:」「레드:」처럼 말하는 사람 자리에 나오면 바꾼다
SPEAKER_ONLY = {'그린', '레드'}
PAIRS = sorted(((orig_names[k], out[k]) for k in orig_names
                if ' & ' not in orig_names[k] and len(orig_names[k]) >= 2 and orig_names[k] != out[k] and orig_names[k] != '???'),
               key=lambda x: -len(x[0]))
PART = [('이', '가'), ('은', '는'), ('을', '를'), ('과', '와'), ('아', '야'), ('이랑', '랑'), ('으로', '로'), ('이야', '야'), ('이다', '다'), ('이에요', '예요')]


def has_batchim(s):
    c = ord(s[-1]) - 0xAC00
    return 0 <= c < 11172 and c % 28 != 0


def josa(name, p):
    for a, b in PART:
        if p in (a, b):
            return a if has_batchim(name) else b
    return p


PNAMES = '|'.join(sorted({a for a, _ in PART} | {b for _, b in PART}, key=len, reverse=True))


def fix_text(s):
    for old, new in PAIRS:
        if old in COMMON and old not in SPEAKER_ONLY:
            # 흔한 낱말과 같은 이름은 「X님」「X:」처럼 이름이 확실한 자리만
            s = re.sub(r'(?<![가-힣])' + old + r'(?=님|:)', new, s)
            continue
        if old in SPEAKER_ONLY:
            # 이 대사에 「레드:」처럼 말하는 사람으로 나오면, 그 대사 안의 이름도 같이 바꾼다
            if re.search(r'(^|[$\n])' + old + ':', s):
                s = re.sub(r'(?<![가-힣])' + old + r'(?=:|[!?,.…]|\s|$|님|' + PNAMES + r')', new, s)
            continue
        # 「X야.」「X야?」는 부르는 말이 아니라 「X이다」 → 받침 있으면 「이야」
        s = re.sub(r'(?<![가-힣])' + old + r'야(?=[.?])', new + ('이야' if has_batchim(new) else '야'), s)
        s = re.sub(r'(?<![가-힣])' + old + r'(' + PNAMES + r')?(?![가-힣])',
                   lambda m: new + (josa(new, m.group(1)) if m.group(1) else ''), s)
        s = re.sub(r'(?<![가-힣])' + old + r'(?=님|씨|의|도|에게|한테|:|만|부터|까지|처럼|보다)', new, s)
    return s


def walk(v):
    if isinstance(v, str):
        return fix_text(v)
    if isinstance(v, dict):
        return {k: walk(x) for k, x in v.items()}
    if isinstance(v, list):
        return [walk(x) for x in v]
    return v


changed = 0
for f in ('dialogue.json', 'dialogue-double-battle.json', 'dialogue-final-boss.json', 'dialogue-misc.json', 'trainers-common.json',
          'mystery-encounter-texts.json', 'achv.json'):
    p = os.path.join(KO, f)
    if not os.path.exists(p):
        continue
    j = json.load(open(p, encoding='utf-8')); k = walk(j)
    if k != j:
        changed += 1
    json.dump(k, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('대사 파일', changed)
