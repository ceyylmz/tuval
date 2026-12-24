import { API_URL } from './config.js';
import { CATALOG, COLS, DEFAULTS, LIMITS, validateDecision } from './schema.js';
import { applyDecision, localParse, isoLocal } from './local.js';
import { el, drawBody } from './widgets.js';
import { findSpot, settle } from './grid.js';
import * as store from './store.js';
import { ADD, GENERAL, BY_TYPE } from './commands.js';

const $ = id => document.getElementById(id);
const API = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://localhost:3000' : API_URL;
const ROW = 56, GAP = 12;
const IDEAS = ['15 Ocak final sınavıma geri sayım koy', 'Bugünkü yapılacaklarım: sunum, spor, market', 'İstanbul hava durumu', '25 dakikalık pomodoro'];
let user = null, boxes = [], pending = null, targetId = null, lastId = null, awaiting = false, aiReady = false, busy = false;
const history = [];
const nodes = new Map(), ticks = new Map(), states = new Map();
const now = () => isoLocal(new Date());
const clone = o => JSON.parse(JSON.stringify(o));
const narrow = () => matchMedia('(max-width:760px)').matches;

// ---------- Çizim ----------
const shown = () => pending?.kind === 'create' ? [...boxes, pending.box] : boxes.map(b => pending?.kind === 'update' && b.id === pending.box.id ? pending.box : b);
function place(n, b) {
  const c = ($('canvas').clientWidth + GAP) / COLS;
  Object.assign(n.style, { left: b.x * c + 'px', top: b.y * (ROW + GAP) + 'px', width: b.w * c - GAP + 'px', height: b.h * (ROW + GAP) - GAP + 'px' });
}
function sizeCanvas() { $('canvas').style.height = narrow() ? '' : Math.max(0, ...shown().map(b => b.y + b.h)) * (ROW + GAP) + 'px'; }
function draw(b, focus) {
  const isPrev = pending?.box?.id === b.id, body = el('div', { class: 'body' });
  const n = el('article', { class: `box c-${b.color}${isPrev ? ' preview' : ''}${targetId === b.id ? ' target' : ''}${lastId === b.id ? ' last' : ''}`, tabIndex: 0, 'aria-label': `${b.title}, ${CATALOG[b.type].name}` }, [el('h3', { textContent: b.title }), body]);
  n.dataset.id = b.id; n.dataset.type = b.type;
  if (!isPrev) {
    n.append(el('div', { class: 'tools' }, [
      el('button', { type: 'button', textContent: '✎', title: 'İyileştir', 'aria-label': `${b.title} kutusunu iyileştir`, onclick: () => setTarget(b.id) }),
      el('button', { type: 'button', textContent: '✕', title: 'Sil', 'aria-label': `${b.title} kutusunu sil`, onclick: () => remove(b.id) })]),
    el('div', { class: 'size', title: 'Boyutlandır' }));
    n.onpointerdown = e => startDrag(e, b, n); n.onkeydown = e => keyMove(e, b, n);
  }
  n.addEventListener('focusin', () => touch(b.id));
  if (!states.has(b.id)) states.set(b.id, {});
  const t = drawBody(b, body, { now, state: states.get(b.id), save: () => { if (!isPrev) persist(); }, redraw: f => draw(b, f) });
  t ? ticks.set(b.id, t) : ticks.delete(b.id);
  place(n, b);
  const old = nodes.get(b.id); old ? old.replaceWith(n) : $('canvas').append(n);
  nodes.set(b.id, n); if (focus) n.querySelector(focus)?.focus();
  return n;
}
function drawAll() {
  nodes.clear(); ticks.clear(); $('canvas').replaceChildren();
  for (const b of shown().sort((a, b) => a.y - b.y || a.x - b.x)) draw(b);
  sizeCanvas(); $('ideas').hidden = boxes.length > 0 || !!pending;
}
const persist = () => { if (!store.saveBoxes(user, boxes)) toast('Tarayıcı kaydetmeye izin vermiyor; kutular yenileyince kaybolabilir.', { bad: true }); };
function remember() { history.push(clone(boxes)); if (history.length > 50) history.shift(); $('undo').disabled = false; }
function undo() {
  const prev = history.pop(); $('undo').disabled = !history.length;
  if (!prev) return toast('Geri alınacak bir değişiklik yok.');
  boxes = prev; if (!boxes.some(b => b.id === targetId)) setTarget(null);
  persist(); drawAll(); renderCommands(); toast('Geri aldım.');
}
// "bunu ..." komutlarının hangi kutuyu kastettiğini tutar
function touch(id) { if (lastId === id) return; lastId = id; for (const [k, n] of nodes) n.classList.toggle('last', k === id); renderCommands(); }
function changed(id, text) {
  persist(); drawAll(); if (id) { touch(id); const n = nodes.get(id); n?.classList.add('flash'); n?.scrollIntoView({ block: 'nearest' }); setTimeout(() => n?.classList.remove('flash'), 1000); }
  renderCommands(); toast(text, { action: 'Geri al', run: undo });
}
function applyLayout(fixed) { const pos = settle(boxes, fixed); for (const b of boxes) Object.assign(b, pos.get(b.id)); }

