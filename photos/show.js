/* 화면이 잠겨 있거나 다른 탭에 가려져 있어도 MYBOX 화면이 움직이게 한다. 크롬의 화면 보기 기능만 쓰고 아무것도 누르지 않는다 */
'use strict';
const lim = (q, ms = 8000) => Promise.race([q.then(() => '됨', e => '안 됨 ' + e.message), new Promise(r => setTimeout(() => r('답 없음'), ms))]);
module.exports = async (p, say = () => {}) => {
  const vis = () => Promise.race([p.run(() => new Promise(r => { let k = 0; const f = () => ++k >= 3 ? r(document.visibilityState + ' 움직임') : requestAnimationFrame(f); requestAnimationFrame(f); setTimeout(() => r(document.visibilityState + ' 멈춤'), 2500); })), new Promise(r => setTimeout(() => r('답 없음'), 6000))]);
  let v = await vis(); say('처음', v);
  p.on['Page.screencastFrame'] = d => { p.send('Page.screencastFrameAck', { sessionId: d.sessionId }).catch(() => {}); };
  for (const [n, m, a] of [['탭 앞으로', 'Page.bringToFront', {}], ['초점 흉내', 'Emulation.setFocusEmulationEnabled', { enabled: true }], ['화면 이어 보기', 'Page.startScreencast', { format: 'jpeg', quality: 10, maxWidth: 200, maxHeight: 200, everyNthFrame: 5 }]]) { const r = await lim(p.send(m, a)); await p.sleep(1000); v = await vis(); say(n, r, '→', v); }
  return /visible 움직임/.test(v);
};
