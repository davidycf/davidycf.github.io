(function(){
// Data lives in data/*.json: days, cards, books, base, info, atlas. See AGENTS.md for the shapes.
// Dates own fixed facts (hotel, intercity moves, dated dinners, luggage); cards own reusable
// activities. A "slot" day shows whichever card the plan puts on it; everything shown for
// that day (title, route, eat/shop/see, nearby, prep to-dos, "on days" chips) comes from view(d).
// lookup tables keyed by ids that can come from a URL, a saved plan or an import: no prototype,
// so names like "constructor" or "toString" are never mistaken for a card
const dict = o => Object.assign(Object.create(null), o);
let D, CARDS = dict(), TAGS = dict(), APX = dict(), APX_ORDER = [];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const pad = n => String(n).padStart(2,'0');
const CITY = {dep:['出发','Departure'], tokyo:['東京','Tokyo'], mishima:['三島','Mishima'], hakone:['箱根','Hakone'], osaka:['大阪','Osaka'], ret:['返程','Return'], misc:['索引与心得','Index & tips']};
const STAY = {dep:'机上', tokyo:'MONday 上野新御徒町 · 5 晚', mishima:'富士山三島東急 · 2 晚', hakone:'本次不住 · 卡片保留', osaka:'Premium MONday 心斎橋 · 5 晚', ret:'Villa Fontaine 羽田 T3 · 1 晚'};
const BOOK = {eat:['吃','食'], shop:['买','买'], see:['玩','观']};
const KIND = {eat:['食','吃饭'], snack:['甜','小吃甜点'], shop:['买','买'], see:['观','看 · 逛'], kids:['遊','孩子放电'], night:['夜','九点以后']};
const CKIND = {kids:'亲子', street:'街区', shop:'购物', landmark:'地标', rest:'留白'};
const SIZE = {half:'半日', full:'整日'};
const LOAD = {near:'近场', mid:'中等路程', far:'远：单程约一小时'};
const WHO = {dad:'爸爸单独'};
const DOW = ['周日','周一','周二','周三','周四','周五','周六'];
const AT = {early:-1, am:0, noon:1, pm:2, eve:3};
const JA_RX = /[぀-ヿ]/;
// wrap text: escape, link 附录 X (a whole section) and 附录#id (one appendix card), mark search hits
function fmt(t, q){
  let h = esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/附录\s?([A-E])(?:[、，‑-]\s?([A-E]))?/g, (m,a,b) =>
    '<a class="ax" href="#info-'+a+'">附录 '+a+'</a>' + (b ? '、<a class="ax" href="#info-'+b+'">'+b+'</a>' : ''));
  h = h.replace(/附录#([a-z][a-z0-9-]*)/g, (m, id) => (id = apxId(id)) ? '<a class="ax" href="#info-'+id+'">'+esc(apxLabel(id))+'</a>' : m);
  h = h.replace(/「(?:行程 · )?Museum 换日」/g, m => '<a class="ax" href="#museum">'+m+'</a>');
  if (q) h = hl(h, q);
  return h;
}
function hl(html, q){
  const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), 'gi');
  return html.replace(/(^|>)([^<]*)/g, (m, a, txt) => a + txt.replace(rx, x => '<mark>'+x+'</mark>'));
}
const langAttr = t => JA_RX.test(t) ? ' lang="ja"' : '';
const arrowIcon = path => '<svg class="arrow-icon" aria-hidden="true" focusable="false" viewBox="0 0 16 16"><path '+path+'/></svg>';
const outward = arrowIcon('d="M3 13L13 3M4 3h9v9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"');
const previous = arrowIcon('d="M2 8L13 1v14Z" fill="currentColor"');
const following = arrowIcon('d="M14 8L3 1v14Z" fill="currentColor"');
const extLinks = ls => ls.map(l => '<a href="'+esc(l.url)+'" target="_blank" rel="noopener"'+langAttr(l.label)+'>'+esc(l.label)+' <span class="ar">'+outward+'</span></a>').join('');
const linkRow = e => '<div class="lk">'+(e.map ? '<a class="map" href="'+esc(e.map)+'" target="_blank" rel="noopener">地图 <span class="ar">'+outward+'</span></a>' : '') + extLinks(e.links)+'</div>';
const kd = k => '<i class="kd k-'+k+'" title="'+KIND[k][1]+'">'+KIND[k][0]+'</i>';
// 嘗 marks a meal worth setting aside (a property of a food entry, not one of the KIND uses)
const TREAT = ['嘗','好好吃一顿'];
const treatKd = '<i class="kd k-treat" title="'+TREAT[1]+'">'+TREAT[0]+'</i>';
// 食べログ 予算: what diners report spending per adult per meal. budget is [lo, hi] (one range, no meal split)
// or {lunch:[lo, hi], dinner:[lo, hi]}; lo 0 is 「～¥999」, hi null is 「¥30,000～」
const yen = n => '¥'+n.toLocaleString('en-US');
const range = ([lo, hi]) => !lo ? '～'+yen(hi) : hi == null ? yen(lo)+'～' : yen(lo)+'–'+hi.toLocaleString('en-US');
const MEALS = [['lunch','午'],['dinner','晚']];
const budgetRanges = bg => Array.isArray(bg) ? [bg] : MEALS.filter(([m]) => bg[m]).map(([m]) => bg[m]);
const budgetText = bg => !bg ? '' : Array.isArray(bg) ? range(bg) : MEALS.filter(([m]) => bg[m]).map(([m, l]) => l+' '+range(bg[m])).join(' · ');
// dinner over the ¥10,000-a-head budget while lunch is under: lunch is the one to book
const overDinner = bg => !!bg && !Array.isArray(bg) && !!bg.dinner && !!bg.lunch && bg.dinner[0] >= 10000 && bg.lunch[0] < 10000;
const OVER = '推荐午餐 · 晚餐通常超预算';
const budgetHTML = bg => !bg ? '' : '<span class="bg"><span class="src" lang="ja">食べログ</span>'+esc(budgetText(bg))+'</span>'
  + (overDinner(bg) ? '<span class="yn">'+OVER+'</span>' : '');
// the overview's one ballpark: lunch when dinner runs over, otherwise lowest to highest
function budgetSpan(bg){
  if (overDinner(bg)) return range(bg.lunch);
  const rs = budgetRanges(bg), his = rs.map(r => r[1]);
  return range([Math.min(...rs.map(r => r[0])), his.includes(null) ? null : Math.max(...his)]);
}
// the 嘗 / price line, then 几点到 / 吃什么 / 怎么点; empty for entries that have none
const ARRIVE = '几点到';
function mealHTML(e, q){
  const ml = (e.treat ? '<span class="tr">'+treatKd+TREAT[1]+'</span>' : '') + budgetHTML(e.budget);
  return (ml ? '<div class="ml">'+ml+'</div>' : '')
    + (e.arrive ? '<p class="sg"><b>'+ARRIVE+'</b>'+fmt(e.arrive,q)+'</p>' : '')
    + (e.sig ? '<p class="sg"><b>吃什么</b>'+fmt(e.sig,q)+'</p>' : '') + (e.order ? '<p class="sg"><b>怎么点</b>'+fmt(e.order,q)+'</p>' : '');
}
// searchable text of the meal fields; 吃 and 宿 both use it
const mealText = e => [e.treat ? TREAT.join(' ') : '', e.arrive ? ARRIVE+' '+e.arrive : '', e.sig, e.order, e.budget ? '食べログ '+budgetText(e.budget) : '', overDinner(e.budget) ? OVER : ''];
// a body may run to several paragraphs, one per line
const paras = (t, q) => t.split('\n').map(p => '<p class="bd">'+fmt(p,q)+'</p>').join('');
const txt = x => typeof x === 'string' ? x : x.text;

