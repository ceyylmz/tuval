import { API_URL } from './config.js';
import { CATALOG, COLS, LIMITS, validateDecision } from './schema.js';
import { localParse, isoLocal } from './local.js';
import { el, drawBody } from './widgets.js';
import { findSpot, settle } from './grid.js';
import * as store from './store.js';

const $ = id => document.getElementById(id);
const API = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://localhost:3000' : API_URL;
const ROW = 56, GAP = 12;
const IDEAS = ['15 Ocak final sınavıma geri sayım koy', 'Bugünkü yapılacaklarım: sunum, spor, market', 'İstanbul hava durumu', '25 dakikalık pomodoro'];
let user = null, boxes = [], pending = null, targetId = null, aiReady = false, busy = false;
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
  const n = el('article', { class: `box c-${b.color}${isPrev ? ' preview' : ''}${targetId === b.id ? ' target' : ''}`, tabIndex: 0, 'aria-label': `${b.title}, ${CATALOG[b.type].name}` }, [el('h3', { textContent: b.title }), body]);
  n.dataset.id = b.id; n.dataset.type = b.type;
  if (!isPrev) {
    n.append(el('div', { class: 'tools' }, [
      el('button', { type: 'button', textContent: '✎', title: 'İyileştir', 'aria-label': `${b.title} kutusunu iyileştir`, onclick: () => setTarget(b.id) }),
      el('button', { type: 'button', textContent: '✕', title: 'Sil', 'aria-label': `${b.title} kutusunu sil`, onclick: () => remove(b.id) })]),
    el('div', { class: 'size', title: 'Boyutlandır' }));
    n.onpointerdown = e => startDrag(e, b, n); n.onkeydown = e => keyMove(e, b, n);
  }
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
function applyLayout(fixed) { const pos = settle(boxes, fixed); for (const b of boxes) Object.assign(b, pos.get(b.id)); }