// ---------- Taşıma ve boyutlandırma ----------
function startDrag(e, b, n) {
  const size = !!e.target.closest('.size');
  if (e.button || narrow() || pending || (!size && e.target.closest('button,input,textarea,a,label'))) return;
  e.preventDefault(); n.focus({ preventScroll: true });
  const c = ($('canvas').clientWidth + GAP) / COLS, r = ROW + GAP, sx = e.clientX, sy = e.clientY, sc = $('scroll').scrollTop, o = { ...b }, start = boxes.map(x => ({ ...x }));
  n.setPointerCapture(e.pointerId); n.classList.add('drag');
  const show = () => { const pos = settle(start, b); for (const x of boxes) if (x !== b) { Object.assign(x, pos.get(x.id)); place(nodes.get(x.id), x); } sizeCanvas(); };
  let moved = false;
  const mv = ev => {
    if (!moved) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return; moved = true; remember(); }
    const dx = ev.clientX - sx, dy = ev.clientY - sy + $('scroll').scrollTop - sc;
    if (size) {
      b.w = clamp(Math.round(o.w + dx / c), LIMITS.w[0], COLS - b.x); b.h = clamp(Math.round(o.h + dy / r), ...LIMITS.h); place(n, b);
    } else {
      b.x = clamp(Math.round(o.x + dx / c), 0, COLS - b.w); b.y = Math.max(0, Math.round(o.y + dy / r));
      n.style.left = o.x * c + dx + 'px'; n.style.top = o.y * r + dy + 'px';
    }
    show();
  };
  const up = () => { n.onpointermove = n.onpointerup = n.onpointercancel = null; n.classList.remove('drag'); place(n, b); persist(); };
  n.onpointermove = mv; n.onpointerup = n.onpointercancel = up;
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function keyMove(e, b, n) {
  if (e.target !== n || pending) return;
  if (e.key === 'Delete') return remove(b.id);
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
  e.preventDefault(); remember();
  if (e.shiftKey) { b.w = clamp(b.w + d[0], LIMITS.w[0], COLS - b.x); b.h = clamp(b.h + d[1], ...LIMITS.h); }
  else { b.x = clamp(b.x + d[0], 0, COLS - b.w); b.y = Math.max(0, b.y + d[1]); }
  applyLayout(b); for (const x of boxes) place(nodes.get(x.id), x); sizeCanvas(); persist();
}

