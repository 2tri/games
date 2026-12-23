"""periods.py 시험. 가짜 파일로만 한다.  python periods.test.py"""
import json, shutil, subprocess, sys, tempfile
from pathlib import Path
HERE = Path(__file__).resolve().parent; H = Path(tempfile.mkdtemp()); to, pk = H / '사진정리', H / '고르기'; mv, k = [], [100]
def put(r, t=''):
    p = to / r; p.parent.mkdir(parents=True, exist_ok=True); k[0] += 1; p.write_bytes(b'x' * k[0]); mv.append({'from': f'old/{r}', 'to': str(p), 'size': k[0], 'shot': t}); return k[0]
def go(*a): r = subprocess.run(a, capture_output=True, text=True, encoding='utf-8'); assert r.returncode == 0, r.stdout + r.stderr; return r.stdout
tree = lambda: {p.relative_to(to).as_posix(): p.stat().st_size for p in to.rglob('*') if p.is_file() and p.relative_to(to).parts[0] != '기록'}
try:
    A, B = '2017-01-25 10:00:00', '2017-01-26 23:59:59'; a, b = '2_폰사진/2017/2017-01/', '비슷한사진_0125_100000_4장/'
    z = {n: put(r, t) for n, r, t in [('live', a + 'IMG_1.HEIC', A), ('livev', a + 'IMG_1.MOV', A), ('cam', '1_카메라/2017-01-25/IMG_1.JPG', A), ('vid', '3_영상/2017/IMG_1.MOV', B), ('before', a + 'IMG_8.JPG', '2017-01-24 23:59:59'), ('s1', a + b + 'S1.JPG', A), ('s2', a + b + 'S2.HEIC', A), ('s2v', a + b + 'S2.MOV', A), ('cap', '4_화면캡처/2017/C.PNG', A), ('rcv', '5_받은사진/2017/R.JPG', A), ('fix', '5_받은사진/2024/F.JPG', '2024-12-27 10:00:00'), ('wed', '0_웨딩/원본/W.JPG', A), ('norm', '2_폰사진/2021/2021-06/N.JPG', '2021-06-29 09:00:00'), ('one', '2_폰사진/2021/2021-06/비슷한사진_0629_090000_3장/O.JPG', '2021-06-29 09:00:00'), ('ok1', '2_폰사진/2021/2021-06/비슷한사진_0629_100000_2장/K1.JPG', ''), ('ok2', '2_폰사진/2021/2021-06/비슷한사진_0629_100000_2장/K2.JPG', ''), ('m1', '2_폰사진/2021/2021-06/비슷한사진_0629_110000_5장/M1.JPG', ''), ('m2', '2_폰사진/2021/2021-06/비슷한사진_0629_110000_5장/M2.JPG', ''), ('v28', '2_폰사진/2025/2025-08/V28.JPG', '2025-08-28 10:00:00'), ('v30', '2_폰사진/2025/2025-08/V30.JPG', '2025-08-30 10:00:00')]}
    (to / '기록').mkdir(); (to / '기록' / '이동기록_20200101_000000.json').write_text(json.dumps(dict(src='x', to=str(to), moves=mv)), encoding='utf-8'); pk.mkdir()
    (pk / '시기후보.csv').write_text('번호,첫날,끝날,장수,위치,이름\n1,2017-01-25,2017-01-26,5,,\n2,2021-06-29,2021-06-29,2,,\n3,2025-08-28,2025-08-31,2,,\n', encoding='utf-8-sig'); (pk / '시기이름.csv').write_text('번호,이름\n1,2017년 01월 태국여행(파타야)\n2,평소\n3,2025년 08월 여행\n', encoding='utf-8-sig'); (pk / '웨딩보정본.csv').write_text(f'파일\n"{to / "5_받은사진/2024/F.JPG"}"\n', encoding='utf-8-sig')
    c = [sys.executable, '-I', str(HERE / 'periods.py'), str(to), str(pk), '3=2025-08-30~2025-08-31']; t0 = tree(); o = go(*c); assert tree() == t0 and '아무것도 옮기지 않음' in o; o = go(*c, '--run'); t = tree(); print(o); at = {v: x for x, v in t.items()}; assert len(t) == len(t0) and '같음' in o
    d = '8_여행과행사/2017년 01월 태국여행(파타야)/'; three = [at[z['live']], at[z['cam']], at[z['vid']]]; assert all(x.startswith(d) and x.count('/') == 2 for x in three); st = [x.rsplit('.', 1)[0] for x in three]; assert len(set(st)) == 3, ('서로 다른 사진이 라이브 포토처럼 묶이면 안 된다', st); assert at[z['livev']].rsplit('.', 1)[0] == st[0]
    assert at[z['s1']] == d + '비슷한사진_0125_100000_2장/S1.JPG' and at[z['s2v']] == d + '비슷한사진_0125_100000_2장/S2.MOV'; assert at[z['fix']] == '0_웨딩/스튜디오보정본/F.JPG' and at[z['v30']] == '8_여행과행사/2025년 08월 여행/V30.JPG'
    for n in ('before', 'cap', 'rcv', 'wed', 'norm', 'ok1', 'ok2', 'v28'): assert t0[at[z[n]]] == z[n], n
    assert at[z['one']] == '2_폰사진/2021/2021-06/O.JPG' and at[z['m2']] == '2_폰사진/2021/2021-06/비슷한사진_0629_110000_2장/M2.JPG'; assert not (to / '1_카메라/2017-01-25').exists()
    assert '옮길 것 없음' in go(*c, '--run') and tree() == t; go('node', str(HERE / 'sort.js'), '--undo', str(to)); assert tree() == t0, '되돌리면 처음과 같다'; print('시험 통과')
finally: shutil.rmtree(H, ignore_errors=True)
