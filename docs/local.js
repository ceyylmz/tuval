// Komut motoru. Net komutları ("başlığı mavi yap", "listeye süt ekle", "bunu sil") anında ve
// her seferinde aynı biçimde uygular; serbest istekler Gemini Decision'a gider. Yapay zekâ yoksa
// aynı motor "basit mod" olarak çalışır. sure: true → yapay zekâya sormaya gerek yok.
import { CATALOG, DEFAULTS } from './schema.js';
const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const COLOR = [['yeşil', 'yesil'], ['mavi', 'mavi'], ['lacivert', 'mavi'], ['sarı', 'sari'], ['pembe', 'pembe'], ['kırmızı', 'kirmizi'], ['turuncu', 'turuncu'], ['mor', 'mor'], ['krem', 'krem'], ['bej', 'krem'], ['siyah', 'koyu'], ['koyu', 'koyu'], ['beyaz', 'beyaz']];
const ZONES = { istanbul: 'Europe/Istanbul', ankara: 'Europe/Istanbul', türkiye: 'Europe/Istanbul', londra: 'Europe/London', paris: 'Europe/Paris', berlin: 'Europe/Berlin', madrid: 'Europe/Madrid', roma: 'Europe/Rome', amsterdam: 'Europe/Amsterdam', moskova: 'Europe/Moscow', dubai: 'Asia/Dubai', tokyo: 'Asia/Tokyo', seul: 'Asia/Seoul', pekin: 'Asia/Shanghai', 'new york': 'America/New_York', 'los angeles': 'America/Los_Angeles', sidney: 'Australia/Sydney' };
const p2 = n => String(n).padStart(2, '0');
export const isoLocal = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
const lower = s => s.toLocaleLowerCase('tr');
const cap = s => s ? s[0].toLocaleUpperCase('tr') + s.slice(1) : s;
const splitItems = s => s.split(/,|\n|;|\s+ve\s+/).map(x => x.trim()).filter(Boolean);
const word = src => new RegExp(`(?<!\\p{L})(?:${src})`, 'u');
const colorOf = t => COLOR.find(([k]) => word(k + '(?!\\p{L}{4})').test(t))?.[1];