// ---------- Taşıma ve boyutlandırma ----------
function startDrag(e, b, n) {
  const size = !!e.target.closest('.size');
  if (e.button || narrow() || pending || (!size && e.target.closest('button,input,textarea,a,label'))) return;
  e.preventDefault(); n.focus({ preventScroll: true });
  const c = ($('canvas').clientWidth + GAP) / COLS, r = ROW + GAP, sx = e.clientX, sy = e.clientY, sc = $('scroll').scrollTop, o = { ...b }, start = boxes.map(x => ({ ...x }));
  n.setPointerCapture(e.pointerId); n.classList.add('drag');
  const show = () => { const pos = settle(start, b); for (const x of boxes) if (x !== b) { Object.assign(x, pos.get(x.id)); place(nodes.get(x.id), x); } sizeCanvas(); };
  const mv = ev => {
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
  e.preventDefault();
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
  targetId = id; const b = boxes.find(x => x.id === id);
  $('target').hidden = !b; if (b) { $('target').textContent = `✎ ${b.title} ✕`; $('target').setAttribute('aria-label', `${b.title} kutusunu iyileştirmeyi bırak`); }
  $('msg').placeholder = b ? 'Bu kutuda ne değişsin?' : 'Ne görmek istersin?';
  for (const [k, n] of nodes) n.classList.toggle('target', k === id);
  if (b) $('msg').focus();
}
function remove(id) {
  const before = clone(boxes), b = boxes.find(x => x.id === id); if (!b) return;
  boxes = boxes.filter(x => x.id !== id); if (targetId === id) setTarget(null);
  persist(); drawAll();
  toast(`“${b.title}” silindi.`, { action: 'Geri al', run: () => { boxes = before; persist(); drawAll(); } });
}
function propose(p, reply) {
  pending = p; $('ask').hidden = false; toast('');
  $('askQ').textContent = p.kind === 'delete' ? 'Sileyim mi?' : 'Saklayayım mı?';
  $('askNote').textContent = reply || (p.kind === 'update' ? 'Kutunun yeni hali tuvalde.' : 'Önizleme tuvalde.');
  drawAll();
  nodes.get(p.box?.id || p.id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function answer(yes) {
  const p = pending; if (!p) return; pending = null; $('ask').hidden = true;
  if (yes && p.kind === 'delete') { remove(p.id); }
  else {
    if (yes) {
      if (p.kind === 'create') boxes.push(p.box); else boxes = boxes.map(b => b.id === p.box.id ? p.box : b);
      applyLayout(p.box); persist();
    }
    setTarget(null); drawAll(); toast(yes ? 'Sakladım.' : p.kind === 'create' ? 'Tamam, kutuyu kaldırdım.' : 'Tamam, olduğu gibi bıraktım.');
  }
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
  const ctx = pending && pending.kind !== 'delete' ? shown() : boxes, req = { text, boxes: ctx.map(({ x, y, ...b }) => b), targetId, now: now() };
  let note = '', d;
  try {
    let v;
    if (aiReady) {
      try { v = validateDecision(await call('/api/intent', req, 15000), ctx); if (!v.ok) throw new Error('Yapay zekâ geçersiz bir kutu tarif etti.');
        // Model kararsız kalırsa ama kurallar isteği net anlıyorsa kuralların kararını kullan
        if (v.action === 'none') { const l = validateDecision(localParse(text, req), ctx); if (l.ok && l.action !== 'none') v = l; } }
      catch (e) { v = null; note = e.message; }
    }
    if (!v) { v = validateDecision(localParse(text, { ...req, boxes: ctx }), ctx); if (!v.ok) throw new Error(v.error); }
    d = v;
    if (user) apply(d, ctx, note);
    $('msg').value = '';
  } catch (e) { console.error(e); toast(`${note || e.message} Tuvalin olduğu gibi duruyor, yeniden deneyebilirsin.`, { bad: true }); }
  finally { busy = false; for (const id of ['send', 'yes', 'no']) $(id).disabled = false; }
}
function apply(d, ctx, note) {
  if (d.action === 'none') return toast(note ? `${note} ${d.reply}` : d.reply, { bad: !!note, keep: true });
  // Modelin cümlesi "sildim" gibi erken konuşabilir; onay metnini arayüz yazar
  const why = note ? `${note} Basit modla hazırladım.` : '';
  if (d.action === 'delete') {
    if (pending?.kind === 'create' && pending.box.id === d.id) return answer(false);
    return propose({ kind: 'delete', id: d.id }, `“${ctx.find(b => b.id === d.id).title}” kutusu tuvalden kalkacak.`);
  }
  if (d.action === 'create') {
    const box = { ...d.box, id: 'k' + crypto.randomUUID().slice(0, 8), ...findSpot(boxes, d.box.w, d.box.h) };
    if (box.type === 'countdown') box.start = now();
    return propose({ kind: 'create', box }, why);
  }
  const old = ctx.find(b => b.id === d.id), fresh = pending?.kind === 'create' && pending.box.id === d.id;
  const box = { ...d.box, id: old.id, x: Math.min(old.x, COLS - d.box.w), y: old.y };
  if (fresh) Object.assign(box, findSpot(boxes, box.w, box.h));
  propose({ kind: fresh ? 'create' : 'update', box }, why);
}
$('composer').onsubmit = e => { e.preventDefault(); submit($('msg').value); };
$('target').onclick = () => { setTarget(null); $('msg').focus(); };
$('ideas').append(...IDEAS.map(t => el('button', { type: 'button', textContent: t, onclick: () => submit(t) })));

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
    try { const h = await call('/health', null, 25000); if (!h.ai) break; aiReady = true; } catch { await new Promise(r => setTimeout(r, 4000)); }
  }
  aiReady ? s('on', 'Yapay zekâ hazır') : s('off', 'Basit mod');
}
function open() {
  user = store.session(); $('login').hidden = !!user; $('app').hidden = !user;
  pending = null; $('ask').hidden = true; toast('');
  if (!user) { boxes = []; $('user').focus(); return; }
  $('who').textContent = user; boxes = store.loadBoxes(user); setTarget(null); drawAll(); $('msg').focus();
}
$('loginForm').onsubmit = async e => {
  e.preventDefault(); $('loginErr').textContent = '';
  try { await store.login($('user').value, $('pin').value); $('pin').value = ''; open(); } catch (er) { $('loginErr').textContent = er.message; }
};
$('logout').onclick = () => { store.logout(); open(); };
addEventListener('resize', () => { if (user) { for (const b of shown()) nodes.has(b.id) && place(nodes.get(b.id), b); sizeCanvas(); } });
addEventListener('storage', e => { if (user && e.key === 'tuval:canvas:' + store.keyOf(user) && !pending) { boxes = store.loadBoxes(user); drawAll(); } });
setInterval(() => { for (const t of ticks.values()) t(); }, 1000);
open(); wake();
