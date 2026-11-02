#!/usr/bin/env python3
"""DS 게임 음악(SDAT 안 SSEQ 악보 + SBNK 악기 + SWAR 파형)을 wav 로 만드는 재생기.
python tools/ds_music.py <롬.nds> <출력폴더> [곡번호 ...]
- 악보를 DS 와 같은 박자(약 192Hz 갱신, 템포 누산기 240)로 실행한다.
- 악기: DS 엔벨로프(어택·디케이·서스테인·릴리즈), 파형 PCM8·PCM16·ADPCM, 사각파(PSG)·노이즈
- 반복 구간을 찾아 「처음 ~ 두 번째 반복 끝」을 뽑고, 반복 지점(초)을 <출력폴더>/loops.json 에 적는다
  (그 지점부터 끝까지가 정확히 한 바퀴라서, 거기로 되돌아가면 끊김 없이 이어진다).
롬 파일 해석은 ndspy, 소리 합성은 numpy."""
import json, math, os, struct, sys, wave
import numpy as np
import ndspy.rom, ndspy.soundArchive as sa, ndspy.soundBank as sb

OUT_RATE = 44100
FRAME_SEC = 64 * 2728 / 33513982          # DS 소리 갱신 주기(약 5.2ms)
SPF = OUT_RATE * FRAME_SEC                  # 갱신 한 번에 해당하는 출력 샘플 수(소수)
AMP_MIN = -92544                            # 엔벨로프 최저(소리 없음), 단위 0.1dB/128
MAX_SEC = 420

ATTACK_TABLE = [0x00, 0x01, 0x05, 0x0E, 0x1A, 0x26, 0x33, 0x3F, 0x49, 0x54, 0x5C, 0x64, 0x6D, 0x74, 0x7B, 0x7F, 0x84, 0x89, 0x8F]


def attack_rate(a):
    return 255 - a if a < 109 else ATTACK_TABLE[127 - a]


def fall_rate(x):
    if x == 127:
        return 0xFFFF
    if x == 126:
        return 0x3C00
    if x < 50:
        return x * 2 + 1
    return 0x1E00 // (126 - x)


def db_sq(x):
    """0~127 값 → 데시벨(제곱 곡선, DS 의 decibel square table 과 같은 모양). 0 은 무음"""
    if x <= 0:
        return -72.3
    return max(-72.3, 40 * math.log10(min(127, x) / 127))


def sustain_level(s):
    return int(db_sq(s) * 10 * 128)


IMA_STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
            130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166,
            1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845,
            8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767]
IMA_INDEX = [-1, -1, -1, -1, 2, 4, 6, 8]


def decode_adpcm(data):
    pred, idx = struct.unpack_from('<hB', data, 0)
    idx = min(88, max(0, idx))
    out = []
    for b in data[4:]:
        for n in (b & 15, b >> 4):
            step = IMA_STEP[idx]
            diff = step >> 3
            if n & 1: diff += step >> 2
            if n & 2: diff += step >> 1
            if n & 4: diff += step
            pred = max(-32767, pred - diff) if n & 8 else min(32767, pred + diff)
            idx = min(88, max(0, idx + IMA_INDEX[n & 7]))
            out.append(pred)
    return np.array(out, dtype=np.float32) / 32768


