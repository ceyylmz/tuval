# Tuval

Boş başlayan ve sen istedikçe şekillenen, AI-native kişisel sayfa. Ne görmek istediğini yazarsın ya da söylersin; Tuval onu bir kutuya çevirir ve sorar: **"Saklayayım mı?"**

- **Canlı:** https://ceyylmz.github.io/tuval/
- **Demo videosu:** https://youtu.be/GBaRs9Pcbdg (otomatik ekran kaydı, yerel kopyada; Gemini Decision kararları ve hava durumu canlı siteden önceden alınan yanıtlardır)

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

Yan panelde seçili kutuya göre değişen örnek komutlar ve tıklanabilen ya da sürüklenebilen 11 bileşen var. Net komutları (`docs/local.js`) kurallar anında uygular; serbest istekleri Gemini Decision karara bağlar. Böylece "bunu sil" gibi bir komut her seferinde aynı sonucu verir ve kota harcamaz.

## Mimari: decision, not generate

```mermaid
flowchart LR
  U[Kullanıcının isteği] --> K{Net komut mu?}
  K -->|"bunu mavi yap"| B[Kurallar, anında]
  K -->|serbest istek| R[Render<br>anahtarı gizleyen sunucu]
  R -->|çoktan seçmeli sorular| G[Gemini Decision 2]
  G -->|seçim + güven oranı| R
  R --> C[Kod alanları çıkarır<br>tarih, şehir, sayı]
  B --> V[Şema doğrulaması]
  C --> V
  V --> S{Saklayayım mı?}
  S -->|Evet| L[(localStorage)]
```

Yapay zekâ olarak yalnızca **Gemini Decision 2** (`gemini-decision-2`, Decisions API) kullanılır. Bu model metin üretmez; verilen seçeneklerden birini güven oranıyla seçer. Tek istekte şunlar sorulur (`server/questions.js`):

- **action:** ekle, değiştir, sil ya da hiçbiri
- **type:** 11 bileşenden hangisi
- **color:** hangi renk
- **target** ve **change:** hangi kutu nasıl değişsin (tuvalde kutu varsa)

Tarih, şehir, sayı ve metin gibi alanları model değil, kod kullanıcının cümlesinden çıkarır (`docs/local.js`). Güven %45'in altındaysa kutu oluşturulmaz, kullanıcıya sorulur. Sonuç `docs/schema.js` ile doğrulanır. Metinler `textContent` ile yazılır, sayfada sıkı bir CSP vardır.

Render'ın ücretsiz sunucusu boştayken uyur ve uyanması yaklaşık bir dakika sürer. Bu sırada kural tabanlı **basit mod** kısa komutları karşılar; üstteki gösterge hangi modda olduğunu söyler.

**Teknolojiler:** HTML/CSS/JavaScript (framework yok), Node.js, Gemini Decisions API (`gemini-decision-2`), Open-Meteo, Playwright.

**Sorgu maliyeti:** Ücretsiz katmanda 0. Ücretli katmanda 1M girdi tokenı 0,10 $, çıktı ücretsiz; sorgu başına yaklaşık 0,0001 $ (tahmin: 1.000 token).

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
| Birim: şema, golden set (basit mod), ızgara, sunucu hataları | `npm test` | 25/25 |
| Tarayıcı: Z1–Z7 ve Z9 akışları, mobil, snapshot | `npx playwright install chromium && npm run test:e2e` | 8/8 |
| Golden set, gerçek model | `npm run test:golden -- https://tuval-api-ceyylmz.onrender.com` | 12/12 |

`tests/golden.json` 12 niyet ve beklenen kutu tanımını içerir. Tarayıcı testlerinde yapay zekâ ve hava durumu yanıtları sahtedir. Model ve sorular sabittir; golden testi her isteği iki kez sorup kararları karşılaştırır. 



**Canlı karar sonucu** (24 Aralık 2026, canlı siteden, her niyet bir kez):

- Golden set: 12/12 doğru tip, beklenen alanların tamamı doğru. Tip kararlarında güven %94–99, yanıtlar 0,35–0,76 saniye.
- Serbest cümleler: "Ankara'da yağmur yağacak mı" → hava durumu (Ankara); "finali biraz daha büyük görmek istiyorum" → var olan geri sayımı büyüttü.
- Bilinen zayıflık: "bana şiir oku" isteğini reddetmek yerine not olarak önerdi (işlem güveni %61). Kullanıcı "Hayır" diyerek geçebilir.

Snapshot Linux'ta alındı; başka sistemde önce `npx playwright test --update-snapshots` çalıştır.

## Sınırlar

Hesap ve kutular yalnızca kullanılan tarayıcıda durur. PIN, aynı bilgisayardaki tuvalleri ayırır; sunucu tabanlı bir hesabın güvenliğini sağlamaz.