/* ----- dates ----- */
function jstToday(){ const d = new Date(Date.now() + 9*3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
const START = Date.UTC(2027,2,13), END = Date.UTC(2027,2,27);
let todayN, lastJapan, lastLocal;
function status(){
  const T = lastJapan = jstToday();
  lastLocal = isoDay(new Date());
  todayN = T >= START && T <= END ? (T-START)/864e5+1 : null;
  const el = $('#trip-date');
  if (todayN) el.innerHTML = '日本今天是 <b>DAY '+pad(todayN)+'</b><a href="#d'+todayN+'">打开今天 →</a>';
  else if (T < START) el.innerHTML = '距出发还有 <b>'+Math.round((START-T)/864e5)+'</b> 天';
  else el.innerHTML = '旅程已结束 · 欢迎回家';
}
// Keep offline and sync marks intact. Deadlines use local dates, the itinerary uses JST.
function refreshDate(){
  if (document.hidden || (jstToday() === lastJapan && isoDay(new Date()) === lastLocal)) return;
  status();
  if (!$('#v-plan').hidden) return;
  rerender();
}
// weekday from the real date, so a card's closures follow it to whichever day it lands on
const dowOf = d => { const [m, dd] = d.date.split('/').map(Number); return new Date(2027, m-1, dd).getDay(); };

/* ----- plan: recommended default (data) + the choices kept by the current store ----- */
// The page reads `plan`, the choices as they show (shape below). Every change goes through commit(), which
// works out the few records the edit touched (a "change") and hands it to the store: this device's
// localStorage (localStore) or, signed in, the family's shared copy.
// plan.days {dayId: cardId}: days the user explicitly set. Absent = recommended card.
// plan.via {dayId: presetId}: the day's card was set by that layout and not touched since.
// plan.opts {cardId: {optId: bool}}: branch choices travel with the card, so switching back restores them.
// plan.visited {tag: dayId}: "already been" marks (e.g. 浅草核心), separate from bookings and to-dos.
// plan.booked {cardId: dayId}: a registered ticket (e.g. Museum lottery won).
// Plan changes never touch it; moving a booked card off its day only warns.
// What a store keeps (a "state", also the shared copy's fields):
//   days {dayId: {card?, via?}}: one record per day, so a card and the layout that set it change together
//   opts {cardId: {optId: bool}}: add-on branches only; groups {cardId: {group: optId}}: pick-one groups
//   booked {cardId: dayId}, visited {tag: dayId}
// A change has the same shape; null removes that record (back to the recommendation or the default).
// The recommended plan as last seen on this device (jp27-base) tells the user when the repo's
// recommendation changed; their own choices are never overwritten by such a change.
const PLAN_KEY = 'jp27-plan', PLAN_V = 1, BASE_KEY = 'jp27-base', TODO_KEY = 'jp27-todo';
// maps keyed by stored ids have no prototype: a key like __proto__ is just an unknown id
const emptyView = () => ({days:dict(), opts:dict(), visited:dict(), booked:dict(), via:dict()});
const emptyState = () => ({days:dict(), opts:dict(), groups:dict(), booked:dict(), visited:dict()});
let plan = emptyView(), store = null, local = null, base = null;
let canSave = true, planNotes = [], baseNotes = [];
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const shared = () => !!store && store.kind === 'cloud';
// where the choices live, for the page's wording
const keptAt = () => shared() ? '家里共用' : '只存在这台设备';
const own = o => isObj(o) ? Object.entries(o) : [];
const groupsOf = c => [...new Set(c.opts.filter(o => o.group).map(o => o.group))];
const aliasCard = id => typeof id !== 'string' ? null : CARDS[id] ? id : (D.cards.aliases[id] && CARDS[D.cards.aliases[id]] ? D.cards.aliases[id] : null);
const currentBase = () => Object.fromEntries(slotDays().map(d => [d.id, d.slot.card]));
// stable JSON (sorted keys), to compare records
const canon = v => JSON.stringify(v, (k, x) => isObj(x) ? Object.fromEntries(Object.keys(x).sort().map(y => [y, x[y]])) : x);
// current ids before renamed ones, so when both are stored the current one wins
const curFirst = es => es.sort(([a], [b]) => (aliasCard(a) !== a) - (aliasCard(b) !== b));

// A stored state → the valid part of it as the page shows it, plus notes on what was left out. Anything
// unknown or no longer valid (a deleted card, a card that can't go on that day, a wrong type) shows as the
// recommendation; the state itself is not rewritten here. src: the stored keys behind each card id, so
// changing a choice read through a renamed id also clears the old key.
function sanitize(S, where){
  where = where || '这台设备上';
  const clean = emptyState(), notes = [], dropped = [], src = {opts:dict(), groups:dict(), booked:dict()};
  const presets = D.cards.presets || [];
  own(S && S.days).forEach(([dayId, r]) => {
    const d = dayById(dayId);
    if (!isObj(r)){ dropped.push((d ? d.date : dayId)+' → '+String(r)); return; }
    const rec = {};
    if (r.card !== undefined){ const id = aliasCard(r.card);
      if (d && d.slot && id && !blockOf(CARDS[id], d)) rec.card = id; else dropped.push((d ? d.date : dayId)+' → '+String(r.card)); }
    if (d && d.slot && typeof r.via === 'string' && presets.some(x => x.id === r.via)) rec.via = r.via;
    if (Object.keys(rec).length) clean.days[dayId] = rec;
  });
  curFirst(own(S && S.opts)).forEach(([cid, o]) => { const id = aliasCard(cid); if (!id || !isObj(o)) return;
    (src.opts[id] ||= []).push(cid);
    own(o).forEach(([oid, v]) => { const x = CARDS[id].opts.find(x => x.id === oid);
      if (x && !x.group && typeof v === 'boolean' && !(clean.opts[id] && oid in clean.opts[id])) (clean.opts[id] ||= {})[oid] = v; });
  });
  curFirst(own(S && S.groups)).forEach(([cid, g]) => { const id = aliasCard(cid); if (!id || !isObj(g)) return;
    (src.groups[id] ||= []).push(cid);
    own(g).forEach(([grp, oid]) => { const x = CARDS[id].opts.find(x => x.id === oid);
      if (x && x.group === grp && !(clean.groups[id] && grp in clean.groups[id])) (clean.groups[id] ||= {})[grp] = oid; });
  });
  let badVisit = 0;
  own(S && S.visited).forEach(([t, dayId]) => { const d = typeof dayId === 'string' && dayById(dayId);
    if (TAGS[t] && d && d.slot) clean.visited[t] = dayId; else badVisit++; });
  if (badVisit) notes.push('有 '+badVisit+' 条“已逛过”记录指向不存在的日期或标签，已忽略。');
  curFirst(own(S && S.booked)).forEach(([cid, dayId]) => { const id = aliasCard(cid), d = typeof dayId === 'string' && dayById(dayId);
    if (id) (src.booked[id] ||= []).push(cid);
    if (id && d && d.slot){ if (!(id in clean.booked)) clean.booked[id] = dayId; } else dropped.push('票 '+cid+' → '+String(dayId)); });
  if (dropped.length) notes.push('有 '+dropped.length+' 项'+(where === '这台设备上' ? '本地' : '')+'选择指向已删除或不适用的活动（'+dropped.join('，')+'），这几天按推荐方案显示。');
  return {state:clean, view:viewOf(clean), notes, src};
}
// a valid state → plan as the page reads it (a pick-one group shows as one branch on, the rest off)
function viewOf(S){
  const v = emptyView();
  own(S.days).forEach(([id, r]) => { if (r.card) v.days[id] = r.card; if (r.via) v.via[id] = r.via; });
  own(S.opts).forEach(([cid, o]) => { v.opts[cid] = {...o}; });
  own(S.groups).forEach(([cid, g]) => own(g).forEach(([grp, oid]) =>
    CARDS[cid].opts.filter(x => x.group === grp).forEach(x => { (v.opts[cid] ||= {})[x.id] = x.id === oid; })));
  v.booked = {...S.booked}; v.visited = {...S.visited};
  return v;
}
// plan → state. In a pick-one group the first branch turned on (card order) is the pick; none on = the default
function stateOf(v, lenient){
  const S = emptyState();
  own(v.days).forEach(([id, c]) => { (S.days[id] ||= dict()).card = c; });
  own(v.via).forEach(([id, p]) => { (S.days[id] ||= dict()).via = p; });
  own(v.opts).forEach(([cid, o]) => { const c = CARDS[aliasCard(cid)]; if (!isObj(o)) return;
    own(o).forEach(([oid, val]) => { const x = c && c.opts.find(x => x.id === oid);
      if (!x || !x.group) (S.opts[cid] ||= dict())[oid] = lenient ? !!val : val; });
    if (c) groupsOf(c).forEach(g => { const on = c.opts.find(x => x.group === g && o[x.id] === true); if (on) (S.groups[cid] ||= dict())[g] = on.id; });
  });
  S.booked = dict(isObj(v.booked) ? v.booked : {}); S.visited = dict(isObj(v.visited) ? v.visited : {});
  return S;
}
// the change that turns state a into state b: only the records that differ
function diffState(a, b){
  const ch = {};
  ['days','booked','visited'].forEach(sec => new Set([...Object.keys(a[sec]), ...Object.keys(b[sec])]).forEach(k => {
    if (canon(a[sec][k]) !== canon(b[sec][k])) (ch[sec] ||= {})[k] = b[sec][k] === undefined ? null : b[sec][k]; }));
  ['opts','groups'].forEach(sec => new Set([...Object.keys(a[sec]), ...Object.keys(b[sec])]).forEach(cid => {
    const x = a[sec][cid] || {}, y = b[sec][cid] || {};
    new Set([...Object.keys(x), ...Object.keys(y)]).forEach(k => { if (x[k] !== y[k]) ((ch[sec] ||= {})[cid] ||= {})[k] = y[k] === undefined ? null : y[k]; });
  }));
  return ch;
}
function applyState(S, ch){
  const o = JSON.parse(JSON.stringify(S));
  ['days','booked','visited'].forEach(sec => own(ch[sec]).forEach(([k, v]) => { if (v === null) delete o[sec][k]; else o[sec][k] = v; }));
  ['opts','groups'].forEach(sec => own(ch[sec]).forEach(([cid, m]) => { const t = o[sec][cid] ||= {};
    own(m).forEach(([k, v]) => { if (v === null) delete t[k]; else t[k] = v; });
    if (!Object.keys(t).length) delete o[sec][cid]; }));
  return o;
}
// the values state S has at the records change ch names (null where there is none)
function valuesAt(S, ch){
  const out = {}, val = x => x === undefined ? null : x;
  ['days','booked','visited'].forEach(sec => Object.keys(ch[sec] || {}).forEach(k => { (out[sec] ||= {})[k] = val(S[sec][k]); }));
  ['opts','groups'].forEach(sec => own(ch[sec]).forEach(([cid, m]) => Object.keys(m).forEach(k => { ((out[sec] ||= {})[cid] ||= {})[k] = val((S[sec][cid] || {})[k]); })));
  return out;
}
const mergeCh = (a, b) => { const o = JSON.parse(JSON.stringify(a));
  ['days','booked','visited'].forEach(sec => own(b[sec]).forEach(([k, v]) => { (o[sec] ||= {})[k] = v; }));
  ['opts','groups'].forEach(sec => own(b[sec]).forEach(([cid, m]) => own(m).forEach(([k, v]) => { ((o[sec] ||= {})[cid] ||= {})[k] = v; })));
  return o; };
const emptyCh = ch => !Object.keys(ch).some(k => Object.keys(ch[k]).length);
// the card each activity day shows under state S
const placed = S => Object.fromEntries(slotDays().map(d => [d.id, (S.days[d.id] && S.days[d.id].card) || d.slot.card]));
// A guard is what a change was based on: {at: records that must still hold these values, free: {cards, skip}:
// cards that must not be on any day outside skip, whole: {section: state}: sections that must be unchanged}.
// Returns what no longer holds (dates, branches, tickets), or null.
function guardFails(S, g){
  if (!g) return null;
  const out = new Set(), now = valuesAt(S, g.at || {}), at = g.at || {};
  own(at.days).forEach(([id, v]) => { if (canon(now.days[id]) !== canon(v)) out.add(dayById(id).date); });
  own(at.booked).forEach(([cid, v]) => { if (now.booked[cid] !== v) out.add('「'+CARDS[cid].name+'」的票'); });
  own(at.visited).forEach(([t, v]) => { if (now.visited[t] !== v) out.add('已逛过「'+TAGS[t].label+'」'); });
  ['opts','groups'].forEach(sec => own(at[sec]).forEach(([cid, m]) => own(m).forEach(([k, v]) => { if (now[sec][cid][k] !== v) out.add('「'+CARDS[cid].name+'」的支线'); })));
  if (g.free){ const pl = placed(S), skip = new Set(g.free.skip);
    g.free.cards.filter(cid => !CARDS[cid].multi).forEach(cid => slotDays().filter(d => !skip.has(d.id) && pl[d.id] === cid)
      .forEach(d => out.add('「'+CARDS[cid].name+'」已经排在 '+d.date))); }
  own(g.whole).forEach(([sec, v]) => { if (canon(S[sec]) !== canon(v)) out.add({days:'活动安排', opts:'支线', groups:'支线', booked:'登记的票', visited:'已逛过'}[sec]); });
  return out.size ? [...out] : null;
}

/* ----- this device's store: localStorage ----- */
// jp27-plan keeps its old shape ({v, days, via, opts, visited, booked}, plan as the page reads it), so exports,
// older copies of the page and the export/import format all stay as they were. jp27-todo: ticks, {key: true}.
let localTodo = {};
try { localTodo = JSON.parse(localStorage.getItem(TODO_KEY) || '{}') || {}; } catch(e) {}
if (!isObj(localTodo)) localTodo = {};
function localStore(){
  let raw = null, S = emptyState(), notes = [];
  try { raw = localStorage.getItem(PLAN_KEY); localStorage.setItem('jp27-probe','1'); localStorage.removeItem('jp27-probe'); }
  catch(e){ canSave = false; }
  let p = null;
  if (raw){
    try { p = JSON.parse(raw); if (!p || p.v !== PLAN_V){ notes.push('这台设备上的方案来自不支持的格式版本，先按推荐方案显示；原记录没有删除。'); p = null; } }
    catch(e){ notes.push('这台设备上保存的方案读不出来，先按推荐方案显示。'); }
  }
  if (p){ const r = sanitize(stateOf(p, true)); S = r.state; notes.push(...r.notes); }
  base = readBase(p);
  const save = () => { try { localStorage.setItem(PLAN_KEY, JSON.stringify({v:PLAN_V, ...viewOf(S)})); canSave = true; } catch(e){ canSave = false; } };
  const saveTicks = () => { try { localStorage.setItem(TODO_KEY, JSON.stringify(localTodo)); } catch(e) {} };
  return {kind:'local', notes, where:'这台设备上',
    get state(){ return S; }, get ticks(){ return localTodo; },
    apply(ch, o){
      const why = guardFails(S, o && o.guard);
      if (why) return {conflict: why};
      S = applyState(S, ch); save();
      own(ch.ticks).forEach(([k, v]) => { if (v) localTodo[k] = true; else delete localTodo[k]; });
      if (ch.ticks) saveTicks();
      return {ok:true};
    },
    tick(key, on){ if (on) localTodo[key] = true; else delete localTodo[key]; saveTicks(); },
    clearLegacy(){ Object.keys(localTodo).forEach(k => { if (/^\d+$/.test(k)) delete localTodo[k]; }); saveTicks(); }
  };
}
// the recommended plan as last seen here; older builds kept it in jp27-plan.base
function readBase(p){
  let b = null;
  try { b = JSON.parse(localStorage.getItem(BASE_KEY)); } catch(e){}
  if (!isObj(b) && p && isObj(p.base)){ b = p.base; saveBase(b); }
  return isObj(b) ? b : null;
}
function saveBase(b){ base = b; try { localStorage.setItem(BASE_KEY, JSON.stringify(b)); } catch(e){} }
function readBaseNotes(where){
  baseNotes = [];
  if (!base) return;
  slotDays().forEach(d => { const old = base[d.id];
    if (old && old !== d.slot.card){
      const on = id => CARDS[id] ? '「'+CARDS[id].name+'」' : '「'+id+'」';
      baseNotes.push('推荐方案更新：'+d.date+' 的推荐从'+on(old)+'改成了'+on(d.slot.card)
        + (plan.days[d.id] && plan.days[d.id] !== d.slot.card ? '；'+(where === '这台设备上' ? '这台设备保留你自己的选择' : '共用方案保留你们自己的选择')+on(plan.days[d.id])+'。' : '，这里已按新推荐显示。'));
    } });
}
// the page's copy of the choices and ticks, from the current store
let done = {};
function refreshPlan(){
  const r = sanitize(store.state, store.where);
  plan = r.view; done = store.ticks;
  planNotes = [...(store.notes || []), ...(store.kind === 'local' ? [] : r.notes)];
  readBaseNotes(store.where);
  return r;
}
const slotDays = () => D.days.filter(d => d.slot);
// a city with no nights in the plan (now 箱根): its stations and cards stay as spare material,
// folded away on the 吃买玩 home pages and in the card library; derived from days.json, no flag
const idle = c => ['tokyo','mishima','osaka','hakone'].includes(c) && !D.days.some(d => d.city === c);
const spareOpen = {};   // folded by default; kept as the reader left it while the page is open
const dayById = id => D.days.find(d => d.id === id);
const restCard = city => D.cards.cards.find(c => c.multi && c.city === city);
const cardOf = d => CARDS[plan.days[d.id] || d.slot.card];
const isMine = d => !!plan.days[d.id];
const bookedDay = c => plan.booked[c.id] || (c.booked && c.booked.day) || null;
const planEdited = () => Object.keys(plan.days).length || Object.keys(plan.opts).length;
function optOn(c, o){ const u = plan.opts[c.id] && plan.opts[c.id][o.id]; return u !== undefined ? u : !!o.on; }
const optClosed = (o, d) => d && o.closed && o.closed.dow.includes(dowOf(d));
// Selected branch ids for a card. On a given day, a branch closed that weekday is dropped
// (and reported by dayWarnings); a pick-one group with nothing usable falls back to its default.
function selOpts(c, d){
  const sel = c.opts.filter(o => optOn(c, o) && !optClosed(o, d)).map(o => o.id);
  [...new Set(c.opts.filter(o => o.group).map(o => o.group))].forEach(g => {
    const grp = c.opts.filter(o => o.group === g);
    if (!grp.some(o => sel.includes(o.id))){ const def = grp.find(o => o.on && !optClosed(o, d)) || grp.find(o => !optClosed(o, d)); if (def) sel.push(def.id); }
  });
  return sel;
}
const shows = (x, sel) => (!x.opt || sel.includes(x.opt)) && (!x.unless || !sel.includes(x.unless));
// A date with its own dinner (fixed eat/plan item marked dinner) replaces the card's dinner
// suggestions (dinner:true); items marked withFixedDinner only show on such dates.
// Lunch works the same way (lunch:true), e.g. 3/19's fixed eel lunch.
const fixedMeal = (d, k) => d.slot ? [...d.fixed.plan, ...(d.fixed.eat || [])].find(x => x[k]) : null;
const hasFixedDinner = d => !!fixedMeal(d, 'dinner');
// One card item as it reads on day d: null when it doesn't apply, or the alt text when it is
// closed that weekday (e.g. 2k540 on Wednesdays). Without a day (card page) everything shows.
function itemOn(x, sel, d, adj){
  if (!shows(x, sel)) return null;
  if (!d) return x;
  const fd = hasFixedDinner(d);
  if (x.withFixedDinner && !fd) return null;
  if (x.dinner && fd){ adj.dinner = true; return null; }
  if (x.lunch && fixedMeal(d, 'lunch')){ adj.lunch = true; return null; }
  if (x.closed && x.closed.dow.includes(dowOf(d))){ adj.closed.add(x.closed.text); return x.alt ? {...x, text:x.alt} : null; }
  return x;
}
const refOn = (r, sel) => { const [ref, o] = r.split('@'); return (!o || sel.includes(o)) ? ref : null; };
function coversOf(c, sel){ return [...c.covers, ...c.opts.filter(o => sel.includes(o.id)).flatMap(o => o.covers || [])]; }
const dayCovers = d => d.slot ? coversOf(cardOf(d), selOpts(cardOf(d), d)) : (d.covers || []);
const dayName = d => d.slot ? cardOf(d).name : d.ja;
const placedOn = cid => slotDays().filter(d => cardOf(d).id === cid);
const activeRef = (cid, opt) => placedOn(cid).some(d => !opt || selOpts(CARDS[cid], d).includes(opt));
const todoActive = t => !t.card || activeRef(t.card, t.opt);

// Everything a day page / list shows. Fixed (date-owned) items are merged into the card's
// segments by time of day; nothing about the card is stored on the date.
function view(d){
  if (!d.slot) return {ja:d.ja, ro:d.ro, area:d.area, title:d.title, sub:d.sub, plan:d.plan, eat:d.eat, shop:d.shop, see:d.see,
    stay:d.stay, note:d.note, rel:d.rel, judge:d.judge, short:[]};
  const c = cardOf(d), sel = selOpts(c, d), fx = d.fixed, adj = {dinner:false, lunch:false, closed:new Set()};
  const on = k => c[k].map(x => itemOn(x, sel, d, adj)).filter(Boolean);
  const steps = [...on('route'), ...fx.plan.map(x => ({...x, fixed:true}))]
    .map((x, i) => [x, i]).sort((a, b) => AT[a[0].at]-AT[b[0].at] || a[1]-b[1]).map(a => a[0]);
  const pick = k => [...on(k), ...(fx[k] || []).map(x => ({...x, fixed:true}))];
  const rel = [...new Set([...d.rel, ...c.rel.map(r => refOn(r, sel)).filter(Boolean)])];
  return {card:c, sel, ja:c.ja, ro:c.ro, area:c.area, title:c.title, sub:c.summary, ctx:d.ctx, plan:steps,
    eat:pick('eat'), shop:pick('shop'), see:pick('see'), stay:d.stay, note:d.note, cnote:c.note, rel, short:fx.short || [], adj, judge:d.judge};
}

/* ----- checks: hard block / needs verifying / preference ----- */
// c.avoid {dow, text}: weekdays the card works but is a bad idea (e.g. Skywalk on weekends) — a hint, not a block
const avoidOn = (c, d) => !!(c.avoid && c.avoid.dow.includes(dowOf(d)));
// Why card c can never go on day d (null when it can). Also used to drop saved choices that no longer fit.
function blockOf(c, d){
  if (!d.slot) return d.date+' 是移动或固定行程日，不放活动卡';
  if (c.city !== d.city) return '这张卡在'+CITY[c.city][0]+'，'+d.date+' 住'+CITY[d.city][0];
  if (c.closed && c.closed.dow.includes(dowOf(d))) return d.date+' 是'+DOW[dowOf(d)]+'：'+c.closed.text;
  if (d.slot.half && c.size === 'full') return d.date+' 只排半天的活动：'+d.slot.half;
  return null;
}
function check(c, d, opts){
  const r = {block:blockOf(c, d), verify:[], pref:[]};
  if (r.block) return r;
  if (c.calendar) r.verify.push(c.calendar);
  const bd = opts && 'booked' in opts ? opts.booked : bookedDay(c);
  if (bd && bd !== d.id) r.verify.push('登记的票是 '+dayById(bd).date+'，网页改日不会改票，实际改期要本人处理');
  if (c.lottery && !bd) r.verify.push('还没登记中签：放在这天只是模拟安排，见「Museum 换日」');
  if (c.load === 'far') r.pref.push('路程远：'+c.transit);
  if (avoidOn(c, d)) r.pref.push(d.date+' 是'+DOW[dowOf(d)]+'：'+c.avoid.text);
  if (c.late && d.fixed.plan.some(x => x.at === 'eve')) r.pref.push('回酒店偏晚，'+d.date+' 晚上有固定安排（'+(d.fixed.short || []).join('、')+'）');
  // overlap with what other days already cover (excluding the days this move would vacate)
  const sel = selOpts(c, d), skip = new Set([d.id, ...(opts && opts.vacate || [])]);
  coversOf(c, sel).forEach(t => {
    const others = D.days.filter(x => !skip.has(x.id) && dayCovers(x).includes(t));
    if (others.length) r.pref.push('「'+TAGS[t].label+'」'+others.map(x => x.date+'（'+dayName(x)+'）').join('、')+' 也有');
    else if (plan.visited[t]) r.pref.push('「'+TAGS[t].label+'」已标记逛过');
  });
  return r;
}
// Warnings shown on a scheduled day.
function dayWarnings(d){
  const c = cardOf(d), out = [], sel = selOpts(c, d);
  // the same card on two days: two phones each placed it at once. Every such day says so and links the others.
  const dup = c.multi ? [] : placedOn(c.id);
  if (dup.length > 1) out.push({k:'verify', t:'「'+c.name+'」同时排在 '+dup.map(x => x.date).join('、')+'（两台手机差不多同时安排的）。到其中一天换掉它或改留白就好，其他安排和票都不受影响。', days:dup.filter(x => x !== d)});
  const ck = check(c, d);
  if (ck.block) out.push({k:'block', t:ck.block});
  ck.verify.forEach(t => out.push({k:'verify', t}));
  if (c.load === 'far') out.push({k:'pref', t:'路程远：'+c.transit});
  if (avoidOn(c, d)) out.push({k:'pref', t:DOW[dowOf(d)]+'：'+c.avoid.text});
  if (c.late && d.fixed.plan.some(x => x.at === 'eve')) out.push({k:'pref', t:'这张卡回酒店偏晚，晚上的固定安排可能要往后推。'});
  Object.entries(plan.booked).filter(([cid, bd]) => bd === d.id && cid !== c.id).forEach(([cid]) =>
    out.push({k:'verify', t:'登记在 '+d.date+' 的「'+CARDS[cid].name+'」票，这天现在排的是「'+c.name+'」；网页不会改票，实际票务要本人处理。'}));
  const adj = view(d).adj;
  const extras = c.opts.filter(o => !o.group && !o.on && !o.who && sel.includes(o.id)).map(o => o.label);
  const early = d.fixed.plan.some(x => x.at === 'early' && !x.conditional);
  if (early && c.load === 'far') out.push({k:'pref', t:'上午要先办固定的事（'+(d.fixed.short || []).join('、')+'），再出远门会很赶：提前跟前台说好，或换近一点的卡。'});
  if (extras.length + (c.load === 'far' ? 1 : 0) + (early ? 1 : 0) >= 3 || extras.length >= 3)
    out.push({k:'pref', t:'这天加的东西比较多（'+extras.join('、')+'），孩子的体力可能撑不住；可以取消一两项。'});
  if (adj.dinner){ const fd = fixedMeal(d, 'dinner');
    out.push({k:'pref', t:'这天的晚饭已经定了（'+(fd.label || fd.text)+'），卡片里的晚饭建议不显示。'}); }
  if (adj.lunch){ const fl = fixedMeal(d, 'lunch');
    out.push({k:'pref', t:'这天的午饭已经定了（'+(fl.label || fl.text)+'），卡片里的午饭建议不显示。'}); }
  adj.closed.forEach(t => out.push({k:'pref', t:DOW[dowOf(d)]+'：'+t+'，路线里跳过这一段。'}));
  c.opts.filter(o => optOn(c, o) && optClosed(o, d)).forEach(o =>
    out.push({k:'pref', t:'「'+o.label+'」在'+DOW[dowOf(d)]+'不可行（'+o.closed.text+'），这天按默认显示；换到别的日子会恢复。'}));
  dayCovers(d).forEach(t => {
    const others = D.days.filter(x => x !== d && dayCovers(x).includes(t));
    const fromOpt = c.opts.find(o => sel.includes(o.id) && (o.covers || []).includes(t) && !o.group);
    others.filter(x => plan.visited[t] !== x.id).forEach(x => out.push({k:'pref', t:'「'+TAGS[t].label+'」'+x.date+'（'+dayName(x)+'）也安排了'+(x.n < d.n ? '' : '，那天会再去一次'), tag:t, opt:fromOpt && x.n < d.n ? fromOpt.id : null}));
    if (TAGS[t].visit && plan.visited[t] && plan.visited[t] !== d.id){
      const vd = dayById(plan.visited[t]);
      out.push({k:'pref', t:'「'+TAGS[t].label+'」已标记逛过（'+(vd ? vd.date : '')+'）；想重访就保留，不想就取消这一项。', opt:fromOpt ? fromOpt.id : null});
    }
  });
  return out;
}
const WK = {block:'不可行', verify:'待核对', pref:'提示'};
const warnHTML = (ws, d) => ws.length ? '<ul class="warns">'+ws.map(w => '<li class="w-'+w.k+'"><b>'+WK[w.k]+'</b><span>'+esc(w.t)
  + (w.days ? ' 查看这些日期：'+w.days.map(x => '<a class="ax" href="#d'+x.n+'">'+x.date+'</a>').join('、') : '')
  + (w.opt && d ? ' <button type="button" class="btn sm" data-act="opt" data-card="'+cardOf(d).id+'" data-opt="'+w.opt+'" data-on="0">取消这一项</button>' : '')
  + '</span></li>').join('')+'</ul>' : '';
const checkLine = r => r.block ? '<p class="ck w-block"><b>不可行</b>'+esc(r.block)+'</p>'
  : (r.verify.length || r.pref.length) ? '<ul class="warns">'+r.verify.map(t => '<li class="w-verify"><b>待核对</b><span>'+esc(t)+'</span></li>').join('')
      + r.pref.map(t => '<li class="w-pref"><b>提示</b><span>'+esc(t)+'</span></li>').join('')+'</ul>' : '';

/* ----- changing the plan: one undo step, toast feedback ----- */
// fn edits `plan` as before; commit turns that into a change (only the records that differ) and hands it to
// the store. o.kind says how carefully a shared store has to write it:
//   plain    one record, the last write wins (a branch, 已逛过, a day set to a card that is nowhere else)
//   checked  the records it was based on must still be as seen (swaps, moves, tickets, undo)
//   online   several days at once, needs the network when shared (Museum layouts, import, restore)
// o.cover: records the change was previewed against without changing them (a layout's unchanged days);
// o.whole: sections that must be exactly as seen (restore and import replace them).
// Undo restores every record of the last change at once, only while they still hold what it wrote.
let undoRec = null, toastTimer = null, opSeq = 0;
// o.ticks: ticks to add with the same write (migration); o.noUndo: no undo step; o.after: run once written
function commit(fn, msg, o){
  o = o || {};
  const kind = o.kind || 'plain', old = JSON.parse(JSON.stringify(plan)), before = stateOf(old);
  fn();
  const after = stateOf(plan);
  plan = old;
  const ch = diffState(before, after);
  if (o.ticks && Object.keys(o.ticks).length) ch.ticks = o.ticks;
  const key = focusKey(document.activeElement);
  if (emptyCh(ch)){ rerender(key); toast(msg, false); return; }
  const guard = kind === 'plain' ? null : guardFor(before, ch, o);
  // undo checks the same records the change was checked against (as it left them)
  const seq = ++opSeq, rec = o.noUndo ? null : {ch: valuesAt(before, ch), at: guard ? valuesAt(after, mergeCh(ch, guard.at)) : valuesAt(after, ch), skip: (o.cover && o.cover.days) || []};
  write(ch, {kind, guard, ticksOff: o.ticks ? Object.keys(o.ticks) : null}, r => {
    // a plain write still on its way to the shared copy can be undone once it is confirmed
    const later = shared() && kind === 'plain' && r.pending;
    undoRec = later ? null : rec;
    if (!base) saveBase(currentBase());
    toast(msg + (canSave || shared() ? '' : '（这台设备的浏览器不能保存，刷新后会丢）'), true);
    if (o.after) o.after();
    if (later && rec) r.pending.then(() => { if (seq !== opSeq) return; undoRec = rec; if (!$('#toast').hidden) toast(msg, true); }, () => {});
  }, key);
}
function guardFor(before, ch, o){
  const cover = mergeCh(ch, {days: Object.fromEntries((o.cover && o.cover.days || []).map(id => [id, null])),
    booked: Object.fromEntries((o.cover && o.cover.booked || []).map(id => [id, null]))});
  const days = Object.keys(ch.days || {}), pl = placed(applyState(before, ch)), kept = (o.cover && o.cover.days) || [];
  return {at: valuesAt(before, cover), free: {cards: [...new Set(days.map(id => pl[id]))], skip: [...days, ...kept]},
    whole: o.whole ? Object.fromEntries(o.whole.map(sec => [sec, before[sec]])) : null};
}
// hand a change to the store; then re-render in place, focus back, and done(result), or say why it didn't go
function write(ch, o, done, key){
  const no = r => !r ? null : r.conflict ? (o.undo ? '撤销没有完成：' : '没有改：')+r.conflict.join('、')+' 刚改过，页面已更新；请再确认一次。'
    : r.unknown ? '没有改：'+r.unknown.join('、')+' 里有这个网页版本看不懂的内容，刷新网页后再改。'
    : r.offline ? '这一步要联网（Museum 换日、导入、恢复推荐、迁移）；换卡、交换、支线和勾选断网也能改，联网后同步。'
    : r.readonly ? '现在只能看：'+r.readonly+'。' : r.stale ? '' : null;
  const fail = e => { sync.failed = e && (e.code || e.message) || '出错'; sync.expect = null; refreshPlan(); rerender(); renderSync(false);
    toast('没存上（'+sync.failed+'），页面已回到存好的样子。', false); };
  const finish = r => {
    refreshPlan(); rerender(key);
    const why = no(r);
    if (why !== null){ sync.expect = null; if (why) toast(why, false); return; }
    done(r || {});
    if (r && r.pending) r.pending.then(() => { if (sync.failed){ sync.failed = null; renderSync(false); } }, fail);
  };
  let r;
  try { r = store.apply(ch, o); } catch(e){ return fail(e); }
  if (r && typeof r.then === 'function') r.then(finish, fail); else finish(r);
}
function undo(){
  if (!undoRec) return;
  const u = undoRec; undoRec = null;
  const days = Object.keys(u.ch.days || {}), pl = placed(applyState(stateOf(plan), u.ch));
  write(u.ch, {kind:'checked', undo:true, guard:{at: u.at, free: {cards: [...new Set(days.map(id => pl[id]))], skip: [...days, ...(u.skip || [])]}}},
    () => toast('已撤销上一步', false), null);
}
// Re-rendering replaces the DOM, so remember the focused control by its stable data-* ids
// and put focus back on the same control (e.g. the next radio after ArrowDown).
const FOCUS_ATTRS = ['act','card','opt','tag','day','checkKey'];
function focusKey(el){
  if (!el || !el.dataset || !el.dataset.act) return null;
  return '[data-'+'act="'+CSS.escape(el.dataset.act)+'"]' + FOCUS_ATTRS.slice(1).filter(a => el.dataset[a] != null)
    .map(a => '[data-'+a.replace(/[A-Z]/g, m => '-'+m.toLowerCase())+'="'+CSS.escape(el.dataset[a])+'"]').join('');
}
function restoreFocus(key){
  const v = [...document.querySelectorAll('.view')].find(x => !x.hidden);
  const el = (key && v.querySelector(key+':not([disabled])')) || v.querySelector('h2');
  if (!el) return;
  if (el.tagName === 'H2') el.setAttribute('tabindex', '-1');
  el.focus({preventScroll:true});
}
function toast(msg, withUndo){
  const el = $('#toast');
  el.innerHTML = '<span>'+esc(msg)+'</span>'+(withUndo && undoRec ? '<button type="button" class="btn sm" data-act="undo">撤销</button>' : '');
  el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 8000);
}
const nm = c => '「'+c.name+'」';
// Choices for putting card cid on day dayId. Returns [] when it can go straight on.
function ticketNote(card, toDay){
  const bd = bookedDay(card);
  if (!bd || bd === (toDay && toDay.id)) return null;
  return '「'+card.name+'」登记的票是 '+dayById(bd).date+'，'+(toDay ? '这样会把它排到 '+toDay.date : '这样它就不在行程里了')+'；网页不会改票，实际票务要本人处理，登记会保留。';
}
function placeChoices(cid, dayId, fromDay){
  const c = CARDS[cid], d = dayById(dayId), cur = cardOf(d);
  if (cur.id === cid) return null;
  // every day it is on now (two, if two phones each put it somewhere at the same time)
  const srcs = c.multi ? [] : placedOn(cid).filter(x => x.id !== dayId);
  const ch = [];
  ch.notes = [ticketNote(c, d), bookedDay(cur) === dayId ? '「'+cur.name+'」登记的票就是 '+d.date+'，换掉后那天不再是它；网页不会改票，实际票务要本人处理，登记会保留。' : null].filter(Boolean);
  if (srcs.length){
    if (srcs.length > 1) ch.notes.push(nm(c)+'现在同时排在 '+srcs.map(x => x.date).join('、')+'：选一天交换或移过来，另一天之后再换掉。');
    srcs.forEach(src => {
      const back = check(cur, src, {vacate:[dayId]});
      ch.push({op:'swap', src:src.id, label:'交换：'+d.date+' 换成'+nm(c)+'，'+src.date+' 换成'+nm(cur), dis:back.block});
      ch.push({op:'move', src:src.id, label:'移过来：'+src.date+' 改成'+nm(restCard(c.city))});
    });
  } else if (!fromDay && !cur.multi){
    ch.push({op:'set', label:'替换：'+d.date+' 的'+nm(cur)+'回到未安排'});
  } else if (ch.notes.length){
    ch.push({op:'set', label:'确认：'+d.date+' 改成'+nm(c)});
  }
  return ch;
}
function doPlace(op, cid, dayId, srcId, kind){
  const c = CARDS[cid], d = dayById(dayId), cur = cardOf(d);
  // after a swap from the day page, close the picker: drop "-swap" without a hashchange
  if (/-swap$/.test(location.hash)) history.replaceState(null, '', location.hash.replace(/-swap$/, ''));
  commit(() => {
    if (op === 'swap'){ plan.days[srcId] = cur.id; }
    if (op === 'move'){ plan.days[srcId] = restCard(c.city).id; }
    plan.days[dayId] = cid;
    delete plan.via[dayId]; if (srcId) delete plan.via[srcId];   // hand-made from now on
  }, d.date+' 改成'+nm(c) + (op === 'swap' ? '，'+dayById(srcId).date+' 改成'+nm(cur) : op === 'move' ? '，'+dayById(srcId).date+' 改成留白' : ''),
  // checked against what the choice was shown with: the tickets of both cards (a ticket registered since
  // brings its warning first), and the other days the card is on (kept as they are, so they may stay)
  {kind: kind || 'checked', cover: {booked: [cid, cur.id], days: c.multi ? [] : placedOn(cid).map(x => x.id).filter(id => id !== dayId && id !== srcId)}});
}
function confirmHTML(cid, dayId, ch){
  return '<div class="cf" role="group" aria-label="确认怎么安排">'+(ch.notes || []).map(t => '<p class="ck w-verify"><b>票</b>'+esc(t)+'</p>').join('')+ch.map(x => '<button type="button" class="btn" data-act="do" data-op="'+x.op+'" data-card="'+cid+'" data-day="'+dayId+'"'+(x.src ? ' data-src="'+x.src+'"' : '')+(x.dis ? ' disabled' : '')+'>'+esc(x.label)+'</button>'
    + (x.dis ? '<p class="small">'+esc(x.dis)+'</p>' : '')).join('')+'<button type="button" class="btn ghost" data-act="cancel">取消，保持原方案</button></div>';
}

/* ----- shared bits ----- */
function dayChips(ns){
  return '<div class="dchips">'+ns.map(n => { const d = D.days[n-1], v = view(d);
    return '<a class="c-'+d.city+'" href="#d'+n+'"><b>DAY '+pad(n)+'</b><span lang="ja">'+esc(v.ja)+'</span><small>'+d.date+' '+esc(d.dow)+'</small></a>'; }).join('')+'</div>';
}
// the way between the day list and the card library: one button beside each page's title
const vhead = (title, btn) => '<div class="vhead"><div class="vt"><h2>'+title+'</h2>'+btn+'</div></div>';
function planBanner(){
  let h = '';
  if (sync.phase === 'empty' && sync.auth === 'member' && location.hash !== '#plan') h += '<p class="pnote">已登录。家里还没有共用的行程，现在显示的是这台设备的方案：<a class="ax" href="#plan">去创建</a>。</p>';
  if (sync.phase === 'choose' && shared() && location.hash !== '#plan') h += '<p class="pnote">现在显示家里共用的方案。这台设备原来的方案和它有差异：<a class="ax" href="#plan">用家里的，或者迁移本机选择</a>。</p>';
  if (readOnly() && location.hash !== '#plan') h += '<p class="pnote">共用方案现在只能看：'+esc(sync.why)+'。</p>';
  planNotes.forEach(t => { h += '<p class="pnote">'+esc(t)+'</p>'; });
  if (baseNotes.length) h += '<div class="pnote">'+baseNotes.map(t => '<p>'+esc(t)+'</p>').join('')+'<button type="button" class="btn sm" data-act="base-ack">知道了</button></div>';
  if (!canSave) h += '<p class="pnote">这台设备的浏览器不能保存选择（可能是隐私模式或存储被关）。照常能看推荐方案，换的活动刷新后会丢。</p>';
  return h;
}
// ref: where the details live (an appendix card or a 宿 entry), shown as a 详情 link next to the box
// t: the to-do itself, for its due mark (to-dos with a `due` only)
function checkbox(id, key, text, ref, t){
  const rl = ref && refLabel(ref), to = rl && (refApx(ref) ? 'info-'+refApx(ref) : ref);
  return '<li><label><input type="checkbox" id="'+esc(id)+'" data-check-key="'+esc(key)+'"'+(done[key]?' checked':'')+'><span>'+fmt(text)+(t ? dueMark(t) : '')+'</span></label>'
    + (rl ? '<a class="tref" href="#'+esc(to)+'" aria-label="详情：'+esc(rl)+'">详情</a>' : '')+'</li>';
}
// A checklist item promoted to a dated to-do can keep its existing saved key.
const todoKey = t => t.checkKey || 'todo:'+t.id;
const allChecks = () => D.apx.flatMap(a => a.parts.flatMap(p => p.checklist || []));
// extra: to-do ids owned by the date itself (days.json `todos`, e.g. the 今半 booking), listed first
function prepTodos(c, sel, extra){
  const fromCard = c ? c.todos.map(r => r.split('@')).filter(([, o]) => !sel || !o || sel.includes(o)).map(([id]) => id) : [];
  return [...new Set([...(extra || []), ...fromCard])].map(id => D.todo.find(t => t.id === id)).filter(Boolean);
}
// rows [{key, html}]: open ones as a list, ticked ones folded under 已完成 N 项. Ticking doesn't
// re-render, so a row stays put until the next render files it away.
function foldDone(rows){
  const open = rows.filter(r => !done[r.key]), shut = rows.filter(r => done[r.key]);
  return (open.length ? '<ul class="todo">'+open.map(r => r.html).join('')+'</ul>' : '')
    + (shut.length ? '<details class="done"><summary>已完成 '+shut.length+' 项</summary><ul class="todo">'+shut.map(r => r.html).join('')+'</ul></details>' : '');
}
// fold: the day page files ticked items away; card and appendix pages list everything
function prepList(c, sel, extra, fold){
  const ts = prepTodos(c, sel, extra);
  const cs = ((c && c.checks) || []).map(id => allChecks().find(x => x.id === id)).filter(Boolean);
  if (!ts.length && !cs.length) return '';
  const rows = [...ts.map(t => ({key:todoKey(t), html:checkbox('p-todo-'+t.id, todoKey(t), t.text, t.ref, t)})),
    ...cs.map(x => ({key:x.id, html:checkbox('p-'+x.id, x.id, x.text)}))];
  return fold ? foldDone(rows) : '<ul class="todo">'+rows.map(r => r.html).join('')+'</ul>';
}

/* ----- to-do timing ----- */
// t.due "YYYY-MM-DD" (that day, or done by then), "YYYY-MM-DD HH:MM" (from that time, e.g. a 19:00 ticket
// sale: shown with the time, past due only once the day is over) or "YYYY-MM" (by the end of that month);
// t.from is when it starts to count as coming up (default: 30 days before due; for a month, 30 days
// before its 1st). Dates are the device's own: Chicago while planning, Japan once there.
const isoDay = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
function dueOf(t){
  const [day, time = ''] = t.due.split(' '), [y, m, dd] = day.split('-').map(Number);
  return {due: isoDay(dd ? new Date(y, m-1, dd) : new Date(y, m, 0)), time, from: t.from || isoDay(new Date(y, m-1, (dd || 1) - 30)), y, m, dd};
}
// over (past due), next (in its window), later; null for ticked to-dos and those without a date
function dueState(t){
  if (!t.due || done[todoKey(t)]) return null;
  const today = isoDay(new Date()), {due, from} = dueOf(t);
  return today > due ? 'over' : today >= from ? 'next' : 'later';
}
function dueLabel(t){
  const {y, m, dd, time} = dueOf(t);
  return !dd ? m+' 月' : (y === new Date().getFullYear() ? '' : y+'/')+m+'/'+dd+(time ? ' '+time : '');
}
const dueMark = t => { const st = dueState(t); return st ? ' <span class="due due-'+st+'">'+(st === 'over' ? '已过期 · ' : '')+dueLabel(t)+'</span>' : ''; };
const dueKey = t => dueOf(t).due+' '+dueOf(t).time;
const byDue = (a, b) => dueKey(a) < dueKey(b) ? -1 : dueKey(a) > dueKey(b) ? 1 : 0;
// what to do now: open, dated to-dos in their window or past it (past due first), soonest first
const upcoming = () => D.todo.filter(t => todoActive(t) && ['over','next'].includes(dueState(t)))
  .sort((a, b) => (dueState(b) === 'over') - (dueState(a) === 'over') || byDue(a, b));
// a to-do's first clause for one line on the home page; `short` overrides
function clause(t){
  if (t.short) return t.short;
  const c = [...t.text.split(/[：（；，]/)[0].trim()];
  return c.length > 24 ? c.slice(0, 24).join('')+'…' : c.join('');
}
// the 接下来 lines under the countdown (trip home only), at most two
function renderNext(){
  const el = $('#next'), up = upcoming();
  const overdue = up.filter(t => dueState(t) === 'over');
  const next = up.slice(overdue.length);
  const rows = [];
  if (overdue.length > 1) rows.push('<span class="due due-over">已过期 '+overdue.length+' 项</span> · 查看待办');
  else if (overdue.length) rows.push(dueMark(overdue[0])+' · '+esc(clause(overdue[0])));
  const slots = 2 - rows.length;
  next.slice(0, slots).forEach((t, i) => {
    const more = i === slots-1 && next.length > slots ? '<span class="more">另有 '+(next.length-slots)+' 项</span>' : '';
    rows.push(dueMark(t)+' · <span class="tx">'+esc(clause(t))+'</span>'+more);
  });
  el.hidden = !rows.length;
  el.innerHTML = rows.length ? '<span class="nl">接下来</span><div>'+rows.map(row =>
    '<a href="#info-todo">'+row+'<span class="ar" aria-hidden="true">→</span></a>').join('')+'</div>' : '';
}

/* ----- 街区图。行程决定热度，资料只决定街区里列什么。 ----- */
function mapHref(city, zone='', mode='plan', kind='', source=''){
  return '#map-'+city+('~'+zone+'~'+mode+'~'+kind+'~'+source).replace(/~+$/,'').replace(/^~~plan$/,'');
}
const mapLink = (href, label='地图') => !D.atlas.tokyo ? '' : '<a class="mapgo" href="'+href+'">'+label+' ↗</a>';
function dayMap(d){
  const city = D.atlas[d.city] ? d.city : d.city==='ret' ? 'tokyo' : '';
  return city ? mapLink(mapHref(city,'','plan','','d'+d.n),'当天地图') : '';
}
function zoneCity(id){ return Object.keys(D.atlas).find(city=>Object.hasOwn(D.atlas[city].zones,id)); }
function stationMap(b,s,focus){
  const z = focus || stationZones(s)[0], city = zoneCity(z);
  return city ? mapLink(mapHref(city,z,'all',b,b+'-'+s.code),'街区地图') : '';
}
function zoneData(city){
  const a = D.atlas[city], rows = dict();
  for (const [id,z] of Object.entries(a.zones))
    rows[id] = {...z,id, visits:new Map(), transfers:[], cards:[], places:[], nights:0};
  const bs = D.base.find(x=>x.city===city);
  rows[a.home].nights = bs.nights;
  for (const d of D.days){
    const v = view(d);
    const add = (id, who='') => {
      const r = rows[id];
      if (r && !r.visits.has(d.n)) r.visits.set(d.n,who);
    };
    (d.zones||[]).forEach(id=>add(id));
    (d.transfer||[]).forEach(id=>rows[id]?.transfers.push(d.n));
    for (const ref of v.card?.zones||[]){
      const zone=refOn(ref,v.sel), opt=v.card.opts.find(o=>o.id===ref.split('@')[1]);
      if (zone) add(zone, WHO[opt?.who] || '');
    }
  }
  for (const c of D.cards.cards) for (const ref of c.zones||[]){
    const [id,opt]=ref.split('@');
    if (rows[id]) rows[id].cards.push({c,opt:c.opts.find(o=>o.id===opt)});
  }
  for (const e of bs.entries){
    const kinds = Object.keys(BOOK).filter(b=>inBook(e,b));
    rows[e.zone]?.places.push({e,kinds,href:'#base-'+e.id});
  }
  for (const [b,book] of Object.entries(D.books)) for (const s of book.sections)
    for (const e of s.entries) if (rows[e.zone] && !e.base)
      rows[e.zone].places.push({s,e,kinds:[b],href:'#'+b+'-'+s.code+'-'+e.id});
  return rows;
}
// 底图为地理院淡色地图裁片。墨卡托投影，标签位置独立于锚点。
function projectZone(a,z){
  const [lon,lat]=a.center, n=256*2**a.zoom, merc=x=>Math.asinh(Math.tan(x*Math.PI/180));
  return [a.size[0]/2+n*(z.lon-lon)/360,a.size[1]/2+n*(merc(lat)-merc(z.lat))/(2*Math.PI)];
}
function zoneHeat(r){
  return r.nights ? 'stay' : r.visits.size>1 ? 'many' : r.visits.size ? 'once' : r.transfers.length ? 'via' : 'alt';
}
function zoneCount(r){
  return r.nights ? r.nights+'晚' : r.visits.size ? r.visits.size+'天' : r.transfers.length ? '换乘' : r.cards.length ? '备选' : '资料';
}
function zoneGraphic(a,visible,selected,highlight){
  const [w,h]=a.size;
  let lines='',labels='';
  for (const z of visible.filter(z=>z.label)){
    const [x,y]=projectZone(a,z), [u,v]=z.label, heat=zoneHeat(z), radius={stay:63,many:51,once:37}[heat]||0;
    const state='zh-'+heat+(highlight.includes(z.id)?' zfocus':'')+(selected===z?' zpick':'');
    lines+='<g class="'+state+'">'+(radius?'<circle cx="'+x+'" cy="'+y+'" r="'+radius+'" fill="url(#glow-'+heat+')"/>':'')
      +'<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="var(--dot)" stroke-width="1.7"/>'
      +'<circle cx="'+x+'" cy="'+y+'" r="'+(selected===z?9:6)+'" stroke="white" stroke-width="2" fill="var(--dot)"/></g>';
    labels+='<button class="zpin '+state+'" data-zone="'+z.id+'" style="left:'+100*u/w+'%;top:'+100*v/h+'%" aria-pressed="'+(selected===z)+'" aria-label="'+esc(z.name)+' · '+zoneCount(z)+'"><span>'+esc(z.name)+'</span></button>';
  }
  const grad=['stay','many','once'].map(k=>'<radialGradient id="glow-'+k+'" class="zh-'+k+'"><stop stop-color="var(--dot)" stop-opacity=".82"/><stop offset="100%" stop-color="var(--dot)" stop-opacity="0"/></radialGradient>').join('');
  return '<div class="zview" style="--ratio:'+w+'/'+h+'"><div class="zplane" style="aspect-ratio:'+w+'/'+h+'"><img draggable="false" alt="" src="data:image/webp;base64,'+a.webp+'"><svg aria-hidden="true" viewBox="0 0 '+w+' '+h+'"><defs>'+grad+'</defs>'+lines+'</svg>'+labels+'</div></div>';
}
// 街区和地图共用地点、支线与宿投影。没有地图的站按原有站号换乘。
const areaName=id=>id==='oshiage'?'押上·晴空塔':D.atlas[zoneCity(id)].zones[id].name;
// 旧攻略可以跨区，按站号认主站，不能拿第一家店所在的街区代替。
const guideHomes=dict({
  T1:'ueno', T1B:'ueno', T2:'akiba', T2B:'kanda', T3:'shibuya', T3B:'shinjuku',
  T5:'asakusa', T5B:'ryogoku', T6:'toyosu', T6T7:'odaiba', T7:'tokyo-st', T8:'ginza',
  O2:'nippon', O3:'shinsekai', O4:'umeda', O4B:'minami', O5:'port', O6:'nara',
  M1:'mishima', M2:'numazu', H1:'hakone'
});
const guidesFor=(id,b)=>D.books[b].sections.filter(s=>guideHomes[s.code]===id);
function districtHref(id,k=''){
  const guides=k && id?guidesFor(id,k):[];
  return guides.length===1?'#'+k+'-'+guides[0].code:'#area-'+id+sfx(k);
}
function interchange(id, current='', extra=[], row){
  const city=zoneCity(id), local=Object.hasOwn(localCodes,id);
  if (!city&&!local) return '';
  const z=row||(local?localZone(id):zoneData(city)[id]);
  const links=[['',(local?z.name:areaName(id))+(z.places.length?' · 全部':'')], ...Object.keys(BOOK).filter(k=>z.places.some(p=>p.kinds.includes(k))).map(k=>[k,BOOK[k][0]])];
  const hotel=D.base.find(bs=>bs.city===city);
  return '<nav class="switches" aria-label="同地换乘">'+links.map(([k,label])=>
    current===k?'<span aria-current="page">'+esc(label)+'</span>':'<a href="'+districtHref(id,k)+'">'+esc(label)+'</a>').join('')
    +(D.atlas[city]?.home===id?'<a href="#base-'+hotel.code+'"'+(location.hash==='#base-'+hotel.code?' aria-current="page"':'')+'>宿</a>':'')+'</nav>'
    +areaLinks(extra.filter(x=>x!==id));
}
const transferArrow = arrowIcon('d="M2 8h12M8 2l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"');
function areaLinks(ids,related){
  const stops=[...new Set(ids)].filter(id=>zoneCity(id)||Object.hasOwn(localCodes,id));
  if (!stops.length) return '';
  const links=stops.map(id=>{
    const hint=related ? ' title="'+(related.has(id)?'同线':'邻站')+'"' : '';
    return '<a class="stop-link c-'+(zoneCity(id)||localCodes[id])+'" href="'+districtHref(id)+'"'+hint+'>'+esc(zoneCity(id)?areaName(id):lines[localCodes[id]].stops[id][2])+'</a>';
  }).join('');
  return '<div class="stop-links c-'+(zoneCity(stops[0])||localCodes[stops[0]])+'" role="group" aria-label="街区换乘">'
    +transferArrow+'<div class="stop-names">'+links+'</div></div>';
}
const entryZone=e=>e.zone || (e.base && baseById(e.base)?.e.zone);
const stationZones=s=>s.entries.map(entryZone).filter(zoneCity);
function stationSwitch(s,focus,b){
  const ids=stationZones(s), id=focus||ids[0];
  if(Object.hasOwn(localCodes,id)) ids.push(...Object.keys(lines[localCodes[id]].stops));
  if(id) return interchange(id,guidesFor(id,b).length===1 && guideHomes[s.code]===id?b:null,ids);
  return '';
}
// 分类直达和全部展开使用同一份正文。宿的引用按原始记录去重。
function guideBody(s,b,inline=false){
  // 索引入口的摘要留在列表，详情页直接从第一张卡读起。
  if(s.city==='misc' && !s.lead && !s.tip && !s.hint) return entsHTML(s,s.entries,'',b);
  return '<div class="dtitle"><h2>'+esc(s.head)+'</h2>'+(s.lead ? '<p>'+fmt(s.lead)+'</p>' : '')
    + (s.tip ? '<div class="tip"><span class="tl">今天这样挑</span><span>'+fmt(s.tip)+'</span></div>' : '')
    + (s.hint ? '<p class="hint"'+langAttr(s.hint)+'>'+esc(s.hint)+'</p>' : '')+'</div>'
    + entsHTML(inline?{entries:s.entries,home:guideHomes[s.code]}:s,s.entries,'',b);
}
function districtGroup(z,b){
  const guides=guidesFor(z.id,b);
  const records=new Set(guides.flatMap(s=>s.entries.map(e=>e.base?baseById(e.base).e:e)));
  const extra=z.places.filter(p=>p.kinds.includes(b)&&!records.has(p.e));
  for(const p of extra) records.add(p.e);
  return {b,guides,records,extra};
}
function extraCards(group,kind){
  const {extra,b}=group;
  const hotel=extra.filter(p=>!p.s);
  const entries=extra.filter(p=>p.s).map(p=>p.e);
  const cards=hotel.map(({e})=>baseEnt(e,'',baseById(e.id).bs,kind?b:'')).join('');
  return (cards?'<ol class="bents">'+cards+'</ol>':'')+entsHTML({entries},entries,'',b);
}
function districtGroups(groups,kind){
  return groups.map(group=>{
    const {b,guides,records}=group;
    if(!records.size) return '';
    return '<details class="area-group"'+(!kind||kind===b?' open':'')+'><summary>'+BOOK[b][0]+'<small>'+records.size+' 处</small></summary>'
      +guides.map(s=>guideBody(s,b,true)).join('')+extraCards(group,kind)+'</details>';
  }).join('');
}
function renderDistrict(id,kind){
  const local=Object.hasOwn(localCodes,id);
  const city=local?localCodes[id]:zoneCity(id), rows=local?{}:zoneData(city), z=local?localZone(id):rows[id];
  const sign=lines[city].stops[id];
  const groups=Object.keys(BOOK).map(b=>districtGroup(z,b));
  const count=new Set(groups.flatMap(g=>[...g.records])).size;
  if(!z.places.some(p=>p.kinds.includes(kind))) kind='';
  const near=Object.values(rows).map(r=>({r,km:Math.hypot((r.lon-z.lon)*91,(r.lat-z.lat)*111)}))
    .filter(x=>x.r!==z && x.km<=3 && (x.r.places.length||x.r.cards.length))
    .sort((a,b)=>a.km-b.km).slice(0,3).map(x=>x.r.id);
  // 同属一份攻略的两地可能相隔很远，单列，不冒充邻站。
  const related=new Set(local?Object.keys(lines[city].stops).filter(k=>k!==id):[]);
  for (const book of Object.values(D.books)) for (const section of book.sections){
    const ids=stationZones(section);
    if (ids.includes(id)) for (const other of ids) if (other!==id && !near.includes(other)) related.add(other);
  }
  const root=$('#v-area');
  root.className='view c-'+city;
  root.innerHTML=(local?'':'<span class="mapback">'+mapLink(mapHref(city,id,'all',kind,'area-'+id+(kind?':'+kind:'')),'街区地图')+'</span>')
    +'<a class="back" href="'+hubHref(kind)+'">← 街区</a>'
    +'<div class="sign"><div class="top"><div class="big" lang="ja">'+esc(local?z.name:areaName(id))+'</div><div class="rom">'+esc(sign?.[3]||CITY[city][1])+'</div></div>'
    +'<div class="band"><span></span><span class="mid">街区'+(count?' · '+count+' 处':'')+'</span><span></span></div></div>'
    +(count?interchange(id,kind,[],z):'')
    +'<div class="lk">'+hotelDirections(id==='haneda'?'ret':city,true)+'</div>'
    +areaLinks([...near,...related],related)
    +districtGroups(groups,kind)
    +'<section class="zpanel">'+zonePanel(z,kind,city,true)+'</section>';
}

function zonePanel(z,kind,city,district=false){
  const dates=[...z.visits].map(([n,who])=>'<a href="#d'+n+'">DAY '+pad(n)+' · '+D.days[n-1].date+(who?' · '+who:'')+' →</a>');
  const hotel=D.base.find(b=>b.city===city);
  if (z.nights && hotel) dates.unshift('<a href="#base-'+hotel.code+'">宿 · '+esc(hotel.dates)+' →</a>');
  z.transfers.forEach(n=>dates.push('<a href="#d'+n+'">DAY '+pad(n)+' 换乘 →</a>'));
  const cards=z.cards.map(({c,opt})=>'<a href="#card-'+c.id+'">'+esc(c.name)+(opt?' · '+esc(opt.label):'')+' →</a>');
  const footer='<div class="zlinks">'+dates.join('')+'</div>'
    +(cards.length?'<div class="zcards"><small>相关活动</small>'+cards.join('')+'</div>':'');
  if(district) return dates.length||cards.length?footer:(z.places.length?'':'<p class="small">这个街区还没有收录地点。</p>');
  const items=z.places.filter(p=>!kind||p.kinds.includes(kind));
  const tabs=['',...Object.keys(BOOK)].map(k=>'<button data-kind="'+k+'" aria-pressed="'+(kind===k)+'">'+(k?BOOK[k][0]:'全部')+' '+(k?z.places.filter(p=>p.kinds.includes(k)).length:z.places.length)+'</button>').join('');
  const list=items.map(({e,kinds,href})=>'<li><a class="zdetail" href="'+href+(href.startsWith('#base-')?sfx(kind):'')+'"><b>'+(kinds.map(k=>BOOK[k][0]).join('·')||'宿')+'</b><span>'+esc(e.name)+'<small>'+esc(e.hours||e.tag)+'</small></span></a>'
    +(e.map?'<a class="znav" href="'+esc(e.map)+'" target="_blank" rel="noopener" aria-label="'+esc(e.name)+' 外部地图">地图 ↗</a>':'')+'</li>').join('');
  const content=z.places.length?'<div class="ztabs">'+tabs+'</div>'+(items.length?'<ul>'+list+'</ul>':'<p class="small">这一类还没有条目。</p>'):'';
  return '<h2><a href="'+districtHref(z.id,kind)+'">'+esc(areaName(z.id))+' →</a><small>'+zoneCount(z)+'</small></h2>'+footer+content;
}
function renderAtlas(hash){
  const [key,requested,layer,filter,src='']=hash.split('~');
  if (!D.atlas.tokyo){
    $('#v-map').innerHTML='<a class="back" href="#trip">← 全部行程</a><p>地图还未保存，联网刷新后再试。</p>';
    return;
  }
  const city=key==='map-osaka'?'osaka':'tokyo', a=D.atlas[city], rows=zoneData(city);
  const day=D.days.find(d=>'d'+d.n===src), card=D.cards.cards.find(c=>'card-'+c.id===src&&c.city===city);
  const district=src.startsWith('area-') && zoneCity(src.split(':')[0].slice(5))===city && /^(?:area-[a-z-]+)(?::(?:eat|shop|see))?$/.test(src);
  const station=/^(eat|shop|see)-[A-Z0-9]+$/.test(src)||/^base-[OT](?:[0-9]{2})?(?::(?:eat|shop|see))?$/.test(src);
  const origin=day||card||station||district ? src : 'trip-'+city;
  const back=origin.replace(':','~');
  const title=day?'DAY '+pad(day.n):card?card.name:district?'返回街区':station?'返回资料':'全部行程';
  const current=day&&view(day), focus=card||current?.card;
  const highlighted=day?[...(day.zones||[]),...(day.transfer||[]),...(focus?.zones||[]).map(r=>refOn(r,current.sel))]
    :card?(card.zones||[]).map(r=>r.split('@')[0]):[];
  const featured=highlighted.filter(z=>rows[z]);
  let mode=['all','more'].includes(layer)?layer:'plan', kind=Object.hasOwn(BOOK,filter)?filter:'';
  let id=requested||featured[0]||a.home, scale=1;
  const root=$('#v-map'), other=city==='tokyo'?'osaka':'tokyo';
  root.className='view c-'+city;
  root.innerHTML='<div class="zhead"><a href="#'+back+'">← '+esc(title)+'</a><a href="#cards">活动卡片 →</a></div>'
    +'<div class="ztitle"><h1>'+CITY[city][0]+' <small>'+CITY[city][1].toUpperCase()+'</small></h1><a href="#map-'+other+'">切到'+CITY[other][0]+' ⇄</a></div>'
    +'<div class="zgrid"><div class="zleft"><div class="ztabs zmodes"></div>'
    +'<div class="zframe"></div><div class="ztools"><div class="zlegend"><span class="zh-stay">住宿</span><span class="zh-many">多日</span><span class="zh-once">一天</span><span class="zh-alt">备选</span><span class="zh-via">换乘</span></div>'
    +'<button data-scale="-1" aria-label="缩小">−</button><button data-scale="0">复位</button><button data-scale="1" aria-label="放大">＋</button></div>'
    +'<div class="zout"></div><div class="zcredit">街区示意 · 同日只计一次 · <a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">国土地理院 · 地理院タイル（裁切调色）</a></div></div>'
    +'<section class="zpanel" aria-live="polite"></section></div>';
  const at=s=>root.querySelector(s);
  function save(){
    history.replaceState(history.state,'',mapHref(city,id,mode,kind,origin));
  }
  function draw(){
    const shown=Object.values(rows).filter(z=>z.nights||z.visits.size||z.transfers.length||featured.includes(z.id)||mode==='all'||mode==='more'&&z.cards.length);
    const z=shown.find(z=>z.id===id)||rows[featured[0]]||rows[a.home]; id=z.id;
    const view=at('.zview'), x=view?.scrollLeft||0,y=view?.scrollTop||0;
    at('.zmodes').innerHTML=['当前方案','叠加备选','全部地点'].map((s,i)=>'<button data-mode="'+['plan','more','all'][i]+'" aria-pressed="'+(mode===['plan','more','all'][i])+'">'+s+'</button>').join('');
    at('.zframe').innerHTML=zoneGraphic(a,shown,z,featured);
    at('.zplane').style.width=scale*100+'%';
    at('.zview').scrollTo(x,y);
    const chips=arr=>arr.map(r=>'<button data-zone="'+r.id+'" aria-pressed="'+(r===z)+'">'+esc(r.name)+'</button>').join('');
    const outside=shown.filter(r=>!r.label&&!featured.includes(r.id));
    at('.zout').innerHTML=(featured.length?'<div>'+(day?'DAY '+pad(day.n):'卡片预览')+' '+chips(featured.map(k=>rows[k]))+'</div>':'')
      +(outside.length?'<div>图外 '+chips(outside)+'</div>':'');
    at('.zpanel').innerHTML=zonePanel(z,kind,city);
  }
  draw();
  // Native touch scrolling when zoomed; mouse dragging on desktop.
  let drag;
  root.onpointerdown=e=>{
    if(e.pointerType!=='mouse'||scale===1||e.button||!e.target.closest('.zplane')||e.target.closest('button')) return;
    const v=at('.zview');
    drag=[v.scrollLeft+e.clientX,v.scrollTop+e.clientY];
    root.setPointerCapture(e.pointerId);
  };
  root.onpointermove=e=>{ if(drag)at('.zview').scrollTo(drag[0]-e.clientX,drag[1]-e.clientY); };
  root.onlostpointercapture=()=>{drag=null;};
  root.onclick=e=>{
    let el=e.target.closest('button');
    if (!el && e.target.closest('.zplane')){
      const rect=at('.zplane').getBoundingClientRect();
      let nearest=16;
      for (const button of root.querySelectorAll('.zpin')){
        const [x,y]=projectZone(a,rows[button.dataset.zone]);
        const dist=Math.hypot(rect.left+x*rect.width/a.size[0]-e.clientX,rect.top+y*rect.height/a.size[1]-e.clientY);
        if(dist<nearest){nearest=dist;el=button;}
      }
    }
    if(!el)return;
    const data=el.dataset;
    if (data.scale!=null){
      const v=at('.zview'),p=at('.zplane'), next=+data.scale?Math.min(3,Math.max(1,scale+data.scale*.5)):1;
      const x=(v.scrollLeft+v.clientWidth/2)*next/scale,y=(v.scrollTop+v.clientHeight/2)*next/scale;
      scale=next;p.style.width=scale*100+'%';v.scrollTo(x-v.clientWidth/2,y-v.clientHeight/2);return;
    }
    if (data.kind!=null){
      kind=data.kind;at('.zpanel').innerHTML=zonePanel(rows[id],kind,city);
    } else {
      if (data.mode) mode=data.mode;
      if (data.zone){ id=data.zone; kind=''; }
      draw();
    }
    save();
    const field=data.mode?'mode':data.zone?'zone':'kind';
    at('[data-'+field+'="'+data[field]+'"]')?.focus({preventScroll:true});
  };
}

/* ----- itinerary ----- */
function renderTrip(){
  const groups = [];
  D.days.forEach(d => { const g = groups[groups.length-1]; if (g && g.city === d.city) g.days.push(d); else groups.push({city:d.city, days:[d]}); });
  let h = planBanner();
  groups.forEach(g => {
    const departure = g.city === 'dep';
    h += '<div class="c-'+g.city+'"><div class="city-h" id="trip-'+g.city+'" role="heading" aria-level="2" tabindex="-1"><span class="nm" lang="ja">'+CITY[g.city][0]+'</span><span class="ro">'+CITY[g.city][1]+'</span><span class="cstay">'+esc(STAY[g.city])+'</span>'+(D.atlas[g.city]?mapLink('#map-'+g.city):'')+'</div>'
      + (D.cards.presets || []).filter(ps => Object.keys(ps.options[0].days).some(id => dayById(id).city === g.city)).map(presetRow).join('')
      + '<ol class="line">';
    if (departure) h += '<li><a class="eve-link" href="#info-ord-eve"><small>3/12</small><span>出发前夜 · 还车与酒店接驳 →</span></a></li>';
    g.days.forEach((d,i) => {
      const v = view(d);
      const cls = ['stop', i===0 && !departure?'first':'', i===g.days.length-1?'last':'', d.n===todayN?'today':''].join(' ');
      h += '<li class="'+cls+'"><a href="#d'+d.n+'"><span class="dn">DAY<b>'+pad(d.n)+'</b></span>'
        + '<span class="t1"><span class="sn" lang="ja">'+esc(v.ja)+'</span><span class="dt">'+d.date+' <span class="zh">'+esc(d.dow)+'</span></span>'
        + (d.n===todayN?'<span class="tag-today">TODAY</span>':'')+'</span>'
        + '<span class="t2">'+esc(v.title)+'</span></a></li>';
    });
    h += '</ol></div>';
  });
  // plan status, export/import and restore sit after the day list; notices (planBanner) stay on top
  h += '<div class="pbar"><span>'+(planEdited() ? (shared() ? '有你们自己的选择（家里共用）。' : '有你自己的选择（只存在这台设备）。') : '现在是推荐方案。')+' <a class="ax" href="#plan">和家里人共用 · 导出／导入</a></span>'
    + (planEdited() && !readOnly() ? '<button type="button" class="btn sm" data-act="reset">恢复推荐方案</button>' : '')+'</div>';
  $('#v-trip').innerHTML = h;
  renderNext();
}

/* ----- day ----- */
function relCard(r){
  const [b,c] = r.split(':');
  if (b === 'base'){
    const s = D.base.find(x => x.code === c);
    return '<a class="c-'+s.city+'" href="#base-'+s.code+'"><span class="bk" lang="ja">宿</span><span class="tx"><b lang="ja">宿 · '+esc(s.sign)+'</b><span>酒店步行圈里的吃买玩</span></span><span class="n">'+s.entries.length+' 处 →</span></a>';
  }
  const s = D.books[b].sections.find(x => x.code === c);
  if (!s) return '';
  return '<a class="c-'+s.city+'" href="#'+b+'-'+s.code+'"><span class="bk" lang="ja">'+BOOK[b][1]+'</span><span class="tx"><b'+langAttr(s.area)+'>'+BOOK[b][0]+' · '+esc(s.area)+'</b><span>'+esc(s.head)+'</span></span><span class="n">'+entCount(s)+' →</span></a>';
}
// a step that only shows with an add-on branch: it can be dropped. Steps of a pick-one group
// (e.g. 3/16's morning) always happen in one form, so they read as the main route.
const addOn = (c, x) => !!(c && x.opt && !(c.opts.find(o => o.id === x.opt) || {}).group);
const tagFor = (x, c, mixed) => (x.fixed && (mixed || x.conditional) ? '<span class="fxt">'+(x.conditional ? '按约定' : '固定')+'</span>' : addOn(c, x) ? '<span class="fxt">支线</span>' : '') + (x.who ? '<span class="fxt who">'+WHO[x.who]+'</span>' : '');
// Route steps of card c (null on plain days). seg: a time-of-day heading wherever the part of the day
// changes (activity days and card pages; plain days have no `at`). An add-on step gets a hollow circle.
// A step may run to several lines: the first is what to do, the rest (fallbacks, details) in small print.
const SEG = {early:'上午', am:'上午', noon:'中午', pm:'下午', eve:'晚上'};
function stepsHTML(a, c, tags, seg, nearby=()=> ''){
  let last = null;
  return '<ol class="steps">'+a.map(x => {
    const s = seg && x.at ? SEG[x.at] : null, head = s && s !== last ? '<li class="seg">'+s+'</li>' : '';
    if (s) last = s;
    const [p0, ...rest] = txt(x).split('\n');
    return head+'<li'+(addOn(c, x) ? ' class="op"' : '')+'>'+fmt(p0)+tags(x, c)+(x.place ? ' '+placeLink(x.place) : '')+rest.map(p => '<p class="sub">'+fmt(p)+'</p>').join('')+nearby(x)+'</li>';
  }).join('')+'</ol>';
}
// links from a day's eat/shop/see rows straight to the stations it passes (the same refs as 这一带还能)
function trioGo(rel, f){
  const go = rel.map(r => {
    const [b, c] = r.split(':');
    if (b === 'base'){ if (f !== 'eat') return '';
      const s = D.base.find(x => x.code === c); return s ? '<a href="#base-'+s.code+'~eat"><span lang="ja">宿 · '+esc(s.sign)+'</span> 吃 →</a>' : ''; }
    if (b !== f) return '';
    const s = D.books[b].sections.find(x => x.code === c);
    return s ? '<a href="#'+b+'-'+s.code+'">'+BOOK[b][0]+' · <span'+langAttr(s.area)+'>'+esc(s.area)+'</span> →</a>' : '';
  }).join('');
  return go ? '<div class="go">'+go+'</div>' : '';
}
// the night's hotel, for a 回酒店 route in Google Maps (not on the last day: no hotel that night)
function placeLink(p){
  return '<a class="point" href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.q)+'" target="_blank" rel="noopener" aria-label="地图打开'+esc(p.label)+'">'+esc(p.label)+' '+outward+'</a>';
}
const firstLeg=(d,v)=>d.quick || v.plan.find(x=>x.quick)?.quick || v.card?.quick;
function quickStart(d, v){
  const branch = v.plan.find(x => x.quick)?.quick;
  const card = v.card?.quick;
  const first = firstLeg(d,v);
  if (!first) return '';
  const maps = branch && !d.quick && card ? branch.maps.concat(card.maps) : first.maps;
  const reminder = v.plan.find(x => x.conditional && x.at === 'early');
  return '<section class="quick" aria-label="出发提示"><div><b>出发</b>'+esc(first.line)+'</div>'
    + (v.ctx ? '<small>'+fmt(v.ctx)+'</small>' : '')
    + (reminder ? '<small>'+esc(reminder.conditional)+'</small>' : '')
    + '<div class="lk">'+maps.map(placeLink).join('')+(d.n === 1 ? '<a href="#info-ord-eve">前夜接驳 →</a>' : '')+homeLink(d,true)+'</div></section>';
}
function homeLink(d, inline=false){
  return d.n < D.days.length ? hotelDirections(d.city,inline) : '';
}
function hotelDirections(city,inline){
  const ht = D.hotels.find(x => x.city === city);
  if (!ht) return '';
  const link = '<a class="map" href="https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(ht.q)+'&travelmode=transit" target="_blank" rel="noopener">回酒店 <span class="ar">'+outward+'</span></a>';
  return inline ? link : '<div class="lk">'+link+'</div>';
}
function cardMeta(c){
  return '<span>'+SIZE[c.size]+'</span><span>'+LOAD[c.load]+'</span>'+(/须|网购|网票/.test(c.booking) ? '<span>要订票</span>' : '')+(c.closed ? '<span>'+esc(c.closed.text)+'</span>' : '');
}
function pickItem(c, d){
  const r = check(c, d, {vacate: c.multi ? [] : placedOn(c.id).map(x => x.id)}), at = placedOn(c.id).filter(x => x.id !== d.id);
  return '<li class="pick c-'+c.city+'"><div class="ph"><a href="#card-'+c.id+'"'+langAttr(c.name)+'>'+esc(c.name)+'</a><span class="meta">'+cardMeta(c)+'</span></div>'
    + '<p>'+esc(c.summary)+'</p>'
    + (at.length && !c.multi ? '<p class="small">现在安排在 '+at.map(x => x.date).join('、')+'</p>' : '')
    + checkLine(r)
    + '<div class="pa"><button type="button" class="btn" data-act="pick" data-card="'+c.id+'" data-day="'+d.id+'"'+(r.block?' disabled':'')+'>换成这个</button></div></li>';
}
function swapPanel(d, open){
  const cur = cardOf(d), city = D.cards.cards.filter(c => c.city === d.city && c.id !== cur.id);
  const rec = d.slot.suggest.map(id => CARDS[id]).filter(c => c && c.id !== cur.id);
  const more = city.filter(c => !rec.includes(c));
  return '<div class="swap" id="swap"'+(open?'':' hidden')+'><div class="lbl">换活动 <span class="en">SWAP</span></div>'
    + '<div class="current-card"><h3>当前 · '+esc(cur.title).replace('｜','<br>')+'</h3><p>'+fmt(cur.summary)+'</p></div>'
    + '<p class="small">只改 '+d.date+' 这一天；日期固定的事不动。先看推荐，再看更多。</p>'
    + (bookedDay(cur) === d.id ? '<p class="ck w-verify"><b>票</b>「'+esc(cur.name)+'」登记的票就是这天；换成别的会先确认，实际票务要本人处理。</p>' : '')
    + '<ul class="picks">'+rec.map(c => pickItem(c, d)).join('')+'</ul>'
    + (more.length ? '<details class="more"><summary>更多活动（'+more.length+'）</summary><ul class="picks">'+more.map(c => pickItem(c, d)).join('')+'</ul></details>' : '')
    + '</div>';
}
function ticketPanel(c, d){
  if (!c.ticket) return '';
  const bd = bookedDay(c), what = c.lottery ? '已中签' : '已订好';
  let h = '<div class="blk"><div class="lbl">票 <span class="en">TICKET</span></div><div class="tk">';
  if (bd === d.id) h += '<p><b>已登记：票面 '+d.date+'</b>（'+keptAt()+'；换卡、恢复推荐都不会删掉它）。</p><div class="pa"><button type="button" class="btn sm ghost" data-act="booked-clear" data-card="'+c.id+'">取消登记</button></div>';
  else if (bd) h += '<p>登记的票面是 <b>'+dayById(bd).date+'</b>，不是这天。</p><div class="pa"><button type="button" class="btn sm" data-act="book" data-card="'+c.id+'" data-day="'+d.id+'">票已改到 '+d.date+'，更新登记</button></div>';
  else h += '<p>'+(c.lottery ? '中签' : '订好票')+'后在这里登记票面日期；之后换卡、恢复推荐或导入方案，都会先提醒实际票务。</p><div class="pa"><button type="button" class="btn sm" data-act="book" data-card="'+c.id+'" data-day="'+d.id+'">'+what+' '+d.date+' 的票</button></div>';
  return h+'</div></div>';
}
function optsPanel(c, d, sel){
  if (!c.opts.length) return '';
  const groups = {};
  c.opts.forEach(o => { (groups[o.group || ''] ||= []).push(o); });
  const picked = c.opts.filter(o => sel.includes(o.id)).map(o => o.label), free = c.opts.filter(o => !optClosed(o, d)).length;
  let h = '<details class="blk optsum"'+(optsOpen ? ' open' : '')+'><summary class="lbl"><span>支线 · '
    + (picked.length ? '已选：'+esc(picked.join('、')) : '都没选（'+free+' 项可加）')+'</span></summary><div class="opts">';
  Object.entries(groups).forEach(([g, os]) => {
    os.forEach(o => {
      const closed = optClosed(o, d), on = sel.includes(o.id);
      h += '<label class="opt'+(closed?' off':'')+'"><input type="'+(g?'radio':'checkbox')+'"'+(g?' name="g-'+c.id+'-'+g+'"':'')+' data-act="opt" data-card="'+c.id+'" data-opt="'+o.id+'"'+(on?' checked':'')+(closed?' disabled':'')+'>'
        + '<span>'+esc(o.label)+(o.who ? ' <span class="fxt who">'+WHO[o.who]+'</span>' : '')+(closed ? '<small>'+DOW[dowOf(d)]+'不可行：'+esc(o.closed.text)+'</small>' : '')+'</span></label>';
    });
    if (g) h += '<p class="small">上面几项互相替换，一次只选一个。</p>';
  });
  h += '</div>';
  const vis = c.opts.filter(o => sel.includes(o.id)).flatMap(o => o.covers || []).filter(t => TAGS[t].visit);
  vis.forEach(t => {
    const mine = plan.visited[t] === d.id;
    h += '<label class="opt visit"><input type="checkbox" data-act="visit" data-tag="'+t+'" data-day="'+d.id+'"'+(mine?' checked':'')+(plan.visited[t] && !mine?' disabled':'')+'><span>已逛过：'+esc(TAGS[t].label)+'<small>'+(plan.visited[t] && !mine ? '已在 '+((dayById(plan.visited[t]) || {}).date || '别的日子')+' 标记' : '只是记录，不影响预约和待办')+'</small></span></label>';
  });
  return h+'</details>';
}
// the day page's 支线 summary: folded whenever a day page is entered, kept open across re-renders of
// that same page (ticking a branch re-renders it)
let optsOpen = false;
function renderDay(n, opts){
  const d = D.days[n-1], prev = D.days[n-2], next = D.days[n], v = view(d), pv = prev && view(prev), nv = next && view(next);
  const mixed=v.plan.some(x=>!x.fixed);
  const li = a => {
    const distinguish=a.some(x=>!x.fixed);
    return a.map(x=>'<li>'+fmt(txt(x))+tagFor(x,null,distinguish)+'</li>').join('');
  };
  let h = '<div class="c-'+d.city+'"><a class="back" href="#trip">← 全部行程</a>'
    + '<div class="sign"><div class="top"><div class="big" lang="ja">'+esc(v.ja)+'</div><div class="rom">'+esc(v.ro)+'</div></div>'
    + '<div class="band">'
    + (prev ? '<a href="#d'+prev.n+'" aria-label="前一天"><small>'+previous+' '+pad(prev.n)+'</small><b lang="ja">'+esc(pv.ja)+'</b></a>' : '<span class="nil"></span>')
    + '<span class="mid">DAY '+pad(d.n)+(d.n === todayN ? ' <span class="tag-today">TODAY</span>' : '')+'</span>'
    + (next ? '<a href="#d'+next.n+'" aria-label="后一天"><b lang="ja">'+esc(nv.ja)+'</b><small>'+pad(next.n)+' '+following+'</small></a>' : '<span class="nil"></span>')
    + '</div><div class="under"><span>2027 · '+d.date+' <span class="zh">'+esc(d.dow)+'</span></span><span class="zh"'+langAttr(v.area)+'>'+esc(v.area)+'</span></div></div>'
    + quickStart(d, v)
    + '<h2 class="day-heading">'+esc(v.title)+'</h2>';
  let planning='';
  if (d.slot){
    const c = v.card;
    h += warnHTML(dayWarnings(d),d);
    if (c.ticket && bookedDay(c)) h+=ticketPanel(c,d);
    planning += '<div class="sx day-actions"><span class="bdg'+(isMine(d)?' mine':'')+'">'+(isMine(d)?'我的选择':'推荐方案')+'</span>'
      + (!isMine(d) && d.slot.pending ? '<span class="bdg pend">'+esc(d.slot.pending)+'</span>' : '')
      + '<a class="btn sm ghost" href="#card-'+c.id+'">卡片详情</a>'
      + (presetOf(d) ? '<a class="btn sm ghost" href="#museum">Museum 换日</a>' : '')
      + '<button type="button" class="btn sm" data-act="toggle-swap" aria-expanded="'+(opts && opts.swap ? 'true' : 'false')+'" aria-controls="swap">'+(opts && opts.swap ? '收起' : '换活动')+'</button></div>'
      + swapPanel(d, opts && opts.swap) + optsPanel(c, d, v.sel)+(c.ticket && !bookedDay(c)?ticketPanel(c,d):'');
  }
  // the field order: route first, then where to eat, then the way home; planning bits below
  const zones=[...new Set([...(d.zones||[]),...(v.card?.zones||[]).map(r=>refOn(r,v.sel))].filter(zoneCity))];
  const linked=new Set();
  const nearby=x=>{
    const ids=(x.nearby||[]).filter(id=>zones.includes(id));
    ids.forEach(id=>linked.add(id));
    return areaLinks(ids);
  };
  const trio = [['食','eat'],['买','shop'],['观','see']].map(([k,f]) => [k, f, trioGo(v.rel, f)]).filter(([,f,go]) => v[f].length || go);
  h += '<div class="blk"><div class="lbl">今日路线 <span class="en">ROUTE</span>'+dayMap(d)+'</div>'+stepsHTML(v.plan, v.card, (x,c)=>tagFor(x,c,mixed), !!d.slot,nearby)
    +areaLinks(zones.filter(id=>!linked.has(id)))+'</div>'
    + (trio.length ? '<div class="blk"><div class="lbl">吃 · 买 · 看 <span class="en">EAT · SHOP · SEE</span></div><div class="trio">'
      + trio.map(([k,f,go]) => '<section><span class="mk" lang="ja">'+k+'</span><div>'+(v[f].length ? '<ul>'+li(v[f])+'</ul>' : '')+go+'</div></section>').join('')
      + '</div></div>' : '')
    + '<div class="blk"><div class="lbl">住 · 今晚落点 <span class="en">STAY</span></div><div class="stay">'+v.stay.map((x,i)=>'<p class="'+(i===0?'l0':'')+'">'+fmt(x)+'</p>').join('')+homeLink(d)+'</div></div>';
  const tomorrow=next && view(next);
  const first=next && firstLeg(next,tomorrow);
  if (first) h+='<div class="blk"><div class="lbl">明早出发</div><a class="ax" href="#d'+next.n+'">'+esc(first.line)+' →</a></div>';
  h+=planning;
  // date-owned to-dos (bookings for fixed dinners, travel tickets, shipping…) plus the current card's
  const prep = prepList(d.slot ? v.card : null, d.slot ? v.sel : null, d.todos, true);
  if (prep) h += '<div class="blk"><div class="lbl">这一天的准备 <span class="en">PREP</span></div>'+prep+'<p class="small">和「附录 · 尚待确认」是同一份勾选。</p></div>';
  const notes = [v.note, v.cnote].filter(Boolean);
  if (notes.length) h += '<div class="note"><span class="stamp">待确认</span><p>'+notes.map(t => fmt(t)).join(' ')+'</p></div>';
  if (v.rel.length){
    h += '<div class="blk"><div class="lbl">这一带还能… <span class="en">NEARBY</span></div><div class="rel">' + v.rel.map(relCard).join('') + '</div></div>';
  }
  h += '<div class="pager">'
    + (prev ? '<a href="#d'+prev.n+'">← DAY '+pad(prev.n)+'<b>'+esc(pv.title.split('｜')[0])+'</b></a>' : '<span></span>')
    + (next ? '<a class="nx" href="#d'+next.n+'">DAY '+pad(next.n)+' →<b>'+esc(nv.title.split('｜')[0])+'</b></a>' : '<span></span>')
    + '</div></div>';
  $('#v-day').innerHTML = h;
  const os = $('#v-day .optsum'); if (os) os.addEventListener('toggle', () => { optsOpen = os.open; });
}

/* ----- activity cards: library + one page per card ----- */
const cfilter = {q:'', st:'all', k:'all', city:'all'};
function cardText(c){ return [c.id, c.name, c.ja, c.ro, c.area, c.title, c.summary, c.family, c.booking, ...c.route.map(x => x.text), ...c.opts.map(o => o.label),
  ...['eat','shop','see'].flatMap(k => c[k].map(x => x.text))].join(' ').toLowerCase(); }
function cardItem(c){
  const at = placedOn(c.id);
  return '<li class="ci c-'+c.city+'"><a class="ch" href="#card-'+c.id+'"><span class="msign"><b lang="ja">'+esc(c.ja)+'</b><span>'+esc(c.ro)+'</span></span>'
    + '<span class="tx"><b'+langAttr(c.name)+'>'+esc(c.name)+'</b><span>'+esc(c.summary)+'</span></span></a>'
    + '<div class="meta">'+cardMeta(c)+'<span class="st'+(at.length?' on':'')+'">'+(at.length ? '已安排 · '+at.map(x => x.date).join('、') : '未安排')+'</span></div></li>';
}
function renderCards(){
  const v = $('#v-cards');
  let h = vhead('活动卡片', '<a class="btn sm ghost" href="#trip">← 行程</a>') + planBanner()
    + '<div class="tools"><div class="search"><input id="q-cards" type="search" placeholder="搜活动：中文、日文、内容…" aria-label="搜索活动卡片" autocomplete="off" value="'+esc(cfilter.q)+'"><button type="button"'+(cfilter.q?'':' hidden')+'>清除</button></div>'
    + '<div class="bchips" role="group" aria-label="筛选">'
    + [['st','all','全部'],['st','on','已安排'],['st','off','未安排']].concat(['tokyo','mishima','osaka','hakone'].map(c => ['city',c,CITY[c][0]]), Object.entries(CKIND).map(([k,l]) => ['k',k,l]))
        .map(([f,val,l]) => '<button type="button" class="chip'+(cfilter[f]===val?' on':'')+'" data-f="'+f+'" data-v="'+val+'" aria-pressed="'+(cfilter[f]===val)+'">'+l+'</button>').join('')
    + '</div></div><div class="cres"></div>'
    + '<p class="small">移动日（3/13–14、3/21、3/26–27）是固定行程，不放卡片；3/19 上午从东京过来，只放半天的卡。</p>';
  v.innerHTML = h;
  const inp = v.querySelector('input'), clr = v.querySelector('.search button');
  inp.addEventListener('input', () => { cfilter.q = inp.value.trim(); clr.hidden = !cfilter.q; cardResults(); });
  clr.addEventListener('click', () => { inp.value = ''; cfilter.q = ''; clr.hidden = true; cardResults(); inp.focus(); });
  v.querySelector('.bchips').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    cfilter[b.dataset.f] = cfilter[b.dataset.f] === b.dataset.v && b.dataset.f !== 'st' ? 'all' : b.dataset.v;
    v.querySelectorAll('.bchips .chip').forEach(x => { const on = cfilter[x.dataset.f] === x.dataset.v; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    cardResults();
  });
  cardResults();
}
function cardResults(){
  const q = cfilter.q.toLowerCase();
  const cs = D.cards.cards.filter(c => (!q || cardText(c).includes(q))
    && (cfilter.st === 'all' || (cfilter.st === 'on') === !!placedOn(c.id).length)
    && (cfilter.k === 'all' || c.kinds.includes(cfilter.k))
    && (cfilter.city === 'all' || c.city === cfilter.city));
  const out = $('#v-cards .cres');
  if (!cs.length){ out.innerHTML = '<p class="empty">没有符合的活动。'+(q ? '换个词，或者清除筛选。' : '')+'</p>'; return; }
  let h = '';
  ['tokyo','mishima','osaka','hakone'].forEach(city => {
    const g = cs.filter(c => c.city === city); if (!g.length) return;
    // a city with no nights folds away unless it was asked for (its city filter, or a search)
    if (idle(city) && !q && cfilter.city !== city)
      h += '<details class="spare c-'+city+'"'+(spareOpen.cards ? ' open' : '')+'><summary><span lang="ja">'+CITY[city][0]+'</span> '+g.length+' 张 · 现在没有住'+CITY[city][0]+'的日子</summary><ul class="cards">'+g.map(cardItem).join('')+'</ul></details>';
    else h += '<div class="c-'+city+'"><div class="city-h"><span class="nm" lang="ja">'+CITY[city][0]+'</span><span class="ro">'+CITY[city][1]+'</span><span class="cstay">'+g.length+' 张</span></div><ul class="cards">'+g.map(cardItem).join('')+'</ul></div>';
  });
  out.innerHTML = h;
  const sp = out.querySelector('.spare'); if (sp) sp.addEventListener('toggle', () => { spareOpen.cards = sp.open; });
}
function renderCard(id){
  const c = CARDS[id]; if (!c) return false;
  const at = placedOn(c.id), days = slotDays().filter(d => d.city === c.city);
  const all = c.opts.map(o => o.id);
  const optName = x => x.opt ? c.opts.find(o => o.id === x.opt).label : x.unless ? '不选「'+c.opts.find(o => o.id === x.unless).label+'」时' : '';
  const cond = x => [optName(x) && '支线 · '+optName(x), x.dinner && '当天有固定晚饭时不显示', x.withFixedDinner && '只在当天有固定晚饭时', x.closed && x.closed.text+'时改走：'+(x.alt || '跳过')].filter(Boolean);
  const tags = x => cond(x).map(t => '<span class="fxt">'+esc(t)+'</span>').join('')+(x.who ? '<span class="fxt who">'+WHO[x.who]+'</span>' : '');
  const li = a => a.map(x => '<li>'+fmt(x.text)+tags(x)+'</li>').join('');
  const fact = (k, val) => val ? '<div><dt>'+k+'</dt><dd>'+fmt(val)+'</dd></div>' : '';
  let h = '<div class="c-'+c.city+'"><a class="back" href="#cards">← 全部活动卡片</a>'
    + '<div class="sign"><div class="top"><div class="big" lang="ja">'+esc(c.ja)+'</div><div class="rom">'+esc(c.ro)+'</div></div>'
    + '<div class="band"><span class="nil"></span><span class="mid">'+SIZE[c.size]+' · 活动卡片</span><span class="nil"></span></div>'
    + '<div class="under"><span class="zh"'+langAttr(c.area)+'>'+esc(c.area)+'</span><span class="zh">'+(at.length ? '已安排 '+at.map(x => x.date).join('、') : '未安排')+'</span></div></div>'
    + '<div class="dtitle"><h2>'+esc(c.title)+'</h2><p>'+fmt(c.summary)+'</p></div>'
    + '<dl class="facts">'+fact('时间', c.time)+fact('交通', c.transit+'（'+LOAD[c.load]+'）')+fact('家庭', c.family)+fact('预约', c.booking)+fact('雨天', c.rain)
      + fact('营业', c.hours)+fact('休馆', c.closed && c.closed.text)+fact('待核对', c.calendar)
      + (c.ticket ? fact('票', bookedDay(c) ? '已登记票面 '+dayById(bookedDay(c)).date+'（'+keptAt()+'）' : '还没登记；订好后在安排到的那一天页面上登记') : '')+'</dl>'
    + '<div class="blk"><div class="lbl">安排到哪天 <span class="en">PLACE</span></div>'
    + (days.length ? '' : '<p class="small">这次行程没有住'+esc(CITY[c.city][0])+'的日子，这张卡只作资料保留。</p>')
    + '<ul class="places">'
    + days.map(d => { const cur = cardOf(d), here = cur.id === c.id, r = check(c, d, {vacate: c.multi ? [] : at.map(x => x.id)});
        return '<li class="place"><div class="pl"><a href="#d'+d.n+'"><b>'+d.date+' '+esc(d.dow)+'</b></a><span>现在：'+esc(cur.name)+((d.fixed.short||[]).length ? ' · 固定：'+esc(d.fixed.short.join('、')) : '')+'</span></div>'
          + (here ? '<p class="small"><b>已安排在这天</b></p>'+(c.multi ? '' : '<div class="pa"><button type="button" class="btn ghost" data-act="place" data-card="'+restCard(c.city).id+'" data-day="'+d.id+'">从这天移除（改成留白）</button></div>')
            : checkLine(r)+'<div class="pa"><button type="button" class="btn" data-act="place" data-card="'+c.id+'" data-day="'+d.id+'"'+(r.block?' disabled':'')+'>安排到 '+d.date+'</button></div>')
          + '</li>'; }).join('')
    + '</ul></div>'
    + (c.opts.length ? '<div class="blk"><div class="lbl">支线 <span class="en">OPTIONS</span></div><ul class="olist">'+c.opts.map(o => '<li><b>'+esc(o.label)+'</b>'+(o.group ? '<span class="fxt">'+c.opts.filter(x => x.group === o.group).length+' 选 1'+(o.on?' · 默认':'')+'</span>' : o.on ? '<span class="fxt">默认选上</span>' : '')+(o.who ? '<span class="fxt who">'+WHO[o.who]+'</span>' : '')+(o.closed ? '<small>'+esc(o.closed.text)+'</small>' : '')+'</li>').join('')+'</ul><p class="small">支线在安排到的那一天页面上勾选。</p></div>' : '')
    + '<div class="blk"><div class="lbl">推荐顺序 <span class="en">ROUTE</span>'+(c.zones?mapLink(mapHref(c.city,'','plan','','card-'+c.id),'地图预览'):'')+'</div>'+stepsHTML(c.route, c, tags, true)+'</div>'
    + '<div class="blk"><div class="lbl">吃 · 买 · 看 <span class="en">EAT · SHOP · SEE</span></div><div class="trio">'
    + [['食','eat'],['买','shop'],['观','see']].filter(([,f]) => c[f].length).map(([k,f]) => '<section><span class="mk" lang="ja">'+k+'</span><ul>'+li(c[f])+'</ul></section>').join('')+'</div></div>'
    + (c.note ? '<div class="note"><span class="stamp">待确认</span><p>'+fmt(c.note)+'</p></div>' : '');
  const prep = prepList(c, null);
  if (prep) h += '<div class="blk"><div class="lbl">准备 <span class="en">PREP</span></div>'+prep+'<p class="small">只有这张卡排进行程时，这些才出现在「附录 · 尚待确认」里；勾选一直保留。</p></div>';
  const rel = [...new Set(c.rel.map(r => refOn(r, all)).filter(Boolean))];
  if (rel.length) h += '<div class="blk"><div class="lbl">资料 <span class="en">REFERENCE</span></div><div class="rel">'+rel.map(relCard).join('')+'</div></div>';
  if (c.links.length) h += '<div class="lk">'+extLinks(c.links)+'</div>';
  h += (c.checked ? '<p class="small">信息核对：'+esc(c.checked)+'</p>' : '') + '</div>';
  $('#v-card').innerHTML = h;
  return true;
}

/* ----- presets: several days re-planned together, previewed first (Museum lottery) ----- */
// cards.json presets[].options[].days maps day ids to cards. Applying one is a single commit with
// undo. "museum" names the lottery day; a won ticket is registered in plan.booked only when the
// user ticks it, so a layout alone is always labelled as a simulation.
const presetUI = {};
const presetSt = id => presetUI[id] ||= {id:null, won:false};
const presetOf = d => (D.cards.presets || []).find(ps => d.id in ps.options[0].days);
const presetMatch = ps => ps.options.find(o => Object.entries(o.days).every(([id, cid]) => cardOf(dayById(id)).id === cid)) || null;
function presetRow(ps){
  const m = presetMatch(ps), c = CARDS[ps.card], bd = bookedDay(c), placed = placedOn(c.id);
  const st = bd ? '已登记中签 '+dayById(bd).date+(placed.some(d => d.id === bd) ? '' : '，但行程里那天没有安排') : placed.length ? '模拟安排，还没登记中签' : '尚未登记中签';
  return '<div class="sx preset"><span class="fx">'+esc(ps.title)+'：<b>'+(m ? esc(m.label) : '自定义')+'</b>'+(st ? ' · '+esc(st) : '')+'</span><a class="btn sm" href="#'+ps.id+'">预览换日</a></div>';
}
function presetRows(ps, o, won){
  const ids = Object.keys(o.days);
  return ids.map(id => {
    const d = dayById(id), cur = cardOf(d), nxt = CARDS[o.days[id]];
    const booked = nxt.id === ps.card && won ? id : undefined;
    const r = check(nxt, d, booked ? {vacate:ids, booked} : {vacate:ids});
    // hand-picked = set on this device by anything other than this layout page
    const custom = cur.id !== nxt.id && isMine(d) && plan.via[id] !== ps.id;
    const away = cur.id !== nxt.id && bookedDay(cur) === id
      ? '「'+cur.name+'」登记的票就是 '+d.date+'，换掉后那天不再是它；网页不会改票，实际票务要本人处理，登记会保留。' : null;
    return {d, cur, nxt, r, custom, away};
  });
}
function renderPreset(pid){
  const ps = D.cards.presets.find(x => x.id === pid), c = CARDS[ps.card];
  const m = presetMatch(ps), bd = bookedDay(c), ui = presetSt(pid);
  const o = ps.options.find(x => x.id === (ui.id || (m ? m.id : ps.options[0].id)));
  const won = !!(o.museum && ui.won);
  const rows = presetRows(ps, o, won), changes = rows.filter(r => r.cur.id !== r.nxt.id);
  const block = rows.find(r => r.r.block), custom = rows.filter(r => r.custom);
  let h = '<div class="c-osaka"><a class="back" href="#trip">← 全部行程</a>'
    + '<div class="vhead"><h2>Museum 换日</h2><p>'+fmt(ps.lead)+'</p></div>' + planBanner()
    + '<div class="pbar"><span>现在的大阪四天：<b>'+(m ? esc(m.label) : '自定义（和四种安排都不完全一样）')+'</b>。'
    + (bd ? '已登记中签：'+dayById(bd).date+'（'+keptAt()+'，不代表网页替你买了票）。' : '还没登记中签：行程里的 Museum 都是模拟安排。')+'</span>'
    + (bd ? '<button type="button" class="btn sm ghost" data-act="booked-clear" data-card="'+c.id+'">取消中签登记</button>' : '')+'</div>'
    + '<fieldset class="opts pset"><legend>选择要预览的方案</legend>'
    + ps.options.map(x => '<label class="opt"><input type="radio" name="ps-'+pid+'" data-act="preset-pick" data-preset="'+pid+'" data-opt="'+x.id+'"'+(x === o ? ' checked' : '')+'><span>'+esc(x.label)+(m === x ? '<small>当前就是这样排的</small>' : '')+'</span></label>').join('')
    + '</fieldset>'
    + '<div class="blk"><div class="lbl">预览 <span class="en">PREVIEW</span></div><ul class="places">'
    + rows.map(r => '<li class="place"><div class="pl"><a href="#d'+r.d.n+'"><b>'+r.d.date+' '+esc(r.d.dow)+'</b></a><span>'
        + (r.cur.id === r.nxt.id ? esc(r.nxt.name)+' · 不变' : esc(r.cur.name)+' → <b>'+esc(r.nxt.name)+'</b>')
        + ((r.d.fixed.short || []).length ? ' · 固定：'+esc(r.d.fixed.short.join('、')) : '')+'</span></div>'
        + (r.custom ? '<p class="ck w-pref"><b>提示</b>这天是你自己选的「'+esc(r.cur.name)+'」，应用后会换掉（可以撤销）。</p>' : '')
        + (r.away ? '<p class="ck w-verify"><b>票</b>'+esc(r.away)+'</p>' : '')
        + checkLine(r.r)+'</li>').join('')
    + '</ul></div>';
  if (o.museum) h += '<label class="opt won"><input type="checkbox" data-act="preset-won" data-preset="'+pid+'"'+(ui.won ? ' checked' : '')+'><span>我已经中签，票面就是 '+dayById(o.museum).date
    + '<small>'+(shared() ? '登记在家里共用的方案里' : '只是在这台设备上登记')+'；不勾就按模拟安排显示。网页不会替你买票或改票。'+(bd && bd !== o.museum ? '勾了会把登记从 '+dayById(bd).date+' 改成 '+dayById(o.museum).date+'。' : '')+'</small></span></label>';
  if (bd && o.museum !== bd) h += '<ul class="warns"><li class="w-verify"><b>待核对</b><span>你登记过 '+dayById(bd).date+' 的票。按这个安排，那天不去 Museum：登记不会被删，实际的票要本人处理。</span></li></ul>';
  h += '<div class="pa">'+(changes.length || (won && bd !== o.museum)
      ? '<button type="button" class="btn" data-act="preset-apply" data-preset="'+pid+'" data-opt="'+o.id+'"'+(block ? ' disabled' : '')+'>'
        + (changes.length ? '应用：改 '+changes.length+' 天'+(custom.length ? '（含你自选的 '+custom.length+' 天）' : '') : '登记中签')+'</button>'
      : '<p class="small">当前已经是这个安排。</p>')
    + '</div>' + (block ? '<p class="small">'+esc(block.r.block)+'</p>' : '')
    + '<p class="small">只调整这四天的活动，寄箱提醒、酒店和其他固定事项不动。应用后可以撤销。</p></div>';
  $('#v-museum').innerHTML = h;
}
function applyPreset(pid, oid){
  const ps = D.cards.presets.find(x => x.id === pid), o = ps.options.find(x => x.id === oid), ui = presetSt(pid);
  const won = !!(o.museum && ui.won);
  presetUI[pid] = {id:null, won:false};   // after applying, the page shows the (new) current layout
  commit(() => {
    Object.entries(o.days).forEach(([id, cid]) => { if (dayById(id).slot.card === cid) delete plan.days[id]; else plan.days[id] = cid; plan.via[id] = pid; });
    if (won) plan.booked[ps.card] = o.museum;
  }, '大阪四天已按「'+o.label+'」安排'+(o.museum ? (won ? '，已登记中签' : '（模拟）') : ''), {kind:'online', cover:{days:Object.keys(o.days), booked:[ps.card]}});
}

/* ----- export / import: a portable copy of this device's plan ----- */
// Export carries activity choices only: every activity day's card, branch choices, registered
// tickets, and (optionally) "已逛过". No to-do ticks, documents or order numbers. Import validates
// everything first, previews the difference, and applies in one commit (undo), never partially.
const IO_FORMAT = 'jp27-plan';
const io = {visited:false, text:'', checked:null, res:null, inVisited:false, inBooked:false};
const today = () => { const t = new Date(); return t.getFullYear()+'-'+pad(t.getMonth()+1)+'-'+pad(t.getDate()); };
function exportObj(withVisited){
  const o = {format:IO_FORMAT, v:PLAN_V, exported:today(), note:'Japan 2027 行程：活动选择（不含勾选与私人资料）',
    days:Object.fromEntries(slotDays().map(d => [d.id, cardOf(d).id])),
    opts:Object.fromEntries(D.cards.cards.filter(c => c.opts.length).map(c => [c.id, Object.fromEntries(c.opts.map(x => [x.id, optOn(c, x)]))])),
    booked:{...plan.booked}};
  if (withVisited) o.visited = {...plan.visited};
  return o;
}
// Validation runs on the complete result the import would produce: every activity day (missing ones
// filled with the recommended card) and every card's branch state (missing ones = card defaults),
// so preview, checks and apply all see exactly the same plan.
function parseImport(text){
  const r = {errors:[], warns:[], final:{}, optsFinal:{}, visited:null, booked:null};
  let p;
  try { p = JSON.parse(text); } catch(e){ r.errors.push('不是有效的 JSON（'+e.message+'）。把导出的整段文字原样贴进来。'); return r; }
  if (!p || typeof p !== 'object' || p.format !== IO_FORMAT){ r.errors.push('这不是本网站导出的方案（缺少 format: "'+IO_FORMAT+'"）。'); return r; }
  if (p.v !== PLAN_V){ r.errors.push('方案格式版本是 '+String(p.v)+'，这个网页只认 '+PLAN_V+'。'); return r; }
  const alias = id => CARDS[id] ? id : (D.cards.aliases[id] && CARDS[D.cards.aliases[id]] ? D.cards.aliases[id] : null);
  const given = {};
  Object.entries(p.days || {}).forEach(([dayId, cid]) => {
    const d = dayById(dayId), id = alias(cid);
    if (!d) return r.errors.push('没有 '+dayId+' 这一天。');
    if (!d.slot) return r.errors.push(d.date+' 是移动或固定行程日，不放活动卡。');
    if (!id) return r.errors.push(d.date+'：找不到活动「'+cid+'」，可能已删除或改名。');
    if (id !== cid) r.warns.push(d.date+'：活动「'+cid+'」已改名为「'+CARDS[id].name+'」，按新名字导入。');
    given[dayId] = id;
  });
  const missing = slotDays().filter(d => !(d.id in given));
  missing.forEach(d => r.warns.push('文件里没有 '+d.date+'，导入后这天按推荐方案（'+CARDS[d.slot.card].name+'）。'));
  slotDays().forEach(d => { r.final[d.id] = given[d.id] || d.slot.card; });
  const seen = {}, how = d => d.date+(d.id in given ? '' : '（文件没写，按推荐）');
  slotDays().forEach(d => {
    const c = CARDS[r.final[d.id]], ck = check(c, d, {vacate:slotDays().map(x => x.id)});
    if (ck.block) r.errors.push(how(d)+'：'+ck.block+'。');
    if (!c.multi && seen[c.id]) r.errors.push('「'+c.name+'」同时出现在 '+how(seen[c.id])+' 和 '+how(d)+'。');
    seen[c.id] ||= d;
  });
  const po = p.opts && typeof p.opts === 'object' ? p.opts : {};
  const giv = {};
  Object.entries(po).forEach(([cid, o]) => {
    const id = alias(cid);
    if (!id || !o || typeof o !== 'object') return r.warns.push('支线：找不到活动「'+cid+'」，这部分会忽略。');
    giv[id] = {};
    Object.entries(o).forEach(([oid, v]) => { if (CARDS[id].opts.some(x => x.id === oid)) giv[id][oid] = !!v; else r.warns.push('支线：「'+CARDS[id].name+'」没有「'+oid+'」这一项，会忽略。'); });
  });
  D.cards.cards.filter(c => c.opts.length).forEach(c => {
    const g = giv[c.id] || {}, out = Object.fromEntries(c.opts.map(x => [x.id, x.id in g ? g[x.id] : !!x.on]));
    const omitted = c.opts.filter(x => !(x.id in g) && optOn(c, x) !== !!x.on);
    if (omitted.length) r.warns.push('支线：文件没写「'+c.name+'」的'+omitted.map(x => '「'+x.label+'」').join('')+'，导入后回到默认。');
    [...new Set(c.opts.filter(x => x.group).map(x => x.group))].forEach(grp => {
      const os = c.opts.filter(x => x.group === grp), on = os.filter(x => out[x.id]);
      if (on.length === 1) return;
      // keep the one the file explicitly turned on; otherwise the card's default
      const keep = os.find(x => g[x.id] === true) || os.find(x => x.on) || os[0];
      if (on.length > 1 && os.filter(x => g[x.id] === true).length > 1) r.warns.push('支线：「'+c.name+'」的互斥选项选了不止一个，只保留「'+keep.label+'」。');
      os.forEach(x => { out[x.id] = x === keep; });
    });
    r.optsFinal[c.id] = out;
  });
  const refs = (obj, what, ok) => { const out = {};
    Object.entries(obj || {}).forEach(([k, dayId]) => { const d = dayById(dayId), kk = what === '票' ? alias(k) : k;
      if (kk && ok(kk) && d && d.slot) out[kk] = dayId; else r.warns.push(what+'：「'+k+' → '+dayId+'」对不上现在的日期或活动，会忽略。'); });
    return out; };
  if (p.booked) r.booked = refs(p.booked, '票', k => !!CARDS[k]);
  if (p.visited) r.visited = refs(p.visited, '已逛过', k => !!TAGS[k]);
  return r;
}
const sameMap = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b || {}).sort());
// What applying r would change, given the current device state and the two "also import" ticks.
function importDiff(r, inBooked = io.inBooked, inVisited = io.inVisited){
  const days = slotDays().map(d => ({d, cur:cardOf(d), nxt:CARDS[r.final[d.id]]})).filter(x => x.cur.id !== x.nxt.id);
  const opts = D.cards.cards.filter(c => c.opts.length).flatMap(c => c.opts.filter(x => optOn(c, x) !== r.optsFinal[c.id][x.id])
    .map(x => ({c, x, on:r.optsFinal[c.id][x.id]})));
  const bookDiff = !!r.booked && !sameMap(r.booked, plan.booked), visDiff = !!r.visited && !sameMap(r.visited, plan.visited);
  const booked = inBooked && bookDiff ? r.booked : plan.booked;
  // every ticket that will be kept, checked against the final day map
  const notes = Object.entries(booked).filter(([cid, bd]) => r.final[bd] !== cid).map(([cid, bd]) => {
    const at = Object.keys(r.final).filter(id => r.final[id] === cid).map(id => dayById(id).date);
    return '「'+CARDS[cid].name+'」登记的票是 '+dayById(bd).date+'，导入后那天排的是「'+CARDS[r.final[bd]].name+'」'
      + (at.length ? '，它在 '+at.join('、') : '，它不在行程里')+'；网页不会改票，实际票务要本人处理，登记会保留。';
  });
  return {days, opts, bookDiff, visDiff, notes, any:days.length || opts.length || (bookDiff && inBooked) || (visDiff && inVisited)};
}
function ioResult(){
  const r = io.res;
  if (!r) return io.stale ? '<p class="ck w-verify"><b>共用</b>共用方案刚更新，预览作废了：请再“检查”一次。</p>' : '';
  if (r.errors.length) return '<ul class="warns">'+r.errors.map(t => '<li class="w-block"><b>不能导入</b><span>'+esc(t)+'</span></li>').join('')
    + r.warns.map(t => '<li class="w-pref"><b>提示</b><span>'+esc(t)+'</span></li>').join('')+'</ul><p class="small">文件有问题时整份都不导入，不会只导入一半。</p>';
  const x = importDiff(r);
  return '<div class="blk"><div class="lbl">预览 <span class="en">PREVIEW</span></div>'
    + (x.days.length ? '<ul class="places">'+x.days.map(y => '<li class="place"><div class="pl"><b>'+y.d.date+' '+esc(y.d.dow)+'</b><span>'+esc(y.cur.name)+' → <b>'+esc(y.nxt.name)+'</b></span></div></li>').join('')+'</ul>'
      : '<p class="small">活动安排和现在一样。</p>')
    + (x.opts.length ? '<p class="small">支线变化 '+x.opts.length+' 项：'+esc(x.opts.map(y => y.c.name+'「'+y.x.label+'」'+(y.on ? '选上' : '取消')).join('，'))+'。</p>' : '<p class="small">支线没有变化。</p>')
    + (r.warns.length ? '<ul class="warns">'+r.warns.map(t => '<li class="w-pref"><b>提示</b><span>'+esc(t)+'</span></li>').join('')+'</ul>' : '')
    + (x.notes.length ? '<ul class="warns">'+x.notes.map(t => '<li class="w-verify"><b>票</b><span>'+esc(t)+'</span></li>').join('')+'</ul>' : '')
    + (x.bookDiff ? '<label class="opt"><input type="checkbox" data-act="io-inbooked"'+(io.inBooked?' checked':'')+'><span>也导入登记的票<small>文件里：'+esc(Object.entries(r.booked).map(([k, v]) => CARDS[k].name+' '+dayById(v).date).join('、') || '无')
        + '；'+(shared() ? '共用方案' : '这台设备')+'现在：'+esc(Object.entries(plan.booked).map(([k, v]) => CARDS[k].name+' '+dayById(v).date).join('、') || '无')+'。不勾就保留现在的登记。</small></span></label>' : '')
    + (x.visDiff ? '<label class="opt"><input type="checkbox" data-act="io-invisited"'+(io.inVisited?' checked':'')+'><span>也导入“已逛过”<small>不勾就保留现在的记录。</small></span></label>' : '')
    + '<p class="small">清单勾选不在方案里，导入不会动它们。</p>'
    + (shared() && x.any ? '<p class="ck w-verify"><b>共用</b>导入会改两个人看到的行程。</p>' : '')
    + '<div class="pa">'+(!x.any ? '<p class="small">没有要改的。</p>' : readOnly() ? '<p class="small">共用方案现在只能看，暂时不能导入。</p>' : '<button type="button" class="btn" data-act="io-apply">导入这份方案</button>')+'</div></div>';
}
// Editing the text after "检查" voids the preview and the two ticks: only previewed text can be applied.
function ioInvalidate(){
  if (!io.res) return;
  io.res = null; io.checked = null; io.inBooked = io.inVisited = false;
  $('#io-res').innerHTML = '<p class="small">输入框的内容改过了，请重新“检查”后再导入。</p>';
}
function renderPlanIO(){
  const out = JSON.stringify(exportObj(io.visited), null, 1);
  const h = '<a class="back" href="#trip">← 全部行程</a>'
    + '<div class="vhead"><h2>和家里人共用 · 导出／导入</h2><p>登录后两个家长看到同一份方案和清单勾选。导出一段文字，可以在另一台设备导入，或者交给 Claude 写成网站的推荐方案；导出不包含清单勾选、证件、订单号。</p></div>' + planBanner() + shareBlock()
    + '<div class="blk"><div class="lbl">导出 <span class="en">EXPORT</span></div>'
    + '<label class="opt"><input type="checkbox" data-act="io-visited"'+(io.visited?' checked':'')+'><span>一起导出“已逛过”</span></label>'
    + '<textarea id="io-out" class="io" readonly rows="8" aria-label="导出的方案">'+esc(out)+'</textarea>'
    + '<div class="pa"><button type="button" class="btn" data-act="io-copy">复制</button><button type="button" class="btn ghost" data-act="io-download">下载 .json</button></div></div>'
    + '<div class="blk"><div class="lbl">导入 <span class="en">IMPORT</span></div>'
    + '<textarea id="io-in" class="io" rows="6" placeholder="把导出的文字贴在这里，或者选择文件" aria-label="要导入的方案">'+esc(io.text)+'</textarea>'
    + '<div class="pa"><label class="btn ghost">选择文件<input type="file" id="io-file" accept=".json,application/json" hidden></label><button type="button" class="btn" data-act="io-check">检查</button></div>'
    + '<div id="io-res">'+ioResult()+'</div></div>';
  $('#v-plan').innerHTML = h;
}
function ioAction(a, b){
  const inp = $('#io-in'); if (inp) io.text = inp.value;
  if (a === 'io-copy'){
    const t = $('#io-out').value;
    const fallback = () => { $('#io-out').select(); toast('已选中，请手动复制', false); };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => toast('已复制方案', false), fallback); else fallback();
    return;
  }
  if (a === 'io-download'){
    const url = URL.createObjectURL(new Blob([$('#io-out').value], {type:'application/json'}));
    const l = document.createElement('a'); l.href = url; l.download = 'jp27-plan-'+today()+'.json';
    document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  if (a === 'io-check'){ io.stale = false; io.res = parseImport(io.text); io.checked = io.text; io.inBooked = false; io.inVisited = false; renderPlanIO(); $('#io-res').scrollIntoView({block:'nearest'}); return; }
  if (a === 'io-apply'){
    const r = io.res;
    if (!r || r.errors.length || io.text !== io.checked){ ioInvalidate(); return; }
    const x = importDiff(r), bookIn = x.bookDiff && io.inBooked, visIn = x.visDiff && io.inVisited;
    io.text = ''; io.checked = null; io.res = null; io.inBooked = io.inVisited = false;
    return commit(() => {
      plan.days = {}; plan.via = {};
      slotDays().forEach(d => { if (r.final[d.id] !== d.slot.card) plan.days[d.id] = r.final[d.id]; });
      plan.opts = {};
      Object.entries(r.optsFinal).forEach(([cid, o]) => { const c = CARDS[cid];
        c.opts.forEach(x => { if (!!x.on !== o[x.id]) (plan.opts[cid] ||= {})[x.id] = o[x.id]; }); });
      if (bookIn) plan.booked = r.booked;
      if (visIn) plan.visited = r.visited;
    }, '已导入方案'+(bookIn ? '（含登记的票）' : '')+(visIn ? '（含已逛过）' : ''), {kind:'online', whole:['days','opts','groups','booked', ...(visIn ? ['visited'] : [])]});
  }
}