class Sample:
    """파형 하나(소리 배열, 실제 재생 속도, 반복 시작·끝)"""

    def __init__(self, w):
        t = int(w.waveType)
        d = bytes(w.data)
        if t == 0:
            x = np.frombuffer(d, dtype=np.int8).astype(np.float32) / 128; per_word = 4; head = 0
        elif t == 1:
            x = np.frombuffer(d[:len(d) // 2 * 2], dtype='<i2').astype(np.float32) / 32768; per_word = 2; head = 0
        else:
            x = decode_adpcm(d); per_word = 8; head = 8      # ADPCM 은 앞 4바이트가 머리(시작값·단계)
        self.rate = 16756991 / w.time if w.time else w.sampleRate
        self.looped = bool(w.isLooped)
        self.loop_start = max(0, w.loopOffset * per_word - head)
        self.end = min(len(x), max(1, w.totalLength * per_word - head))
        self.x = np.concatenate([x[:self.end], x[self.loop_start:self.loop_start + 1] if self.looped else np.zeros(1, np.float32)])


def psg_sample(duty):
    d = (duty + 1) if duty < 7 else 0
    wv = np.array([1.0 if i < d else -1.0 for i in range(8)], np.float32) * 0.5
    s = Sample.__new__(Sample)
    s.x = np.concatenate([wv, wv[:1]]); s.rate = 440 * 8; s.looped = True; s.loop_start = 0; s.end = 8
    return s


def noise_sample():
    rng = np.random.default_rng(1)
    s = Sample.__new__(Sample)
    n = 32768
    s.x = (rng.integers(0, 2, n).astype(np.float32) * 2 - 1) * 0.5
    s.x = np.concatenate([s.x, s.x[:1]]); s.rate = 440 * 8 * 4; s.looped = True; s.loop_start = 0; s.end = n
    return s


class Voice:
    def __init__(self, track, key, vel, length, nd, smp):
        self.t = track; self.key = key; self.vel = vel; self.length = length
        self.nd = nd; self.smp = smp
        self.amp = AMP_MIN; self.stage = 0           # 0 어택, 1 디케이, 2 서스테인, 3 릴리즈
        a = nd.attack if track.attack is None else track.attack
        d = nd.decay if track.decay is None else track.decay
        s = nd.sustain if track.sustain is None else track.sustain
        r = nd.release if track.release is None else track.release
        self.ar = attack_rate(a); self.dr = fall_rate(d); self.sl = sustain_level(s); self.rr = fall_rate(r)
        self.mod_delay = track.mod_delay; self.mod_phase = 0.0
        self.frames = []; self.done = False; self.start_frame = None

    def release(self):
        if self.stage < 3:
            self.stage = 3

    def env_step(self):
        if self.stage == 0:
            self.amp = -((self.ar * -self.amp) >> 8) if self.ar < 255 else 0
            if self.amp >= -1 or self.ar == 0 and False:
                self.amp = 0; self.stage = 1
            if self.ar == 0:
                self.amp = 0; self.stage = 1
        elif self.stage == 1:
            self.amp -= self.dr
            if self.amp <= self.sl:
                self.amp = self.sl; self.stage = 2
        elif self.stage == 3:
            self.amp -= self.rr
            if self.amp <= AMP_MIN:
                self.done = True


class Track:
    def __init__(self, pos):
        self.pos = pos; self.wait = 0; self.alive = True
        self.prg = 0; self.vol = 127; self.expr = 127; self.pan = 64; self.transpose = 0
        self.bend = 0; self.bend_range = 2; self.note_wait = True; self.tie = False
        self.attack = self.decay = self.sustain = self.release = None
        self.mod_depth = 0; self.mod_speed = 16; self.mod_type = 0; self.mod_range = 1; self.mod_delay = 0
        self.calls = []; self.loops = []; self.cond = True; self.voices = []
        self.tie_voice = None


class Song:
    def __init__(self, sdat, seq_index):
        self.name, self.seq = sdat.sequences[seq_index]
        self.data = bytes(self.seq._eventsData)
        self.bank = sdat.banks[self.seq.bankID][1]
        self.warcs = [sdat.waveArchives[i][1] if 0 <= i < len(sdat.waveArchives) and sdat.waveArchives[i][1] else None
                      for i in self.bank.waveArchiveIDs]
        self.seq_vol = self.seq.volume
        self.cache = {}
        self.vars = [0] * 32
        self.tempo = 120; self.master_vol = 127
        self.tracks = [Track(0)]
        self.voices = []
        self.unknown = set()
        self.loop_marks = []    # (트랙 번호, 되돌아간 곳 offset, 프레임)
        self.first_seen = {}    # (트랙 번호, offset) → 처음 실행한 틱 프레임

    # ---------- 악기 ----------
    def note_def(self, prg, key):
        if prg >= len(self.bank.instruments):
            return None
        ins = self.bank.instruments[prg]
        if ins is None:
            return None
        if isinstance(ins, sb.SingleNoteInstrument):
            return ins.noteDefinition
        if isinstance(ins, sb.RangeInstrument):
            i = key - ins.firstPitch
            if 0 <= i < len(ins.noteDefinitions):
                return ins.noteDefinitions[i]
            return None
        if isinstance(ins, sb.RegionalInstrument):
            for r in ins.regions:
                if key <= r.lastPitch:
                    return r.noteDefinition
            return None
        return None

    def sample(self, nd):
        t = int(nd.type)
        k = (t, nd.waveID, nd.waveArchiveIDID)
        if k in self.cache:
            return self.cache[k]
        s = None
        if t == 2:
            s = psg_sample(nd.waveID)
        elif t == 3:
            s = noise_sample()
        else:
            w = self.warcs[nd.waveArchiveIDID] if nd.waveArchiveIDID < len(self.warcs) else None
            if w is not None and nd.waveID < len(w.waves):
                s = Sample(w.waves[nd.waveID])
        self.cache[k] = s
        return s

    # ---------- 악보 읽기 ----------
    def u8(self, t):
        v = self.data[t.pos]; t.pos += 1; return v

    def s8(self, t):
        v = self.u8(t); return v - 256 if v > 127 else v

    def u16(self, t):
        v = self.data[t.pos] | self.data[t.pos + 1] << 8; t.pos += 2; return v

    def s16(self, t):
        v = self.u16(t); return v - 65536 if v > 32767 else v

    def u24(self, t):
        v = self.data[t.pos] | self.data[t.pos + 1] << 8 | self.data[t.pos + 2] << 16; t.pos += 3; return v

    def varlen(self, t):
        v = 0
        while True:
            b = self.u8(t); v = (v << 7) | (b & 0x7F)
            if not b & 0x80:
                return v

    ARG = {**{c: 'u8' for c in range(0xC0, 0xD6)}, 0xE0: 's16', 0xE1: 'u16', 0xE3: 's16', 0x80: 'var', 0x81: 'var'}

    def read_arg(self, t, kind):
        return {'u8': self.u8, 's16': self.s16, 'u16': self.u16, 'var': self.varlen}[kind](t)

    def step_track(self, ti, t, frame):
        """틱 하나: 기다림이 끝날 때까지 명령 실행"""
        guard = 0
        while t.alive and t.wait == 0:
            guard += 1
            if guard > 10000:
                t.alive = False; break
            key = (ti, t.pos)
            if key not in self.first_seen:
                self.first_seen[key] = frame
            cmd = self.u8(t)
            override = None
            if cmd == 0xA0:                         # 무작위 값
                cmd = self.u8(t); override = 'rand'
            elif cmd == 0xA1:                       # 변수 값
                cmd = self.u8(t); override = 'var'
            elif cmd == 0xA2:                       # 조건
                cond = t.cond; cmd = self.u8(t)
                if not cond:
                    self.skip(t, cmd); continue

            def last_arg(kind):
                if override == 'rand':
                    lo, hi = self.s16(t), self.s16(t); return int(np.random.default_rng(t.pos).integers(min(lo, hi), max(lo, hi) + 1))
                if override == 'var':
                    return self.vars[self.u8(t) & 31]
                return self.read_arg(t, kind)

            if cmd < 0x80:
                vel = self.u8(t); length = last_arg('var')
                self.note_on(ti, t, cmd, vel, length, frame)
                if t.note_wait:
                    t.wait = length
            elif cmd == 0x80:
                t.wait = last_arg('var')
            elif cmd == 0x81:
                t.prg = last_arg('var')
            elif cmd == 0x93:
                n = self.u8(t); off = self.u24(t)
                nt = Track(off)
                while len(self.tracks) <= n:
                    self.tracks.append(None)
                if self.tracks[n] is None or n != 0:
                    self.tracks[n] = nt
            elif cmd == 0x94:
                off = self.u24(t)
                if off <= t.pos:
                    self.loop_marks.append((ti, off, frame))
                t.pos = off
            elif cmd == 0x95:
                off = self.u24(t); t.calls.append(t.pos); t.pos = off
            elif 0xB0 <= cmd <= 0xBD:
                v = self.u8(t) & 31; val = last_arg('s16'); self.var_op(t, cmd, v, val)
            elif 0xC0 <= cmd <= 0xD5:
                val = last_arg('u8'); self.ctrl(t, cmd, val)
            elif cmd == 0xD6:
                self.u8(t)
            elif cmd == 0xE0:
                t.mod_delay = last_arg('s16')
            elif cmd == 0xE1:
                self.tempo = last_arg('u16')
            elif cmd == 0xE3:
                last_arg('s16')
            elif cmd == 0xFC:
                if t.loops:
                    start, count = t.loops[-1]
                    if count == 0:
                        t.pos = start                   # 0 은 끝없이
                    elif count > 1:
                        t.loops[-1] = (start, count - 1); t.pos = start
                    else:
                        t.loops.pop()
            elif cmd == 0xFD:
                if t.calls:
                    t.pos = t.calls.pop()
                else:
                    t.alive = False
            elif cmd == 0xFE:
                self.u16(t)
            elif cmd == 0xFF:
                t.alive = False
            else:
                self.unknown.add(cmd); t.alive = False

    def skip(self, t, cmd):
        """조건이 거짓일 때 명령 하나 건너뛰기"""
        if cmd < 0x80:
            self.u8(t); self.varlen(t)
        elif cmd in (0x80, 0x81):
            self.varlen(t)
        elif cmd == 0x93:
            t.pos += 4
        elif cmd in (0x94, 0x95):
            t.pos += 3
        elif 0xB0 <= cmd <= 0xBD:
            t.pos += 3
        elif 0xC0 <= cmd <= 0xD6:
            t.pos += 1
        elif cmd in (0xE0, 0xE1, 0xE3, 0xFE):
            t.pos += 2

    def var_op(self, t, cmd, v, val):
        V = self.vars
        if cmd == 0xB0: V[v] = val
        elif cmd == 0xB1: V[v] += val
        elif cmd == 0xB2: V[v] -= val
        elif cmd == 0xB3: V[v] *= val
        elif cmd == 0xB4: V[v] = int(V[v] / val) if val else V[v]
        elif cmd == 0xB5: V[v] = V[v] << val if val >= 0 else V[v] >> -val
        elif cmd == 0xB6: V[v] = int(np.random.default_rng(v).integers(0, abs(val) + 1)) * (1 if val >= 0 else -1)
        elif cmd == 0xB8: t.cond = V[v] == val
        elif cmd == 0xB9: t.cond = V[v] >= val
        elif cmd == 0xBA: t.cond = V[v] > val
        elif cmd == 0xBB: t.cond = V[v] <= val
        elif cmd == 0xBC: t.cond = V[v] < val
        elif cmd == 0xBD: t.cond = V[v] != val

    def ctrl(self, t, cmd, val):
        sv = val - 256 if val > 127 else val
        if cmd == 0xC0: t.pan = val
        elif cmd == 0xC1: t.vol = val
        elif cmd == 0xC2: self.master_vol = val
        elif cmd == 0xC3: t.transpose = sv
        elif cmd == 0xC4: t.bend = sv
        elif cmd == 0xC5: t.bend_range = val
        elif cmd == 0xC7: t.note_wait = val == 1
        elif cmd == 0xC8:
            t.tie = val != 0
            if not t.tie and t.tie_voice:
                t.tie_voice.release(); t.tie_voice = None
        elif cmd == 0xCA: t.mod_depth = val
        elif cmd == 0xCB: t.mod_speed = val
        elif cmd == 0xCC: t.mod_type = val
        elif cmd == 0xCD: t.mod_range = val
        elif cmd == 0xD0: t.attack = val
        elif cmd == 0xD1: t.decay = val
        elif cmd == 0xD2: t.sustain = val
        elif cmd == 0xD3: t.release = val
        elif cmd == 0xD4: t.loops.append((t.pos, val))
        elif cmd == 0xD5: t.expr = val

    def note_on(self, ti, t, key, vel, length, frame):
        k = max(0, min(127, key + t.transpose))
        if t.tie and t.tie_voice and not t.tie_voice.done:
            t.tie_voice.key = k; t.tie_voice.vel = vel; return
        nd = self.note_def(t.prg, k)
        if nd is None:
            return
        smp = self.sample(nd)
        if smp is None:
            return
        v = Voice(t, k, vel, 0 if t.tie else length, nd, smp)
        v.start_frame = frame
        self.voices.append(v)
        if t.tie:
            t.tie_voice = v

    # ---------- 실행 + 합성 ----------
    def run(self):
        acc = 0; frame = 0; max_frames = int(MAX_SEC / FRAME_SEC)
        finished = []
        loop_end1 = loop_end2 = None; loop_track = None
        while frame < max_frames:
            acc += self.tempo
            while acc >= 240:
                acc -= 240
                for ti, t in enumerate(list(self.tracks)):
                    if t is None or not t.alive:
                        continue
                    if t.wait > 0:
                        t.wait -= 1
                    if t.wait == 0:
                        self.step_track(ti, t, frame)
                for v in self.voices:                 # 음 길이는 틱으로 센다
                    if v.length > 0 and v.stage < 3:
                        v.length -= 1
                        if v.length == 0:
                            v.release()
            # 반복 구간: 처음 되돌아간 트랙을 기준으로
            if self.loop_marks:
                if loop_track is None:
                    loop_track = self.loop_marks[0][0]
                marks = [m for m in self.loop_marks if m[0] == loop_track]
                if len(marks) >= 1 and loop_end1 is None:
                    loop_end1 = marks[0][2]
                if len(marks) >= 2:
                    loop_end2 = marks[1][2]; break
            alive = any(t is not None and t.alive for t in self.tracks)
            # 음 하나하나의 이 프레임 값(음량 L·R, 재생 속도)
            for v in self.voices:
                v.env_step()
                if v.done:
                    continue
                t = v.t
                lfo = 0.0
                if t.mod_depth:
                    if v.mod_delay > 0:
                        v.mod_delay -= 1
                    else:
                        v.mod_phase += t.mod_speed * 64 / 32768
                        lfo = math.sin(2 * math.pi * v.mod_phase) * t.mod_depth * max(1, t.mod_range) / 128
                semis = v.key - v.nd.pitch + t.bend * t.bend_range / 128
                db = (v.amp / 1280 + db_sq(v.vel) + db_sq(t.vol) + db_sq(t.expr) + db_sq(self.master_vol) + db_sq(self.seq_vol))
                pan = t.pan + (v.nd.pan - 64)
                if t.mod_type == 0:
                    semis += lfo * 0.5
                elif t.mod_type == 1:
                    db += lfo * 6
                else:
                    pan += lfo * 32
                pan = max(0, min(127, pan))
                g = 10 ** (db / 20)
                step = v.smp.rate * 2 ** (semis / 12) / OUT_RATE
                v.frames.append((g * (127 - pan) / 127, g * pan / 127, step))
            keep = []
            for v in self.voices:
                (finished if v.done else keep).append(v)
            self.voices = keep
            frame += 1
            if not alive and not self.voices:
                break
        finished += self.voices
        self.n_frames = frame
        return finished, loop_end1, loop_end2

    def render(self):
        voices, e1, e2 = self.run()
        n = int(self.n_frames * SPF) + OUT_RATE
        out = np.zeros((2, n), np.float32)
        edges = np.round(np.arange(self.n_frames + 1) * SPF).astype(np.int64)
        for v in voices:
            if not v.frames:
                continue
            f0 = v.start_frame; nf = len(v.frames)
            if f0 + nf > self.n_frames:
                nf = self.n_frames - f0
            if nf <= 0:
                continue
            arr = np.array(v.frames[:nf], np.float32)
            counts = np.diff(edges[f0:f0 + nf + 1])
            gl = np.repeat(arr[:, 0], counts); gr = np.repeat(arr[:, 1], counts); st = np.repeat(arr[:, 2], counts)
            pos = np.concatenate([[0.0], np.cumsum(st[:-1], dtype=np.float64)])
            s = v.smp
            if s.looped and s.end > s.loop_start:
                L = s.end - s.loop_start
                over = pos >= s.end
                pos[over] = s.loop_start + np.mod(pos[over] - s.loop_start, L)
            else:
                cut = pos < s.end - 1
                pos = pos[cut]; gl = gl[:len(pos)]; gr = gr[:len(pos)]
            i = pos.astype(np.int64); fr = (pos - i).astype(np.float32)
            x = s.x[i] * (1 - fr) + s.x[np.minimum(i + 1, len(s.x) - 1)] * fr
            a = edges[f0]
            out[0, a:a + len(x)] += x * gl
            out[1, a:a + len(x)] += x * gr
        if e2 is not None:
            end = int(edges[e2]); loop = edges[e1] / OUT_RATE
        else:
            nz = np.nonzero(np.abs(out).max(axis=0) > 1e-4)[0]
            end = int(nz[-1]) + 1 if len(nz) else 1; loop = 0.0
        return out[:, :end], loop


def normalize(x):
    rms = float(np.sqrt(np.mean(x ** 2))) or 1.0
    x = x * (0.12 / rms)                       # 곡끼리 크기를 맞춘다(약 -18dBFS)
    peak = float(np.abs(x).max())
    if peak > 0.97:
        x = np.tanh(x / 0.97) * 0.97 if peak < 1.6 else x * (0.97 / peak)
    return x


def write_wav(path, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').T.copy()
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(OUT_RATE); w.writeframes(pcm.tobytes())


def main():
    rom_path, out_dir = sys.argv[1], sys.argv[2]
    pick = [int(a) for a in sys.argv[3:]]
    os.makedirs(out_dir, exist_ok=True)
    rom = ndspy.rom.NintendoDSRom.fromFile(rom_path)
    sdat = sa.SDAT(next(f for f in rom.files if f[:4] == b'SDAT'))
    lp = os.path.join(out_dir, 'loops.json')
    loops = json.load(open(lp)) if os.path.exists(lp) else {}
    for i in (pick or range(len(sdat.sequences))):
        name, seq = sdat.sequences[i]
        if seq is None:
            continue
        song = Song(sdat, i)
        x, loop = song.render()
        x = normalize(x)
        write_wav(os.path.join(out_dir, name + '.wav'), x)
        loops[name] = {'loop': round(loop, 3), 'length': round(x.shape[1] / OUT_RATE, 3), 'tempo': song.tempo,
                       'unknown': sorted(song.unknown)}
        print('%-8s %6.1f초 반복 %6.1f초 템포 %d %s' % (name, x.shape[1] / OUT_RATE, loop, song.tempo,
                                                 ('모르는 명령 ' + ','.join('%02X' % c for c in song.unknown)) if song.unknown else ''), flush=True)
        json.dump(loops, open(lp, 'w'), indent=1)


if __name__ == '__main__':
    main()
