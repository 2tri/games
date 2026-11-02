#!/usr/bin/env python3
"""직접 가진 곡(디지몬 어드벤처 OST 등)을 배경음악으로 넣기. make_bgm.py 뒤에 돌린다.
python tools/user_bgm.py
- 디지로그/음악/ 폴더의 mp3·m4a·ogg·wav·flac 를 64kbps mp3 로 바꿔 src/assets/audio/bgm/digi/user_NN.mp3 에 넣는다.
- 파일 이름 앞에 장면을 붙이면 그 자리로: 시작_ 메뉴_ 마을_ 들판_ 어둠_ 전투_ 보스_ 최종_ 회복_ 만남_
  (예: 전투_Brave Heart.mp3, 시작_Butter-Fly.mp3). 장면이 없으면 곡 분위기로(센 곡은 전투, 잔잔한 곡은 들판).
- 반복 지점: 이름 끝에 @초 (예: 보스_Brave Heart@12.5.mp3). 없으면 처음부터 다시.
- 한 장면에 곡이 여럿이면 그 장면 자리들에 돌아가며 넣고, 넣은 곡이 없는 자리는 디지몬 월드 DS·던 곡 그대로.
결과: data/bgm_map_final.json, src/src/data/balance/digimon-bgm.ts, src/locales/{ko,en}/bgm-name.json"""
import hashlib, json, os, re, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_bgm import FF, ROOT, SRC, DIGI, BIOMES, ENCOUNTER, GAMES, battle_tier, decode_mono, features

MUSIC = os.path.join(ROOT, '음악')
EXT = ('.mp3', '.m4a', '.ogg', '.wav', '.flac', '.aup4', '.aup3')
CALM_BIOMES = [b for b, (i, d) in BIOMES.items() if i < 0.35 and d < 0.5]
DARK_BIOMES = [b for b, (i, d) in BIOMES.items() if d >= 0.6]
MID_BIOMES = [b for b in BIOMES if b not in CALM_BIOMES and b not in DARK_BIOMES]


def aup_to_wav(path):
    """Audacity 프로젝트(.aup3/.aup4)에서 남아 있는 조각들을 시간 순서대로 이어 wav 로(잘라 낸 부분·되돌리기 기록은 빼고)"""
    import tempfile, wave as wv
    import aup
    rate, tracks = aup.load(path)
    clips = sorted((c for t in tracks for c in t['clips'] if c['channels']), key=lambda c: c['start'])
    if not clips:
        raise ValueError('소리가 없는 프로젝트: %s' % path)
    chans = max(len(c['channels']) for c in clips)
    parts = []
    for c in clips:
        ch = c['channels'] + [c['channels'][0]] * (chans - len(c['channels']))
        n = min(len(x) for x in ch); parts.append(np.stack([x[:n] for x in ch], 1))
    x = np.concatenate(parts)
    out = os.path.join(tempfile.mkdtemp(), 'aup.wav')
    with wv.open(out, 'wb') as w:
        w.setnchannels(chans); w.setsampwidth(2); w.setframerate(int(rate))
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
    return out


def slots(names):
    battles = [n for n in names if n.startswith('battle_')]
    final = ['battle_final', 'battle_final_encounter', 'encounter_final']
    return {
        '시작': ['title', 'title_afd', 'title_afd_2', 'winter_title', 'halloween_title'],
        '메뉴': ['menu', 'bw'],
        '마을': CALM_BIOMES,
        '들판': MID_BIOMES,
        '어둠': DARK_BIOMES,
        '전투': [n for n in battles if battle_tier(n) <= 2 and n not in final],
        '보스': [n for n in battles if battle_tier(n) >= 3 and n not in final],
        '최종': final,
        '회복': ['heal'],
        '진화': ['bw/evolution'],            # 진화 장면(한 번만 재생)
        '만남': [n for n in ENCOUNTER if n != 'encounter_final'],
    }


