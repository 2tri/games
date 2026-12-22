/* MYBOX 사진 목록 받기 — 북마크 버튼 안에 그대로 들어가는 코드.
   하는 일: MYBOX 사진 화면이 쓰는 목록 주소 하나에 GET으로 물어보고, 받은 줄을 CSV로 저장한다.
   하지 않는 일: 지우기·옮기기·공유, 다른 주소로 보내기, 쿠키 읽기, 바깥 스크립트 불러오기, 위치 저장. */
async function myboxList() {
  'use strict';
  const API = 'https://photo.mybox.naver.com/v3/api/files', SIZE = 200, ID = 'mybox-list-panel';
  if (location.origin !== 'https://mybox.naver.com') { alert('MYBOX 웹 화면(mybox.naver.com)에서 눌러 주세요.'); return; }
  if (document.getElementById(ID)) return;

  /* 작은 창 */
  const host = document.createElement('div'); host.id = ID;
  Object.assign(host.style, { position: 'fixed', right: '20px', bottom: '20px', zIndex: '2147483647' });
  const box = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
  Object.assign(box.style, { width: '320px', boxSizing: 'border-box', padding: '16px', background: '#111', color: '#fff', font: '15px/1.5 "Noto Sans KR","Malgun Gothic",sans-serif', boxShadow: '0 6px 24px rgba(0,0,0,.4)' });
  const el = (tag, text, css, to = box) => { const e = document.createElement(tag); if (text) e.textContent = text; Object.assign(e.style, css || {}); return to.appendChild(e); };
  el('div', 'MYBOX 사진 목록 받기', { fontWeight: '700', fontSize: '17px', marginBottom: '8px' });
  const line = el('div', '', { marginBottom: '8px' }), pick = (from, to, val, unit) => {
    const s = el('select', '', { font: 'inherit', padding: '6px', color: '#111', background: '#fff' }, line);
    for (let i = from; i <= to; i++) { const o = el('option', i + unit, null, s); o.value = i; }
    s.value = val; return s;
  };
  const year = pick(2000, new Date().getFullYear(), 2012, '년'), mon = pick(1, 12, 1, '월'); el('span', ' 부터', null, line);
  const say = el('div', '목록만 읽어요. 사진은 받지 않아요.', { minHeight: '46px', whiteSpace: 'pre-line' }); say.setAttribute('role', 'status');
  const row = el('div', '', { display: 'flex', gap: '8px', marginTop: '10px' }), css = { font: 'inherit', fontWeight: '700', padding: '8px 14px', border: '2px solid #fff', background: '#111', color: '#fff', cursor: 'pointer' };
  const go = el('button', '받기', { ...css, background: '#fff', color: '#111' }, row), stop = el('button', '멈춤', css, row), close = el('button', '닫기', css, row);
  document.body.appendChild(host);

  let halt = false; stop.hidden = true;
  const wait = ms => new Promise(r => setTimeout(r, ms)), n0 = n => n.toLocaleString('ko-KR');

  /* 요청은 여기 한 곳에서만, 정해 둔 주소로만 */
  const ask = async start => {
    const u = new URL(API);
    u.search = new URLSearchParams([['startIndex', start], ['displayCount', SIZE], ['sort', 'E'], ['order', 'D'], ['fileType', 'I'], ['fileType', 'V'], ['addition', '{"count":{}}'], ['include', 'resourceKey']]);
    if (u.origin + u.pathname !== API) throw new Error('정해 둔 주소가 아니에요');
    for (let again = 0; ; again++) {
      const r = await fetch(u, { method: 'GET', credentials: 'include', redirect: 'error', headers: { Accept: 'application/json' } });
      if ((r.status === 429 || r.status === 503) && again < 2) { say.textContent = '천천히 하라는 답이 와서 잠깐 쉬어요.'; await wait(4000 * (again + 1)); if (halt) return null; continue; }
      if (r.status === 401 || r.status === 403) throw new Error('로그인이 풀린 것 같아요. 다시 로그인한 뒤 눌러 주세요');
      if (!r.ok) throw new Error('MYBOX 답이 이상해요(' + r.status + ')');
      const j = await r.json();
      if (j.resultcode !== '000' || !j.resultvalue || !Array.isArray(j.resultvalue.files)) throw new Error('MYBOX 답의 모양이 달라졌어요(' + (j.resultcode || '?') + ')');
      return j.resultvalue;
    }
  };
  const time = v => { const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/.exec(v || ''); return m && +m[1] > 1900 ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}` : ''; };

  stop.onclick = () => { halt = true; };
  close.onclick = () => { halt = true; host.remove(); };
  go.onclick = async () => {
    halt = false; go.hidden = close.hidden = true; stop.hidden = false; year.disabled = mon.disabled = true;
    const got = new Map(), from = year.value + '-' + String(mon.value).padStart(2, '0');
    let total = null, start = 0, page = 0;
    try {
      while (!halt) {
        const v = await ask(start); if (!v) break;
        if (v.addition && Number.isFinite(v.addition.count)) total = v.addition.count;
        for (const f of v.files) got.set(f.resourceKey || [f.fileIdx, f.exifDate, f.fileSize].join('|'), f);
        page++; start += v.files.length;
        say.textContent = `${page}쪽째, ${n0(got.size)}건` + (total == null ? '' : ` / 전체 ${n0(total)}건`);
        if (!v.files.length || (total != null && start >= total) || (total == null && v.files.length < SIZE)) break;
        await wait(300 + Math.random() * 300);
      }
      if (halt) { say.textContent = '멈췄어요. 다 받지 않은 목록은 저장하지 않아요.'; return; }
      const list = [...got.values()].filter(f => { const t = time(f.exifDate); return !t || t.slice(0, 7) >= from; });
      const kind = f => f.fileType === 'V' ? '영상' : f.mediaType === 'live-photo' ? '라이브 포토' : '사진';
      const rows = [['찍은 시각', '올린 시각', '크기(바이트)', '종류', '가로', '세로', '바꾼 시각']].concat(list.map(f => [time(f.exifDate), time(f.uploadDate), f.fileSize, kind(f), f.viewWidth, f.viewHeight, time(f.modifyDate)]));
      const csv = '\ufeff' + rows.map(r => r.map(x => String(x == null ? '' : x).replace(/[",\r\n]/g, ' ')).join(',')).join('\r\n') + '\r\n';
      const miss = total == null ? 0 : Math.max(0, total - got.size), less = miss > Math.max(5, total * 0.001), d = new Date(), p = n => String(n).padStart(2, '0');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `MYBOX목록_${from}부터_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${less ? '_덜받음' : ''}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      const gb = list.reduce((s, f) => s + (Number(f.fileSize) || 0), 0) / 1073741824, c = k => n0(list.filter(f => kind(f) === k).length);
      say.textContent = `목록 ${n0(list.length)}줄을 파일 하나로 저장했어요. 사진은 받지 않았어요.\n목록에 적힌 용량을 더하면 ${gb.toFixed(1)}GB예요.\n사진 ${c('사진')}, 라이브 포토 ${c('라이브 포토')}, 영상 ${c('영상')}` + (miss ? `\nMYBOX가 알려 준 전체(${n0(total)}건)보다 ${n0(miss)}건 적어요. ` + (less ? '다시 받아 보세요.' : '차이가 작아서 그대로 써도 돼요.') : '');
    } catch (e) { say.textContent = '멈췄어요: ' + (e && e.message || e) + '\n저장한 것은 없어요.'; }
    finally { go.hidden = close.hidden = false; stop.hidden = true; year.disabled = mon.disabled = false; go.textContent = '다시 받기'; }
  };
}
