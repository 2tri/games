#!/usr/bin/env python3
"""Audacity 프로젝트(.aup3/.aup4, sqlite) 읽기: 트랙·조각(clip)·소리 블록을 구조대로 꺼낸다.
python tools/aup.py <프로젝트>        → 트랙과 조각 목록(시작 시각·길이·이름)
프로젝트 문서(doc)는 Audacity 의 이진 XML(ProjectSerializer) 형식이다."""
import os, shutil, sqlite3, struct, sys, tempfile
import numpy as np


def _open_copy(path):
    """열려 있는 프로젝트도 읽히게 복사본(-wal·-shm 포함)을 연다"""
    d = tempfile.mkdtemp(); ext = os.path.splitext(path)[1]
    for e in ('', '-wal', '-shm'):
        if os.path.exists(path + e):
            shutil.copyfile(path + e, os.path.join(d, 'p' + ext + e))
    return sqlite3.connect(os.path.join(d, 'p' + ext))


def _parse(dict_blob, doc_blob):
    names = {}; cs = 2

    def walk(b, build):
        nonlocal cs
        i = 0; root = {'tag': '', 'attrs': {}, 'kids': []}; stack = [root]
        while i < len(b):
            op = b[i]; i += 1
            if op == 0:                                     # 글자 크기
                cs = b[i]; i += 1
            elif op == 15:                                  # 이름 정의
                nid, ln = struct.unpack_from('<HH', b, i); i += 4
                names[nid] = b[i:i + ln].decode('utf-16-le' if cs == 2 else 'utf-32-le' if cs == 4 else 'latin1'); i += ln
            elif op == 1:                                   # 시작 태그
                nid, = struct.unpack_from('<H', b, i); i += 2
                node = {'tag': names.get(nid, nid), 'attrs': {}, 'kids': []}
                stack[-1]['kids'].append(node); stack.append(node)
            elif op == 2:                                   # 끝 태그
                i += 2; stack.pop()
            elif op == 3:                                   # 문자열
                nid, ln = struct.unpack_from('<HI', b, i); i += 6
                stack[-1]['attrs'][names.get(nid, nid)] = b[i:i + ln].decode('utf-16-le' if cs == 2 else 'latin1', 'replace'); i += ln
            elif op in (4, 6):                              # int, long
                nid, v = struct.unpack_from('<Hi', b, i); i += 6; stack[-1]['attrs'][names.get(nid, nid)] = v
            elif op == 5:                                   # bool
                nid, v = struct.unpack_from('<HB', b, i); i += 3; stack[-1]['attrs'][names.get(nid, nid)] = bool(v)
            elif op == 7:                                   # long long
                nid, v = struct.unpack_from('<Hq', b, i); i += 10; stack[-1]['attrs'][names.get(nid, nid)] = v
            elif op == 8:                                   # size_t
                nid, v = struct.unpack_from('<HI', b, i); i += 6; stack[-1]['attrs'][names.get(nid, nid)] = v
            elif op == 9:                                   # float + 자릿수
                nid, v, _ = struct.unpack_from('<Hfi', b, i); i += 10; stack[-1]['attrs'][names.get(nid, nid)] = v
            elif op == 10:                                  # double + 자릿수
                nid, v, _ = struct.unpack_from('<Hdi', b, i); i += 14; stack[-1]['attrs'][names.get(nid, nid)] = v
            elif op in (11, 12):                            # 데이터·raw
                ln, = struct.unpack_from('<I', b, i); i += 4 + ln
            elif op in (13, 14):                            # push / pop
                pass
            elif op == 16:                                  # 이름 붙은 이진 데이터(Audacity 4, 미리보기 그림 등)
                nid, ln = struct.unpack_from('<HI', b, i); i += 6 + ln
            else:
                raise ValueError('모르는 형식 %d (위치 %d)' % (op, i - 1))
        return root
    walk(dict_blob, False)
    return walk(doc_blob, True)


def _find(node, tag, out=None):
    out = [] if out is None else out
    for k in node['kids']:
        if k['tag'] == tag:
            out.append(k)
        _find(k, tag, out)
    return out


def load(path):
    """→ (표본 속도, [트랙]) 트랙 = {'name', 'clips': [{'name', 'start'(초), 'channels': [np.float32 배열]}]}"""
    c = _open_copy(path)
    d, doc = c.execute('select dict, doc from project').fetchone()
    root = _parse(d, doc)
    blocks = {}
    for bid, fmt, s in c.execute('select blockid, sampleformat, samples from sampleblocks'):
        blocks[bid] = np.frombuffer(s, '<f4') if (fmt & 0xF) == 0xF else np.frombuffer(s, '<i2').astype(np.float32) / 32768
    proj = _find(root, 'project')
    rate = float(proj[0]['attrs'].get('rate', 44100)) if proj else 44100.0
    tracks = []
    for wt in _find(root, 'wavetrack'):
        rate = float(wt['attrs'].get('rate', rate))
        clips = []
        for wc in [k for k in wt['kids'] if k['tag'] == 'waveclip']:
            chans = []
            for seq in [k for k in wc['kids'] if k['tag'] == 'sequence']:
                parts = sorted(((wb['attrs'].get('start', 0), wb['attrs'].get('blockid')) for wb in seq['kids'] if wb['tag'] == 'waveblock'))
                x = np.concatenate([blocks[b] if b in blocks and b > 0 else np.zeros(0, np.float32) for _, b in parts]) if parts else np.zeros(0, np.float32)
                tl, tr = wc['attrs'].get('trimLeft', 0.0), wc['attrs'].get('trimRight', 0.0)
                a = int(round(tl * rate)); e = len(x) - int(round(tr * rate))
                chans.append(x[a:max(a, e)])
            off = wc['attrs'].get('offset', 0.0) + wc['attrs'].get('trimLeft', 0.0)
            clips.append({'name': wc['attrs'].get('name', ''), 'start': off, 'channels': chans})
        tracks.append({'name': wt['attrs'].get('name', ''), 'channel': wt['attrs'].get('channel'), 'clips': clips})
    c.close()
    return rate, tracks


if __name__ == '__main__':
    rate, tracks = load(sys.argv[1])
    print('표본 속도', rate, '트랙', len(tracks))
    for t in tracks:
        print('트랙', repr(t['name']), 'channel', t['channel'])
        for cl in t['clips']:
            n = len(cl['channels'][0]) if cl['channels'] else 0
            print('   조각 %-16r 시작 %7.1f초 길이 %7.1f초 채널 %d' % (cl['name'], cl['start'], n / rate, len(cl['channels'])))
