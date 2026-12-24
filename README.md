# Tuval

Boş başlayan ve sen istedikçe şekillenen, AI-native kişisel sayfa. Ne görmek istediğini yazarsın ya da söylersin; Tuval onu bir kutuya çevirir ve sorar: **"Saklayayım mı?"**

- **Canlı:** https://ceyylmz.github.io/tuval/
- **Demo videosu:** _YouTube linkini buraya ekle_

| Boş tuval | Dolu tuval |
|---|---|
| ![Boş tuval](ekran-goruntuleri/bos-tuval.png) | ![Dolu tuval](ekran-goruntuleri/dolu-tuval.png) |

![Saklayayım mı?](ekran-goruntuleri/onay.png)

_Görüntüler otomatik testten alınmıştır; hava durumu değerleri örnek veridir._

## Zorunlu özellikler

| # | Nasıl karşılanıyor |
|---|---|
| Z1 Giriş | Kullanıcı adı + PIN ile yerel oturum. Her kullanıcı kendi tuvalini görür |
| Z2 Boş tuval | İlk girişte hiçbir kutu yok |
| Z3 Niyetten kutu | Yazıyla ya da Web Speech API ile sesle |
| Z4 Onay | Yeni kutu kesikli çerçeveyle önizlenir; Evet saklar, Hayır kaldırır |
| Z5 Pin, taşı, boyutlandır | 12 sütunlu ızgara; fareyle ya da ok tuşlarıyla (Shift: boyut) |
| Z6 Düzenle, sil | Komutla: "başlığı Merhaba yap", "bunu mavi yap", "listeye süt ekle", "notu sil". Değişiklik hemen uygulanır, "geri al" ile döner. İstenen kutu yoksa bildirilir ve yenisi önerilir |
| Z7 Kalıcılık | localStorage; konum, boyut ve içerik korunur |
| Z8 Canlı yayın | GitHub Pages |
| Z9 Hata yönetimi | Zaman aşımı, API hatası ve şemaya uymayan çıktı anlaşılır mesaja çevrilir, tuval bozulmaz |

## Komutlar ve bileşenler

| Komutlar | Bileşen kütüphanesi |
|---|---|
| ![Komut paneli](ekran-goruntuleri/komutlar.png) | ![Bileşen kütüphanesi](ekran-goruntuleri/bilesenler.png) |

Yan panelde seçili kutuya göre değişen örnek komutlar ve tıklanabilen ya da sürüklenebilen 11 bileşen var. Net komutları (`docs/local.js`) kurallar anında uygular; serbest istekler yapay zekâya gider. Böylece "bunu sil" gibi bir komut her seferinde aynı sonucu verir ve kota harcamaz.

## Mimari: decision, not generate

```mermaid
flowchart LR
  U[Kullanıcının isteği] --> P[GitHub Pages<br>arayüz]
  P -->|istek + kutular| R[Render<br>anahtarı gizleyen sunucu]
  R -->|JSON şeması, temperature 0| G[Gemini]
  G -->|kutu tanımı| R
  R -->|doğrulanmış karar| P
  P --> S{Saklayayım mı?}
  S -->|Evet| L[(localStorage)]
  P -.->|sunucu yoksa| B[Basit mod<br>kurallar]
  B -.-> S
```

LLM HTML ya da kod üretmez. `docs/schema.js` içindeki 11 bileşenden birini seçer ve alanlarını doldurur: başlık, not, yapılacaklar, geri sayım, saat, hava durumu, grafik, bağlantı, ilerleme, sayı, zamanlayıcı. Çıktı hem sunucuda hem tarayıcıda aynı şemayla doğrulanır; uymayan reddedilir. Metinler `textContent` ile yazılır, sayfada sıkı bir CSP vardır.

Render'ın ücretsiz sunucusu boştayken uyur ve uyanması yaklaşık bir dakika sürer. Bu sırada kural tabanlı **basit mod** kısa komutları karşılar; üstteki gösterge hangi modda olduğunu söyler.

**Teknolojiler:** HTML/CSS/JavaScript (framework yok), Node.js, Gemini API (`gemini-3.5-flash-lite`), Open-Meteo, Playwright.

**Sorgu maliyeti:** Ücretsiz katmanda 0. Ücretli katmanda yaklaşık 0,0008 $ (tahmin: 1.800 girdi, 120 çıktı tokenı; 1M token başına 0,30 $ / 2,50 $).

## Önceki sürüme göre yenilikler

İlk Tuval, Express ve SQLite ile çalışan bir site kurucuydu. Bu sürümde: "Saklayayım mı?" onayı, canlı kutular (geri sayım, saat, hava durumu, grafik, zamanlayıcı), JSON şemasıyla katı doğrulama, zaman aşımı, statik yayın, ızgara yerleşimi ve testler eklendi.

## Kurulum

Node.js 20.12+ gerekir.

```bash
npm install
cp .env.example .env    # GEMINI_API_KEY değerini gir (isteğe bağlı)
npm start               # API: http://localhost:3000
npm run web             # ikinci terminalde, arayüz: http://localhost:8080
```

**Yayın:** Render → New → Blueprint → bu repo (`render.yaml`), `GEMINI_API_KEY` değerini gir. GitHub → Settings → Pages → `main` / `/docs`. Render'ın verdiği adres farklıysa `docs/config.js` içinde güncelle.

## Testler

| Test | Komut | Sonuç |
|---|---|---|
| Birim: şema, golden set (basit mod), ızgara, sunucu hataları | `npm test` | 24/24 |
| Tarayıcı: Z1–Z7 ve Z9 akışları, mobil, snapshot | `npx playwright install chromium && npm run test:e2e` | 8/8 |
| Golden set, gerçek model | `npm run test:golden -- https://tuval-api-ceyylmz.onrender.com` | Tip doğruluğu 19/20 |

`tests/golden.json` 12 niyet ve beklenen kutu tanımını içerir. Tarayıcı testlerinde yapay zekâ ve hava durumu yanıtları sahtedir. Model, istek, şema ve `temperature: 0` sabittir; model yine de birebir aynı çıktıyı garanti etmez, bu yüzden golden testi her isteği iki kez sorup karşılaştırır. 

**Canlı golden sonucu** (24 Aralık 2026, başlık eklenmeden önceki sürüm, 10 niyet × 2 çalıştırma, canlı siteden):

- Doğru tip ve geçerli şema: 19/20. Kalan bir istekte Gemini üç denemede de hata döndürdü; arayüz bu durumda basit moda geçer.
- Bütün alanlar beklendiği gibi: 18/20. Bir çalıştırmada şehir "İstanbul" yerine "Istanbul" yazıldı.
- İki çalıştırmada birebir aynı kutu: 4/10. Farklar çoğunlukla başlıkta (ör. "Kitap Okuma" / "Kitap Okuma Hedefi"). `temperature: 0` tek başına determinizm sağlamıyor; bu yüzden test metne değil, tip ve kritik alanlara bakıyor.

Snapshot Linux'ta alındı; başka sistemde önce `npx playwright test --update-snapshots` çalıştır.

## Sınırlar

Hesap ve kutular yalnızca kullanılan tarayıcıda durur. PIN, aynı bilgisayardaki tuvalleri ayırır; sunucu tabanlı bir hesabın güvenliğini sağlamaz.