// ---------- Mesaj, onay, silme ----------
let toastT;
function toast(text, { bad, action, run, keep } = {}) {
  const t = $('toast'), [s, btn] = t.children; clearTimeout(toastT);
  t.hidden = !text; if (!text) return;
  t.classList.toggle('bad', !!bad); s.textContent = text; btn.hidden = !action; btn.textContent = action || ''; btn.onclick = run ? () => { t.hidden = true; run(); } : null;
  if (!keep) toastT = setTimeout(() => t.hidden = true, 9000);
}
function setTarget(id) {
  targetId = id; awaiting = false; if (id) touch(id); const b = boxes.find(x => x.id === id);
  $('target').hidden = !b; if (b) { $('target').textContent = `✎ ${b.title} ✕`; $('target').setAttribute('aria-label', `${b.title} kutusunu iyileştirmeyi bırak`); }
  $('msg').placeholder = b ? 'Bu kutuda ne değişsin?' : 'Ne görmek istersin?';
  for (const [k, n] of nodes) n.classList.toggle('target', k === id);
  if (b) $('msg').focus();
}
function remove(id) {
  const b = boxes.find(x => x.id === id); if (!b) return; remember();
  boxes = boxes.filter(x => x.id !== id); if (targetId === id) setTarget(null); if (lastId === id) lastId = null;
  changed(null, `“${b.title}” silindi.`);
}
function propose(p, reply) {
  pending = p; $('ask').hidden = false; toast('');
  $('askNote').textContent = reply || 'Önizleme tuvalde.';
  drawAll(); touch(p.box.id);
  nodes.get(p.box.id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function answer(yes) {
  const p = pending; if (!p) return; pending = null; $('ask').hidden = true;
  setTarget(null);
  if (yes) { remember(); boxes.push(p.box); applyLayout(p.box); lastId = p.box.id; changed(p.box.id, 'Sakladım.'); }
  else { lastId = boxes.at(-1)?.id || null; drawAll(); renderCommands(); toast('Tamam, kutuyu kaldırdım.'); }
  $('msg').focus();
}
$('yes').onclick = () => answer(true); $('no').onclick = () => answer(false);

// ---------- Niyet → karar ----------
async function call(path, body, ms) {
  let r;
  try { r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) }); }
  catch (e) { throw new Error(e.name === 'TimeoutError' ? 'Yapay zekâ zamanında yanıt vermedi.' : 'Yapay zekâya ulaşılamadı.'); }
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new Error(d?.error || 'Yapay zekâ servisi hata verdi.');
  return d;
}
async function submit(text) {
  text = text.trim(); if (!text || busy) return;
  if (pending) {
    if (/^(evet|sakla|olur|tamam)[.!]*$/i.test(text)) { $('msg').value = ''; return answer(true); }
    if (/^(hay[ıi]r|yok|istemiyorum|vazgeç)[.!]*$/i.test(text)) { $('msg').value = ''; return answer(false); }
  }
  busy = true; $('send').disabled = true; $('yes').disabled = $('no').disabled = true; toast('Düşünüyorum…', { keep: true });
  // Onay bekleyen yeni kutu varsa istek onu iyileştirir ya da yerine yenisini önerir
  const ctx = shown(), req = { text, boxes: ctx.map(({ x, y, ...b }) => b), targetId, now: now() };
  const rule = localParse(text, { ...req, lastId, awaiting });
  let note = '', d;
  try {
    let v;
    // Net düzenleme komutları anında uygulanır; yeni kutu kararını Gemini Decision verir
    if (rule.sure && (rule.action !== 'create' || rule.notice || !aiReady)) { if (local(rule, ctx)) { $('msg').value = ''; return; } v = validateDecision(rule, ctx); if (v.ok) v.notice = rule.notice; else v = null; }
    if (!v && aiReady) {
      try {
        const d = applyDecision(await call('/api/intent', { ...req, targetId: targetId || (/(^|\s)(bun|şun|on)(u|a|un|da)(\s|$)/i.test(text) ? lastId : null) }, 12000), text, { boxes: ctx, targetId, lastId, now: req.now });
        if (d.sure && local(d, ctx)) { $('msg').value = ''; return; }
        v = validateDecision(d, ctx); v.notice = d.notice; if (!v.ok) throw new Error('Karardan geçerli bir kutu çıkmadı.');
        // Model kararsız kalırsa ama kurallar isteği net anlıyorsa kuralların kararını kullan
        if (v.action === 'none' || (rule.sure && v.action !== 'create')) { const l = validateDecision(rule, ctx); if (l.ok && l.action !== 'none') v = l; } }
      catch (e) { v = null; note = e.message; }
    }
    if (!v) { v = validateDecision(rule, ctx); if (!v.ok) throw new Error(v.error); }
    d = v;
    if (user) apply(d, ctx, note);
    $('msg').value = '';
  } catch (e) { console.error(e); toast(`${note || e.message} Tuvalin olduğu gibi duruyor, yeniden deneyebilirsin.`, { bad: true }); }
  finally { busy = false; for (const id of ['send', 'yes', 'no']) $(id).disabled = false; }
}
function apply(d, ctx, note) {
  if (d.action === 'none') return toast(note ? `${note} ${d.reply}` : d.reply, { bad: !!note, keep: true });
  // Modelin cümlesi "ekledim" gibi erken konuşabilir; onay metnini arayüz yazar
  const why = d.notice || (note ? `${note} Basit modla hazırladım.` : '');
  if (d.action === 'delete') return pending?.box.id === d.id ? answer(false) : remove(d.id);
  if (d.action === 'create') {
    return offer(d.box, why);
  }
  const old = ctx.find(b => b.id === d.id), fresh = pending?.box.id === d.id;
  const box = { ...d.box, id: old.id, x: Math.min(old.x, COLS - d.box.w), y: old.y };
  if (fresh) { Object.assign(box, findSpot(boxes, box.w, box.h)); return propose({ kind: 'create', box }, why); }
  // Var olan kutudaki değişiklik sormadan uygulanır; "Geri al" ile döner
  remember(); boxes = boxes.map(b => b.id === box.id ? box : b); applyLayout(box); if (awaiting) setTarget(null); changed(box.id, note ? `${note} Basit modla değiştirdim.` : 'Değiştirdim.');
}
function offer(raw, why, at) {
  const box = { ...raw, id: 'k' + crypto.randomUUID().slice(0, 8), ...(at || findSpot(boxes, raw.w, raw.h)) };
  if (box.type === 'countdown') box.start = now();
  propose({ kind: 'create', box }, why);
}
/** Yapay zekâ gerektirmeyen komutlar: taşı, kopyala, seç, temizle, geri al. İşlendiyse true. */
function local(r, ctx) {
  if (r.action === 'undo') { pending ? answer(false) : undo(); return true; }
  if (r.action === 'clear') { if (pending) { pending = null; $('ask').hidden = true; } if (!boxes.length) { drawAll(); toast('Tuval zaten boş.'); return true; } remember(); boxes = []; setTarget(null); lastId = null; changed(null, 'Tuvali temizledim.'); return true; }
  if (!['move', 'duplicate', 'focus'].includes(r.action)) return false;
  if (pending?.box.id === r.id && r.action !== 'focus') { toast('Önce bu kutuyu saklayalım mı?', { keep: true }); return true; }
  if (pending?.box.id === r.id) { lastId = r.id; toast(r.reply.replace('seçili. ', 'seçili. “bunu … yap” diyebilirsin. '), { keep: true }); return true; }
  const b = boxes.find(x => x.id === r.id);
  if (r.action === 'focus') { setTarget(b.id); awaiting = true; toast(r.reply, { keep: true }); return true; }
  remember();
  if (r.action === 'duplicate') { const c = { ...clone(b), id: 'k' + crypto.randomUUID().slice(0, 8), ...findSpot(boxes, b.w, b.h) }; boxes.push(c); changed(c.id, 'Kopyaladım.'); return true; }
  const bottom = Math.max(...boxes.filter(x => x !== b).map(x => x.y + x.h), 0), old = b.x + ',' + b.y;
  for (const d of r.dirs) ({ left: () => b.x -= 2, right: () => b.x += 2, up: () => b.y -= 2, down: () => b.y += 2, top: () => b.y = 0, bottom: () => b.y = bottom, start: () => b.x = 0, end: () => b.x = COLS, center: () => b.x = Math.round((COLS - b.w) / 2) })[d]();
  b.x = clamp(b.x, 0, COLS - b.w); b.y = Math.max(0, b.y);
  if (old === b.x + ',' + b.y) { history.pop(); $('undo').disabled = !history.length; toast('Bu kutu zaten orada.'); return true; }
  applyLayout(b); changed(b.id, 'Taşıdım.'); return true;
}
$('composer').onsubmit = e => { e.preventDefault(); submit($('msg').value); };
$('target').onclick = () => { setTarget(null); $('msg').focus(); };
$('ideas').append(...IDEAS.map(t => el('button', { type: 'button', textContent: t, onclick: () => submit(t) })));