/* ----- home bases ----- */
const bfilter = {};
let bq = '';   // 宿 search, shared by the index (both hotels) and each hotel page
const baseText = e => [e.name, e.hours, e.body, e.note, e.walk, ...mealText(e), ...e.k.map(k => KIND[k][1]), ...e.links.map(l => l.label)].join(' ').toLowerCase();
// 宿 use filters: the KIND uses plus 嘗 right after 吃饭
const BF = ['eat','treat',...Object.keys(KIND).filter(k => k !== 'eat')];
const scenes={breakfast:'早餐',market:'超市',supply:'日用',rain:'雨天'};
const bfLabel = f => scenes[f] || (f === 'treat' ? TREAT[1] : KIND[f][1]);
const bfKd = f => scenes[f] ? '' : f === 'treat' ? treatKd : kd(f);
const bfHas = (e, f) => scenes[f] ? e.scenes?.includes(f) : f === 'all' || (f === 'treat' ? !!e.treat : e.k.includes(f));
// 宿 places also show up in 吃 / 买 / 玩 by use (night alone never counts); one record, shown in several books
const SCOPE = dict({eat:['eat','snack'], shop:['shop'], see:['see','kids']});
const inScope = (e, sc) => !sc || SCOPE[sc].some(k => e.k.includes(k));
const scopeLabel = sc => SCOPE[sc].map(k => KIND[k][1]).join('、');
const sfx = sc => sc ? '~'+sc : '';
function baseById(id){ for (const bs of D.base){ const e = bs.entries.find(x => x.id === id); if (e) return {bs, e}; } return null; }
// book entries that point at a 宿 record ({b, s, e} by base id), built on first use
let REFS = null;
function refsOf(id, sc){
  if (!REFS){ REFS = dict(); ['eat','shop','see'].forEach(b => D.books[b].sections.forEach(s => s.entries.forEach(e => { if (e.base) (REFS[e.base] ||= []).push({b, s, e}); }))); }
  return (REFS[id] || []).filter(r => !sc || r.b === sc);
}
const secText = s => (s.area+s.head+s.lead).toLowerCase();
// zh: the area as written in Chinese (心斋桥), so a search in either script finds the hotel
const hotelText = bs => [bs.sign, bs.zh, bs.kana, bs.ro, bs.stay].join(' ').toLowerCase();
// One rule for "does this 宿 record match the search", shared by the 宿 pages and the 吃买玩 search, so following a
// result into 宿 with the same words shows the same places: its own text, its hotel or neighbourhood (like a station
// name brings in the whole station), or a book entry pointing at it (that entry's tag or station). sc limits the refs to one book.
function baseMatch(e, q, sc){
  if (!q) return true;
  q = q.toLowerCase();
  const bs = D.base.find(x => x.entries.includes(e));
  return baseText(e).includes(q) || hotelText(bs).includes(q) || refsOf(e.id, sc).some(r => secText(r.s).includes(q) || (r.e.tag || '').toLowerCase().includes(q));
}
// a book shows its own uses plus any 宿 record it points at
const inBook = (e, sc) => inScope(e, sc) || (!!sc && refsOf(e.id, sc).length > 0);
function searchBox(id, ph, label, val){
  return '<div class="search"><input id="'+id+'" type="search" placeholder="'+ph+'" aria-label="'+label+'" autocomplete="off" value="'+esc(val)+'"><button type="button"'+(val?'':' hidden')+'>清除</button></div>';
}
function wireSearch(root, onChange){
  const inp = root.querySelector('.search input'), clr = root.querySelector('.search button');
  inp.addEventListener('input', () => { bq = inp.value.trim(); clr.hidden = !bq; onChange(); });
  clr.addEventListener('click', () => { inp.value = ''; bq = ''; clr.hidden = true; onChange(); inp.focus(); });
}
function renderBaseResults(){
  const v = $('#v-base'), q = bq;
  v.querySelector('.bases').hidden = v.querySelector('.legend').hidden = !!q;
  const out = v.querySelector('.bres');
  if (!q){ out.innerHTML = ''; return; }
  let h = '', total = 0;
  D.base.forEach(bs => {
    const es = bs.entries.filter(e => baseMatch(e, q)); if (!es.length) return;
    total += es.length;
    h += '<section class="sec c-'+bs.city+'"><a class="sec-h" href="#base-'+bs.code+'"><div class="msign"><b lang="ja">'+esc(bs.sign)+'</b><span>'+esc(bs.ro)+'</span></div>'
      + '<div class="ttl"><div class="ar" lang="ja">宿 · '+esc(bs.sign)+' →</div><h3>'+es.length+' 处</h3></div></a>'
      + '<ol class="bents">'+es.map(e => baseEnt(e, q, bs)).join('')+'</ol></section>';
  });
  if (!total) h = '<p class="empty">两家酒店周边都没有找到“'+esc(q)+'”。可到「街」搜索全部街区。</p>';
  out.innerHTML = h;
}
function renderBaseIndex(){
  let h = '<div class="vhead"><h2><span class="k" lang="ja">宿</span>酒店周边</h2></div>'
    + '<div class="tools">'+searchBox('q-base', '搜两家酒店周边：店名、用途、正文…', '搜索两家酒店周边', bq)+'</div><div class="bres"></div><div class="bases">';
  D.base.forEach(bs => {
    const here = todayN && bs.days.includes(todayN);
    h += '<a class="bcard c-'+bs.city+(here?' today':'')+'" href="#base-'+bs.code+'">'
      + '<div class="top"><div class="kana" lang="ja">'+esc(bs.kana)+'</div><div class="big" lang="ja">'+esc(bs.sign)+'</div><div class="rom">'+esc(bs.ro)+'</div></div>'
      + '<div class="band"><span lang="ja">'+CITY[bs.city][0]+'</span><span class="mid">'+bs.nights+' 泊</span><span>'+esc(bs.dates)+'</span></div>'
      + '<div class="under">'+Object.keys(KIND).map(k => '<span>'+kd(k)+bs.entries.filter(e => e.k.includes(k)).length+'</span>').join('')
      + (here ? '<span class="tag-today">TODAY</span>' : '<span class="go">'+bs.entries.length+' 处 →</span>')+'</div></a>';
  });
  h += '</div><p class="small legend">图例　'+BF.map(k => '<span class="lg">'+bfKd(k)+bfLabel(k)+'</span>').join('')+'</p>';
  const v = $('#v-base'); v.innerHTML = h;
  wireSearch(v.querySelector('.tools'), renderBaseResults);
  renderBaseResults();
}
// refs: book entries that point at this record and matched the search ({s, e}); shown so the hit is visible
function baseEnt(e, q, from, sc, refs){
  return '<li class="be"'+(from?'':' id="be-'+e.id+'"')+'><div class="bh"><h4'+langAttr(e.name)+'>'+fmt(e.name,q)+'</h4><span class="wk">'+esc(e.walk)+'</span></div>'
    + '<div class="kl">'+Object.keys(KIND).filter(k => e.k.includes(k)).map(kd).join('')+'<span class="hr">'+fmt(e.hours,q)+'</span></div>'
    + (refs ? '<p class="xref">'+refs.map(({b, s, e:r}) => '也在<a href="#'+b+'-'+s.code+'">「'+BOOK[b][0]+' · '+esc(s.sign)+'」</a>'+(r.tag ? '：'+fmt(r.tag,q) : '')).join('；')+'</p>' : '')
    + mealHTML(e, q) + '<p class="bd">'+fmt(e.body,q)+'</p>' + (e.note ? '<p class="fm">'+fmt(e.note,q)+'</p>' : '') + linkRow(e)
    + (from ? '<a class="goto" href="#base-'+e.id+sfx(sc)+'">在「宿 · '+esc(from.sign)+'」的'+esc(from.rings[e.ring][0])+'里看 →</a>' : '') + '</li>';
}
function ringsHTML(bs){
  return bs.rings.map((r, ri) => { const es = bs.entries.filter(e => e.ring === ri);
    return '<section class="ring"><div class="rh"><span class="rn">'+esc(r[0])+'</span><span class="en">'+esc(r[1])+'</span></div><p class="rd">'+fmt(r[2])+'</p><ol class="bents">'+es.map(e => baseEnt(e, bq)).join('')+'</ol></section>'; }).join('');
}
// sc = the book this page was opened from (#base-T~eat): only that book's uses, and the way back leads there
function renderBase(code, focus, sc){
  const i = D.base.findIndex(x => x.code === code); if (i < 0) return false;
  const target = focus && D.base[i].entries.find(e => e.id === focus);
  if (focus && !target) return false;
  const fk = code+sfx(sc);   // use filter per hotel and per entry book, so one never leaks into the other
  // A deep link must always reveal its entry: drop a use filter or search
  // that would hide it (e.g. after going back in history), so the box matches what is shown.
  if (target){
    if (!bfilter[fk] || !bfHas(target,bfilter[fk])) bfilter[fk]='all';
    if (!baseMatch(target,bq,sc)) bq='';
  }
  const bs = D.base[i], prev = D.base[i-1], next = D.base[i+1];
  const count = k => bs.entries.filter(e => inBook(e, sc) && bfHas(e, k)).length;
  const fs = ['all', 'night', ...Object.keys(scenes), ...BF.filter(k=>k!=='night')].filter(k => !sc || count(k));
  if (!fs.includes(bfilter[fk])) bfilter[fk] = 'all';
  const f = bfilter[fk];
  let h = '<div class="c-'+bs.city+'"><span class="mapback">'+mapLink(mapHref(bs.city,target?.zone || D.atlas[bs.city]?.home,'all',sc||'','base-'+(focus||code)+(sc?':'+sc:'')),'街区地图')+'</span>'+(sc ? '<a class="back" href="#'+sc+'">← '+BOOK[sc][0]+' · 全部站</a>' : '<a class="back" href="#base">← 两个大本营</a>')
    + '<div class="sign"><div class="top"><div class="kana" lang="ja">'+esc(bs.kana)+'</div><div class="big" lang="ja">'+esc(bs.sign)+'</div><div class="rom">'+esc(bs.ro)+'</div></div>'
    + '<div class="band">'
    + (prev ? '<a href="#base-'+prev.code+sfx(sc)+'"><small>'+previous+'</small><b lang="ja">'+esc(prev.sign)+'</b></a>' : '<span class="nil"></span>')
    + '<span class="mid">宿 · '+bs.nights+' 泊</span>'
    + (next ? '<a href="#base-'+next.code+sfx(sc)+'"><b lang="ja">'+esc(next.sign)+'</b><small>'+following+'</small></a>' : '<span class="nil"></span>')
    + '</div><div class="under"><span>2027 · '+esc(bs.dates)+'</span><span class="zh" lang="ja">'+esc(bs.stay)+'</span></div></div>'
    + interchange(target?.zone || D.atlas[bs.city]?.home,null)
    + '<div class="dtitle"><p>'+fmt(bs.lead)+'</p><p class="hint">'+esc(bs.hint)+'</p></div>'
    + (sc ? '<p class="scope">从「'+BOOK[sc][0]+'」进来，只看'+scopeLabel(sc)+'。<a href="#base-'+code+'">看全部用途 →</a></p>' : '')
    + '<div class="btools">'+searchBox('q-base-'+code, '在这里搜：店名、用途、正文…', '搜索'+bs.sign+'周边', bq)+'<div class="bchips">'
    + fs.map(k => [k, k === 'all' ? '全部' : bfLabel(k)]).map(([k,l]) =>
        '<button type="button" class="chip'+(k===f?' on':'')+'" data-f="'+k+'">'+(k==='all'?'':bfKd(k))+l+' <span class="ct">'+count(k)+'</span></button>').join('')
    + '</div></div>'
    + '<div class="brings">'+ringsHTML(bs)+'</div>'
    + '<p class="empty" hidden></p>'
    + '<div class="tip"><span class="tl">这样住</span><span>'+fmt(bs.tip)+'</span></div>'
    + '<div class="blk"><div class="lbl">住在这里的日子 <span class="en">DAYS</span></div>'+dayChips(bs.days)+'</div>'
    + '</div>';
  const v = $('#v-base'); v.innerHTML = h;
  applyFilter(code, sc);
  wireSearch(v.querySelector('.btools'), () => { v.querySelector('.brings').innerHTML = ringsHTML(bs); applyFilter(code, sc); });
  v.querySelector('.bchips').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    bfilter[fk] = b.dataset.f; applyFilter(code, sc);
    const top = v.querySelector('.btools').getBoundingClientRect().top + scrollY;
    if (scrollY > top) window.scrollTo({top, behavior:'instant'});
  });
  return true;
}
function applyFilter(code, sc){
  const v = $('#v-base'), f = bfilter[code+sfx(sc)] || 'all';
  v.querySelectorAll('.bchips .chip').forEach(c => c.classList.toggle('on', c.dataset.f === f));
  const on = v.querySelector('.bchips .chip.on'), bar = on.parentElement;
  bar.scrollLeft = on.offsetLeft - bar.clientWidth/2 + on.offsetWidth/2;
  const bs = D.base.find(x => x.code === code);
  v.querySelectorAll('.be').forEach(li => { const e = bs.entries.find(x => 'be-'+x.id === li.id);
    li.hidden = !inBook(e, sc) || !bfHas(e, f) || !baseMatch(e, bq, sc); });
  let any = false;
  v.querySelectorAll('.ring').forEach(r => { const vis = !!r.querySelector('.be:not([hidden])'); r.hidden = !vis; any = any || vis; });
  const em = v.querySelector('.empty'); em.hidden = any;
  if (!any) em.textContent = bq ? '这里没有找到“'+bq+'”'+(f !== 'all' ? '（当前只看「'+bfLabel(f)+'」，可以切回全部）' : sc ? '（当前只看'+scopeLabel(sc)+'）' : '')+'。' : '这一类在这里没有收录。';
}

