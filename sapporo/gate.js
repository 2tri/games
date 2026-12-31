// 웹앱 잠금: 열쇠(링크의 #k=…, 앱에서 만든 링크의 #r=… 또는 직접 입력)로 trip.bin을 풀어 일정을 넘긴 뒤 앱을 시작한다
const $ = id => document.getElementById(id), KEEP = 'sapporo-key';
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const tidy = t => t.toLowerCase().replace(/[^a-z0-9]/g, '');
const file = fetch('trip.bin', { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error('net'); return r.arrayBuffer(); }).then(b => ({ salt: b.slice(0, 16), iv: b.slice(16, 28), body: b.slice(28) }));
file.catch(() => {});
async function derive(code, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(tidy(code)), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, k, 256);
}
async function open(raw) {
  const f = await file, k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: f.iv }, k, f.body)));
  try { localStorage.setItem(KEEP, b64(raw)); } catch { /* 저장 불가 */ }
  const mod = t => import(URL.createObjectURL(new Blob([t], { type: 'text/javascript' })));
  window.__box = { trip: await mod(o.trip), food: await mod(o.food), routes: o.routes, sync: o.sync };
  $('gate').remove();
  await import('./app.js');
}
const kept = () => { try { return localStorage.getItem(KEEP); } catch { return null; } };
async function begin() {
  const hash = new URLSearchParams(location.hash.slice(1)), code = hash.get('k'), sent = hash.get('r');
  try { await file; } catch { return ask('일정 파일을 받지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.'); }
  const old = kept(); if (old) try { return await open(un64(old)); } catch (e) { if (window.__box) throw e; }
  if (sent) try { return await open(un64(sent.replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { if (window.__box) throw e; }
  if (code) try { return await open(await derive(code, (await file).salt)); } catch (e) { if (window.__box) throw e; }
  ask(code || sent ? '링크의 열쇠가 맞지 않습니다. 열쇠를 직접 입력해 주세요.' : '');
}
function ask(msg) { $('gateMsg').textContent = msg; $('gateForm').hidden = false; $('gateWait').hidden = true; $('gateKey').focus(); }
$('gateForm').onsubmit = async e => {
  e.preventDefault(); const code = $('gateKey').value; if (!tidy(code)) return;
  $('gateMsg').textContent = '확인하는 중입니다'; $('gateGo').disabled = true;
  try { await open(await derive(code, (await file).salt)); } catch (err) { if (window.__box) throw err; $('gateMsg').textContent = '열쇠가 맞지 않습니다'; }
  if ($('gateGo')) $('gateGo').disabled = false;
};
addEventListener('hashchange', () => location.reload()); // 열어 둔 채로 받은 링크를 눌렀을 때
begin();
