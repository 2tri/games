#!/usr/bin/env python3
"""디지몬 배경음악 넣기: ds_music.py 로 뽑은 wav → mp3(64kbps) + 곡 특징 → 포케로그 곡 자리마다 디지몬 곡 배정.
python tools/make_bgm.py <렌더폴더>      (렌더폴더 안에 dsw/ 와 dawn/ — 각각 wav 와 loops.json)
만드는 것
- src/assets/audio/bgm/digi/{dsw,dawn}_bgmNN.mp3   디지몬 곡(81곡)
- data/bgm_tracks.json                            곡마다 반복 지점·길이·템포·특징
- data/bgm_map.json                               포케로그 곡 이름 → 디지몬 곡(손으로 고칠 때는 MANUAL 에)
- src/src/data/balance/digimon-bgm.ts             코드가 읽는 표(파일·반복 지점)
- src/locales/{ko,en}/bgm-name.json               화면 아래 곡 이름 표시
배정 규칙: 빠르고 음이 촘촘하고 밝은 곡일수록 「센 곡」. 센 곡 위쪽은 전투(야생 < 트레이너 < 관장 < 사천왕·보스 < 챔피언·최종),
나머지는 생물군계(마을·호수는 잔잔한 곡, 화산·끝은 센 곡, 묘지·동굴은 어두운 곡)."""
import json, os, re, subprocess, sys, shutil, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SRC = os.path.join(ROOT, 'src')
FF = shutil.which('ffmpeg') or r'C:\Users\skagn\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.0.2-full_build\bin\ffmpeg.exe'
BGM = os.path.join(SRC, 'assets/audio/bgm'); DIGI = os.path.join(BGM, 'digi')
GAMES = {'dsw': '디지몬 월드 DS', 'dawn': '디지몬 월드 던'}

# 손으로 정한 자리(곡 번호는 렌더 이름). 시작 화면은 각 게임의 첫 곡(bgm00)
MANUAL = {'title': 'dsw_bgm00', 'title_afd': 'dawn_bgm00', 'title_afd_2': 'dawn_bgm00', 'winter_title': 'dsw_bgm00', 'halloween_title': 'dsw_bgm00'}

# 생물군계: (센 정도 0~1, 어두운 정도 0~1)
BIOMES = {
    'town': (.10, .1), 'lake': (.15, .2), 'meadow': (.18, .1), 'seabed': (.22, .6), 'graveyard': (.25, .95), 'fairy_cave': (.28, .3),
    'beach': (.30, .1), 'sea': (.30, .3), 'grass': (.32, .1), 'snowy_forest': (.32, .4), 'temple': (.35, .7), 'island': (.36, .2),
    'plains': (.38, .1), 'underground_well': (.38, .7), 'forest': (.40, .3), 'ice_cave': (.40, .6), 'ruins': (.42, .75),
    'cave': (.44, .7), 'tall_grass': (.45, .3), 'space': (.45, .8), 'laboratory': (.46, .4), 'swamp': (.48, .7), 'desert': (.50, .4),
    'rocky_coast': (.50, .4), 'jungle': (.52, .4), 'metropolis': (.54, .3), 'slum': (.55, .7), 'mountain': (.56, .4),
    'badlands': (.60, .6), 'abyss': (.62, .9), 'construction_site': (.62, .4), 'factory': (.64, .5), 'dojo': (.66, .4),
    'wasteland': (.68, .8), 'power_plant': (.70, .5), 'volcano': (.78, .8), 'end': (.85, .95), 'end_summit': (.90, .9),
}
CALM = ['menu', 'heal', 'bw']
ENCOUNTER = ['encounter_ace_trainer', 'encounter_backpacker', 'encounter_clerk', 'encounter_cyclist', 'encounter_lass', 'encounter_parasol_lady',
             'encounter_plasma_grunt', 'encounter_pokefan', 'encounter_psychic', 'encounter_rich', 'encounter_rival', 'encounter_roughneck',
             'encounter_scientist', 'encounter_twins', 'encounter_youngster', 'encounter_final',
             'mystery_encounter_delibirdy', 'mystery_encounter_fun_and_games', 'mystery_encounter_gen_5_gts', 'mystery_encounter_gen_6_gts',
             'mystery_encounter_weird_dream']


