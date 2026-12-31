// 일반 웹주소용: 한 번 연 지도와 화면을 저장해 두어 산간에서 신호가 끊겨도 열리게 한다
const C = 'sapporo-2bd1c20c42';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('sapporo-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), mine = u.origin === location.origin;
  if (e.request.method !== 'GET' || !(mine || /(^|\.)(jsdelivr\.net|googleapis\.com|gstatic\.com)$/.test(u.hostname))) return;
  const fixed = !mine || u.pathname.includes('/data/'); // 지도·라이브러리는 저장본 우선, 화면 파일은 새 버전 우선
  e.respondWith(caches.open(C).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: mine });
    if (fixed && hit) return hit;
    try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; } catch (err) { if (hit) return hit; throw err; }
  }));
});