export function parseDate(text, now) {
  const t = lower(text);
  const tm = /(\d{1,2})[:.](\d{2})(?![.\d])/.exec(t.replace(/\d{1,2}\.\d{1,2}\.\d{4}/, '')) || /saat\s*(\d{1,2})()/.exec(t);
  const h = tm ? Math.min(23, +tm[1]) : 9, mi = tm && tm[2] ? Math.min(59, +tm[2]) : 0;
  const base = new Date(now); let d = null, m;
  if ((m = /(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(t))) d = new Date(+m[3], +m[2] - 1, +m[1]);
  else if ((m = new RegExp(`(\\d{1,2})\\s*(${MONTHS.join('|')})(?:\\s*(\\d{4}))?`).exec(t))) {
    d = new Date(m[3] ? +m[3] : base.getFullYear(), MONTHS.indexOf(m[2]), +m[1], h, mi);
    if (!m[3] && d < base) d.setFullYear(d.getFullYear() + 1);
  } else if ((m = /(\d{1,3})\s*(gün|hafta|ay)\s*sonra/.exec(t))) {
    d = new Date(base);
    if (m[2] === 'ay') d.setMonth(d.getMonth() + +m[1]); else d.setDate(d.getDate() + +m[1] * (m[2] === 'hafta' ? 7 : 1));
  } else if (/yılbaşı/.test(t)) return `${base.getFullYear() + 1}-01-01T00:00`;
  else if (/yarın/.test(t)) { d = new Date(base); d.setDate(d.getDate() + 1); }
  if (!d) return null;
  d.setHours(h, mi, 0, 0);
  return isoLocal(d);
}

// ---------- Hangi kutudan söz ediliyor? ----------
const ALIAS = {
  heading: word('başlı[kğ]|baslik|t[iı]tle|head[iı]ng'), countdown: word('geri ?say|countdown'), todo: word('yapılacak|görev|liste|to-?do'),
  weather: word('hava'), chart: word('grafi|chart'), link: word('bağlantı|link'), progress: word('ilerleme|progress|hedef'),
  timer: word('zamanlayıcı|pomodoro|kronometre|t[iı]mer'), stat: word('sayı(?!m)|bütçe|skor|istatistik'), note: word('not(?:u|un|a|ta|tan|um|umu|uma|unu|una|lar\\p{L}*)?(?!\\p{L})|yazı(?:yı|ya|da|m|mı)?(?!\\p{L})|met(?:in|ni|ne)(?!\\p{L})'),
  clock: word('saat(?!lik)'),
};
const PRONOUN = word('(?:bunu|şunu|onu|buna|şuna|ona|bunda|bunun|şunun|onun|seçili)(?!\\p{L})');
function findRef(t, boxes) {
  const hits = Object.entries(ALIAS).flatMap(([type, re]) => { const m = re.exec(t); return m ? [{ type, at: m.index, len: m[0].length }] : []; });
  for (const b of boxes) { const at = lower(b.title).length > 1 ? t.indexOf(lower(b.title)) : -1; if (at >= 0) hits.push({ type: b.type, at, box: b, len: b.title.length }); }
  if (!hits.length) return null;
  const h = hits.sort((a, b) => a.at - b.at || (b.len || 0) - (a.len || 0))[0];
  const end = (h.at + (h.len || 0)) + (/^[^\s:]*/.exec(t.slice(h.at + (h.len || 0)))[0].length);
  return { type: h.type, at: h.at, end, box: h.box || [...boxes].reverse().find(b => b.type === h.type) };
}

// ---------- Kutunun içeriğini değiştirme ----------
const points = v => { const p = splitItems(v).map(x => /^(.*?)\s+(-?\d+(?:[.]\d+)?)$/.exec(x)).filter(Boolean); return p.length ? { labels: p.map(x => x[1]), values: p.map(x => +x[2]) } : null; };
const URL_RE = /https?:\/\/\S+|(?<![\p{L}\d@])[a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,}(?:\/\S*)?/iu;
const urlOf = v => { const m = URL_RE.exec(v); return m ? (/^https?:/i.test(m[0]) ? m[0] : 'https://' + m[0]) : null; };
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'Bağlantı'; } };
const noSuffix = v => v.replace(/['’]\p{L}+$/u, '');
export function setContent(b, v, now) {
  v = v.trim().replace(/^["“'‘](.+)["”'’]$/, '$1'); if (!v) return null; let m;
  switch (b.type) {
    case 'heading': return { title: v.slice(0, 80) };
    case 'note': return { text: v.slice(0, 2000) };
    case 'todo': return { items: splitItems(v).map(t => ({ t, done: false })) };
    case 'countdown': { const target = parseDate(v, now); return target && { target }; }
    case 'clock': { const k = Object.keys(ZONES).find(z => lower(v).includes(z)); return k ? { timezone: ZONES[k], title: cap(k) } : null; }
    case 'weather': { const c = cap(noSuffix(v)); return { city: c, title: `${c} hava durumu` }; }
    case 'chart': return /çizgi/.test(lower(v)) ? { chartType: 'line' } : /sütun|çubuk/.test(lower(v)) ? { chartType: 'bar' } : points(v);
    case 'link': { const u = urlOf(v); return u && { url: u, title: hostOf(u) }; }
    case 'progress': return (m = /(\d{1,3})/.exec(v)) ? { percent: Math.min(100, +m[1]) } : null;
    case 'stat': return (m = /^([\d.,]+)\s*(\S{0,12})$/.exec(v)) ? { value: m[1], ...(m[2] ? { unit: lower(m[2]) === 'tl' ? '₺' : m[2] } : {}) } : { value: v.slice(0, 24) };
    case 'timer': return (m = /(\d{1,3})/.exec(v)) && +m[1] > 0 ? { minutes: Math.min(600, +m[1]) } : null;
  }
}
const HINT = { heading: 'Yeni başlığı yaz.', note: 'Yeni metni yaz.', todo: 'Görevleri virgülle ayırarak yaz.', countdown: 'Yeni tarihi yaz, örneğin “20 Ocak 14:00”.', clock: 'Şehir yaz, örneğin “Londra”.', weather: 'Şehir yaz.', chart: 'Verileri yaz, örneğin “Pzt 3, Sal 5”.', link: 'Yeni adresi yaz.', progress: 'Yeni yüzdeyi yaz.', stat: 'Yeni değeri yaz.', timer: 'Kaç dakika olsun?' };
const SET = '(?:yap|olsun|değiştir|güncelle|yaz|ayarla|çevir|ol)\\p{L}*';
function valueIn(rest) {
  let m = /(?:(?<!\d):|:(?!\d))\s*(.+)$/s.exec(rest); if (m) return m[1];
  m = new RegExp(`^\\s*(?:(?:kutu|met[in]|yazı|içeri|değer|tarih|şehr|adres)\\p{L}*\\s+)*(.+?)\\s+(?:(?:olarak|ile|diye|şeklinde)\\s+)?${SET}[.!]*\\s*$`, 'isu').exec(rest);
  const v = m?.[1].trim(); return v && !/^(bunu|şunu|onu|bunda|burada|bir şey\p{L}*|metn\p{L}*|yazı\p{L}*|içeri\p{L}*)$/iu.test(v) ? v : null;
}
const DIR = [['en üste|en yukarı|en başa', 'top'], ['en alta|en aşağı|en sona', 'bottom'], ['en sağa', 'end'], ['en sola', 'start'], ['orta', 'center'], ['sağ', 'right'], ['sol', 'left'], ['yukarı|üst', 'up'], ['aşağı|alt', 'down']];

function editBox(t, text, b, rest, now) {
  const up = (box, reply) => ({ action: 'update', id: b.id, box, reply, sure: true }), act = (action, extra) => ({ action, id: b.id, sure: true, ...extra });
  let m; const has = s => word(s).test(t);
  if (b.type === 'todo') {
    const item = [...b.items].sort((x, y) => y.t.length - x.t.length).find(i => t.includes(lower(i.t)));
    if (item && has('tamamla|bitir|bitti|işaretle|yaptım')) return up({ items: b.items.map(i => i === item ? { ...i, done: !has('işaretini kaldır') } : i) }, `“${item.t}” tamamlandı.`);
    if (item && has('sil|çıkar|kaldır')) return up({ items: b.items.filter(i => i !== item) }, `“${item.t}” listeden çıktı.`);
    if ((m = /ekle\p{L}*\s*:\s*(.+)$/isu.exec(rest) || /^\s*:?\s*(.+?)\s+(?:de\s+|da\s+)?(?:ekle|yaz)\p{L}*[.!]*$/isu.exec(rest))) return up({ items: [...b.items, ...splitItems(m[1]).map(x => ({ t: x, done: false }))].slice(0, 50) }, 'Listeye ekledim.');
  }
  if (b.type === 'countdown' && has('ilerleme|çubu')) { const on = !has('kaldır|gizle|sil'); return up({ showProgress: on }, on ? 'İlerleme çubuğu ekledim.' : 'İlerleme çubuğunu kaldırdım.'); }
  if ((m = /^\s*(.+?)\s+yerine\s+(.+?)\s+(?:yaz|koy|yap|olsun)\p{L}*[.!]*$/isu.exec(rest))) {
    const q = s => s.replace(/["“”]/g, '').trim(), a = q(m[1]), c = q(m[2]), sw = s => { const i = lower(s).indexOf(lower(a)); return i < 0 ? s : s.slice(0, i) + c + s.slice(i + a.length); };
    const ch = { title: sw(b.title), ...(b.text ? { text: sw(b.text) } : {}), ...(b.items ? { items: b.items.map(i => ({ ...i, t: sw(i.t) })) } : {}) };
    if (JSON.stringify({ ...b, ...ch }) !== JSON.stringify(b)) return up(ch, 'Değiştirdim.');
  }
  if (b.type !== 'heading' && (m = new RegExp(`^\\s*(?:kutu\\p{L}*\\s+)?(?:başlı[kğ]|t[iı]tle|adı|ismi|isim|ad)[\\p{L}'’]*\\s*(?::\\s*(.+)|(.+?)\\s+(?:olarak\\s+)?${SET})[.!]*$`, 'iu').exec(rest))) return up({ title: (m[1] || m[2]).slice(0, 80) }, 'Kutunun başlığını değiştirdim.');
  if (has('kopyala|çoğalt')) return act('duplicate');
  if (has('sil(?!\\p{L}{4})|kaldır|çıkar')) return act('delete', { reply: '' });
  if (has('büyü|genişlet|uzat')) return up({ w: Math.min(12, b.w + (has('uzat') ? 0 : 2)), h: Math.min(12, b.h + (has('genişlet') ? 0 : 1)) }, 'Büyüttüm.');
  if (has('küçü|daralt|kısalt')) return up({ w: Math.max(2, b.w - (has('kısalt') ? 0 : 1)), h: Math.max(2, b.h - (has('daralt') ? 0 : 1)) }, 'Küçülttüm.');
  if (has('taşı|kaydır|götür|al(?!\\p{L})|getir|hizala|ortala|it(?!\\p{L})') || /(sağa|sola|yukarı|aşağı|üste|alta|ortaya)[.!]*$/.test(t)) {
    const dirs = DIR.filter(([s]) => has(s)).map(d => d[1]); const top = dirs.includes('top'), bot = dirs.includes('bottom'), side = dirs.includes('end') || dirs.includes('start');
    if (dirs.length) return act('move', { dirs: dirs.filter(d => !((top && d === 'up') || (bot && d === 'down') || (side && (d === 'right' || d === 'left')))) });
  }
  const v = valueIn(rest), c = colorOf(v ? lower(v) : t);
  if (c && (has('yap|olsun|boya|reng|renk|çevir|değiştir') || t.split(' ').length < 3) && (!v || v.split(/\s+/).length <= 3)) return up({ color: c }, 'Rengini değiştirdim.');
  if (v) { const ch = setContent(b, v, now); if (ch) return up(ch, 'Değiştirdim.'); }
  if (has('değiştir|düzenle|güncelle|iyileştir')) return act('focus', { reply: `“${b.title}” seçili. ${HINT[b.type]}` });
  return null;
}

const none = reply => ({ action: 'none', reply });
const HELP = 'Bunu bir kutuya çeviremedim. Yandaki panelde örnek komutlar ve bütün bileşenler var.';
const EDIT = word('sil(?!\\p{L}{4})|kaldır|çıkar|büyü|küçü|genişlet|daralt|uzat|kısalt|değiştir|düzenle|güncelle|iyileştir|taşı|kaydır|götür|getir|hizala|ortala|boya|kopyala|çoğalt|tamamla|işaretle|yerine');
const MAKE = word('ekle|koy|oluştur|göster|istiyorum|lazım|kur(?!\\p{L}{3})');
const DATIVE = word("(?:sayıma|sayımıma|nota|notuma|yazıya|metne|listeye|listeme|listesine|yapılacaklara|yapılacaklarıma|görevlere|görevlerime|grafiğe|başlığa|t[iı]tle['’]?[ae]|bağlantıya)(?!\\p{L})");

/** boxes: kutular, targetId: ✎ ile seçilen, lastId: en son dokunulan ("bunu"), awaiting: yeni değeri bekleniyor */
export function localParse(text, { boxes = [], targetId = null, lastId = null, awaiting = false, now = isoLocal(new Date()) } = {}) {
  text = text.trim(); const t = lower(text);
  if (/^(geri al|vazgeç|undo)[.!]*$/.test(t)) return { action: 'undo', sure: true };
  if (word('(?:hepsini|her ?şeyi|tümünü|tuvali|sayfayı|bütün kutuları|tüm kutuları)\\s+(?:sil|temizle|kaldır|boşalt)').test(t)) return { action: 'clear', sure: true };
  const target = boxes.find(b => b.id === targetId), last = boxes.find(b => b.id === lastId) || boxes.at(-1);
  const ref = findRef(t, boxes), pron = PRONOUN.exec(t), make = MAKE.test(t);
  const plain = make && !pron && !DATIVE.test(t) && !EDIT.test(t.replace(/\S+ göster/, '')); // "title ekle" gibi yeni kutu isteği

  if (awaiting && target && !plain) {
    const r = EDIT.test(t) || colorOf(t) === undefined ? null : editBox(t, text, target, text, now); if (r) return r;
    const ch = !EDIT.test(t) && setContent(target, valueIn(text) || text, now); if (ch) return { action: 'update', id: target.id, box: ch, reply: 'Değiştirdim.', sure: true };
  }
  // Var olan kutuyu değiştirme
  const setVerb = new RegExp(`${SET}[.!]*$`, 'u').test(t);
  const bareSet = setVerb && !word('bir').test(t) && (ref ? ref.at === 0 || !!ref.box && ref.at < 3 : true);
  const wants = !plain && (EDIT.test(t) || bareSet || pron || DATIVE.test(t) || (target && !make && !(ref && !ref.box)) || (!ref && t.split(' ').length < 3 && !!colorOf(t)));
  if (wants) {
    const own = pron && !(ref && ref.at < pron.index) || (target && (!ref || !ref.box)) || !ref;
    const b = own ? target || last : ref.box, rest = own ? text.slice(pron ? pron.index + pron[0].length : 0) : text.slice(ref.end);
    if (b) { const r = editBox(t, text, b, rest, now); if (r) return r; if (target) return none('Bu değişikliği anlayamadım. Yandaki panelde bu kutu için örnekler var.'); }
    else if (own && (pron || !ref) && !make && EDIT.test(t)) return { ...none('Tuval boş, değiştirecek bir kutu yok. Önce bir kutu ekleyelim: “başlık ekle” gibi.'), sure: true };
    else if (ref && !own) { // istenen kutu yok: bildir ve ekle
      const name = CATALOG[ref.type].name;
      if (word('sil(?!\\p{L}{4})|kaldır|çıkar').test(t)) return { ...none(`Tuvalde “${name}” kutusu yok, silecek bir şey bulamadım.`), sure: true };
      const c = CATALOG[ref.type], base = { id: '_', type: ref.type, title: c.name, color: c.color, w: c.w, h: c.h, ...DEFAULTS[ref.type] };
      const r = editBox(t, text, base, rest, now);
      return { action: 'create', box: { ...base, ...(r?.action === 'update' ? r.box : {}), id: undefined }, notice: `Tuvalde “${name}” yoktu, yeni bir tane hazırladım.`, sure: true };
    }
  }
  return create(text, t, now);
}

// ---------- Karar modeli ----------
const CITIES = 'İstanbul Ankara İzmir Bursa Antalya Adana Konya Gaziantep Mersin Kayseri Eskişehir Samsun Trabzon Erzurum Diyarbakır Şanlıurfa Malatya Van Denizli Sakarya Kocaeli Muğla Bodrum Çanakkale Edirne Tekirdağ Balıkesir Manisa Aydın Hatay Rize Ordu Sivas Mardin Isparta Bolu Londra Paris Berlin Madrid Roma Amsterdam Tokyo Dubai Moskova'.split(' ');
const PHRASE = { bigger: 'büyüt', smaller: 'küçült', progress_on: 'ilerleme çubuğu ekle', progress_off: 'ilerleme çubuğunu kaldır', duplicate: 'kopyala' };
const MIN = 0.45; // modelin bundan az emin olduğu kararlar uygulanmaz
const pct = n => '%' + Math.round(n * 100);
/** Gemini Decision'ın seçimlerini (action, type, target, change, color) uygulanacak işleme çevirir. Alanları kod çıkarır. */
export function applyDecision(d, text, { boxes = [], targetId = null, lastId = null, now = isoLocal(new Date()) } = {}) {
  const t = lower(text), c = d.confidence || {};
  if (d.action === 'create' && !Object.hasOwn(CATALOG, d.type)) throw new Error('Karar modelinden geçersiz bir yanıt geldi.');
  if (d.action === 'none' || !(c.action >= MIN)) return none(HELP);
  if (d.action === 'create') {
    if (!(c.type >= MIN)) return none(`Hangi kutuyu istediğinden emin olamadım (en yakını ${CATALOG[d.type].name}, ${pct(c.type)}). Biraz daha açık yazar mısın?`);
    const r = create(text, t, now, d.type);
    if (d.color !== 'none' && c.color >= 0.6) r.box.color = d.color;
    return { ...r, sure: false, notice: `Gemini Decision: ${CATALOG[d.type].name} (${pct(c.type)} emin)` };
  }
  const b = boxes.find(x => x.id === targetId) || boxes.find(x => x.id === d.target) || boxes.find(x => x.id === lastId);
  if (!b) return none('Hangi kutudan söz ettiğini bulamadım. Kutunun adını yazar mısın?');
  if (d.action === 'delete') return { action: 'delete', id: b.id, reply: '' };
  const up = box => ({ action: 'update', id: b.id, box, reply: '' }), v = valueIn(text);
  if (d.change === 'color') return d.color !== 'none' ? up({ color: d.color }) : none('Hangi rengi istediğini anlayamadım.');
  if (['left', 'right', 'top', 'bottom', 'center'].includes(d.change)) return { action: 'move', id: b.id, dirs: [d.change], sure: true };
  if (PHRASE[d.change]) return editBox(PHRASE[d.change], PHRASE[d.change], b, '', now) || none(HELP);
  if (d.change === 'title' && v) return up({ title: v.slice(0, 80) });
  if (d.change === 'add_item' && b.type === 'todo') { const m = /(?:listeye|listeme|yapılacaklara|görevlere)?\s*(.+?)\s+(?:ekle|yaz|koy)/iu.exec(text); if (m) return up({ items: [...b.items, ...splitItems(m[1]).map(x => ({ t: x, done: false }))].slice(0, 50) }); }
  const ch = v && setContent(b, v, now) || (['countdown', 'progress', 'timer', 'chart', 'link', 'clock'].includes(b.type) && setContent(b, text, now));
  return ch ? up(ch) : { action: 'focus', id: b.id, reply: `“${b.title}” seçili. ${HINT[b.type]}`, sure: true };
}

function create(text, t, now, forced) {
  const is = (type, re) => forced ? forced === type : re.test(t);
  const after = text.includes(':') && !/^\S*https?:/i.test(text) ? text.slice(text.indexOf(':') + 1).trim() : '';
  const bare = t.split(/\s+/).length <= 3 && MAKE.test(t); // "title ekle", "bir liste koy"
  const mk = (box, reply) => ({ action: 'create', box, reply, ...(bare ? { sure: true } : {}) });
  const c = colorOf(after ? t.slice(0, t.indexOf(':')) : t), color = c ? { color: c } : {}; let m;
  if (is('link', /https?:\/\/\S+/i) && urlOf(text)) { const url = urlOf(text); return mk({ type: 'link', title: hostOf(url), url, ...color }, 'Bağlantı kutusu hazır.'); }
  if (forced ? forced === 'heading' : ALIAS.heading.test(t) && !/geri ?say|grafi|yapılacak/.test(t)) {
    const quoted = /["“”](.+?)["“”]/.exec(text), named = /^(.+?)\s+(?:diye|yazan|adında)\s/iu.exec(text), title = (after || quoted?.[1] || named?.[1] || '').trim().slice(0, 80);
    return mk({ type: 'heading', title: title || 'Başlık', ...color }, title ? 'Başlık hazır.' : 'Başlık hazır. “başlığı Merhaba yap” diyerek değiştirebilirsin.');
  }
  if (is('countdown', /geri ?say|kaç gün|countdown/)) {
    const target = parseDate(text, now);
    let title = after && !/^\d/.test(after) ? after : text;
    title = title.replace(/\d{1,2}[./]\d{1,2}[./]\d{4}|saat\s*\d{1,2}([:.]\d{2})?|\d{1,2}[:.]\d{2}/gi, '')
      .replace(new RegExp(`\\d{1,2}\\s*(${MONTHS.join('|')})(\\s*\\d{4})?\\S*`, 'giu'), '')
      .replace(/\d+\s*(gün|hafta|ay)\s*sonra\S*|yarın\S*/giu, '')
      .replace(/geri ?say\S*|countdown|kaç gün.*$|için|ekle\S*|koy\S*|yap\S*|bir(?=\s|$)|oluştur\S*/giu, '').replace(/[:,.]/g, ' ').replace(/\s+/g, ' ').trim().replace(/([ıiuü])m[ae]$/u, '$1');
    return mk({ type: 'countdown', title: cap(title).slice(0, 60) || 'Geri sayım', ...(target ? { target } : {}), ...color }, target ? 'Geri sayım hazır.' : 'Geri sayım hazır. Tarihini kutudan seçebilir ya da yazabilirsin.');
  }
  if (is('weather', ALIAS.weather)) {
    const city = text.split(/\s+/).filter(w => !/^(hava\S*|durumu?\S*|bugün\S*|yarın\S*|için|ekle\S*|göster\S*|koy\S*|nasıl\S*|bana|bir|kutusu\S*)[?.!]*$/iu.test(w)).join(' ').replace(/['’]\S+/g, '').replace(/[?.!:]/g, '').trim();
    const known = CITIES.find(c => t.includes(lower(c))), name = known || (forced ? '' : cap(city)) || 'İstanbul';
    return mk({ type: 'weather', title: `${name} hava durumu`, city: name, ...color }, known || city ? 'Hava durumu kutusu hazır.' : 'İstanbul için hazırladım. “havayı Ankara yap” diyerek değiştirebilirsin.');
  }
  if (is('chart', ALIAS.chart)) {
    const p = points(after);
    return mk({ type: 'chart', title: 'Grafik', ...DEFAULTS.chart, chartType: /çizgi/.test(t) ? 'line' : 'bar', ...(p || {}), ...color }, p ? 'Grafik hazır.' : 'Örnek veriyle hazırladım. “grafiği değiştir: Pzt 3, Sal 5” diyerek kendi verini yaz.');
  }
  if (is('timer', ALIAS.timer)) { m = /(\d{1,3})/.exec(t); return mk({ type: 'timer', title: /pomodoro/.test(t) ? 'Pomodoro' : 'Zamanlayıcı', minutes: m ? Math.max(1, Math.min(600, +m[1])) : 25, ...color }, 'Zamanlayıcı hazır.'); }
  if (is('progress', ALIAS.progress)) { m = /%\s*(\d{1,3})|(\d{1,3})\s*%|yüzde\s*(\d{1,3})|:\s*(\d{1,3})/.exec(t); return mk({ type: 'progress', title: 'İlerleme', percent: m ? Math.min(100, +(m[1] || m[2] || m[3] || m[4])) : 50, ...color }, 'İlerleme kutusu hazır.'); }
  if (is('todo', ALIAS.todo)) return mk({ type: 'todo', title: /alışveriş/.test(t) ? 'Alışveriş listesi' : /bugün/.test(t) ? 'Bugün yapılacaklar' : 'Yapılacaklar', items: splitItems(after || (forced && text.includes(',') ? text : '')).map(x => ({ t: x, done: false })), ...color }, 'Liste hazır.');
  if (is('note', ALIAS.note)) return mk({ type: 'note', title: 'Not', text: after || (forced && !/(^|\s)not\s+ekle|yazı ekle|metin ekle/.test(t) ? text : DEFAULTS.note.text), ...color }, 'Not hazır.');
  if (is('stat', ALIAS.stat)) { m = /([\d.,]+)\s*(tl|₺|\$|€)?/.exec(after || t); return mk({ type: 'stat', title: /bütçe/.test(t) ? 'Bütçe' : /skor/.test(t) ? 'Skor' : 'Sayı', value: m?.[1] || '0', ...(m?.[2] ? { unit: m[2] === 'tl' ? '₺' : m[2] } : {}), ...color }, 'Sayı kutusu hazır.'); }
  if (is('link', ALIAS.link)) return mk({ type: 'link', title: 'Bağlantı', url: urlOf(after) || DEFAULTS.link.url, ...color }, 'Bağlantı hazır. “linki github.com yap” diyerek adresini değiştirebilirsin.');
  if (is('clock', ALIAS.clock)) { const k = Object.keys(ZONES).find(z => t.includes(z)); return mk({ type: 'clock', title: k ? cap(k) : 'Saat', timezone: ZONES[k] || 'Europe/Istanbul', ...color }, 'Saat hazır.'); }
  return none(HELP);
}
