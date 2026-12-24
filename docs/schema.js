// Kutu kataloğu ve doğrulama. Hem tarayıcı hem sunucu bu dosyayı kullanır.
// LLM HTML üretmez; yalnızca bu katalogdan tip seçip alanları doldurur.
export const COLORS = ['beyaz', 'krem', 'yesil', 'mavi', 'sari', 'pembe', 'mor', 'kirmizi', 'turuncu', 'koyu'];
export const COLS = 12;
export const LIMITS = { w: [2, 12], h: [2, 12] };

export const CATALOG = {
  heading:   { name: 'Başlık',          w: 6, h: 2, color: 'beyaz', required: [] },
  note:      { name: 'Not',             w: 3, h: 3, color: 'sari',  required: ['text'] },
  todo:      { name: 'Yapılacaklar',    w: 3, h: 4, color: 'yesil', required: ['items'] },
  countdown: { name: 'Geri sayım',      w: 4, h: 3, color: 'koyu',  required: [] },
  clock:     { name: 'Saat',            w: 3, h: 2, color: 'beyaz', required: [] },
  weather:   { name: 'Hava durumu',     w: 3, h: 3, color: 'mavi',  required: ['city'] },
  chart:     { name: 'Grafik',          w: 5, h: 4, color: 'beyaz', required: ['labels', 'values'] },
  link:      { name: 'Bağlantı',        w: 3, h: 2, color: 'beyaz', required: ['url'] },
  progress:  { name: 'İlerleme',        w: 4, h: 2, color: 'beyaz', required: ['percent'] },
  stat:      { name: 'Sayı',            w: 3, h: 2, color: 'krem',  required: ['value'] },
  timer:     { name: 'Zamanlayıcı',     w: 3, h: 3, color: 'pembe', required: ['minutes'] },
};
// Kütüphaneden ya da içeriksiz istekten ("grafik ekle") gelen kutunun başlangıç içeriği
export const DEFAULTS = {
  heading: { title: 'Başlık' }, note: { text: 'Buraya yaz…' }, todo: { items: [] }, countdown: {}, clock: { timezone: 'Europe/Istanbul' },
  weather: { title: 'İstanbul hava durumu', city: 'İstanbul' }, chart: { chartType: 'bar', labels: ['Pzt', 'Sal', 'Çar', 'Per'], values: [3, 5, 2, 6] },
  link: { title: 'GitHub', url: 'https://github.com' }, progress: { percent: 50 }, stat: { value: '0' }, timer: { minutes: 25 },
};
export const TYPES = Object.keys(CATALOG);

// Gemini'ye verilen JSON şeması (yapılandırılmış çıktı)
const S = (description, extra = {}) => ({ type: 'string', description, ...extra });
export const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['create', 'update', 'delete', 'none'] },
    id: S('update/delete için var olan kutunun id değeri'),
    reply: S('Kullanıcıya kısa Türkçe cümle'),
    box: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: TYPES },
        title: S('Kısa başlık; heading tipinde ekranda görünen büyük yazı'),
        color: { type: 'string', enum: COLORS },
        w: { type: 'integer', minimum: 2, maximum: 12 },
        h: { type: 'integer', minimum: 2, maximum: 12 },
        text: S('note metni'),
        items: { type: 'array', items: { type: 'object', properties: { t: S('görev'), done: { type: 'boolean' } }, required: ['t', 'done'] } },
        target: S('countdown hedefi, yerel saat: YYYY-MM-DDTHH:MM'),
        showProgress: { type: 'boolean', description: 'countdown içinde ilerleme çubuğu' },
        timezone: S('clock için IANA saat dilimi, ör. Europe/Istanbul'),
        city: S('weather şehri'),
        chartType: { type: 'string', enum: ['bar', 'line'] },
        labels: { type: 'array', items: { type: 'string' } },
        values: { type: 'array', items: { type: 'number' } },
        unit: S('chart/stat birimi'),
        url: S('https ile başlayan adres'),
        percent: { type: 'integer', minimum: 0, maximum: 100 },
        value: S('stat değeri'),
        minutes: { type: 'integer', minimum: 1, maximum: 600 },
      },
      required: ['type', 'title'],
    },
  },
  required: ['action', 'reply'],
};

