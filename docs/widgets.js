// Kutu çizimleri. Tüm metinler textContent ile yazılır; innerHTML hiç kullanılmaz.
export function el(tag, props = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'class' ? n.className = v : k.startsWith('aria-') ? n.setAttribute(k, v) : n[k] = v;
  n.append(...[].concat(kids)); return n;
}
const svg = (tag, a = {}, text) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) n.setAttribute(k, a[k]); if (text != null) n.textContent = text; return n; };
const p2 = n => String(n).padStart(2, '0');
const big = (...parts) => el('div', { class: 'big' }, parts);
const small = t => el('small', { textContent: t });

const fetchJson = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(9000) }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); };
const wx = new Map();
const WMO = c => c === 0 ? ['☀️', 'Açık'] : c <= 2 ? ['🌤️', 'Az bulutlu'] : c === 3 ? ['☁️', 'Bulutlu'] : c <= 48 ? ['🌫️', 'Sisli'] : c <= 57 ? ['🌦️', 'Çiseleme'] : c <= 67 ? ['🌧️', 'Yağmurlu'] : c <= 77 ? ['🌨️', 'Karlı'] : c <= 82 ? ['🌧️', 'Sağanak'] : c <= 86 ? ['🌨️', 'Kar sağanağı'] : ['⛈️', 'Fırtınalı'];
async function weather(city) {
  const hit = wx.get(city); if (hit && Date.now() - hit.at < 9e5) return hit.data;
  const g = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`);
  const p = g.results?.[0]; if (!p) return null;
  const f = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto`);
  const data = { t: Math.round(f.current.temperature_2m), code: f.current.weather_code, hi: Math.round(f.daily.temperature_2m_max[0]), lo: Math.round(f.daily.temperature_2m_min[0]) };
  if (![data.t, data.hi, data.lo].every(Number.isFinite)) throw new Error('veri');
  wx.set(city, { at: Date.now(), data }); return data;
}

