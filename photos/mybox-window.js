/* MYBOX 전용 크롬 창 조작 도구. mybox.naver.com 화면에서만 움직인다.
   쿠키·저장된 로그인 정보·요청 머리말은 읽지 않는다. 지우기·옮기기·공유는 누르지 않는다. */
'use strict';
const PORT = +process.env.MYBOX_PORT || 9377, HOST = 'mybox.naver.com';
const BAD = /삭제|지우|휴지통|비우기|이동|옮기|공유|이름 ?변경|복사|올리기|업로드|결제|탈퇴/;
async function open() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const t = list.find(x => x.type === 'page' && new URL(x.url).hostname === HOST);
  if (!t) throw new Error('MYBOX 화면이 없음: ' + list.filter(x => x.type === 'page').map(x => new URL(x.url).hostname).join(', '));
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('창에 연결하지 못함')); });
  let id = 0; const wait = new Map(), on = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w[1](new Error(d.error.message)) : w[0](d.result); } else if (on[d.method]) on[d.method](d.params); };
  const send = (method, params = {}) => new Promise((r, j) => { wait.set(++id, [r, j]); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (fn, ...a) => {
    const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
  };
  const here = async () => { const u = new URL(await run(() => location.href)); if (u.hostname !== HOST) throw new Error('MYBOX 화면이 아님: ' + u.hostname); return u; };
  /* 화면의 좌표를 실제로 누른다. 누르기 전에 그 자리의 글을 읽어 위험한 버튼이면 거절한다 */
  const click = async (x, y) => {
    await here();
    const s = await run((x, y) => { const e = document.elementFromPoint(x, y), b = e && (e.closest('button,a,label,[role=button],[role=menuitem],li') || e); return b ? (b.innerText || '').slice(0, 60) + ' ' + (b.getAttribute('aria-label') || '') + ' ' + (b.title || '') : ''; }, x, y);
    if (BAD.test(s)) throw new Error('누르지 않음: ' + s.trim());
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
    return s.trim();
  };
  return { send, run, here, click, on, close: () => ws.close(), sleep: ms => new Promise(r => setTimeout(r, ms)) };
}
module.exports = { open, BAD };
