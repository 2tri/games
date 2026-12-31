// 웹앱 전용: 두 폰의 일정을 비공개 GitHub 저장소의 파일 하나로 맞춘다. 토큰은 이 기기에만 저장한다
import { stamp, merge, unfold, canon } from './merge.js';
const CFG = 'sapporo-sync', LOG = 'sapporo-sync-log', FILE = 'trip.json', EVERY = 15000;
const enc = t => { let s = ''; for (const b of new TextEncoder().encode(t)) s += String.fromCharCode(b); return btoa(s); };
const dec = t => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), c => c.charCodeAt(0)));
const read = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const wait = ms => new Promise(r => setTimeout(r, ms));

export function startSync({ repo, store, local, apply, toast }) {
  const cfg = read(CFG), log = read(LOG); cfg.bad = '';
  const keep = () => localStorage.setItem(CFG, JSON.stringify(cfg));
  // 상대 폰에서 받은 링크(#…&s=토큰). 나중에 이 기기에서 바꾼 토큰을 옛 링크가 덮어쓰지 않게 한 번 받은 것은 기억한다
  const given = new URLSearchParams(location.hash.slice(1)).get('s');
  if (given && given !== cfg.seen) { cfg.token = cfg.seen = given; try { keep(); } catch { /* 저장 불가 */ } }
  let busy = false, again = false, dirty = true, sha = '', err = '', timer = 0;

  const say = (msg, stop) => Object.assign(Error(msg), { stop, known: true });
  async function api(path, body) {
    let r;
    try {
      r = await fetch(`https://api.github.com/repos/${repo}${path}`, { method: body ? 'PUT' : 'GET', cache: 'no-store', body: body && JSON.stringify(body),
        headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body && { 'Content-Type': 'application/json' }) } });
    } catch { throw say('인터넷에 연결되면 다시 맞춥니다'); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw say('토큰이 맞지 않거나 기한이 지났습니다. 새 토큰을 넣어 주세요', true);
    if (r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(j.message)))) throw say('GitHub가 잠시 막았습니다. 조금 뒤에 다시 맞춥니다');
    if (r.status === 403) throw say('토큰에 쓰기 권한이 없습니다. Contents를 Read and write로 해서 다시 만들어 주세요', true);
    if (r.status >= 500) throw say('GitHub가 응답하지 않습니다. 조금 뒤에 다시 맞춥니다');
    return { status: r.status, j };
  }
  // 받기, 합치기, 올리기. 상대 폰이 그사이 올려서 거절되면 다시 받아 합친다
  async function round(tries = 0) {
    const g = await api(`/contents/${FILE}`); let there = null;
    if (g.status === 404) {
      if ((await api('')).status !== 200) throw say(`토큰으로 ${repo.split('/')[1]} 저장소를 볼 수 없습니다. 토큰을 만들 때 이 저장소를 골랐는지 확인해 주세요`, true);
      sha = '';
    } else if (g.status !== 200) throw say(`일정을 받지 못했습니다 (${g.status})`);
    else {
      if (g.j.sha === sha && !dirty) return;
      const o = JSON.parse(dec(g.j.content)); if (o.v !== 1) throw say('새 버전에서 저장한 일정입니다. 앱을 닫았다가 다시 열어 주세요');
      there = o.log; sha = g.j.sha;
      if (merge(log, there)) { show(); if (cfg.last) toast('상대 폰에서 바꾼 일정을 받았습니다'); }
    }
    dirty = false; const sent = canon(log);
    if (there && canon(there) === sent) return;
    let w;
    try { w = await api(`/contents/${FILE}`, { message: '일정 맞추기', content: enc(JSON.stringify({ v: 1, log })), ...(sha && { sha }) }); } catch (e) { dirty = true; throw e; }
    if (w.status === 409 || w.status === 422) {
      dirty = true; if (tries > 4) throw say('두 폰이 동시에 올리고 있습니다. 조금 뒤에 다시 맞춥니다');
      await wait(200 + Math.random() * 600 * (tries + 1)); return round(tries + 1);
    }
    if (w.status > 201) { dirty = true; throw say(`일정을 올리지 못했습니다 (${w.status})`); }
    sha = w.j.content?.sha || '';
  }
  function show() { // 합친 결과를 저장하고 화면에 반영한다
    const o = unfold(log); Object.assign(store, o);
    try { localStorage.setItem(local, JSON.stringify(o)); localStorage.setItem(LOG, JSON.stringify(log)); } catch { /* 저장 불가 */ }
    apply();
  }
  async function now() {
    clearTimeout(timer); if (!cfg.token) return draw();
    if (busy) { again = true; return; }
    busy = true; draw();
    try { await round(); err = cfg.bad = ''; cfg.last = Date.now(); keep(); } catch (e) { if (!e.known) console.warn(e); err = e.known ? e.message : '일정을 맞추지 못했습니다. 조금 뒤에 다시 합니다'; if (e.stop) cfg.bad = cfg.token; }
    busy = false; draw();
    if (again) { again = false; return now(); }
    plan(EVERY);
  }
  function plan(ms) { clearTimeout(timer); if (cfg.token && !(err && cfg.bad === cfg.token) && !document.hidden) timer = setTimeout(now, ms); }
  // 이 폰에서 일정을 고친 뒤 부른다
  function touch() {
    if (!stamp(log, store)) return;
    try { localStorage.setItem(LOG, JSON.stringify(log)); } catch { /* 다음에 열 때 다시 비교한다 */ }
    dirty = true; if (busy) again = true; else plan(700);
  }

  /* ---------- 화면 ---------- */
  const $ = id => document.getElementById(id), [owner, name] = repo.split('/');
  const make = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'sapporo', target_name: owner, expires_in: 30, contents: 'write' })}`;
  document.querySelector('.bar h1').insertAdjacentHTML('afterend', '<button id="syncBtn"></button>');
  document.body.insertAdjacentHTML('beforeend', `<dialog id="sync"><div class="head"><h2>두 폰 연동</h2><button class="x" data-close>닫기</button></div>
    <form id="syncOff" novalidate><p>이 폰에서 한 번만 연결하면 됩니다. 상대 폰은 여기서 만든 링크를 열면 바로 연결됩니다.</p>
      <ol><li><a id="syncMake" target="_blank" rel="noopener" href="${make}">GitHub에서 토큰 만들기</a><p>Repository access에서 Only select repositories를 누르고 <b>${name}</b>를 고릅니다. 맨 아래 Generate token을 누르고 나온 토큰을 복사합니다.</p></li>
      <li><label for="syncKey">토큰 붙여넣기</label><input id="syncKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_"></li></ol>
      <button class="go" id="syncGo">연결하기</button></form>
    <div id="syncOn"><p id="syncAt"></p><button class="go" id="syncSend">상대 폰에 링크 보내기</button><p>링크에는 일정과 연동 권한이 들어 있습니다. 같이 가는 사람에게만 보내세요.</p>
      <div class="two"><button id="syncNow">지금 맞추기</button><button id="syncCut">연결 끊기</button></div></div>
    <p id="syncMsg" role="alert"></p></dialog>`);
  function draw() {
    const live = !!cfg.token && cfg.bad !== cfg.token, on = live && !!(cfg.last || cfg.seen === cfg.token), b = $('syncBtn');
    b.textContent = !live ? '두 폰 연동' : err ? '연동 대기' : cfg.last ? '연동됨' : '연결 중'; b.className = !live ? 'go' : err || !cfg.last ? 'late' : 'on';
    $('syncOff').hidden = on; $('syncOn').hidden = !on; $('syncGo').disabled = busy; $('syncGo').textContent = busy ? '연결하는 중' : '연결하기'; $('syncMsg').textContent = err;
    $('syncAt').textContent = cfg.last ? `${new Date(cfg.last).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}에 맞췄습니다. 앱을 켜 두면 15초마다 맞춥니다.` : '처음 맞추는 중입니다.';
  }
  $('syncBtn').onclick = () => { draw(); $('sync').showModal(); };
  $('syncOff').onsubmit = async e => {
    e.preventDefault(); const t = $('syncKey').value.trim(); if (busy) return;
    if (!/^(github_pat_|ghp_)\w{20,}$/.test(t)) { $('syncMsg').textContent = 'github_pat_로 시작하는 토큰을 붙여넣어 주세요'; return; }
    Object.assign(cfg, { token: t, bad: '', last: 0 }); err = ''; dirty = true; await now();
    if (!err) { $('syncKey').value = ''; toast('연결했습니다'); } else if (cfg.bad !== t) keep();
  };
  $('syncSend').onclick = async () => {
    const raw = localStorage.getItem('sapporo-key').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), url = `${location.origin}${location.pathname}#r=${raw}&s=${cfg.token}`;
    if (navigator.share) try { return await navigator.share({ title: '삿포로 여행지도', url }); } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); $('syncMsg').textContent = '링크를 복사했습니다. 상대에게 붙여넣어 보내세요'; } catch { prompt('이 링크를 복사해 보내세요', url); }
  };
  $('syncNow').onclick = () => { dirty = true; now(); };
  $('syncCut').onclick = () => { if (!confirm('이 폰의 연동을 끊을까요? 일정은 이 폰에 그대로 남습니다.')) return; cfg.token = ''; err = ''; keep(); clearTimeout(timer); draw(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden || dirty) now(); });
  addEventListener('online', () => now());

  stamp(log, store); try { localStorage.setItem(LOG, JSON.stringify(log)); } catch { /* 저장 불가 */ }
  now();
  return { touch, on: () => !!cfg.token && cfg.bad !== cfg.token };
}
