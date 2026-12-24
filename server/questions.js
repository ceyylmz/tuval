// Gemini Decision 2'ye sorulan çoktan seçmeli sorular. Model metin üretmez; yalnızca seçer.
import { CATALOG, COLORS } from '../docs/schema.js';
const TYPE = {
  heading: 'Büyük başlık yazısı (title, başlık, isim, slogan)', note: 'Serbest not, hatırlatma ya da paragraf yazısı', todo: 'Yapılacaklar, görev, alışveriş ya da madde listesi',
  countdown: 'Bir tarihe veya olaya kalan süre, geri sayım (sınav, tatil, doğum günü)', clock: 'Şu anki saat, dünya saati', weather: 'Bir şehrin hava durumu, sıcaklık, yağmur',
  chart: 'Birden çok sayının grafiği, çizelgesi', link: 'Bir web sitesine bağlantı, adres', progress: 'Yüzdeyle ilerleme veya hedef çubuğu',
  stat: 'Tek bir büyük sayı: bütçe, skor, sayaç', timer: 'Dakika tutan zamanlayıcı, pomodoro, odaklanma süresi',
};
const COLOR = { beyaz: 'beyaz', krem: 'krem, bej', yesil: 'yeşil', mavi: 'mavi, lacivert', sari: 'sarı', pembe: 'pembe', mor: 'mor', kirmizi: 'kırmızı', turuncu: 'turuncu', koyu: 'siyah, koyu' };
export const CHANGES = {
  content: 'Kutunun içeriği, yazısı, değeri, tarihi ya da şehri değişsin', title: 'Yalnızca kutunun başlığı/adı değişsin', add_item: 'Listeye yeni madde eklensin', color: 'Rengi değişsin',
  bigger: 'Büyüsün', smaller: 'Küçülsün', left: 'Sola taşınsın', right: 'Sağa taşınsın', top: 'En üste, yukarı taşınsın', bottom: 'En alta, aşağı taşınsın', center: 'Ortalansın',
  progress_on: 'Geri sayıma ilerleme çubuğu eklensin', progress_off: 'İlerleme çubuğu kaldırılsın', duplicate: 'Kopyası oluşturulsun',
};
export function buildQuestions(boxes) {
  const q = {
    action: { type: 'choice', instructions: 'Kullanıcı kişisel tuvalinde ne yapılmasını istiyor?', criteria: {
      create: 'Tuvale yeni bir kutu eklensin ya da bir bilgi gösterilsin', update: 'Tuvalde zaten var olan bir kutu değişsin, taşınsın veya boyutlansın', delete: 'Var olan bir kutu silinsin', none: 'Sohbet, anlamsız istek ya da hiçbir kutuyla karşılanamayan istek' } },
    type: { type: 'choice', instructions: 'İstek yeni bir kutu gerektiriyorsa en uygun bileşen hangisi?', criteria: Object.fromEntries(Object.keys(CATALOG).map(k => [k, TYPE[k]])) },
    color: { type: 'choice', instructions: 'Kullanıcı açıkça bir renk istedi mi?', criteria: { none: 'Renkten söz etmedi', ...Object.fromEntries(COLORS.map(c => [c, COLOR[c]])) } },
  };
  if (boxes.length) {
    q.target = { type: 'choice', instructions: 'İstek tuvaldeki hangi kutuyla ilgili?', criteria: { none: 'Hiçbiri, yeni bir kutu isteniyor', ...Object.fromEntries(boxes.map(b => [b.id, `${CATALOG[b.type].name}: ${b.title}`.slice(0, 120)])) } };
    q.change = { type: 'choice', instructions: 'Var olan bir kutu değişecekse nasıl değişsin?', criteria: CHANGES };
  }
  return q;
}