// ctx.save(): kutudaki değişikliği kaydeder; dönen fonksiyon (varsa) saniyede bir çağrılır.
const R = {
  heading(b, body, ctx) {
    const t = el('input', { class: 'headline', value: b.title, maxLength: 80, 'aria-label': 'Başlık metni' });
    t.oninput = () => { if (t.value.trim()) { b.title = t.value; ctx.save(); } };
    body.append(t);
  },
  note(b, body, ctx) {
    const t = el('textarea', { class: 'note', value: b.text, maxLength: 2000, 'aria-label': b.title });
    t.oninput = () => { if (t.value.trim()) { b.text = t.value; ctx.save(); } };
    body.append(t);
  },
  todo(b, body, ctx) {
    body.classList.add('top');
    body.append(el('ul', { class: 'todo' }, b.items.map(i => {
      const c = el('input', { type: 'checkbox', checked: i.done }), s = el('span', { textContent: i.t, className: i.done ? 'done' : '' });
      c.onchange = () => { i.done = c.checked; s.className = i.done ? 'done' : ''; ctx.save(); };
      return el('li', {}, el('label', {}, [c, s]));
    })));
    const a = el('input', { class: 'add', placeholder: '+ Görev ekle', maxLength: 200, 'aria-label': 'Görev ekle' });
    a.onkeydown = e => { if (e.key === 'Enter' && a.value.trim() && b.items.length < 50) { e.preventDefault(); b.items.push({ t: a.value.trim(), done: false }); ctx.save(); ctx.redraw('.add'); } };
    body.append(a);
  },
  countdown(b, body, ctx) {
    if (!b.target) {
      const d = el('input', { type: 'datetime-local', class: 'date', 'aria-label': 'Hedef tarih' });
      d.onchange = () => { if (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(d.value)) { b.target = d.value; b.start = ctx.now(); ctx.save(); ctx.redraw(); } };
      body.append(el('div', { class: 'sub', textContent: 'Tarihi seç' }), d); return;
    }
    const n = big(), s = el('div', { class: 'sub', textContent: new Date(b.target).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) });
    body.append(n, s);
    const fill = el('i'); if (b.showProgress) body.append(el('div', { class: 'bar' }, fill));
    return () => {
      const end = +new Date(b.target), left = Math.max(0, end - Date.now()), x = Math.floor(left / 1000);
      const d = Math.floor(x / 86400), h = Math.floor(x / 3600) % 24, m = Math.floor(x / 60) % 60;
      left ? n.replaceChildren(...(d ? [String(d), small('gün'), String(h), small('sa')] : []), ...(d ? [String(m), small('dk')] : [`${p2(h)}:${p2(m)}:${p2(x % 60)}`])) : n.replaceChildren('Zamanı geldi');
      const st = +new Date(b.start || b.target);
      fill.style.width = (end > st ? Math.min(100, Math.max(2, (Date.now() - st) / (end - st) * 100)) : 100) + '%';
    };
  },
  clock(b, body) {
    const n = big(), s = el('div', { class: 'sub' }), z = b.timezone ? { timeZone: b.timezone } : {};
    body.append(n, s);
    return () => { const d = new Date(); n.textContent = d.toLocaleTimeString('tr-TR', { ...z, hour: '2-digit', minute: '2-digit' }); s.textContent = d.toLocaleDateString('tr-TR', { ...z, weekday: 'long', day: 'numeric', month: 'long' }); };
  },
  weather(b, body) {
    const load = async () => {
      body.replaceChildren(el('div', { class: 'sub', textContent: 'Yükleniyor…' }));
      try {
        const w = await weather(b.city);
        if (!w) return body.replaceChildren(el('div', { class: 'sub', textContent: `“${b.city}” adlı bir şehir bulunamadı.` }));
        const [ico, txt] = WMO(w.code);
        body.replaceChildren(big(`${w.t}° ${ico}`), el('div', { class: 'sub', textContent: `${txt} · en yüksek ${w.hi}°, en düşük ${w.lo}°` }),
          el('a', { class: 'sub', href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener', textContent: 'Open-Meteo' }));
      } catch {
        body.replaceChildren(el('div', { class: 'sub', textContent: 'Hava durumu alınamadı.' }), el('button', { class: 'mini', type: 'button', textContent: 'Yeniden dene', onclick: load }));
      }
    };
    load();
  },
  chart(b, body) {
    const W = 320, H = 170, L = 8, B = 22, T = 18, n = b.values.length;
    const max = Math.max(0, ...b.values), min = Math.min(0, ...b.values), span = max - min || 1;
    const y = v => T + (max - v) / span * (H - T - B), step = (W - 2 * L) / n, x = i => L + step * (i + .5);
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': b.labels.map((l, i) => `${l}: ${b.values[i]}`).join(', ') });
    s.append(svg('line', { x1: L, x2: W - L, y1: y(0), y2: y(0), stroke: 'currentColor', 'stroke-opacity': .25 }));
    if (b.chartType === 'line') s.append(svg('polyline', { points: b.values.map((v, i) => `${x(i)},${y(v)}`).join(' '), fill: 'none', stroke: '#ff6f59', 'stroke-width': 3, 'stroke-linejoin': 'round' }));
    b.values.forEach((v, i) => {
      s.append(b.chartType === 'line' ? svg('circle', { cx: x(i), cy: y(v), r: 4, fill: '#ff6f59' })
        : svg('rect', { x: x(i) - step * .34, width: step * .68, y: Math.min(y(v), y(0)), height: Math.max(1, Math.abs(y(v) - y(0))), rx: 3, fill: '#ff6f59' }));
      if (n <= 12) { s.append(svg('text', { x: x(i), y: Math.min(y(v), y(0)) - 6, 'text-anchor': 'middle' }, v + (b.unit ? (b.unit.length > 1 ? ' ' : '') + b.unit : ''))); }
      if (n <= 12 || i % 3 === 0) s.append(svg('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, b.labels[i].slice(0, n > 7 ? 4 : 8)));
    });
    body.append(s);
  },
  link(b, body) { body.append(el('a', { href: b.url, target: '_blank', rel: 'noopener noreferrer', textContent: b.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') + ' ↗' })); },
  progress(b, body) { const i = el('i'); i.style.width = b.percent + '%'; body.append(big('%' + b.percent), el('div', { class: 'bar' }, i)); },
  stat(b, body) { body.append(b.unit ? big(b.value, small(b.unit)) : big(b.value)); },
  timer(b, body, ctx) {
    const st = ctx.state, n = big(), btn = el('button', { class: 'mini', type: 'button' });
    if (st.total !== b.minutes) Object.assign(st, { total: b.minutes, left: b.minutes * 60000, end: 0 });
    const tick = () => {
      let left = st.end ? st.end - Date.now() : st.left;
      if (st.end && left <= 0) { st.end = 0; st.left = left = 0; }
      const s = Math.ceil(left / 1000); n.textContent = left > 0 ? `${p2(Math.floor(s / 60))}:${p2(s % 60)}` : 'Bitti!';
      btn.textContent = st.end ? 'Duraklat' : left > 0 ? 'Başlat' : 'Baştan';
    };
    btn.onclick = () => { if (st.end) { st.left = st.end - Date.now(); st.end = 0; } else { if (st.left <= 0) st.left = b.minutes * 60000; st.end = Date.now() + st.left; } tick(); };
    body.append(n, btn); return tick;
  },
};
export function drawBody(b, body, ctx) {
  try { const t = R[b.type](b, body, ctx); t?.(); return t; }
  catch (e) { console.error(e); body.replaceChildren(el('div', { class: 'sub', textContent: 'Bu kutu gösterilemedi.' })); }
}
