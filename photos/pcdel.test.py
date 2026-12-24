"""pcdel.py 시험.  python3 pcdel.test.py"""
import importlib.util, json, tempfile, time
from pathlib import Path
s = importlib.util.spec_from_file_location('pcdel', Path(__file__).resolve().parent / 'pcdel.py'); P = importlib.util.module_from_spec(s); s.loader.exec_module(P)
H = Path(tempfile.mkdtemp(prefix='pcdel_'))
def w(r, n=5): p = H / r; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(b'x' * n); return p
ok = [w('사진정리/2_폰사진/2024/a.jpg'), w('사진정리/지울것/직접고른것/b.jpg'), w('아이클라우드_원본/묶음_01/c.heic'), w('Downloads/iCloud 사진 (1).zip'), w('MYBOX_원본/사진/d.jpg')]
no = [w('사진정리/기록/x.json'), w('사진정리/지울것/옮긴기록_1.json'), w('Downloads/중요.zip'), w('문서/e.jpg'), w('오즈모_편집/f.mp4')]; big = w('사진정리/3_영상/g.mov', 9); hold = w('사진정리/2_폰사진/2024/h.jpg'); other = w('사진정리/2_폰사진/2024/목록에없음.jpg')
def lst(t=None): (H / '사진분류').mkdir(exist_ok=True); (H / '사진분류' / 'PC지울목록.json').write_text(json.dumps({'만든때': time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(t)), '지울것': [{'p': str(p), 'z': 5, 'w': '시험'} for p in [*ok, *no, big, hold]]}), encoding='utf-8')
lst(); every = [*ok, *no, big, hold, other]; assert len(P.main(H, keep=[str(hold)])) == 5 and all(p.exists() for p in every)
assert P.main(H, 6, [str(hold)]) is None and all(p.exists() for p in every); lst(time.time() - 90000); assert P.main(H, 5, [str(hold)]) is None and all(p.exists() for p in every)
lst(); assert P.main(H, 5, [str(hold)]) == 5 and not any(p.exists() for p in ok) and all(p.exists() for p in [*no, big, hold, other]); assert not (H / '아이클라우드_원본/묶음_01').exists() and (H / '아이클라우드_원본').exists() and len(list((H / '사진정리/기록').glob('PC지운기록_*.csv'))) == 1; print('모두 통과')