// ---------- Yan panel ----------
const cmd = t => el('button', { class: 'cmd', type: 'button', textContent: t, onclick: () => { $('msg').value = t; $('msg').focus(); if (matchMedia('(max-width:1000px)').matches) showPanel(false); } });
function renderCommands() {
  const b = shown().find(x => x.id === lastId), kids = [];
  if (b) kids.push(el('div', { class: 'cur' }, [el('h4', { textContent: `“${b.title}” seçili` }), ...BY_TYPE[b.type].map(cmd)]));
  kids.push(el('p', { textContent: 'Bir örneğe tıkla, istersen değiştir, sonra Gönder.' }));
  if (b) kids[1].style.marginTop = '12px';
  for (const [h, list] of [['Yeni kutu ekle', ADD], ...GENERAL]) kids.push(el('h4', { textContent: h }), ...list.map(cmd));
  $('cmds').replaceChildren(...kids);
}
const sample = type => { const c = CATALOG[type]; return clone({ type, title: c.name, color: c.color, w: c.w, h: c.h, ...DEFAULTS[type] }); };
function renderLibrary() {
  $('lib').replaceChildren(el('p', { textContent: 'Tıkla ya da tuvale sürükle.' }), el('div', { class: 'lib' }, Object.keys(CATALOG).map(type => {
    const b = sample(type), body = el('div', { class: 'body' }), art = el('div', { class: `box c-${b.color}`, inert: true }, [el('h3', { textContent: b.title }), body]); art.dataset.type = type;
    if (type === 'weather') body.append(el('div', { class: 'big', textContent: '18° ⛅' }), el('div', { class: 'sub', textContent: 'Az bulutlu' }));
    else drawBody(type === 'todo' ? { ...b, items: [{ t: 'Sunum', done: true }, { t: 'Spor', done: false }] } : type === 'countdown' ? { ...b, target: isoLocal(new Date(Date.now() + 12 * 864e5)) } : b, body, { now, state: {}, save() {}, redraw() {} });
    const t = el('button', { class: 'tile', type: 'button', draggable: true, 'aria-label': `${CATALOG[type].name} ekle` }, [el('span', { class: 'thumb' }, art), CATALOG[type].name]);
    t.onclick = () => { if (busy) return; offer(sample(type), `${CATALOG[type].name} kutusu.`); if (matchMedia('(max-width:1000px)').matches) showPanel(false); };
    t.ondragstart = e => { e.dataTransfer.setData('text/tuval', type); e.dataTransfer.effectAllowed = 'copy'; };
    return t;
  })));
}
$('scroll').ondragover = e => { if (e.dataTransfer.types.includes('text/tuval')) e.preventDefault(); };
$('scroll').ondrop = e => {
  const type = e.dataTransfer.getData('text/tuval'); if (!Object.hasOwn(CATALOG, type) || busy) return; e.preventDefault();
  const s = sample(type), r = $('canvas').getBoundingClientRect(), c = (r.width + GAP) / COLS;
  const at = { x: clamp(Math.round((e.clientX - r.left) / c - s.w / 2), 0, COLS - s.w), y: Math.max(0, Math.round((e.clientY - r.top) / (ROW + GAP) - .5)) };
  offer(s, `${CATALOG[type].name} kutusu.`, narrow() ? undefined : at);
};
function tab(lib) { $('tabLib').setAttribute('aria-selected', lib); $('tabCmd').setAttribute('aria-selected', !lib); $('lib').hidden = !lib; $('cmds').hidden = lib; $('panel').scrollTop = 0; }
$('tabCmd').onclick = () => tab(false); $('tabLib').onclick = () => tab(true);
function relayout() { for (const b of shown()) nodes.has(b.id) && place(nodes.get(b.id), b); sizeCanvas(); }
function showPanel(on) { $('panel').hidden = !on; $('panelBtn').setAttribute('aria-expanded', on); if (user) relayout(); }
$('panelBtn').onclick = () => showPanel($('panel').hidden);
$('undo').onclick = undo;

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  const rec = new SR(), mic = $('mic'); let on = false; rec.lang = 'tr-TR'; rec.interimResults = true; mic.hidden = false;
  mic.onclick = () => { try { on ? rec.stop() : rec.start(); } catch {} };
  rec.onstart = () => { on = true; $('msg').value = ''; mic.classList.add('on'); };
  rec.onresult = e => { $('msg').value = [...e.results].map(r => r[0].transcript).join(''); };
  rec.onerror = e => { if (e.error !== 'aborted') toast(e.error === 'not-allowed' ? 'Mikrofon izni verilmedi; isteğini yazabilirsin.' : 'Sesi anlayamadım, yeniden dener misin?', { bad: true }); };
  rec.onend = () => { on = false; mic.classList.remove('on'); submit($('msg').value); };
}