/* ----- companion books: station index + one page per station ----- */

// "on days" follows the current plan: a station is passed on a day if the day's view links it
const daysFor = (b, code) => D.days.filter(d => view(d).rel.includes(b+':'+code)).map(d => d.n);
// 兜底 (fb) entries are the ones you find on the spot: a mall food floor, a directory, going back to the hotel.
// They follow the station's real picks as one-line rows that open to the full entry, and are not numbered or counted.
const mains = s => s.entries.filter(e => !e.fb);
const fbs = s => s.entries.filter(e => e.fb);
const entCount = s => { const m = fbs(s).length; return mains(s).length+' 项'+(m ? '<span class="fbn"> +'+m+' 兜底</span>' : ''); };
function entsHTML(s, ents, q, b){
  const m = ents.filter(e => !e.fb), f = ents.filter(e => e.fb);
  return (m.length ? '<ol class="ents">'+m.map(e => entHTML(s, e, q, b)).join('')+'</ol>' : '')
    + (f.length ? '<div class="fbh"><div class="lbl">兜底 <span class="en">FALLBACK</span></div><ul class="ents fbs">'+f.map(e => fbHTML(e, q, s)).join('')+'</ul></div>' : '');
}
function guideLocation(s,e){
  const home=s.home||guideHomes[s.code], zone=entryZone(e);
  return home && zone && home!==zone && zoneCity(zone)?'<span class="guide-location">'+esc(areaName(zone))+'</span>':'';
}
function fbHTML(e, q, s){
  // opened in search only when the hit is in the folded part, so it can be seen; a row listed because
  // its station matched stays one line
  const has = xs => !!q && xs.join(' ').toLowerCase().includes(q.toLowerCase());
  const hid = !has([e.name, e.tag]) && has([e.body, e.fam, ...mealText(e), ...e.links.map(l => l.label)]);
  return '<li class="ent fb"'+(s.code && e.id && !q ? ' id="ee-'+e.id+'"' : '')+'><details'+(hid ? ' open' : '')+'><summary><h4'+langAttr(e.name)+'>'+guideLocation(s,e)+fmt(e.name,q)+'</h4><span class="tg">'+fmt(e.tag,q)+'</span></summary>'
    + mealHTML(e, q) + paras(e.body, q)
    + (e.fam ? '<p class="fm"><b>一家四口</b>　'+fmt(e.fam,q)+'</p>' : '')
    + (e.links.length ? '<div class="lk">'+extLinks(e.links)+'</div>' : '') + '</details>'
    + (e.map ? '<div class="lk fbm"><a class="map" href="'+esc(e.map)+'" target="_blank" rel="noopener">地图 <span class="ar">'+outward+'</span></a></div>' : '') + '</li>';
}
function entHTML(s, e, q, b){
  const i = mains(s).indexOf(e)+1;
  // a shop kept once in 宿: the station lists it, the content comes from there
  if (e.base){ const {bs, e:be} = baseById(e.base);
    return '<li class="ent"><div class="hd"><span class="no">'+pad(i)+'</span><div style="min-width:0"><h4'+langAttr(be.name)+'>'+guideLocation(s,e)+fmt(be.name,q)+'</h4>'
      + '<div class="tg">'+fmt(e.tag || be.hours,q)+'</div></div></div>'
      + mealHTML(be, q) + '<p class="bd">'+fmt(be.body,q)+'</p>' + (be.note ? '<p class="fm">'+fmt(be.note,q)+'</p>' : '')
      + linkRow(be) + '<a class="goto" href="#base-'+be.id+sfx(b)+'">收在「宿 · '+esc(bs.sign)+'」，离酒店'+esc(be.walk)+' →</a></li>'; }
  return '<li class="ent"'+(s.code && e.id && !q ? ' id="ee-'+e.id+'"' : '')+'><div class="hd"><span class="no">'+pad(i)+'</span><div style="min-width:0"><h4'+langAttr(e.name)+'>'+guideLocation(s,e)+fmt(e.name,q)+'</h4>'
    + '<div class="tg">'+fmt(e.tag,q)+'</div></div></div>'
    + mealHTML(e, q) + paras(e.body, q)
    + (e.fam ? '<p class="fm"><b>一家四口</b>　'+fmt(e.fam,q)+'</p>' : '')
    + linkRow(e) + '</li>';
}
// every 嘗 entry in 吃 and 宿, by city; derived from the entries themselves
function treatList(){
  const out = [];
  D.base.forEach(bs => bs.entries.forEach(e => { if (e.treat) out.push({e, city:bs.city, href:'#base-'+e.id+'~eat', where:'宿 · '+bs.sign}); }));
  D.books.eat.sections.forEach(s => s.entries.forEach(e => { if (e.treat) out.push({e, city:s.city, href:'#eat-'+s.code+'-'+e.id, where:s.sign}); }));
  return out;
}
// the overview names the dish only: 吃什么 up to its first ：；or ，
const sigHead = t => t.split(/[：；，]/)[0];
let treatsOpen = false;   // folded by default; stays as the reader left it while the page is open
function treatsHTML(){
  const all = treatList(); if (!all.length) return '';
  return '<details class="treats"'+(treatsOpen ? ' open' : '')+'><summary class="th">'+treatKd+'<h3>'+TREAT[1]+'</h3><span class="ct">'+all.length+' 家</span><span class="chev" aria-hidden="true"></span></summary>'
    + ['tokyo','mishima','osaka','hakone'].map(c => { const xs = all.filter(x => x.city === c); if (!xs.length) return '';
      return '<div class="tcity c-'+c+'"><div class="tch" lang="ja">'+CITY[c][0]+'</div><ul>'+xs.map(({e, href, where}) =>
        '<li><a href="'+href+'"><span class="tn"><b'+langAttr(e.name)+'>'+esc(e.name)+'</b>'+(e.budget ? '<span class="yp">'+esc(budgetSpan(e.budget))+'</span>' : '')+'</span>'
        + '<span class="tw"><span lang="ja">'+esc(where)+'</span>'+(e.sig ? ' · '+esc(sigHead(e.sig)) : '')+(overDinner(e.budget) ? ' · 推荐午餐' : '')+'</span></a></li>').join('')+'</ul></div>'; }).join('')
    + '</details>';
}
function stnLink(b, s){
  const dn = daysFor(b, s.code);
  return '<a class="stn c-'+s.city+'" href="#'+b+'-'+s.code+'"><span class="msign"><b lang="ja">'+esc(s.sign)+'</b><span>'+esc(s.ro)+'</span></span>'
    + '<span class="tx"><b'+langAttr(s.area)+'>'+esc(s.area)+(s.entries.some(e => e.treat) ? treatKd : '')+'</b><span>'+esc(s.head)+'</span></span>'
    + '<span class="n">'+(dn.length ? 'DAY '+dn.map(pad).join(' · ')+' ' : '')+'→</span></a>';
}
// 站牌位置与连线只负责排版。行程、住宿、嘗印、用途和数量从当前资料推导。
const lines = {
  tokyo: {height:490, path:'M73 106V38H195V378 M73 106H317V38 M317 106V446 M73 106V286Q73 310 97 310H317 M73 198Q73 174 97 174H317 M195 378H317', stops:{
    senju:[73,38,'南千住','Minami-Senju'], kappa:[195,38,'合羽橋','Kappabashi'], oshiage:[317,38,'押上','Oshiage'],
    ueno:[73,106,'上野・御徒町','Ueno · Okachimachi'], shin:[195,106,'新御徒町','Shin-Okachimachi'], asakusa:[317,106,'浅草','Asakusa'],
    akiba:[195,174,'秋葉原','Akihabara'], kuramae:[317,174,'蔵前','Kuramae'],
    shinjuku:[73,242,'新宿','Shinjuku'], kanda:[195,242,'神田','Kanda'], ryogoku:[317,242,'両国','Ryogoku'],
    shibuya:[73,310,'渋谷','Shibuya'], 'tokyo-st':[195,310,'東京駅','Tokyo Station'],
    ginza:[195,378,'銀座','Ginza'], toyosu:[317,378,'豊洲','Toyosu'], odaiba:[317,446,'お台場','Odaiba']
  }},
  mishima:{height:84,path:'M104 42H286',stops:{numazu:[104,42,'沼津港','Numazu-ko','M2'],mishima:[286,42,'三島','Mishima','M1']}},
  osaka:{height:590,path:'M195 40V525Q195 550 220 550H317 M195 40V84Q195 108 219 108H317V244H97Q73 244 73 268V310 M195 176H317 M195 430H317',
    branch:'M195 438L238 481Q247 490 264 490H317 M317 108V40',stops:{
    umeda:[195,40,'梅田','Umeda'], uji:[317,40,'宇治・小倉','Uji · Ogura'], kita:[317,108,'天満','Temma'],
    naka:[195,176,'中之島','Nakanoshima'], minami:[317,176,'南森町','Minamimorimachi'],
    honmachi:[195,244,'本町','Hommachi'], castle:[317,244,'大阪城','Osaka Castle'],
    port:[73,310,'天保山','Tempozan'], shinsaibashi:[195,310,'心斎橋','Shinsaibashi'],
    dotonbori:[195,370,'道頓堀','Dotonbori'], namba:[195,430,'難波','Namba'], nippon:[317,430,'日本橋','Nipponbashi'],
    nara:[317,490,'奈良','Nara'], shinsekai:[195,550,'新世界','Shinsekai'], tennoji:[317,550,'天王寺','Tennoji']
  }},
  hakone:{height:84,path:'',stops:{hakone:[195,42,'箱根','Hakone','H1']}}
};
const localCodes = dict();
for(const [city,line] of Object.entries(lines)) for(const [id,stop] of Object.entries(line.stops)) if(stop[4]) localCodes[id]=city;
function localZone(id){
  const city=localCodes[id], [,,name,,code]=lines[city].stops[id];
  const places=[], visits=new Map();
  for(const b of Object.keys(BOOK)){
    const s=D.books[b].sections.find(x=>x.city===city && x.code===code);
    if(!s) continue;
    daysFor(b,code).forEach(n=>visits.set(n,''));
    for(const e of s.entries) places.push({e,kinds:[b],s});
  }
  return {id,name,places,visits,nights:id==='mishima'&&!idle(city),cards:[],transfers:[]};
}
const hubHref = kind => '#'+(kind||'street');
function lineHTML(city){
  const {height,path,branch,stops}=lines[city], rows=D.atlas[city] && zoneData(city);
  // 尚未缓存底图的旧安装仍可直接进入原站。
  if(!rows && (city==='tokyo'||city==='osaka')){
    const links=Object.keys(BOOK).flatMap(b=>D.books[b].sections.filter(s=>s.city===city).map(s=>stnLink(b,s)));
    return '<section class="c-'+city+'"><h3 class="city-h">'+CITY[city][0]+'</h3><div class="stns">'+links.join('')+'</div></section>';
  }
  const signs=Object.entries(stops).map(([id,[x,y,name,ro]])=>{
    const z=rows?rows[id]:localZone(id);
    const kinds=[...new Set(z.places.flatMap(p=>p.kinds))];
    const treat=z.places.some(p=>p.e.treat);
    const stamps=(treat?treatKd:'')+(z.nights?'<i class="kd k-base">宿</i>':'');
    const state=(z.visits.size?' scheduled':'')+(z.nights?' lodging':'');
    const label=[z.name,ro,z.visits.size?'行程经过':'备选',z.nights?'住宿':'',treat?'好好吃一顿':''].filter(Boolean).join('，');
    return '<a class="line-stop'+state+'" data-zone="'+id+'" data-kinds="'+kinds.join(' ')+'"'
      +' aria-label="'+esc(label)+'" style="left:'+x/390*100+'%;top:'+y/height*100+'%"><b lang="ja">'+name+'</b><span class="ro">'+ro+'</span><span class="stamps">'+stamps+'</span></a>';
  }).join('');
  return '<section class="c-'+city+'"><h3 class="city-h"><span class="nm" lang="ja">'+CITY[city][0]+'</span><span class="ro">'+CITY[city][1]+'</span><span class="cstay">'+Object.keys(stops).length+' 街区</span></h3>'
    +'<div class="rail" style="aspect-ratio:390/'+height+'"><svg aria-hidden="true" viewBox="0 0 390 '+height+'"><path d="'+path+'"/>'
    +(branch?'<path stroke-dasharray="4 6" d="'+branch+'"/>':'')+'</svg>'
    +(city==='osaka'?'<span class="bay"><svg viewBox="0 0 44 22" aria-hidden="true"><path d="M2 4q5 -5 10 0t10 0t10 0t10 0 M2 11q5 -5 10 0t10 0t10 0t10 0 M2 18q5 -5 10 0t10 0t10 0t10 0"/></svg>大阪湾<small>OSAKA BAY</small></span>':'')
    +signs+'</div>'
    +(city==='tokyo'?'<div class="line-key"><span>行程经过</span><span>备选</span><span><i class="kd k-base">宿</i>住宿</span><span>'+treatKd+'好好吃一顿</span></div>':'')
    +'</section>';
}
function streetSearch(kind,q){
  const hit=id=>{
    const city=zoneCity(id);
    return city && [areaName(id),D.atlas[city].zones[id].zh||'',...(lines[city].stops[id]?.slice(2)||[])].join(' ').toLowerCase().includes(q);
  };
  let h='';
  for(const b of kind?[kind]:Object.keys(BOOK)){
    for(const s of D.books[b].sections){
      const secHit=secText(s).includes(q)||[s.sign,s.ro].join(' ').toLowerCase().includes(q);
      const ents=s.entries.filter(e=>!e.base && (secHit || hit(e.zone) ||
        [e.name,e.tag,e.body,e.fam,...mealText(e),...e.links.map(l=>l.label)].join(' ').toLowerCase().includes(q)));
      if(!ents.length) continue;
      h+='<section class="sec c-'+s.city+'"><a class="sec-h" href="#'+b+'-'+s.code+'"><div class="msign"><b lang="ja">'+esc(s.sign)+'</b><span>'+esc(s.ro)+'</span></div>'
        +'<div class="ttl"><div class="ar">'+BOOK[b][0]+' · '+fmt(s.area,q)+' →</div><h3>'+fmt(s.head,q)+'</h3></div></a>'
        +entsHTML(s,ents,q,b)+'</section>';
    }
  }
  // 宿的同一条记录可有多个用途，综合搜索只呈现一次。
  for(const bs of D.base){
    const es=bs.entries.filter(e=>(kind?inBook(e,kind):Object.keys(BOOK).some(b=>inBook(e,b))) && (baseMatch(e,q,kind)||hit(e.zone)));
    if(!es.length) continue;
    const term=es.every(e=>baseMatch(e,q,kind))?q:'';
    h+='<section class="sec c-'+bs.city+'"><a class="sec-h" href="#base-'+bs.code+sfx(kind)+'" data-bq="'+esc(term)+'"><div class="msign"><b lang="ja">'+esc(bs.sign)+'</b><span>'+esc(bs.ro)+'</span></div>'
      +'<div class="ttl"><div class="ar">宿 · '+esc(bs.sign)+' →</div><h3>酒店步行圈 '+es.length+' 处</h3></div></a>'
      +'<ol class="bents">'+es.map(e=>baseEnt(e,q,bs,kind,refsOf(e.id,kind).length?refsOf(e.id,kind):null)).join('')+'</ol></section>';
  }
  return h||'<p class="empty">没有找到“'+esc(q)+'”。</p>';
}
function renderStreet(kind){
  const root=$('#v-street'), input=root.querySelector('input'), clear=root.querySelector('.search button');
  const filters=root.querySelector('.ztabs'), body=root.querySelector('.body');
  if(!filters.children.length) filters.innerHTML=['',...Object.keys(BOOK)].map(b=>'<button data-kind="'+b+'">'+(b?BOOK[b][0]:'全部')+'</button>').join('');
  function draw(){
    const q=input.value.trim().toLowerCase();
    clear.hidden=!q;
    if(q){ body.innerHTML=streetSearch(kind,q); applyFilter(); return; }
    const cities=Object.keys(lines), spare=cities.filter(idle);
    const tips=Object.keys(BOOK).flatMap(b=>D.books[b].sections.filter(s=>s.city==='misc'&&!stationZones(s).length).map(s=>stnLink(b,s))).join('');
    body.innerHTML=treatsHTML()+cities.filter(c=>!idle(c)).map(lineHTML).join('')
      +(tips?'<h3 class="city-h">索引与心得</h3><div class="stns">'+tips+'</div>':'')
      +(spare.length?'<details class="spare"'+(spareOpen.street?' open':'')+'><summary>备用 · '+spare.map(c=>CITY[c][0]).join('、')+'</summary>'+spare.map(lineHTML).join('')+'</details>':'');
    const treats=body.querySelector('.treats'), other=body.querySelector('.spare');
    if(treats) treats.ontoggle=()=>{treatsOpen=treats.open};
    if(other) other.ontoggle=()=>{spareOpen.street=other.open};
    applyFilter();
  }
  filters.onclick=e=>{
    const b=e.target.closest('button');
    if(!b||kind===b.dataset.kind) return;
    kind=b.dataset.kind;
    history.replaceState({},'',hubHref(kind));
    if(input.value.trim()) draw(); else applyFilter();
  };
  function applyFilter(){
    // 不重建线路，保留滚动位置、已展开的嘗和当前焦点。
    for(const a of body.querySelectorAll('.line-stop')){
      const enabled=!kind||a.dataset.kinds.split(' ').includes(kind);
      if(enabled){ a.href=districtHref(a.dataset.zone,kind); a.removeAttribute('aria-disabled'); a.removeAttribute('role'); }
      else { a.removeAttribute('href'); a.setAttribute('role','link'); a.setAttribute('aria-disabled','true'); }
    }
    for(const a of body.querySelectorAll('.stn')) a.hidden=!!kind&&!a.hash.startsWith('#'+kind+'-');
    for(const list of body.querySelectorAll('.stns')) list.previousElementSibling.hidden=![...list.children].some(a=>!a.hidden);
    for(const btn of filters.children) btn.setAttribute('aria-pressed',btn.dataset.kind===kind);
  }
  input.oninput=draw;
  clear.onclick=()=>{input.value='';draw();input.focus()};
  draw();
}
function renderStation(b, code, entry){
  const B = D.books[b], i = B.sections.findIndex(x => x.code === code); if (i < 0) return false;
  const s = B.sections[i], prev = B.sections[i-1], next = B.sections[i+1], dn = daysFor(b, code);
  const home=guideHomes[code];
  const city=zoneCity(home), id=(city||Object.hasOwn(localCodes,home))?home:null;
  const focus=entry && entryZone(s.entries.find(e=>e.id===entry)||{});
  const z=city?zoneData(city)[id]:null;
  const group=z && guidesFor(id,b).length===1?districtGroup(z,b):null;
  const more=group?.extra.length||0;
  const h = '<div class="c-'+s.city+'"><span class="mapback">'+stationMap(b,s,focus||id)+'</span><a class="back" href="#'+b+'">← '+BOOK[b][0]+' · 全部站</a>'
    + '<div class="sign"><div class="top"><div class="big"'+langAttr(s.sign)+'>'+esc(s.sign)+'</div><div class="rom">'+esc(s.ro)+'</div></div>'
    + '<div class="band">'
    + (prev ? '<a href="#'+b+'-'+prev.code+'" aria-label="上一站"><small>'+previous+'</small><b'+langAttr(prev.sign)+'>'+esc(prev.sign)+'</b></a>' : '<span class="nil"></span>')
    + '<span class="mid">'+BOOK[b][0]+' '+pad(i+1)+'/'+pad(B.sections.length)+'</span>'
    + (next ? '<a href="#'+b+'-'+next.code+'" aria-label="下一站"><b'+langAttr(next.sign)+'>'+esc(next.sign)+'</b><small>'+following+'</small></a>' : '<span class="nil"></span>')
    + '</div><div class="under"><span class="zh"'+langAttr(s.area)+'>'+esc(s.area)+'</span><span class="zh">'+(more?group.records.size+' 处':entCount(s))+'</span></div></div>'
    + stationSwitch(s,focus||id,b)
    + guideBody(s,b)
    + (more?extraCards(group,b):'')
    + (dn.length ? '<div class="blk"><div class="lbl">哪天会经过 <span class="en">ON DAYS</span></div>'+dayChips(dn)+'</div>' : '<div class="blk"><p class="small">当前行程里没有哪天经过这一站；资料照常可查。</p></div>')
    + '<div class="pager">'
    + (prev ? '<a href="#'+b+'-'+prev.code+'">← '+esc(prev.sign)+'<b'+langAttr(prev.area)+'>'+esc(prev.area)+'</b></a>' : '<span></span>')
    + (next ? '<a class="nx" href="#'+b+'-'+next.code+'">'+esc(next.sign)+' →<b'+langAttr(next.area)+'>'+esc(next.area)+'</b></a>' : '<span></span>')
    + '</div></div>';
  $('#v-'+b+' .stp').innerHTML = h;
  return true;
}

