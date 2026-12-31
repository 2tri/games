// 두 폰의 일정을 합치는 규칙. 기록(log)은 { 'edits/id': { 항목: [고친 시각, 값] } } 모양이고, 항목마다 나중에 고친 값이 남는다.
// 비운 항목은 값 null로, 지운 추가 일정은 x: true로 남겨 두어 상대 폰의 옛 기록 때문에 되살아나지 않게 한다
const KEY = /^(edits|added)\/[\w-]{1,60}$/, FIELD = /^[a-z]{1,12}$/;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const values = rec => Object.fromEntries(Object.entries(rec || {}).filter(([f, v]) => f !== 'x' && v[1] !== null).map(([f, v]) => [f, v[1]]));
// 화면의 일정(store)과 기록이 다르면 다른 항목에만 지금 시각을 찍는다. 바뀐 것이 있으면 true
export function stamp(log, store, now = Date.now()) {
  let hit = false; const keys = new Set(Object.keys(log)), shown = unfold(log);
  for (const kind of ['edits', 'added']) for (const id of Object.keys(store[kind])) keys.add(`${kind}/${id}`);
  for (const k of keys) {
    if (!KEY.test(k)) continue;
    const [kind, id] = k.split('/'), cur = store[kind][id], was = values(log[k]);
    const set = (f, v) => { const r = log[k] ||= {}; r[f] = [Math.max(now, (r[f]?.[0] || 0) + 1), v]; hit = true; };
    if (kind === 'added') {
      if (!cur) { if (shown.added[id]) set('x', true); continue; }
      if (log[k]?.x?.[1]) set('x', null);
    }
    for (const f of new Set([...Object.keys(cur || {}), ...Object.keys(was)])) if (FIELD.test(f) && f !== 'x' && !same(cur?.[f], was[f])) set(f, cur?.[f] ?? null);
  }
  return hit;
}
// 상대 기록을 내 기록에 합친다. 시각이 같으면 두 폰이 같은 답을 고르도록 글자 순서로 정한다. 바뀐 것이 있으면 true
export function merge(log, other) {
  let hit = false;
  for (const [k, rec] of Object.entries(other || {})) {
    if (!KEY.test(k) || !rec || typeof rec !== 'object') continue;
    for (const [f, v] of Object.entries(rec)) {
      if (!FIELD.test(f) || !Array.isArray(v) || !Number.isFinite(v[0])) continue;
      const mine = log[k]?.[f], next = [v[0], v[1] ?? null];
      if (mine && (mine[0] > next[0] || (mine[0] === next[0] && JSON.stringify(mine[1]) >= JSON.stringify(next[1])))) continue;
      (log[k] ||= {})[f] = next; hit = true;
    }
  }
  return hit;
}
// 기록을 화면에서 쓰는 모양으로 편다
export function unfold(log) {
  const out = { edits: {}, added: {} };
  for (const [k, rec] of Object.entries(log)) {
    if (!KEY.test(k)) continue;
    const [kind, id] = k.split('/'), o = values(rec);
    if (kind === 'edits') { if (Object.keys(o).length) out.edits[id] = o; }
    else if (!rec.x?.[1] && o.id === id && typeof o.n === 'string' && typeof o.day === 'string' && Array.isArray(o.p) && o.p.length === 2 && o.p.every(Number.isFinite)) out.added[id] = o;
  }
  return out;
}
// 순서와 상관없이 같은 기록인지 비교하기 위한 글자
export const canon = log => JSON.stringify(Object.keys(log).sort().map(k => [k, Object.keys(log[k]).sort().map(f => [f, log[k][f]])]));