// ---------- Oturum ----------
async function wake() {
  const s = (cls, t) => { $('ai').className = 'ai ' + cls; $('ai').textContent = t; };
  s('', 'Yapay zekâ uyanıyor, basit mod açık');
  for (let i = 0; i < 6 && !aiReady; i++) {
    try { const h = await call('/health', null, 25000); if (!h.ai || !/decision/.test(h.model)) break; aiReady = true; } catch { await new Promise(r => setTimeout(r, 4000)); }
  }
  aiReady ? s('on', 'Gemini Decision hazır') : s('off', 'Basit mod');
}
function open() {
  user = store.session(); $('login').hidden = !!user; $('app').hidden = !user;
  pending = null; $('ask').hidden = true; toast('');
  if (!user) { boxes = []; $('user').focus(); return; }
  $('who').textContent = user; boxes = store.loadBoxes(user); history.length = 0; $('undo').disabled = true; lastId = null; setTarget(null); drawAll(); renderCommands(); $('msg').focus();
}
$('loginForm').onsubmit = async e => {
  e.preventDefault(); $('loginErr').textContent = '';
  try { await store.login($('user').value, $('pin').value); $('pin').value = ''; open(); } catch (er) { $('loginErr').textContent = er.message; }
};
$('logout').onclick = () => { store.logout(); open(); };
addEventListener('resize', () => { if (user) relayout(); });
addEventListener('storage', e => { if (user && e.key === 'tuval:canvas:' + store.keyOf(user) && !pending) { boxes = store.loadBoxes(user); drawAll(); } });
setInterval(() => { for (const t of ticks.values()) t(); }, 1000);
renderLibrary(); showPanel(!matchMedia('(max-width:1000px)').matches); open(); wake();
