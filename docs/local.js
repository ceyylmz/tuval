// Basit mod: yapay zekâya ulaşılamadığında kısa komutları kurallarla anlar.
// Aynı girdi her zaman aynı çıktıyı verir. Çıktısı LLM ile aynı doğrulamadan geçer.
const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const COLOR = [['yeşil', 'yesil'], ['mavi', 'mavi'], ['sarı', 'sari'], ['pembe', 'pembe'], ['kırmızı', 'pembe'], ['mor', 'mor'], ['krem', 'krem'], ['bej', 'krem'], ['siyah', 'koyu'], ['koyu', 'koyu'], ['beyaz', 'beyaz']];
const p2 = n => String(n).padStart(2, '0');
export const isoLocal = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
const lower = s => s.toLocaleLowerCase('tr');
const cap = s => s ? s[0].toLocaleUpperCase('tr') + s.slice(1) : s;
const splitItems = s => s.split(/,|\n|;/).map(x => x.trim()).filter(Boolean);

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

const none = reply => ({ action: 'none', reply });
const HELP = 'Şu an basit moddayım, bunu anlayamadım. Şöyle deneyebilirsin: “yapılacaklar: sunum, spor”, “15 Ocak final geri sayımı” ya da “İstanbul hava durumu”.';

function editBox(t, text, b) {
  const up = (box, reply) => ({ action: 'update', id: b.id, box, reply });
  if (/(^|\s)(sil|kaldır)(\s|$|[.!])/.test(t)) return { action: 'delete', id: b.id, reply: `“${b.title}” kutusunu sileyim mi?` };
  if (b.type === 'countdown' && /ilerleme|çubu/.test(t)) return up({ showProgress: !/kaldır|gizle/.test(t) }, 'İlerleme çubuğu ekledim.');
  if (/büyü|genişlet/.test(t)) return up({ w: Math.min(12, b.w + 2), h: Math.min(12, b.h + 1) }, 'Büyüttüm.');
  if (/küçül|daralt/.test(t)) return up({ w: Math.max(2, b.w - 1), h: Math.max(2, b.h - 1) }, 'Küçülttüm.');
  let m = /(?:başlı[kğ]\S*|title|ad\S*)\s*:\s*(.+)$/i.exec(text);
  if (m) return up({ title: m[1].trim() }, 'Başlığı değiştirdim.');
  const named = b.type === 'heading' && /^(?:başlı[kğ]\S*|title\S*)\s+(.+?)\s+(?:yap|olsun)[.!]*$/iu.exec(text);
  if (named && !COLOR.some(([k]) => lower(named[1]) === k)) return up({ title: named[1].slice(0, 80) }, 'Başlığı değiştirdim.');
  if (b.type === 'todo' && (m = /ekle\S*\s*:\s*(.+)$/is.exec(text))) return up({ items: [...b.items, ...splitItems(m[1]).map(x => ({ t: x, done: false }))] }, 'Listeye ekledim.');
  if (b.type === 'progress' && (m = /%?\s*(\d{1,3})/.exec(t))) return up({ percent: Math.min(100, +m[1]) }, 'Yüzdeyi güncelledim.');
  const c = COLOR.find(([k]) => new RegExp(`(^|\\s)${k}`).test(t));
  if (c) return up({ color: c[1] }, 'Rengini değiştirdim.');
  return null;
}

const HEAD = /(^|\s)(başlı[kğ]|title|heading)/;
const ALIAS = { heading: HEAD, countdown: /geri ?say/, todo: /yapılacak|görev|liste/, weather: /hava/, clock: /(^|\s)saat/, chart: /grafi/, link: /bağlantı|link/, progress: /ilerleme/, timer: /zamanlayıcı|pomodoro/, stat: /sayı/, note: /(^|\s)not/ };