def battle_tier(n):
    """전투 곡 단계 0(야생) ~ 4(챔피언·최종)"""
    if n in ('battle_wild',):
        return 0
    if n in ('battle_wild_strong', 'battle_trainer', 'battle_trainer_afd') or n.endswith('_grunt'):
        return 1
    if n.endswith('_gym') or n.endswith('_admin') or n.startswith('battle_rival') or n in ('battle_colress', 'battle_jacinthe', 'battle_oleana', 'battle_mustard'):
        return 2
    if n.endswith('_elite') or n.endswith('_boss') or n.startswith('battle_legendary') or n == 'battle_rogue_mega':
        return 3
    return 4                                    # 챔피언·최종


def decode_mono(path, rate=11025):
    raw = subprocess.run([FF, '-v', 'error', '-i', path, '-ac', '1', '-ar', str(rate), '-f', 's16le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<i2').astype(np.float32) / 32768


def features(x, rate=11025):
    hop, n = 512, 1024
    frames = np.lib.stride_tricks.sliding_window_view(x, n)[::hop] * np.hanning(n)
    mag = np.abs(np.fft.rfft(frames, axis=1))
    freqs = np.fft.rfftfreq(n, 1 / rate)
    flux = np.maximum(0, np.diff(mag, axis=0)).sum(axis=1)
    thr = np.convolve(flux, np.ones(16) / 16, 'same') * 1.5 + 1e-6
    peaks = (flux > thr) & (flux >= np.roll(flux, 1)) & (flux >= np.roll(flux, -1))
    sec = len(x) / rate
    centroid = float((mag * freqs).sum() / (mag.sum() + 1e-9))
    rms = np.sqrt((frames ** 2).mean(axis=1))
    return {'onsets': float(peaks.sum() / sec), 'centroid': centroid, 'dynamics': float(np.std(rms) / (np.mean(rms) + 1e-9))}


def main():
    rd = sys.argv[1]
    os.makedirs(DIGI, exist_ok=True)
    tracks = {}
    for g in GAMES:
        loops = json.load(open(os.path.join(rd, g, 'loops.json')))
        for name, info in loops.items():
            key = '%s_%s' % (g, name)
            wav = os.path.join(rd, g, name + '.wav'); mp3 = os.path.join(DIGI, key + '.mp3')
            if not os.path.exists(mp3) or os.path.getmtime(mp3) < os.path.getmtime(wav):
                subprocess.run([FF, '-y', '-v', 'error', '-i', wav, '-b:a', '64k', mp3], check=True)
            f = features(decode_mono(mp3))
            tracks[key] = {**info, **f, 'game': g, 'num': name[3:]}
    json.dump(tracks, open(os.path.join(ROOT, 'data/bgm_tracks.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

    # 센 정도 / 어두운 정도(곡끼리 순위로)
    keys = sorted(tracks)
    def rank(vals):
        order = np.argsort(np.argsort(vals)); return order / max(1, len(vals) - 1)
    tempo = np.array([tracks[k]['tempo'] for k in keys], float); ons = np.array([tracks[k]['onsets'] for k in keys], float)
    cen = np.array([tracks[k]['centroid'] for k in keys], float)
    inten = rank(0.35 * rank(tempo) + 0.45 * rank(ons) + 0.20 * rank(cen))
    dark = rank(0.7 * (1 - rank(cen)) + 0.3 * (1 - rank(tempo)))
    for k, a, d in zip(keys, inten, dark):
        tracks[k]['intensity'] = round(float(a), 3); tracks[k]['darkness'] = round(float(d), 3)
    jingles = [k for k in keys if tracks[k]['loop'] == 0 and tracks[k]['length'] < 30]
    pool = [k for k in keys if k not in jingles and k not in MANUAL.values()]
    pool.sort(key=lambda k: tracks[k]['intensity'])
    n_battle = 26
    battle = pool[-n_battle:]; field = pool[:-n_battle]

    names = sorted(f[:-4] for f in os.listdir(BGM) if f.endswith('.mp3') and not f.endswith('.orig'))
    m = dict(MANUAL)
    # 생물군계: 센 정도·어두운 정도가 가장 가까운 곡(겹치지 않게, 센 정도 순위는 들판 곡 안에서)
    field_rank = {k: i / max(1, len(field) - 1) for i, k in enumerate(field)}
    free = list(field)
    for b, (ti, td) in sorted(BIOMES.items(), key=lambda x: x[1][0]):
        if not free:
            free = list(field)
        best = min(free, key=lambda k: 2 * abs(field_rank[k] - ti) + abs(tracks[k]['darkness'] - td))
        m[b] = best; free.remove(best)
    left = free or list(field)
    calm_sorted = sorted(field, key=lambda k: tracks[k]['intensity'])
    m['menu'] = calm_sorted[0]; m['bw'] = calm_sorted[1]
    m['heal'] = (sorted(jingles, key=lambda k: tracks[k]['length'])[0] if jingles else calm_sorted[2])
    # 만남·수수께끼 만남: 남은 들판 곡 중 센 쪽부터 돌아가며
    enc_pool = sorted(left, key=lambda k: -tracks[k]['intensity']) or sorted(field, key=lambda k: -tracks[k]['intensity'])[:10]
    for i, n in enumerate(ENCOUNTER):
        m[n] = enc_pool[i % len(enc_pool)]
    # 전투: 센 곡을 다섯 단계로 나눠, 단계 안에서 돌아가며
    tiers = [battle[i * len(battle) // 5:(i + 1) * len(battle) // 5] for i in range(5)]
    used = [0] * 5
    for n in names:
        if n.startswith('battle_') and n not in m:
            t = battle_tier(n); tr = tiers[t]
            m[n] = tr[used[t] % len(tr)]; used[t] += 1
    missing = [n for n in names if n not in m]
    for n in missing:                           # 혹시 남은 이름은 중간 곡으로
        m[n] = field[len(field) // 2]
    json.dump(dict(sorted(m.items())), open(os.path.join(ROOT, 'data/bgm_map.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

    ts = ['// 자동 생성: 디지로그/tools/make_bgm.py — 직접 고치지 말 것', '/* biome-ignore-all lint: 생성 파일 */',
          '/** 포켓몬 곡 이름 → 디지몬 곡 파일(audio/bgm/ 아래)과 반복 지점(초) */',
          'export const DIGILOG_BGM: Record<string, { file: string; loop: number }> = ' +
          json.dumps({n: {'file': 'digi/' + k, 'loop': tracks[k]['loop']} for n, k in sorted(m.items())}, ensure_ascii=False) + ';', '']
    open(os.path.join(SRC, 'src/data/balance/digimon-bgm.ts'), 'w', encoding='utf-8').write('\n'.join(ts))

    def to_camel(s):
        p = s.split('_'); return p[0] + ''.join(x[:1].upper() + x[1:] for x in p[1:])
    for lang in ('ko', 'en'):
        p = os.path.join(SRC, 'locales', lang, 'bgm-name.json')
        if not os.path.exists(p + '.orig'):
            shutil.copyfile(p, p + '.orig')
        j = json.load(open(p + '.orig', encoding='utf-8'))
        for n, k in m.items():
            t = tracks[k]
            j[to_camel(n)] = ('%s %s번' % (GAMES[t['game']], t['num'])) if lang == 'ko' else ('Digimon World %s #%s' % ('DS' if t['game'] == 'dsw' else 'Dawn', t['num']))
        json.dump(j, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    used_tracks = set(m.values())
    print('디지몬 곡', len(tracks), '짧은 곡', len(jingles), '전투 곡', len(battle), '들판 곡', len(field),
          '배정한 자리', len(m), '쓰인 곡', len(used_tracks), '안 쓰인 곡', sorted(set(keys) - used_tracks))


if __name__ == '__main__':
    main()