/* ----- appendix ----- */
// Old builds keyed plain to-dos by array index ("0", "1", …). Those keys can't be mapped
// reliably to today's list, so they are ignored (never applied by position) until acknowledged.
// They only ever lived on this device (jp27-todo), whichever store the page uses.
const legacyTodo = () => Object.keys(localTodo).some(k => /^\d+$/.test(k) && localTodo[k]);
/* Appendix cards: each subsection of 附录 A–E has a permanent id and its own page at #info-<id>;
   #info is the index (to-dos, then each section as a list of tiles). */
// Every appendix-card reference (URL, 附录#id in text, a to-do's ref) goes through apxId, so an id
// renamed in info.json `aliases` keeps working everywhere. null when it is not a card.
const apxId = id => id in APX ? id : (id in D.apxAliases && D.apxAliases[id] in APX ? D.apxAliases[id] : null);
const refApx = ref => { const m = ref && ref.match(/^info-([a-z][a-z0-9-]*)$/); return m ? apxId(m[1]) : null; };
const apxShort = id => { const p = APX[id].p; return p.short || p.h.split('：')[0]; };
const apxLabel = id => '附录 '+APX[id].a.id+' · '+apxShort(id);
const secName = a => a.title.split('｜')[0];
// what a to-do's ref points at: info-<card>, info-<A–E>, base-<hotel> or base-<entry>
function refLabel(ref){
  let m;
  if ((m = ref.match(/^info-([A-E])$/))) return D.apx.some(a => a.id === m[1]) ? '附录 '+m[1] : null;
  if (refApx(ref)) return apxLabel(refApx(ref));
  if ((m = ref.match(/^base-([A-Z])(\d{2})?$/))){
    const bs = D.base.find(x => x.code === m[1]); if (!bs) return null;
    if (!m[2]) return '宿 · '+bs.sign;
    const e = bs.entries.find(e => e.id === m[1]+m[2]); return e ? '宿 · '+e.name : null;
  }
  return null;
}
const apxChecks = p => (p.checklist || []).filter(t => !t.card || activeRef(t.card));
const apxTodos = id => D.todo.filter(t => refApx(t.ref) === id);
function tileBadges(id){
  const cl = apxChecks(APX[id].p), open = apxTodos(id).filter(t => todoActive(t) && !done[todoKey(t)]);
  return (open.length ? '<span class="bdg pend">待办 '+open.length+'</span>' : '')
    + (cl.length ? '<span class="bdg">已勾 '+cl.filter(t => done[t.id]).length+'/'+cl.length+'</span>' : '');
}
const refreshTiles = () => document.querySelectorAll('#v-info .atile').forEach(a => { a.querySelector('.bdgs').innerHTML = tileBadges(a.dataset.apx); });
// The days whose page points at an appendix card: a 附录#id link in what the day shows (or in its
// current card's facts), or a to-do in its 「这一天的准备」 whose details live there.
function apxDays(id){
  return D.days.filter(d => {
    const v = view(d), c = d.slot ? v.card : null;
    const t = [v.sub, v.ctx, v.note, v.cnote, ...v.stay, ...['plan','eat','shop','see'].flatMap(k => v[k].map(txt)),
      ...(c ? [c.family, c.booking, c.rain] : [])].filter(Boolean).join('\n');
    return (t.match(/附录#[a-z][a-z0-9-]*/g) || []).some(x => apxId(x.slice(3)) === id) || prepTodos(c, c ? v.sel : null, d.todos).some(x => refApx(x.ref) === id);
  }).map(d => d.n);
}
function renderInfo(){
  // To-dos tied to a card only show while that card (and branch) is in the plan; ticks are never dropped.
  const live = D.todo.filter(todoActive), parked = D.todo.filter(t => !todoActive(t));
  let h = '<div class="vhead"><h2><span class="k" lang="ja">要</span>附录 · 执行细节</h2><p>'+D.apx.map(secName).join('、')+'。点开卡片只看这一件事；各城市的备选活动在「行程 · 活动卡片」，Museum 抽签结果在「Museum 换日」。</p></div>';
  // quick nav: one short chip per section (title before "｜"), scrolls sideways, follows the reading position
  const nav = [['todo', '', '待办 '+live.length], ...D.apx.map(a => [a.id, a.id, secName(a)]), ['ref', '', '怎么用']];
  const due = upcoming().length ? '<i class="dot" title="有到期或快到期的待办"></i>' : '';
  h += '<nav class="tools inav" aria-label="附录各节"><div class="chips">'
    + nav.map(([id, k, t]) => '<a class="chip" href="#info-'+id+'" data-sec="info-'+id+'">'+(k ? '<b class="ro">'+k+'</b>' : '')+esc(t)+(id === 'todo' ? due : '')+'</a>').join('')
    + '</div></nav>';
  // due or coming up first, then later dates, then undated in data order; ticked ones folded at the end
  const rank = t => ({over:0, next:0, later:1})[dueState(t)] ?? 2;
  const sorted = live.map((t, i) => [t, i]).sort(([a, i], [b, j]) => rank(a) - rank(b) || (rank(a) < 2 ? byDue(a, b) : 0) || i - j).map(([t]) => t);
  h += '<div class="apx c-osaka" id="info-todo"><div class="id">TO DO</div><h3>尚待确认</h3>'
    + foldDone(sorted.map(t => ({key:todoKey(t), html:checkbox('todo-'+t.id, todoKey(t), t.text, t.ref, t)})))
    + (parked.length ? '<p class="small">另有 '+parked.length+' 项只属于没排进行程的活动，收在卡片里：'
        + [...new Set(parked.map(t => t.card))].map(id => '<a class="ax" href="#card-'+id+'">'+esc(CARDS[id].name)+'</a>').join('、')+'。</p>' : '')
    + (legacyTodo() ? '<div class="legacy" role="note"><p>旧版本按列表位置记录过这里的勾选；列表顺序后来变过，无法可靠对应到现在的任务，所以没有沿用。请把上面的待办重新核对一遍。附录里的打包和 eVISA 勾选不受影响。</p><button type="button" class="legacy-ok">知道了</button></div>' : '')
    + '<p class="small">'+(shared() ? '勾选和家里人共用。' : '勾选只保存在这台设备的浏览器里。')+'</p></div>';
  D.apx.forEach(a => {
    h += '<div class="apx" id="info-'+a.id+'"><div class="id">APPENDIX '+a.id+'</div><h3>'+esc(a.title)+'</h3><p class="ld">'+esc(a.lead)+'</p>'
      + '<ol class="atiles">'+a.parts.map(p => { const [n, ...g] = p.h.split('：');
          return '<li><a class="atile" id="t-'+p.id+'" data-apx="'+p.id+'" href="#info-'+p.id+'"><span class="tn">'+esc(n)+'</span>'
            + (g.length ? '<span class="tg">'+esc(g.join('：'))+'</span>' : '')+'<span class="bdgs">'+tileBadges(p.id)+'</span></a></li>'; }).join('')+'</ol>'
      + (a.links && a.links.length ? '<div class="lk">'+extLinks(a.links)+'</div>' : '')+'</div>';
  });
  h += '<div class="apx" id="info-ref"><div class="id">REFERENCE</div><h3>这套攻略怎么用</h3><div class="refs">'
    + D.ref.map(r => '<p><b>'+esc(r.h)+'</b>'+fmt(r.p)+'</p>').join('') + '</div></div>';
  $('#v-info').innerHTML = h;
  watchInfoNav();
}
// One appendix card on its own page: text, checklist, its official links, the to-dos whose
// details live here, the days that point here, and the previous/next card across all sections.
function appendixText(p, expanded){
  const paragraphs=(p.p||[]).map(x=>'<p>'+x.split('\n').map(l=>fmt(l)).join('<br>')+'</p>');
  if (p.id==='emergency') return paragraphs.join('');
  if (!p.action) return paragraphs.join('');
  return '<p>'+esc(p.action)+'</p><details class="apx-more"'+(expanded?' open':'')+'><summary>详细步骤与注意事项</summary>'+paragraphs.join('')+'</details>';
}
function renderApx(id, expanded){
  const {p, a} = APX[id], i = APX_ORDER.indexOf(id), [n, ...g] = p.h.split('：');
  const cl = apxChecks(p), off = (p.checklist || []).filter(t => t.card && !activeRef(t.card));
  const ts = apxTodos(id).filter(todoActive), parked = apxTodos(id).filter(t => !todoActive(t)), used = apxDays(id);
  const nb = (k, cls, arrow) => { const o = APX[APX_ORDER[i+k]]; if (!o) return '<span></span>';
    return '<a'+cls+' href="#info-'+o.p.id+'">'+arrow.replace('$', '附录 '+o.a.id)+'<b>'+esc(o.p.h.split('：')[0])+'</b></a>'; };
  let h = '<nav class="crumb" aria-label="位置"><a href="#info">附录</a><span aria-hidden="true">›</span><a href="#info-'+a.id+'">'+a.id+' '+esc(secName(a))+'</a></nav>'
    + '<article class="apx apage" id="apx-'+id+'"><div class="id">APPENDIX '+a.id+' · '+(a.parts.indexOf(p)+1)+'/'+a.parts.length+'</div>'
    + '<h2>'+esc(n)+'</h2>'+(g.length ? '<p class="ld">'+esc(g.join('：'))+'</p>' : '')
    + (id==='evisa-docs'||id==='evisa-apply'
      ? '<p><a class="ax" href="./visa/'+(id==='evisa-apply'?'#apply':'')+'">打开双人签证清单（本机） →</a></p>' : '')
    + appendixText(p, expanded)
    + (cl.length ? '<ul class="todo">'+cl.map(t => checkbox(t.id, t.id, t.text)).join('')+'</ul>' : '')
    + off.map(t => '<p class="small">'+esc(CARDS[t.card].name)+' 不在当前行程，相关一项收在<a class="ax" href="#card-'+t.card+'">卡片</a>里。</p>').join('')
    + (p.links && p.links.length ? '<div class="lk">'+extLinks(p.links)+'</div>' : '')+'</article>';
  if (ts.length || parked.length) h += '<div class="blk"><div class="lbl">相关待办 <span class="en">TO DO</span></div>'
    + (ts.length ? '<ul class="todo">'+ts.map(t => checkbox('a-todo-'+t.id, todoKey(t), t.text, null, t)).join('')+'</ul><p class="small">和「附录 · 尚待确认」是同一份勾选。</p>' : '')
    + (parked.length ? '<p class="small">另有 '+parked.length+' 项只属于没排进行程的活动，收在卡片里：'
        + [...new Set(parked.map(t => t.card))].map(c => '<a class="ax" href="#card-'+c+'">'+esc(CARDS[c].name)+'</a>').join('、')+'。</p>' : '')+'</div>';
  if (used.length) h += '<div class="blk"><div class="lbl">哪天会用到 <span class="en">DAYS</span></div>'+dayChips(used)+'</div>';
  h += '<div class="pager">'+nb(-1, '', '← $')+nb(1, ' class="nx"', '$ →')+'</div>';
  $('#v-info').innerHTML = h;
}
// Quick-nav highlight follows the reading position: the current section is the last one whose
// heading has passed a reading line just under the sticky bar (the last section once the page
// bottom is reached). Recomputed from scratch on every scroll frame, so scrolling back up works.
function markInfo(id, how){
  const bar = $('#v-info .inav .chips'); if (!bar) return;
  const on = bar.querySelector('[data-sec="'+id+'"]'); if (!on) return;
  const moved = !on.classList.contains('on');
  bar.querySelectorAll('.chip').forEach(c => { const me = c === on; c.classList.toggle('on', me); if (me) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current'); });
  if (moved || how) bar.scrollTo({left: on.offsetLeft - bar.clientWidth/2 + on.offsetWidth/2, behavior:how || 'smooth'});   // only the chip row moves
}
function infoCurrent(){
  const v = $('#v-info'); if (v.hidden) return;
  const nav = v.querySelector('.inav'), secs = [...v.querySelectorAll('.apx')]; if (!nav || !secs.length) return;
  const line = nav.getBoundingClientRect().bottom + 24;
  let cur = secs[0];
  secs.forEach(s => { if (s.getBoundingClientRect().top <= line) cur = s; });
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) cur = secs[secs.length-1];
  markInfo(cur.id);
}
let infoQueued = false;
function onInfoScroll(){ if (infoQueued) return; infoQueued = true; requestAnimationFrame(() => { infoQueued = false; infoCurrent(); }); }
function watchInfoNav(){
  // the view is still hidden while it renders (no layout yet): place the first highlight on the next frame
  requestAnimationFrame(() => markInfo(location.hash.startsWith('#info-') ? location.hash.slice(1) : 'info-todo', 'instant'));
}

/* ----- router ----- */
function show(v){ document.querySelectorAll('.view').forEach(x => x.hidden = x.id !== 'v-'+v); }
// keep = re-render in place after a plan change (no scroll jump)
let lastApx = null;   // the appendix card page just left, so the index can scroll back to its tile
// 来源属于浏览历史条目，不拼进分享链接。换乘时沿用最初的行程或地图。
const isStop = h => /^#(area|base|eat|shop|see)-/.test(h);
function startVisit(link,h){
  const from=location.hash||'#trip', old=history.state||{};
  const pos={y:scrollY, open:[...document.querySelectorAll('.view:not([hidden]) details')].flatMap((d,i)=>d.open?[i]:[])};
  // 直达另一条记录可能清空宿的共享搜索和用途，只在返回来源时恢复。
  if (from==='#base' || from.startsWith('#base-')){
    pos.baseQuery=bq;
    pos.baseFilter=$('#v-base .bchips .on')?.dataset.f;
  }
  if(/^#(street|eat|shop|see)$/.test(from)) pos.streetQuery=$('#v-street input').value;
  history.replaceState({...old,pos},'');
  let state={};
  if (link.hasAttribute('data-return')) state={pos:old.source.pos,source:old.source.parent};
  else if (h.startsWith('#map-')) state.source={from,label:'返回资料',pos,parent:old.source};
  else if (isStop(h)){
    const label=/^#d\d/.test(from)?'DAY '+pad(parseInt(from.slice(2),10)):
      from.startsWith('#map-')?(CITY[from.split('~')[0].slice(5)]?.[0]||'')+'地图':
      from.startsWith('#area-') && zoneCity(from.slice(6).split('~')[0])?areaName(from.slice(6).split('~')[0]):
      from.startsWith('#card-')?'活动卡片':from==='#base'?'酒店周边':
      from==='#street'?'街区':BOOK[from.slice(1)]?.[0]||'返回上一页';
    state.source=isStop(from)&&old.source ? old.source : {from,label,pos,parent:old.source};
  }
  history.pushState(state,'',h);
  route();
}
function visitBack(){
  const s=history.state?.source, map=location.hash.startsWith('#map-');
  const back=$(map?'#v-map .zhead a':'.view:not([hidden]) a.back');
  if (!s || !back || (!map && !isStop(location.hash)) || !s.from.startsWith('#')) return;
  back.setAttribute('href',s.from);
  back.textContent='← '+s.label;
  back.dataset.return='';
}
function route(keep){
  const h = (location.hash || '#trip').slice(1);
  const saved=!keep && history.state?.pos;
  if (saved?.baseQuery!=null) bq=saved.baseQuery;
  let tab = 'trip', target = null, idx = false;
  const fromApx = lastApx; lastApx = null;
  let m;
  // old bookmarks to the retired night sections
  if (/^(eat|see)-N1$/.test(h)) { location.replace('#base'); return; }
  // stations folded into 「宿」 or removed in the 2026/10 review; 附录 F became the card library
  const MOVED = {'eat-T1':'base-T','shop-T1':'shop-T2','eat-O1':'base-O','shop-O1':'base-O','see-O1':'base-O','shop-T4':'shop','see-T4':'see','see-T7':'see','info-F':'cards'};
  if (MOVED[h]) { location.replace('#'+MOVED[h]); return; }
  if ((m = h.match(/^d(\d{1,2})(-swap)?$/)) && +m[1] >= 1 && +m[1] <= D.days.length){
    const swap = !!m[2] && !!D.days[+m[1]-1].slot;
    // a re-render in place keeps the summary as it is on screen (the toggle event may not have fired yet)
    const os = $('#v-day .optsum');
    optsOpen = keep ? !!(os ? os.open : optsOpen) : false;
    renderDay(+m[1], {swap}); show('day'); tab='trip';
    if (swap && !keep) target = $('#v-day .day-actions');
  }
  else if (h === 'trip' || h === '' || /^trip-(dep|tokyo|mishima|osaka|ret)$/.test(h)){
    renderTrip(); show('trip'); idx = true;
    if (h.startsWith('trip-') && !keep){
      target = document.getElementById(h);
      target?.focus({preventScroll:true});
    }
  }
  else if (/^map-(tokyo|osaka)(~|$)/.test(h)){ show('map'); renderAtlas(h); }
  else if ((m=h.match(/^area-([a-z-]+)(?:~(eat|shop|see))?$/)) && (zoneCity(m[1])||Object.hasOwn(localCodes,m[1]))){
    const open=keep?[...document.querySelectorAll('#v-area details')].map(d=>d.open):null;
    renderDistrict(m[1],m[2]||''); show('area'); tab='street';
    if(open) document.querySelectorAll('#v-area details').forEach((d,i)=>d.open=open[i]);
  }
  else if (/^(street|eat|shop|see)$/.test(h)){
    if(!keep) $('#v-street input').value=saved?.streetQuery||'';
    renderStreet(h==='street'?'':h); show('street'); tab='street';
  }
  else if (h === 'cards'){ renderCards(); show('cards'); }
  else if (h === 'museum'){ renderPreset('museum'); show('museum'); }
  else if (h === 'plan'){ renderPlanIO(); show('plan'); }
  else if ((m = h.match(/^card-([a-z0-9-]+)$/))){
    const id = CARDS[m[1]] ? m[1] : D.cards.aliases[m[1]];
    if (id && id !== m[1]) { location.replace('#card-'+id); return; }
    if (!renderCard(m[1])) { location.replace('#cards'); return; }
    show('card');
  }
  else if (h === 'base'){ renderBaseIndex(); show('base'); tab='base'; }
  else if ((m = h.match(/^base-([A-Z])(\d{2})?(?:~(.*))?$/)) && D.base.some(bs => bs.code === m[1])){
    // #base-T, #base-T10, and from a book #base-T~eat / #base-T10~eat; an unknown suffix or entry falls back safely
    const [, code, num, sc] = m, id = num ? code+num : null, f = id && baseById(id);
    if (sc !== undefined && !(sc in SCOPE)) { location.replace('#base-'+(f ? id : code)); return; }
    if (id && (!f || f.bs.code !== code)) { location.replace('#base-'+code+sfx(sc)); return; }
    if (f && sc && !inBook(f.e, sc)) { location.replace('#base-'+id); return; }
    if (saved?.baseFilter) bfilter[code+sfx(sc)]=saved.baseFilter;
    renderBase(code, id, sc); show('base'); tab = sc ? 'street' : 'base';
    if (id){ target = $('#v-base #be-'+id); target.classList.add('flash'); }
  }
  else if ((m = h.match(/^(eat|shop|see)-([A-Z0-9]+)(?:-([a-z0-9-]+))?$/))){
    // one entry: #eat-T5-toriton; the entry id is unique in its book, so a moved entry follows to its station
    if (m[3]){
      const s = D.books[m[1]].sections.find(x => x.entries.some(e => e.id === m[3]));
      if (!s) { location.replace('#'+m[1]+'-'+m[2]); return; }
      if (s.code !== m[2]) { location.replace('#'+m[1]+'-'+s.code+'-'+m[3]); return; }
    }
    show(m[1]); tab = 'street';
    const v = $('#v-'+m[1]), st = renderStation(m[1], m[2], m[3]);
    if (st && m[3]){ target = v.querySelector('.stp #ee-'+m[3]); target.classList.add('flash'); const dt = target.querySelector('details'); if (dt) dt.open = true; }
    if (!st){ location.replace('#'+m[1]); return; }
  }
  else if (h === 'info-booking-check'){
    tab = 'info'; show('info');
    $('#v-info').innerHTML = '<nav class="crumb" aria-label="位置"><a href="#info">附录</a></nav>'
      + '<article class="apx apage"><h2>东京与海游馆预约</h2><div class="lk">'
      + '<a href="#card-teamlab">teamLab Planets 与丰洲水上巴士 →</a>'
      + '<a href="#card-ueno-akiba">上野场馆 →</a>'
      + '<a href="#card-kaiyukan">海游馆 →</a></div></article>';
  }
  else if ((m = h.match(/^info(?:-([A-Za-z0-9-]+))?$/))){
    const k = m[1];
    // an appendix card id that was renamed goes to its new id; anything unknown goes to the index
    if (k && !/^([A-E]|todo|ref)$/.test(k) && !(k in APX)){ const to = apxId(k); location.replace(to ? '#info-'+to : '#info'); return; }
    tab = 'info';
    if (k && k in APX){
      const expanded=keep && k===fromApx && $('#v-info .apx-more')?.open;
      renderApx(k,expanded); show('info'); lastApx = k;
    }
    else {
      renderInfo(); show('info');
      // back from a card page to the index (or to that card's own section): land on its tile
      const back = fromApx && !keep && (!k || k === APX[fromApx].a.id) && document.getElementById('t-'+fromApx);
      if (back){ target = back; back.classList.add('flash'); }
      else if (k) target = document.getElementById('info-'+k);
    }
  }
  else { renderTrip(); show('trip'); idx = true; }
  document.getElementById('mast').hidden = !idx;
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.t === tab));
  visitBack();
  if (keep) return;
  if (saved){
    document.querySelectorAll('.view:not([hidden]) details').forEach((el,i)=>{ el.open=saved.open.includes(i); });
    requestAnimationFrame(()=>window.scrollTo({top:saved.y,behavior:'instant'}));
    return;
  }
  if (target) requestAnimationFrame(() => target.scrollIntoView({block: target.matches('.be, .ent, .atile') ? 'center' : 'start', behavior:'instant'}));
  else window.scrollTo({top:0, behavior:'instant'});
}
function onAction(e){
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'undo') return undo();
  if (a === 'reset' || a === 'reset-do'){
    const notes = Object.keys(plan.booked).map(cid => { const c = CARDS[cid], bd = plan.booked[cid];
      return dayById(bd).slot.card === cid ? null : ticketNote(c, slotDays().find(x => x.slot.card === cid) || null); }).filter(Boolean);
    if (a === 'reset' && (notes.length || shared())){
      if (shared()) notes.unshift('恢复推荐会改两个人看到的行程（已逛过、登记的票和勾选不变）。');
      b.hidden = true;
      b.insertAdjacentHTML('afterend', '<div class="cf" role="group" aria-label="确认恢复推荐方案">'+notes.map(t => '<p class="ck w-verify"><b>'+(t.startsWith('恢复推荐会改') ? '共用' : '票')+'</b>'+esc(t)+'</p>').join('')
        + '<button type="button" class="btn" data-act="reset-do">仍然恢复推荐方案</button><button type="button" class="btn ghost" data-act="cancel-reset">取消</button></div>');
      return b.parentElement.querySelector('[data-act="reset-do"]').focus();
    }
    return commit(() => { plan.days = {}; plan.opts = {}; plan.via = {}; }, '已恢复推荐方案（已逛过、登记的票和勾选不变）', {kind:'online', whole:['days','opts','groups','booked']});
  }
  if (a === 'cancel-reset'){ const cf = b.closest('.cf'), r = cf.parentElement.querySelector('[data-act="reset"]'); cf.remove(); r.hidden = false; r.focus(); return; }
  if (a === 'base-ack'){ saveBase(currentBase()); baseNotes = []; const key = focusKey(b); route(true); restoreFocus(key); return toast('已知道推荐方案的更新', false); }
  if (a === 'book'){ const c = CARDS[b.dataset.card], d = dayById(b.dataset.day);
    return commit(() => { plan.booked[c.id] = d.id; }, '已登记「'+c.name+'」票面 '+d.date+'（'+keptAt()+'）', {kind:'checked'}); }
  if (a && a.startsWith('io-')) return ioAction(a, b);
  if (a && (a.startsWith('sync-') || a === 'mig-apply')) return syncAction(a, b);
  if (a === 'toggle-swap'){
    const panel = $('#swap'), open = panel.hidden;
    panel.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
    b.textContent = open ? '收起' : '换活动';
    // Keep the picker state across in-place renders, without adding a Back step.
    history.replaceState(history.state, '', location.hash.replace(/-swap$/, '')+(open ? '-swap' : ''));
    if (open) b.closest('.day-actions').scrollIntoView({block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
    return;
  }
  if (a === 'cancel'){ const cf = b.closest('.cf'); const btn = cf.parentElement.querySelector('[data-act="pick"],[data-act="place"]'); cf.remove(); if (btn){ btn.hidden = false; btn.focus(); } return; }
  if (a === 'pick' || a === 'place'){
    const ch = placeChoices(b.dataset.card, b.dataset.day, a === 'pick');
    if (!ch) return;
    // only when nothing needs saying; a card that takes a ticket (in or out) is still checked against
    // the tickets as seen, since one may have been registered on the other phone meanwhile
    const tk = CARDS[b.dataset.card].ticket || cardOf(dayById(b.dataset.day)).ticket;
    if (!ch.length) return doPlace('set', b.dataset.card, b.dataset.day, null, tk ? 'checked' : 'plain');
    b.hidden = true;
    b.insertAdjacentHTML('afterend', confirmHTML(b.dataset.card, b.dataset.day, ch));
    b.parentElement.querySelector('.cf button').focus();
    return;
  }
  if (a === 'do') return doPlace(b.dataset.op, b.dataset.card, b.dataset.day, b.dataset.src);
  if (a === 'preset-apply') return applyPreset(b.dataset.preset, b.dataset.opt);
  if (a === 'booked-clear'){ const c = CARDS[b.dataset.card];
    return commit(() => { delete plan.booked[c.id]; }, '已取消「'+c.name+'」的中签登记（只改网页，不影响实际的票）', {kind:'checked'}); }
  if (a === 'opt' && b.tagName === 'BUTTON'){
    const c = CARDS[b.dataset.card], o = c.opts.find(x => x.id === b.dataset.opt);
    return commit(() => { (plan.opts[c.id] ||= {})[o.id] = false; }, '已取消「'+o.label+'」');
  }
}
function onChange(e){
  const t = e.target;
  if (t.dataset.checkKey){
    const key = t.dataset.checkKey, on = t.checked;
    // the shared store answers later (a promise of {ok, pending} or {readonly}); this device's at once
    const failed = e => { sync.failed = e && (e.code || e.message) || '出错'; refreshPlan(); rerender(); renderSync(false); toast('勾选没存上（'+sync.failed+'）', false); };
    const result = r => {
      if (r && r.readonly){ done = store.ticks; document.querySelectorAll('input[data-check-key="'+CSS.escape(key)+'"]').forEach(x => { x.checked = !!done[key]; });
        refreshTiles(); return toast('现在只能看：'+(r.readonly === true ? '共用方案还没读到' : r.readonly)+'。', false); }
      if (r && r.pending) r.pending.then(() => { if (sync.failed){ sync.failed = null; renderSync(false); } }, failed);
    };
    let r;
    try { r = store.tick(key, on); } catch(e){ failed(e); return; }
    if (r && typeof r.then === 'function') r.then(result, failed);
    else { result(r); if (r && r.readonly) return; }
    done = store.ticks;
    if (shared()) done = {...done, [t.dataset.checkKey]: t.checked || undefined};
    document.querySelectorAll('input[data-check-key="'+CSS.escape(t.dataset.checkKey)+'"]').forEach(x => { x.checked = t.checked; });
    refreshTiles();
    return;
  }
  if (t.dataset.act === 'opt'){
    const c = CARDS[t.dataset.card], o = c.opts.find(x => x.id === t.dataset.opt);
    return commit(() => {
      const po = plan.opts[c.id] ||= {};
      if (o.group) c.opts.filter(x => x.group === o.group).forEach(x => { po[x.id] = x.id === o.id; });
      else po[o.id] = t.checked;
    }, (o.group || t.checked ? '已选「' : '已取消「')+o.label+'」');
  }
  if (t.id === 'io-file' && t.files && t.files[0]){
    const fr = new FileReader();
    fr.onload = () => { io.text = String(fr.result); io.res = parseImport(io.text); io.checked = io.text; io.inBooked = io.inVisited = false; renderPlanIO(); };
    fr.readAsText(t.files[0]); return;
  }
  if (['io-visited','io-inbooked','io-invisited'].includes(t.dataset.act)){
    const inp = $('#io-in'); if (inp) io.text = inp.value;
    if (t.dataset.act === 'io-visited') io.visited = t.checked;
    if (t.dataset.act === 'io-inbooked') io.inBooked = t.checked;
    if (t.dataset.act === 'io-invisited') io.inVisited = t.checked;
    const key = focusKey(t); renderPlanIO(); restoreFocus(key); return;
  }
  if (['mig-booked','mig-visited','mig-tick'].includes(t.dataset.act)){
    if (t.dataset.act === 'mig-booked') mig.inBooked = t.checked;
    if (t.dataset.act === 'mig-visited') mig.inVisited = t.checked;
    if (t.dataset.act === 'mig-tick'){ mig.ticks[t.dataset.key] = t.checked; return; }
    // the ticket notes follow which tickets would be kept: show the preview again, focus back on the box
    rerender(focusKey(t)); return;
  }
  if (t.dataset.act === 'preset-pick' || t.dataset.act === 'preset-won'){
    const ps = presetSt(t.dataset.preset);
    if (t.dataset.act === 'preset-pick'){ if (ps.id !== t.dataset.opt) ps.won = false; ps.id = t.dataset.opt; } else ps.won = t.checked;
    const key = focusKey(t); route(true); restoreFocus(key); return;
  }
  if (t.dataset.act === 'visit'){
    const tag = t.dataset.tag;
    return commit(() => { if (t.checked) plan.visited[tag] = t.dataset.day; else delete plan.visited[tag]; },
      (t.checked ? '已标记逛过：' : '已取消标记：')+TAGS[tag].label);
  }
}
/* ----- shared with the family (cloud.js) ----- */
// Signed in with a Google account on the family list, the plan and the ticks live in Firestore
// (trip/plan, trip/ticks) and both parents see the same thing. This device's own plan (jp27-plan,
// jp27-todo) stays as it was: signing out goes back to it, and nothing is uploaded until asked.
// cloud.js does the Firebase part; the rules about what a change may do stay here.
const CLOUD_API = 2, MIRROR_KEY = 'jp27-cloud-cache', JOINED_KEY = 'jp27-cloud-joined', FORMAT = 1;
// auth: off (no cloud.js) · out · checking · guest · unreachable · denied · member
// phase (member): wait (no data yet) · empty (no shared plan yet) · choose (this device differs) · live
const sync = {auth:'off', phase:'wait', user:null, cloud:null, data:null, mirror:false, failed:null, lastSync:null,
  expect:null, why:'', loadErr:null};
const readOnly = () => shared() && !!sync.why;
const readJSON = k => { try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } };
const writeJSON = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch(e){} };
// ticks this version knows: plain to-dos and appendix checklist items (old index keys never go up)
const knownTick = k => D.todo.some(t => todoKey(t) === k) || allChecks().some(x => x.id === k);
const ticksOf = t => Object.fromEntries(own(t && t.items).filter(([k, v]) => v === true).map(([k]) => [k, true]));
// Records this version cannot read (a card, branch or layout it doesn't know, a wrong type): a change
// touching one is refused (update the page first) so it is never overwritten by mistake; other records stay editable.
function unknownIn(raw, ch, whole){
  const out = new Set(), w = new Set(whole || []), sec = k => isObj(raw && raw[k]) ? raw[k] : {};
  const keys = k => w.has(k) ? Object.keys(sec(k)) : Object.keys(ch[k] || {});
  const presets = D.cards.presets || [];
  keys('days').forEach(id => { const r = sec('days')[id]; if (r === undefined) return;
    if (!isObj(r) || Object.keys(r).some(k => !['card','via'].includes(k)) || (r.card !== undefined && !aliasCard(r.card))
      || (r.via !== undefined && !presets.some(x => x.id === r.via)) || !dayById(id)) out.add((dayById(id) || {date:id}).date); });
  keys('booked').forEach(k => { const v = sec('booked')[k]; if (v !== undefined && (!aliasCard(k) || typeof v !== 'string' || !dayById(v))) out.add('票'); });
  keys('visited').forEach(k => { const v = sec('visited')[k]; if (v !== undefined && (!TAGS[k] || typeof v !== 'string' || !dayById(v))) out.add('已逛过'); });
  ['opts','groups'].forEach(k => keys(k).forEach(cid => { const m = sec(k)[cid]; if (m === undefined) return;
    const c = CARDS[aliasCard(cid)];
    if (!c || !isObj(m) || own(m).some(([x, v]) => k === 'opts' ? !c.opts.some(o => o.id === x && !o.group) || typeof v !== 'boolean'
      : !c.opts.some(o => o.group === x && o.id === v))) out.add('「'+(c ? c.name : cid)+'」的支线'); }));
  return [...out];
}
// a change also clears the old keys a renamed card's choices were read from
function withAliases(ch, src){
  const o = JSON.parse(JSON.stringify(ch));
  ['booked'].forEach(sec => own(ch[sec]).forEach(([cid]) => (src[sec][cid] || []).filter(k => k !== cid).forEach(k => { o[sec][k] = null; })));
  ['opts','groups'].forEach(sec => own(ch[sec]).forEach(([cid, m]) => (src[sec][cid] || []).filter(k => k !== cid).forEach(k => {
    own(m).forEach(([x]) => { ((o[sec][k] ||= {}))[x] = null; }); })));
  return o;
}
function cloudStore(){
  const raw = () => sync.data && sync.data.plan || emptyState();
  return {kind:'cloud', where:'家里共用的方案里', notes:[],
    get state(){ return raw(); }, get ticks(){ return ticksOf(sync.data && sync.data.ticks); },
    apply(ch, o){
      if (sync.why) return {readonly: sync.why};
      if (!sync.cloud) return {readonly: '还没连上'};
      const check = (p, t) => {
        if (!p || p.v !== FORMAT) return {unknown: ['共用方案的格式']};
        const unk = unknownIn(p, ch, o.guard && o.guard.whole ? Object.keys(o.guard.whole) : null);
        if (unk.length) return {unknown: unk};
        const why = guardFails(sanitize(p).state, o.guard);
        if (why) return {conflict: why};
        const on = (o.ticksOff || []).filter(k => t && t.items && t.items[k] === true);
        return on.length ? {conflict: ['勾选']} : null;
      };
      const r = sanitize(raw());
      sync.expect = canon(applyState(r.state, ch));
      return sync.cloud.apply(withAliases(ch, r.src), {kind:o.kind, check});
    },
    tick(key, on){
      if (sync.why || !sync.cloud) return {readonly: sync.why || '还没连上'};
      return sync.cloud.apply({ticks:{[key]: on ? true : null}}, {kind:'plain'});
    }
  };
}
// the page's quick copy of the shared plan, for showing it straight away next time (read-only until
// connected); only for the account that was confirmed on the list
const readMirror = () => { const m = readJSON(MIRROR_KEY); return isObj(m) && m.v === FORMAT && isObj(m.plan) ? m : null; };
function useStore(next, quiet){
  const was = store;
  store = next; undoRec = null;   // a change of source drops the undo step
  refreshPlan();
  if (was !== next || !quiet) rerender();
}
let cloudSt = null;
const goCloud = () => useStore(cloudSt ||= cloudStore());
const goLocal = () => { sync.why = ''; if (store !== local) useStore(local); };
function onAuth(a){
  sync.auth = a.state; sync.user = a.user || null; sync.loadErr = a.error || null; sync.offlineMember = !!a.offline;
  if (['out','guest','denied'].includes(a.state)){ writeJSON(MIRROR_KEY, null); sync.data = null; sync.phase = 'wait'; goLocal(); }
  else if (a.state === 'checking' || a.state === 'unreachable'){
    const m = readMirror();
    if (m && sync.user && m.uid === sync.user.uid && m.member){
      sync.data = {plan:m.plan, ticks:m.ticks, pending:false, fromCache:true}; sync.lastSync = m.at || null; sync.mirror = true;
      sync.why = a.state === 'checking' ? '正在连上家里的方案，先显示上次的副本' : '连不上（'+(a.error || '网络')+'），先显示上次的副本';
      goCloud();
    } else goLocal();
  }
  renderSync(true);
}
const joinedHere = uid => { const j = readJSON(JOINED_KEY); return isObj(j) && j[uid] === true; };
const markJoined = uid => { const j = readJSON(JOINED_KEY); writeJSON(JOINED_KEY, {...(isObj(j) ? j : {}), [uid]: true}); };
function onData(d){
  // nothing in this phone's copy while offline says nothing about the shared plan: keep what is showing
  // (the quick copy from last time, if that is what is up)
  if (!d.plan && d.fromCache){ renderSync(false); return; }
  const before = shared() && !sync.mirror ? {S: stateOf(plan), T: {...done}} : null;
  sync.data = d; sync.mirror = false;
  if (!d.fromCache && !d.pending) sync.lastSync = Date.now();
  if (!d.plan){ sync.phase = 'empty'; sync.why = ''; if (store !== local) useStore(local); renderSync(true); return; }
  sync.why = d.plan.v !== FORMAT ? '共用方案是更新的网页存的，刷新网页后才能改' : '';
  if (!d.pending && !d.fromCache){ writeJSON(MIRROR_KEY, {v:FORMAT, uid:sync.user.uid, member:true, plan:d.plan, ticks:d.ticks, at:sync.lastSync}); if (!sync.ready || sync.ready.length) checkReady(); }
  const uid = sync.user.uid;
  if (!joinedHere(uid)){
    if (!migrateCandidates(d).any){ markJoined(uid); sync.phase = 'live'; } else sync.phase = 'choose';
  } else sync.phase = 'live';
  if (!before){ goCloud(); renderSync(true); return; }
  // an update while shared: re-render only when something shown changed; say so unless it was this phone's own
  const r = refreshPlan(), S = r.state, moved = canon(before.S) !== canon(S), ticked = canon(before.T) !== canon(done);
  const mine = d.pending || (sync.expect !== null && sync.expect === canon(S));
  if (!d.pending) sync.expect = null;
  if (moved){
    const asked = !!document.querySelector('.cf');
    Object.values(presetUI).forEach(p => { p.won = false; });
    if (io.res){ io.res = null; io.checked = null; io.inBooked = io.inVisited = false; io.stale = true; }
    mig.ticks = {}; mig.inBooked = mig.inVisited = false;
    rerender();
    if (!mine) toast('共用行程已更新：'+changeSummary(before.S, S)+(asked ? '。请再确认一次' : ''), false);
  } else if (ticked){
    document.querySelectorAll('input[data-check-key]').forEach(x => { x.checked = !!done[x.dataset.checkKey]; });
    refreshTiles(); renderNext();
    if (!mine) toast('共用行程已更新：清单勾选', false);
  }
  renderSync(false);
}
function changeSummary(a, b){
  const pa = placed(a), pb = placed(b), out = [];
  slotDays().forEach(d => { if (pa[d.id] !== pb[d.id]) out.push(d.date+' 换成'+CARDS[pb[d.id]].name); });
  if (canon(a.opts) !== canon(b.opts) || canon(a.groups) !== canon(b.groups)) out.push('支线');
  if (canon(a.booked) !== canon(b.booked)) out.push('登记的票');
  if (canon(a.visited) !== canon(b.visited)) out.push('已逛过');
  if (!out.length && canon(a.days) !== canon(b.days)) out.push('Museum 换日的记录');
  return out.length > 3 ? out.slice(0, 3).join('、')+' 等 '+out.length+' 项' : out.join('、');
}
// the status mark beside the countdown (trip home): one short word, linking to #plan
function syncMark(){
  if (sync.auth === 'off' || sync.auth === 'out') return null;
  if (!shared()) return sync.auth === 'member' || sync.auth === 'checking' || sync.auth === 'unreachable' ? ['local', '本机方案'] : null;
  if (sync.failed) return ['fail', '保存失败'];
  if (sync.why) return ['ro', '只能看'];
  if (sync.data && sync.data.pending) return ['pend', '待同步'];
  return ['on', '家里共用'];
}
function renderSync(full){
  const el = $('#status'), m = syncMark();
  el.querySelector('.sync')?.remove();
  if (m) el.insertAdjacentHTML('beforeend', '<a class="sync s-'+m[0]+'" href="#plan">'+m[1]+'</a>');
  offlineBanner();
  if (full) rerender();
}
// Offline editing needs: this browser keeps Firestore's copy, the SDK modules are saved, and this account's
// shared plan was opened here before. Shown on #plan.
async function checkReady(){
  const miss = [];
  const ps = sync.cloud ? sync.cloud.persistence : 'no';
  if (ps === 'no') miss.push('这个浏览器没能存离线数据（可能是存储空间不够或被关），改动只在这个页面里，要等同步完再关');
  else if (ps !== 'yes') miss.push('还没确认这个浏览器能存离线数据，改动要在这个页面等到同步完');
  try { const c = 'caches' in window && await caches.open('jp27-sdk');
    if (!c || !(await Promise.all((sync.sdk || []).map(u => c.match(u)))).every(Boolean) || !(sync.sdk || []).length) miss.push('登录用的程序还没存好'); }
  catch(e){ miss.push('登录用的程序还没存好'); }
  const m = readMirror();
  if (!m || !sync.user || m.uid !== sync.user.uid) miss.push('这个账号还没在这台设备上打开过家里的方案');
  const was = canon(sync.ready);
  sync.ready = miss;
  if (was !== canon(miss) && location.hash === '#plan') rerender();
}
// what this device would bring into the shared plan: its choices as an import, and ticks the family lacks
const mig = {open:false, inBooked:false, inVisited:false, ticks:{}};
function migrateCandidates(d){
  const cloudView = sanitize((d || sync.data).plan || emptyState()).view, keep = plan;
  plan = local ? viewOf(local.state) : emptyView();
  const text = JSON.stringify(exportObj(true));
  plan = cloudView;
  const r = parseImport(text);
  const famTicks = ticksOf((d || sync.data).ticks);
  const ticks = Object.keys(localTodo).filter(k => localTodo[k] === true && knownTick(k) && !famTicks[k]);
  const x = r.errors.length ? null : importDiff(r, mig.inBooked, mig.inVisited);
  plan = keep;
  return {r, x, ticks, any: !!ticks.length || !!(x && (x.days.length || x.opts.length || x.bookDiff || x.visDiff))};
}
const tickName = k => { const t = D.todo.find(t => todoKey(t) === k); if (t) return clause(t); const c = allChecks().find(x => x.id === k); return c ? c.text : k; };
function localSummary(){
  const S = local.state, n = Object.keys(S.days).filter(id => S.days[id].card).length, o = Object.keys(S.opts).length + Object.keys(S.groups).length;
  const b = Object.keys(S.booked).length, t = Object.keys(localTodo).filter(k => localTodo[k] === true && knownTick(k)).length;
  if (!n && !o && !b && !t) return '这台设备没有自己的选择和勾选，会以推荐方案开始。';
  return '会用这台设备的方案开始：'+[n && n+' 天自己选的活动', o && o+' 张卡的支线', b && b+' 张登记的票', t && t+' 个清单勾选'].filter(Boolean).join('、')+'。';
}
function shareBlock(){
  const u = sync.user, who = u ? '<p class="small">账号：'+esc(u.email || u.name || u.uid)+'</p>' : '';
  const out = '<button type="button" class="btn sm ghost" data-act="sync-out">退出登录</button>';
  let h = '<div class="blk" id="share"><div class="lbl">和家里人共用 <span class="en">SHARE</span></div>';
  const note = '<p class="small">同一个浏览器里的「家里的饭」用同一个登录：这边登录或退出，那边也跟着。</p>';
  if (sync.auth === 'off') h += '<p class="small">'+(sync.loadErr ? '共用功能这次没载入（'+esc(sync.loadErr)+'），先用这台设备的方案；有网时刷新一次。' : '正在载入共用功能…')+'</p>';
  else if (sync.auth === 'out') h += '<p>登录家里名单上的 Google 账号，两个人就看到同一份行程：换卡、支线、登记的票、已逛过和清单勾选都同步。这台设备现在的方案留着，退出登录就回到它。</p>'
    + '<div class="pa"><button type="button" class="btn" data-act="sync-in">用 Google 登录</button></div>'+note;
  else if (sync.auth === 'checking' && !shared()) h += who+'<p class="small">正在确认是不是家里人…</p><div class="pa">'+out+'</div>';
  else if (sync.auth === 'guest') h += who+'<p>这个账号还不在家里的名单里。把下面的编号发给管理的人，加进去之后刷新：</p><p><code class="uid">'+esc(u.uid)+'</code></p>'
    + '<div class="pa"><button type="button" class="btn sm" data-act="sync-uid">复制编号</button>'+out+'</div>';
  else if (sync.auth === 'denied') h += who+'<p>读家里的方案被拒了（可能已经不在名单里）。现在显示这台设备自己的方案。</p><div class="pa">'+out+'</div>';
  else if (sync.auth === 'unreachable' && !shared()) h += who+'<p>连不上，查不了家里的名单（'+esc(sync.loadErr || '')+'）。现在显示这台设备自己的方案；有网时刷新。</p><div class="pa">'+out+'</div>';
  else if (sync.phase === 'empty') h += who+'<p>家里还没有共用的行程。'+esc(localSummary())+'</p><p class="small">点了才会上传；另一台手机登录后可以选用家里的，或者把它自己的选择迁移进来。</p>'
    + '<div class="pa"><button type="button" class="btn" data-act="sync-create">用这台设备的方案创建共用行程</button>'+out+'</div>';
  else if (sync.phase === 'wait' && !shared()) h += who+'<p class="small">正在读家里的方案…</p>';
  else {
    const m = syncMark();
    h += who+'<p><b>'+esc(m ? m[1] : '家里共用')+'</b>'+(sync.why ? '：'+esc(sync.why) : '')
      + (sync.lastSync ? '<span class="small"> · 上次同步 '+stamp(sync.lastSync)+'</span>' : '')+'</p>'
      + (sync.failed ? '<p class="ck w-block"><b>没存上</b>'+esc(sync.failed)+'：页面已回到家里方案里存好的样子。</p>' : '')
      + (sync.phase === 'choose' ? chooseBlock() : '')
      + (sync.signingOut ? '<div class="cf"><p class="ck w-verify"><b>待同步</b>还有改动没传上去：可以等它同步完再退出；'+(sync.cloud && sync.cloud.persistence === 'yes' ? '现在退出，这些改动等这个账号下次在这台设备登录、有网时再传。' : '这个浏览器现在没有离线副本，现在退出这些改动会丢。')+'</p><button type="button" class="btn" data-act="sync-out-wait">等同步完再退出</button><button type="button" class="btn ghost" data-act="sync-out-now">现在退出</button></div>' : '')
      + (sync.offlineMember ? '<p class="small">现在断网，先按这台设备上次确认的名单用；联网后会再确认一次。</p>' : '')
      + (sync.ready ? '<p class="small">断网时：'+(sync.ready.length ? '只能看（'+esc(sync.ready.join('；'))+'）' : '也能换卡、交换、勾选和撤销，联网后同步；Museum 换日、导入、恢复推荐要联网')+'。</p>' : '')
      + '<div class="pa">'+out+'</div>'
      + '<p class="small">退出登录后显示这台设备原来的方案；家里的方案在退出后不显示。</p>';
  }
  return h+'</div>';
}
function chooseBlock(){
  const c = migrateCandidates();
  if (!c.any) return '';
  let h = '<div class="pnote"><p><b>这台设备的方案和家里的有差异。</b>现在显示的是家里的方案；这台设备原来的方案还留着（退出登录就回到它）。</p>'
    + '<div class="pa"><button type="button" class="btn sm" data-act="sync-family">用家里的</button>'
    + '<button type="button" class="btn sm ghost" data-act="sync-mig" aria-expanded="'+mig.open+'">查看并迁移本机选择</button></div></div>';
  if (!mig.open) return h;
  const {r, x, ticks} = c;
  if (!x) return h+'<ul class="warns">'+r.errors.map(t => '<li class="w-block"><b>不能迁移</b><span>'+esc(t)+'</span></li>').join('')+'</ul>';
  h += '<div class="blk"><div class="lbl">迁移预览 <span class="en">MIGRATE</span></div><p class="small">按这台设备的方案改家里的方案（会改两个人看到的行程）。</p>'
    + (x.days.length ? '<ul class="places">'+x.days.map(y => '<li class="place"><div class="pl"><b>'+y.d.date+' '+esc(y.d.dow)+'</b><span>'+esc(y.cur.name)+' → <b>'+esc(y.nxt.name)+'</b></span></div></li>').join('')+'</ul>' : '<p class="small">活动安排一样。</p>')
    + (x.opts.length ? '<p class="small">支线变化 '+x.opts.length+' 项：'+esc(x.opts.map(y => y.c.name+'「'+y.x.label+'」'+(y.on ? '选上' : '取消')).join('，'))+'。</p>' : '')
    + (x.bookDiff ? '<label class="opt"><input type="checkbox" data-act="mig-booked"'+(mig.inBooked ? ' checked' : '')+'><span>也用这台设备登记的票<small>这台设备：'+esc(Object.entries(r.booked || {}).map(([k, v]) => CARDS[k].name+' '+dayById(v).date).join('、') || '无')+'；家里：'+esc(Object.entries(plan.booked).map(([k, v]) => CARDS[k].name+' '+dayById(v).date).join('、') || '无')+'。</small></span></label>' : '')
    + (x.visDiff ? '<label class="opt"><input type="checkbox" data-act="mig-visited"'+(mig.inVisited ? ' checked' : '')+'><span>也用这台设备的“已逛过”</span></label>' : '')
    + (x.notes.length ? '<ul class="warns">'+x.notes.map(t => '<li class="w-verify"><b>票</b><span>'+esc(t)+'</span></li>').join('')+'</ul>' : '')
    + (ticks.length ? '<p class="small">这台设备勾过、家里还没勾的（默认不加）：</p>'+ticks.map(k => '<label class="opt"><input type="checkbox" data-act="mig-tick" data-key="'+esc(k)+'"'+(mig.ticks[k] ? ' checked' : '')+'><span>'+esc(tickName(k))+'</span></label>').join('') : '')
    + '<div class="pa"><button type="button" class="btn" data-act="mig-apply">迁移这些</button></div></div>';
  return h;
}
function migrateApply(){
  const c = migrateCandidates(), {r, x} = c;
  if (!x) return;
  const bookIn = x.bookDiff && mig.inBooked, visIn = x.visDiff && mig.inVisited;
  const ticks = Object.fromEntries(c.ticks.filter(k => mig.ticks[k]).map(k => [k, true]));
  const uid = sync.user.uid;
  commit(() => {
    plan.days = {}; plan.via = {};
    slotDays().forEach(d => { if (r.final[d.id] !== d.slot.card) plan.days[d.id] = r.final[d.id]; });
    plan.opts = {};
    Object.entries(r.optsFinal).forEach(([cid, o]) => { const cc = CARDS[cid];
      cc.opts.forEach(y => { if (!!y.on !== o[y.id]) (plan.opts[cid] ||= {})[y.id] = o[y.id]; }); });
    if (bookIn) plan.booked = r.booked;
    if (visIn) plan.visited = r.visited;
  }, '已把这台设备的选择迁移进家里的方案', {kind:'online', noUndo:true, ticks, whole:['days','opts','groups','booked', ...(visIn ? ['visited'] : [])],
    after: () => { markJoined(uid); sync.phase = 'live'; mig.open = false; mig.ticks = {}; rerender(); }});
}
async function syncAction(a, b){
  const cl = sync.cloud;
  if (a === 'sync-in'){ try { await cl.signIn(); } catch(e){ if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') toast('没登录上（'+(e.code || e.message)+'）', false); } return; }
  if (a === 'sync-out'){ if (sync.data && sync.data.pending && shared()){ sync.signingOut = true; return rerender(); } return cl.signOut(); }
  if (a === 'sync-out-now'){ sync.signingOut = false; return cl.signOut(); }
  if (a === 'sync-out-wait'){ toast('等改动同步完就退出…', false); try { await cl.waitForSync(); } catch(e){} sync.signingOut = false; return cl.signOut(); }
  if (a === 'sync-uid'){ const t = sync.user.uid; if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => toast('已复制编号', false), () => {}); return; }
  if (a === 'sync-create'){
    b.disabled = true;
    const seed = {plan: JSON.parse(JSON.stringify(local.state)), ticks: Object.fromEntries(Object.keys(localTodo).filter(k => localTodo[k] === true && knownTick(k)).map(k => [k, true]))};
    try { const r = await cl.create(seed); if (r.created) markJoined(sync.user.uid); toast(r.created ? '已创建家里共用的行程' : '家里已经有共用的行程了：用家里的，或者把这台设备的选择迁移进去', false); }
    catch(e){ b.disabled = false; toast('没创建成功（'+(e.code || e.message)+'）：要联网，再试一次', false); }
    return;
  }
  if (a === 'sync-family'){ markJoined(sync.user.uid); sync.phase = 'live'; mig.open = false; rerender(); return toast('用家里的方案', false); }
  if (a === 'sync-mig'){ mig.open = !mig.open; return rerender(); }
  if (a === 'mig-apply') return migrateApply();
}
// load cloud.js after the page is up; the offline copy is saved only once it came and speaks the same API
// cloudReady: cloud.js came and speaks the same API (the offline copy is saved only then); connecting is separate
let cloudReady = Promise.resolve(false);
function startCloud(){
  const mod = import('./cloud.js?api='+CLOUD_API).then(m => {
    if (m.CLOUD_API === CLOUD_API) return m;
    sync.loadErr = '网页版本还没更新完，稍后刷新'; renderSync(true); return null;
  }, e => { sync.loadErr = e.message || '网络'; renderSync(true); return null; });
  cloudReady = mod.then(m => !!m);
  mod.then(m => m && m.connect({onAuth: a => safely(() => onAuth(a)), onData: d => safely(() => onData(d)),
    knownMember: uid => { const mr = readMirror(); return !!(mr && mr.uid === uid && mr.member); }}).then(cl => {
    sync.cloud = cl; sync.sdk = m.SDK_URLS || [];
    // have sw.js keep the SDK modules, so the shared plan also opens (and takes changes) offline next time;
    // on a first visit the service worker takes control only later
    warmSdk();
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('controllerchange', warmSdk);
    if (cl.persisted) cl.persisted.then(checkReady);
    checkReady();
    if (sync.auth === 'off'){ sync.auth = 'out'; renderSync(true); }
  }, e => { sync.auth = 'off'; sync.loadErr = '登录服务没载入（'+(e.message || '网络')+'）'; renderSync(true); }));
  return cloudReady;
}
// sw.js answers on the port once every module is saved; then the offline status on #plan is checked again
function warmSdk(){
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!sw || !(sync.sdk || []).length) return;
  const ch = new MessageChannel();
  ch.port1.onmessage = () => { ch.port1.close(); checkReady(); };
  sw.postMessage({type:'jp27-sdk', urls: sync.sdk}, [ch.port2]);
}
// a render error from shared data: offer the recommended plan for now (read-only) or a fresh connection
function safely(fn){
  try { fn(); }
  catch(err){
    show('trip');
    $('#v-trip').innerHTML = '<p class="empty">共用方案显示出错（'+esc(err.message)+'）。这台设备原来的方案没有动。<br><button type="button" class="btn" id="cloud-rec">这次先看推荐方案</button> <button type="button" class="btn ghost" id="cloud-again">重新连接共用方案</button></p>';
    $('#cloud-rec').addEventListener('click', () => { sync.why = '这次先看推荐方案，只能看'; cloudSt = null; store = {kind:'cloud', where:'家里共用的方案里', notes:[], state:emptyState(), ticks:{}, apply: () => ({readonly: sync.why}), tick: () => ({readonly: sync.why})}; refreshPlan(); rerender(); });
    $('#cloud-again').addEventListener('click', () => { writeJSON(MIRROR_KEY, null); location.reload(); });
  }
}
// re-render the current page in place: scroll, open branch summary and focus stay where they were
function rerender(key){
  if (!D || !store) return;
  const a = document.activeElement, k = key !== undefined ? key : focusKey(a), id = a && a.id && a !== document.body ? a.id : null;
  const sel = a && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
  route(true);
  const v = [...document.querySelectorAll('.view')].find(x => !x.hidden);
  const el = (k && v && v.querySelector(k+':not([disabled])')) || (id && document.getElementById(id));
  if (el){ el.focus({preventScroll:true}); if (sel && 'setSelectionRange' in el) try { el.setSelectionRange(...sel); } catch(e){} }
  else if (key !== undefined) restoreFocus(null);
}
function boot(){
  status();
  D.cards.cards.forEach(c => { CARDS[c.id] = c; });
  TAGS = dict(D.cards.tags); D.cards.aliases = dict(D.cards.aliases);
  D.apx.forEach(a => a.parts.forEach(p => { APX[p.id] = {p, a}; APX_ORDER.push(p.id); }));
  local = store = localStore(); refreshPlan();
  // for the local test scripts (.dev/): read-only peeks at the plan and the state helpers
  window.__trip = {get plan(){ return plan; }, get state(){ return store.state; }, get kind(){ return store.kind; }, get done(){ return done; },
    get sync(){ return {auth: sync.auth, phase: sync.phase, why: sync.why, ready: sync.ready, persistence: sync.cloud ? sync.cloud.persistence : null}; }, sanitize, guardFails, stateOf, viewOf, diffState, applyState};

  window.addEventListener('hashchange', () => route());
  // in-page links: set the hash directly so navigation never depends on a <base> URL
  document.addEventListener('click', e => {
    const l = e.target.closest('a[href^="#"]');
    if (!l){ onAction(e); return; }
    if (e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    const h = l.getAttribute('href');
    if (l.dataset.bq != null) bq = l.dataset.bq;
    if (location.hash === h) route();
    else if (isStop(h) || l.hasAttribute('data-return') || (isStop(location.hash) && h.startsWith('#map-'))) startVisit(l,h);
    else location.hash = h;
  });
  document.addEventListener('change', onChange);
  addEventListener('scroll', onInfoScroll, {passive:true});
  addEventListener('resize', onInfoScroll, {passive:true});
  document.addEventListener('input', e => { if (e.target.id === 'io-in'){ io.text = e.target.value; if (io.text !== io.checked) ioInvalidate(); } });
  $('#v-info').addEventListener('click', e => {
    if (!e.target.closest('.legacy-ok')) return;
    local.clearLegacy();
    e.target.closest('.legacy').remove();
  });
  route();
  startCloud();
  addEventListener('pageshow', refreshDate);
  document.addEventListener('visibilitychange', refreshDate);
  setInterval(refreshDate, 60000);
}
/* ----- offline copy (sw.js) ----- */
// sw.js marks what it served from its saved copy (x-jp27-from-cache) and when that copy was saved
// (x-jp27-saved); the page goes by those headers, never by navigator.onLine
let src = [], flaky = false;
const DATA = ['days','cards','books','base','info','atlas'];
const coreCache = async () => { const n = (await caches.keys()).filter(k => k.startsWith('jp27-core-')).pop(); return n && caches.open(n); };
// while a new version's copy is still filling up, sw.js keeps the earlier one: the newest copy with every file
async function savedCache(){
  for (const n of (await caches.keys()).filter(k => k.startsWith('jp27-core-')).reverse()){
    const c = await caches.open(n), list = await c.match('jp27-core.json');
    if (list && (await Promise.all((await list.json()).map(u => c.match(u, {ignoreSearch:true})))).every(Boolean)) return c;
  }
  return null;
}
const stamp = t => { const d = new Date(t); return (d.getMonth()+1)+'/'+d.getDate()+' '+pad(d.getHours())+':'+pad(d.getMinutes()); };
function offlineBanner(){
  const cached = src.filter(x => x.cache), el = $('#offline');
  // the shared plan from this phone's copy (no connection): when it was last in sync
  const cloudOff = shared() && sync.data && sync.data.fromCache;
  const ls = cloudOff ? '家里方案上次同步 '+(sync.lastSync ? stamp(sync.lastSync) : '未知') : '';
  if (!cached.length){ el.hidden = !ls; if (ls) el.textContent = ls+'（现在连不上，改动联网后同步）。'; return; }
  const times = cached.map(x => Date.parse(x.saved)).filter(n => !isNaN(n));
  const at = times.length ? stamp(Math.min(...times)) : '之前';
  el.textContent = (flaky ? '网络不稳，这次显示的是 '+at+' 保存的版本。'+(ls ? ls+'。' : '')+'有网时刷新一次。'
    : cached.length === src.length ? '离线版本 · 保存于 '+at+(ls ? ' · '+ls : '')+'。地图和官方链接要有网络才能打开。'
    : '网络不稳，部分资料来自 '+at+' 保存的版本。'+(ls ? ls+'。' : '')+'有网时刷新一次。');
  el.hidden = false;
}
// 可离线 once every file sw.js lists is saved; 正在保存 until then (first visit)
async function offlineMark(){
  let all = false;
  try {
    const c = await coreCache(), list = c && await c.match('jp27-core.json');
    if (list) all = (await Promise.all((await list.json()).map(u => c.match(u, {ignoreSearch:true})))).every(Boolean);
  } catch(e){ return; }
  const el = $('#status');
  el.querySelector('.off')?.remove();
  el.insertAdjacentHTML('beforeend', '<span class="off">'+(all ? '可离线' : '正在保存离线版本')+'</span>');
}
if ('serviceWorker' in navigator && 'caches' in window) addEventListener('load', () => {
  navigator.serviceWorker.register('sw.js').then(() => {
    offlineMark();
    navigator.serviceWorker.addEventListener('controllerchange', offlineMark);
  }).catch(() => {});
});

const meta = r => ({cache: r.headers.get('x-jp27-from-cache') === '1', saved: r.headers.get('x-jp27-saved'), copy: r.headers.get('x-jp27-copy')});
const get = f => fetch('data/'+f+'.json', {cache:'no-cache'}).then(r => {
  if (!r.ok) throw new Error(f+'.json '+r.status);
  return r.json().then(j => [j, meta(r)]);
});
// Some files fresh, some from the saved copy: the two may come from different releases (fresh days.json
// naming a card the old cards.json lacks). Use the saved copy for all six, which were saved together.
// The same when all six are saved ones but from two copies (another tab saved a release meanwhile).
async function oneRelease(got){
  const all = got.every(([, m]) => m.cache);
  if (!got.some(([, m]) => m.cache) || all && new Set(got.map(([, m]) => m.copy)).size === 1 || !('caches' in window)) return got;
  try {
    const c = await savedCache(), rs = c && await Promise.all(DATA.map(f => c.match(new URL('data/'+f+'.json', location.href).href)));
    if (!rs || !rs.every(Boolean)) return got;
    if (!all) flaky = true;
    return Promise.all(rs.map(r => r.json().then(j => [j, {...meta(r), cache:true}])));
  } catch(e){ return got; }
}
// Older installed workers do not know atlas.json yet. Keep the rest of the guide usable
// during the upgrade, but never commit an incomplete set as an offline release.
Promise.all(DATA.map(f=>f==='atlas' ? get(f).catch(()=>[{}, {cache:false}]) : get(f))).then(oneRelease).then(got => {
  src = got.map(([, m]) => m);
  const [days, cards, books, base, info, atlas] = got.map(([j]) => j);
  if (!atlas.tokyo) $('.mast-map')?.setAttribute('hidden','');
  D = {days, cards, books, base, atlas, todo:info.todo, apx:info.apx, ref:info.ref, apxAliases:dict(info.aliases), hotels:info.hotels || []};
  offlineBanner();
  try {
    boot();
    // started cleanly on fresh data, and cloud.js came with the same API: this release becomes the saved offline copy
    if (atlas.tokyo && !src.some(x => x.cache) && navigator.serviceWorker && navigator.serviceWorker.controller)
      cloudReady.then(okApi => { if (okApi && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({type:'jp27-commit'}); });
  }
  catch(err){
    // a render bug or an unexpected saved plan: say so, and offer the way back to the recommended plan
    show('trip');
    $('#v-trip').innerHTML = '<p class="empty">页面显示出错（'+esc(err.message)+'）。可以清掉这台设备保存的活动选择，回到推荐方案；勾选不受影响。<br><button type="button" class="btn" id="plan-clear">清掉本机活动选择并重新载入</button></p>';
    $('#plan-clear').addEventListener('click', () => { try { localStorage.removeItem(PLAN_KEY); } catch(e){} location.reload(); });
  }
}).catch(err => {
  $('#v-trip').innerHTML = '<p class="empty">行程资料没有载入（'+esc(err.message)+'）。这台设备还没保存离线版本：连上网络打开一次就会保存。</p>';
});
})();