export function localParse(text, { boxes = [], targetId = null, now = isoLocal(new Date()) } = {}) {
  text = text.trim(); const t = lower(text);
  const target = boxes.find(b => b.id === targetId);
  if (target) return editBox(t, text, target) || none('Bu değişikliği basit modda yapamadım. “büyüt”, “mavi yap”, “başlık: …” ya da “sil” diyebilirsin.');
  // Seçim yoksa "geri sayıma ilerleme çubuğu ekle", "notu sil" gibi istekleri var olan kutuyla eşleştir
  const isEdit = /(büyü|küçül|genişlet|daralt|(^|\s)sil(\s|$)|kaldır|yap$|(sayıma|nota|notuma|listeye|listeme|yapılacaklara|yapılacaklarıma)\s.*ekle)/.test(t);
  if (isEdit) {
    // cümlede en önce adı geçen kutu; eşitlikte en son eklenen
    const at = b => Math.min(...[t.indexOf(lower(b.title)), t.search(ALIAS[b.type])].map(i => i < 0 ? Infinity : i));
    const hit = [...boxes].reverse().filter(b => at(b) < Infinity).sort((a, b) => at(a) - at(b))[0];
    const r = hit && editBox(t, text, hit);
    if (r) return r;
  }

  const after = text.includes(':') && !/^\S*https?:/i.test(text) ? text.slice(text.indexOf(':') + 1).trim() : '';
  const mk = (box, reply) => ({ action: 'create', box, reply });
  const col = COLOR.find(([k]) => new RegExp(`(^|\\s)${k}`).test(t));
  const color = col ? { color: col[1] } : {};
  let m;
  if ((m = /https?:\/\/\S+/i.exec(text))) {
    let host = 'Bağlantı'; try { host = new URL(m[0]).hostname.replace(/^www\./, ''); } catch {}
    return mk({ type: 'link', title: host, url: m[0], ...color }, 'Bağlantı kutusu hazır.');
  }
  // "başlık ekle", "title ekle: Merhaba", "Merhaba Ceyda diye başlık koy"
  if (HEAD.test(t) && !/geri ?say|grafi|yapılacak/.test(t)) {
    const quoted = /["“”'](.+?)["“”']/.exec(text), named = /^(.+?)\s+(?:diye|yazan|adında)\s/iu.exec(text);
    const title = (after || quoted?.[1] || named?.[1] || '').trim().slice(0, 80);
    return mk({ type: 'heading', title: title || 'Başlık', ...color }, title ? 'Başlık hazır.' : 'Başlık hazır. Üstüne tıklayıp yazısını değiştirebilirsin.');
  }
  if (/geri ?say|kaç gün/.test(t)) {
    const target = parseDate(text, now);
    let title = after && !/^\d/.test(after) ? after : text;
    title = title.replace(/\d{1,2}[./]\d{1,2}[./]\d{4}|saat\s*\d{1,2}([:.]\d{2})?|\d{1,2}[:.]\d{2}/gi, '')
      .replace(new RegExp(`\\d{1,2}\\s*(${MONTHS.join('|')})(\\s*\\d{4})?\\S*`, 'giu'), '')
      .replace(/\d+\s*(gün|hafta|ay)\s*sonra\S*|yarın\S*/giu, '')
      .replace(/geri ?say\S*|kaç gün.*$|için|ekle\S*|koy\S*|yap\S*|bir(?=\s|$)|oluştur\S*/giu, '').replace(/[:,.]/g, ' ').replace(/\s+/g, ' ').trim().replace(/([ıiuü])m[ae]$/u, '$1');
    return mk({ type: 'countdown', title: cap(title).slice(0, 60) || 'Geri sayım', ...(target ? { target } : {}), ...color },
      target ? 'Geri sayım hazır.' : 'Geri sayım hazır. Tarihini kutunun içinden seçebilirsin.');
  }
  if (/hava/.test(t)) {
    const city = text.split(/\s+/).filter(w => !/^(hava\S*|durumu?\S*|bugün\S*|yarın\S*|için|ekle\S*|göster\S*|koy\S*|nasıl\S*|bana|bir)[?.!]*$/iu.test(w)).join(' ')
      .replace(/['’]\S+/g, '').replace(/[?.!:]/g, '').trim();
    return city ? mk({ type: 'weather', title: `${cap(city)} hava durumu`, city: cap(city), ...color }, 'Hava durumu kutusu hazır.')
      : none('Hangi şehrin hava durumunu istersin? Örneğin “İstanbul hava durumu”.');
  }
  if (/grafi/.test(t)) {
    const pts = splitItems(after).map(x => /^(.*?)\s+(-?\d+(?:[.]\d+)?)$/.exec(x)).filter(Boolean);
    return pts.length ? mk({ type: 'chart', title: 'Grafik', chartType: /çizgi/.test(t) ? 'line' : 'bar', labels: pts.map(p => p[1]), values: pts.map(p => +p[2]), ...color }, 'Grafik hazır.')
      : none('Grafik için veri gerekiyor. Örneğin “grafik: Pzt 3, Sal 5, Çar 2”.');
  }
  if (/pomodoro|zamanlayıcı|kronometre/.test(t)) {
    m = /(\d{1,3})\s*(dk|dakika)?/.exec(t);
    return mk({ type: 'timer', title: /pomodoro/.test(t) ? 'Pomodoro' : 'Zamanlayıcı', minutes: m ? Math.max(1, +m[1]) : 25, ...color }, 'Zamanlayıcı hazır.');
  }
  if (/ilerleme|hedef/.test(t) && (m = /%\s*(\d{1,3})|(\d{1,3})\s*%|yüzde\s*(\d{1,3})|:\s*(\d{1,3})/.exec(t)))
    return mk({ type: 'progress', title: 'İlerleme', percent: Math.min(100, +(m[1] || m[2] || m[3] || m[4])), ...color }, 'İlerleme kutusu hazır.');
  if (/yapılacak|görev|(^|\s)liste|to[- ]?do/.test(t))
    return mk({ type: 'todo', title: /alışveriş/.test(t) ? 'Alışveriş listesi' : /bugün/.test(t) ? 'Bugün yapılacaklar' : 'Yapılacaklar', items: splitItems(after).map(x => ({ t: x, done: false })), ...color }, 'Liste hazır.');
  if (/(^|\s)(not(\s|u|:|$)|yazı|metin)/.test(t))
    return mk({ type: 'note', title: 'Not', text: after || 'Buraya yaz…', ...color }, 'Not hazır.');
  if ((m = /(bütçe|sayı|skor)\S*[^\d]*([\d.,]+)\s*(tl|₺|\$|€)?/.exec(t)))
    return mk({ type: 'stat', title: cap(m[1]), value: m[2], ...(m[3] ? { unit: m[3] === 'tl' ? '₺' : m[3] } : {}), ...color }, 'Sayı kutusu hazır.');
  if (/(^|\s)saat/.test(t)) return mk({ type: 'clock', title: 'Saat', timezone: 'Europe/Istanbul', ...color }, 'Saat hazır.');
  return none(HELP);
}