def main():
    base = json.load(open(os.path.join(ROOT, 'data/bgm_map.json'), encoding='utf-8'))
    tracks = json.load(open(os.path.join(ROOT, 'data/bgm_tracks.json'), encoding='utf-8'))
    os.makedirs(MUSIC, exist_ok=True)
    files = sorted(f for f in os.listdir(MUSIC) if f.lower().endswith(EXT))
    S = slots(list(base))
    user = []                                   # (키, 장면 또는 None, 표시 이름, 반복 지점)
    # 음악/제목.txt: 「파일이름=새 이름」 줄마다(파일 이름을 못 바꿀 때). 새 이름 앞에 장면도 붙일 수 있음(볼레로=최종_볼레로)
    titles = {}
    tp = os.path.join(MUSIC, '제목.txt')
    if os.path.exists(tp):
        for line in open(tp, encoding='utf-8-sig'):
            if '=' in line:
                a, b = line.split('=', 1); titles[a.strip()] = b.strip()
    for i, f in enumerate(files):
        stem = titles.get(os.path.splitext(f)[0], os.path.splitext(f)[0])   # 제목.txt 로 이름·장면 바꾸기
        loop = 0.0
        m = re.search(r'@(\d+(?:\.\d+)?)$', stem)
        if m:
            loop = float(m.group(1)); stem = stem[:m.start()]
        scene = None
        m = re.match(r'^(%s)([_ ]+)?(.*)$' % '|'.join(S), stem)
        if m:
            scene = m.group(1)
            if m.group(2):                      # 「전투_곡이름」 → 곡이름, 「진화테마곡」 → 그대로
                stem = m.group(3)
        key = 'user_' + hashlib.sha1(f.encode('utf-8')).hexdigest()[:8]   # 파일 이름으로 고정(곡을 더해도 안 꼬이게)
        mp3 = os.path.join(DIGI, key + '.mp3'); src = os.path.join(MUSIC, f)
        if not os.path.exists(mp3) or os.path.getmtime(mp3) < os.path.getmtime(src):
            if f.lower().endswith(('.aup4', '.aup3')):
                src = aup_to_wav(src)               # 프로젝트에 남아 있는 조각들(잘라 낸 부분 빼고)
            # 앞뒤 무음 자르기 + 음량 맞추기(디지몬 월드 곡과 비슷한 크기)
            af = ('silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,'
                  'areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.3,areverse,'
                  'loudnorm=I=-17:TP=-1.5:LRA=11')
            subprocess.run([FF, '-y', '-v', 'error', '-i', src, '-vn', '-af', af, '-ac', '2', '-ar', '44100', '-b:a', '64k', mp3], check=True)
        feat = features(decode_mono(mp3))
        user.append({'key': key, 'scene': scene, 'title': stem.strip(), 'loop': loop, 'file': f, **feat})
    # 장면 없는 곡: 곡끼리 센 정도 순위로 위 절반은 전투, 나머지는 들판
    free = [u for u in user if u['scene'] is None]
    if free:
        score = [u['onsets'] * 0.7 + u['centroid'] / 1000 * 0.3 for u in free]
        order = np.argsort(score)
        for r, idx in enumerate(order):
            free[idx]['scene'] = '전투' if r >= len(free) / 2 else '들판'
    final = dict(base)
    for scene, names in S.items():
        mine = [u for u in user if u['scene'] == scene]
        for j, n in enumerate(names):
            if mine and (n in final or scene == '진화'):
                final[n] = mine[j % len(mine)]['key']
    info = {u['key']: u for u in user}
    json.dump(dict(sorted(final.items())), open(os.path.join(ROOT, 'data/bgm_map_final.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

    def loop_of(k):
        return info[k]['loop'] if k in info else tracks[k]['loop']
    ts = ['// 자동 생성: 디지로그/tools/make_bgm.py · user_bgm.py — 직접 고치지 말 것', '/* biome-ignore-all lint: 생성 파일 */',
          '/** 포켓몬 곡 이름 → 디지몬 곡 파일(audio/bgm/ 아래)과 반복 지점(초) */',
          'export const DIGILOG_BGM: Record<string, { file: string; loop: number }> = ' +
          json.dumps({n: {'file': 'digi/' + k, 'loop': loop_of(k)} for n, k in sorted(final.items())}, ensure_ascii=False) + ';', '']
    open(os.path.join(SRC, 'src/data/balance/digimon-bgm.ts'), 'w', encoding='utf-8').write('\n'.join(ts))

    def to_camel(s):
        p = s.split('_'); return p[0] + ''.join(x[:1].upper() + x[1:] for x in p[1:])
    for lang in ('ko', 'en'):
        p = os.path.join(SRC, 'locales', lang, 'bgm-name.json')
        j = json.load(open(p + '.orig', encoding='utf-8'))
        for n, k in final.items():
            if k in info:
                j[to_camel(n)] = info[k]['title']
            else:
                t = tracks[k]
                j[to_camel(n)] = ('%s %s번' % (GAMES[t['game']], t['num'])) if lang == 'ko' else (
                    'Digimon World %s #%s' % ('DS' if t['game'] == 'dsw' else 'Dawn', t['num']))
        json.dump(j, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    # 지난번에 넣었다가 폴더에서 뺀 곡 파일 정리
    for f in os.listdir(DIGI):
        if f.startswith('user_') and f[:-4] not in info:
            os.remove(os.path.join(DIGI, f))
    print('넣은 곡', len(user))
    for u in user:
        n = sum(1 for k in final.values() if k == u['key'])
        print('  %-8s %-4s 자리 %3d개  %s' % (u['key'], u['scene'], n, u['file']))
    print('디지몬 월드 곡이 남은 자리', sum(1 for k in final.values() if k not in info), '/', len(final))


if __name__ == '__main__':
    main()