const fail = error => ({ ok: false, error });
const isStr = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const isDate = v => {
  const m = typeof v === 'string' && /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(:\d\d)?$/.exec(v);
  if (!m) return false;
  const d = new Date(v); // 31 Şubat gibi taşan tarihler de elenir
  return !isNaN(d) && d.getMonth() + 1 === +m[2] && d.getDate() === +m[3] && +m[4] < 24;
};
const isZone = v => { try { new Intl.DateTimeFormat('tr', { timeZone: v }); return typeof v === 'string'; } catch { return false; } };
const isUrl = v => { try { return typeof v === 'string' && v.length <= 500 && ['https:', 'http:'].includes(new URL(v).protocol); } catch { return false; } };
const CHECK = {
  text: v => isStr(v, 2000),
  items: v => Array.isArray(v) && v.length <= 50 && v.every(i => i && isStr(i.t, 200)),
  target: isDate, start: isDate,
  showProgress: v => typeof v === 'boolean',
  timezone: isZone,
  city: v => isStr(v, 80),
  chartType: v => v === 'bar' || v === 'line',
  labels: v => Array.isArray(v) && v.length > 0 && v.length <= 24 && v.every(x => typeof x === 'string' && x.length <= 40),
  values: v => Array.isArray(v) && v.length > 0 && v.length <= 24 && v.every(Number.isFinite),
  unit: v => typeof v === 'string' && v.length <= 12,
  url: isUrl,
  percent: v => Number.isFinite(v) && v >= 0 && v <= 100,
  value: v => isStr(v, 24),
  minutes: v => Number.isInteger(v) && v >= 1 && v <= 600,
};
const FIELDS = {
  heading: [],
  note: ['text'], todo: ['items'], countdown: ['target', 'start', 'showProgress'], clock: ['timezone'],
  weather: ['city'], chart: ['chartType', 'labels', 'values', 'unit'], link: ['url'],
  progress: ['percent'], stat: ['value', 'unit'], timer: ['minutes'],
};

/** Katı doğrulama: geçersizse düzeltmeye çalışmaz, reddeder. Katalog dışı alanlar atılır. */
export function validateBox(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('Kutu tanımı yok');
  if (!Object.hasOwn(CATALOG, raw.type)) return fail('Bilinmeyen kutu tipi');
  const c = CATALOG[raw.type];
  const box = { type: raw.type, title: c.name, color: c.color, w: c.w, h: c.h };
  if (raw.title != null) { if (!isStr(raw.title, 80)) return fail('Geçersiz başlık'); box.title = raw.title.trim(); }
  if (raw.color != null) { if (!COLORS.includes(raw.color)) return fail('Geçersiz renk'); box.color = raw.color; }
  for (const k of ['w', 'h']) if (raw[k] != null) {
    if (!Number.isInteger(raw[k]) || raw[k] < LIMITS[k][0] || raw[k] > LIMITS[k][1]) return fail('Geçersiz boyut');
    box[k] = raw[k];
  }
  for (const k of FIELDS[raw.type]) {
    if (raw[k] == null) { if (c.required.includes(k)) return fail(`Eksik alan: ${k}`); continue; }
    if (!CHECK[k](raw[k])) return fail(`Geçersiz alan: ${k}`);
    box[k] = k === 'items' ? raw[k].map(i => ({ t: i.t.trim(), done: i.done === true })) : raw[k];
  }
  if (raw.type === 'chart' && box.labels.length !== box.values.length) return fail('Etiket ve değer sayısı farklı');
  return { ok: true, box };
}

/** LLM ya da basit modun kararını doğrular; update için eski kutuyla birleştirir. */
export function validateDecision(raw, boxes = []) {
  if (!raw || typeof raw !== 'object') return fail('Yanıt okunamadı');
  const reply = typeof raw.reply === 'string' ? raw.reply.slice(0, 300) : '';
  if (raw.action === 'none') return { ok: true, action: 'none', reply: reply || 'Bunu bir kutuya çeviremedim. Biraz daha açık yazar mısın?' };
  if (raw.action === 'create') {
    const v = validateBox(raw.box);
    return v.ok ? { ok: true, action: 'create', reply, box: v.box } : v;
  }
  const old = boxes.find(b => b.id === raw.id);
  if (raw.action === 'delete') return old ? { ok: true, action: 'delete', reply, id: old.id } : fail('Silinecek kutu bulunamadı');
  if (raw.action === 'update') {
    if (!old) return fail('Düzenlenecek kutu bulunamadı');
    const changes = Object.fromEntries(Object.entries(raw.box || {}).filter(([, v]) => v != null));
    const v = validateBox({ ...old, ...changes, type: old.type });
    return v.ok ? { ok: true, action: 'update', reply, id: old.id, box: v.box } : v;
  }
  return fail('Bilinmeyen işlem');
}
