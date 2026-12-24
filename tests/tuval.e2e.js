import { test, expect } from '@playwright/test';
const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
let errors;
// ai: null → sunucu kapalı (basit mod); fonksiyon → sahte yapay zekâ yanıtı
async function setup(page, ai = null) {
  errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-12-24T12:00:00+03:00') });
  await page.route('**fonts.g*/**', r => r.abort());
  await page.route('**/geocoding-api.open-meteo.com/**', r => json(r, { results: [{ latitude: 41, longitude: 29 }] }));
  await page.route('**/api.open-meteo.com/**', r => json(r, { current: { temperature_2m: 9.4, weather_code: 2 }, daily: { temperature_2m_max: [11], temperature_2m_min: [5] } }));
  await page.route('http://localhost:3000/health', r => ai ? json(r, { ok: true, ai: true, model: 'gemini-decision-2' }) : json(r, { ok: true, ai: false }));
  await page.route('http://localhost:3000/api/intent', async r => r.request().method() === 'OPTIONS' ? json(r, '') : ai(r));
  await page.goto('/');
}
const dec = (o = {}) => ({ action: 'create', type: 'note', color: 'none', target: 'none', change: 'content', confidence: { action: .97, type: .97, color: .97 }, ...o });
const login = async (page, u = 'ceyda', p = '1234') => { await page.fill('#user', u); await page.fill('#pin', p); await page.click('text=Tuvalimi aç'); };
const say = async (page, t) => { await page.fill('#msg', t); await page.press('#msg', 'Enter'); };
const add = async (page, t) => { await say(page, t); await expect(page.locator('#askQ')).toHaveText('Saklayayım mı?'); await page.click('#yes'); };
const box = (page, type) => page.locator(`#canvas .box[data-type=${type}]`);
test.afterEach(() => expect(errors).toEqual([]));

test('Z1-Z7: giriş, boş tuval, onay, taşı, boyutlandır, iyileştir, sil, kalıcılık', async ({ page }) => {
  await setup(page); await login(page);
  await expect(page.locator('#canvas .box')).toHaveCount(0); await expect(page.locator('#ai')).toHaveText('Basit mod');
  await page.screenshot({ path: 'ekran-goruntuleri/bos-tuval.png' });
  await say(page, 'Not: silinecek'); await expect(page.locator('#canvas .box.preview')).toHaveCount(1); await page.click('#no'); await expect(page.locator('#canvas .box')).toHaveCount(0);
  await add(page, '15 Ocak final sınavıma geri sayım koy'); await add(page, 'Bugünkü yapılacaklarım: sunum, spor, market');
  await say(page, 'İstanbul hava durumu'); await expect(page.locator('.preview')).toContainText('9°'); await page.screenshot({ path: 'ekran-goruntuleri/onay.png' }); await page.click('#yes');
  await add(page, '25 dakikalık pomodoro'); await add(page, 'çalışma grafiği: Pzt 3, Sal 5, Çar 2, Per 6'); await add(page, 'Kitap hedefim %40 ilerleme'); await add(page, 'Not: Kütüphane kartını yenile'); await add(page, 'saat koy');
  await expect(page.locator('#canvas .box')).toHaveCount(8);
  await say(page, 'geri sayıma ilerleme çubuğu ekle'); await expect(box(page, 'countdown').locator('.bar')).toBeVisible();
  await page.locator('#canvas').getByLabel('spor').check();
  // taşı
  const n = box(page, 'note'), a = await n.boundingBox(); await page.mouse.move(a.x + 40, a.y + 18); await page.mouse.down(); await page.mouse.move(a.x + 340, a.y + 160, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300);
  await n.scrollIntoViewIfNeeded(); const b = await n.boundingBox(); expect(Math.abs(b.x - a.x)).toBeGreaterThan(100);
  // boyutlandır
  await page.mouse.move(b.x + b.width - 8, b.y + b.height - 8); await page.mouse.down(); await page.mouse.move(b.x + b.width + 110, b.y + b.height + 70, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300);
  const c = await n.boundingBox(); expect(c.width).toBeGreaterThan(b.width + 50); expect(c.height).toBeGreaterThan(b.height + 30);
  // sil ve geri al
  await box(page, 'clock').hover(); await box(page, 'clock').getByTitle('Sil').click(); await expect(page.locator('#canvas .box')).toHaveCount(7); await page.click('#toast button'); await expect(page.locator('#canvas .box')).toHaveCount(8);
  await say(page, 'saati sil'); await expect(box(page, 'clock')).toHaveCount(0);
  const layout = () => page.locator('#canvas .box').evaluateAll(x => x.map(e => [e.dataset.id, e.style.cssText]).sort()); const before = await layout();
  await page.reload(); await expect(page.locator('#canvas .box')).toHaveCount(7); expect(await layout()).toEqual(before); await expect(page.locator('#canvas').getByLabel('spor')).toBeChecked();
  await expect(box(page, 'weather')).toContainText('9°'); await page.screenshot({ path: 'ekran-goruntuleri/dolu-tuval.png' });
  await page.click('#logout'); await login(page, 'ayse'); await expect(page.locator('#canvas .box')).toHaveCount(0);
  await page.click('#logout'); await login(page, 'ceyda', '9999'); await expect(page.locator('#loginErr')).toContainText('PIN hatalı');
  await login(page); await expect(page.locator('#canvas .box')).toHaveCount(7);
});
test('Z9: bozuk çıktı, 500 ve kopan bağlantı sayfayı çökertmez', async ({ page }) => {
  let mode = 'ok';
  await setup(page, r => mode === 'ok' ? json(r, dec()) : mode === 'bad' ? json(r, dec({ type: 'script' })) : mode === '500' ? json(r, 'patladı', 500) : r.abort());
  await login(page); await expect(page.locator('#ai')).toHaveText('Gemini Decision hazır'); await add(page, 'herhangi bir şey'); await expect(page.locator('#canvas .box')).toContainText('Not');
  for (const [m, msg] of [['bad', 'geçersiz bir yanıt'], ['500', 'hata verdi'], ['abort', 'ulaşılamadı']]) { mode = m; await say(page, 'bana şiir oku'); await expect(page.locator('#toast')).toContainText(msg); await expect(page.locator('#canvas .box')).toHaveCount(1); }
  await say(page, 'Ankara hava durumu'); await expect(page.locator('#askNote')).toContainText('Basit modla'); await page.click('#yes'); await expect(page.locator('#canvas .box')).toHaveCount(2);
});
test('önizleme iyileştirilebilir, "hayır" yazınca kaybolur', async ({ page }) => {
  await setup(page); await login(page); await say(page, 'final için geri sayım'); await expect(page.locator('.preview input')).toBeVisible();
  await say(page, 'geri sayımı mavi yap'); await expect(page.locator('.preview.c-mavi')).toHaveCount(1); await say(page, 'hayır'); await expect(page.locator('#canvas .box')).toHaveCount(0);
});
test('başlık: eklenir, yerinde yazılır, kalıcıdır', async ({ page }) => {
  await setup(page); await login(page); await add(page, 'title ekle'); await page.locator('#canvas').getByLabel('Başlık metni').fill('Ceyda’nın tuvali'); await add(page, 'liste ekle');
  await page.reload(); await expect(page.locator('#canvas').getByLabel('Başlık metni')).toHaveValue('Ceyda’nın tuvali'); await page.screenshot({ path: '/tmp/baslik.png' });
});
test('yapay zekâ kararsız kalırsa kurallar devreye girer', async ({ page }) => {
  await setup(page, r => json(r, dec({ action: 'none' }))); await login(page); await expect(page.locator('#ai')).toHaveText('Gemini Decision hazır');
  await add(page, 'title ekle'); await expect(box(page, 'heading')).toHaveCount(1); await say(page, 'nasılsın'); await expect(page.locator('#toast')).toContainText('kutuya çeviremedim');
});
test('komutlar: ekle, değiştir, yoksa bildir ve ekle, geri al, yan panel', async ({ page }) => {
  await setup(page); await login(page); await expect(page.locator('#cmds')).toBeVisible();
  await say(page, "title'ı Merhaba yap"); await expect(page.locator('#askNote')).toContainText('“Başlık” yoktu'); await page.click('#yes');
  const h = page.locator('#canvas').getByLabel('Başlık metni'); await expect(h).toHaveValue('Merhaba');
  await say(page, 'bunu Selam yap'); await expect(h).toHaveValue('Selam'); await expect(page.locator('#ask')).toBeHidden();
  await say(page, "title'ı değiştir"); await expect(page.locator('#toast')).toContainText('Yeni başlığı yaz'); await say(page, 'Yeni metin'); await expect(h).toHaveValue('Yeni metin'); await expect(page.locator('#target')).toBeHidden();
  await say(page, 'geri al'); await expect(h).toHaveValue('Selam');
  await say(page, 'bunu kırmızı yap'); await expect(page.locator('#canvas .box.c-kirmizi')).toHaveCount(1);
  const x = () => box(page, 'heading').evaluate(e => e.offsetLeft), x0 = await x(); await say(page, 'başlığı en sağa taşı'); await page.waitForTimeout(300); expect(await x()).toBeGreaterThan(x0);
  await page.screenshot({ path: 'ekran-goruntuleri/komutlar.png' });
  await page.click('#tabLib'); await expect(page.locator('.tile')).toHaveCount(11); await page.screenshot({ path: 'ekran-goruntuleri/bilesenler.png' });
  await page.getByLabel('Grafik ekle').click(); await expect(page.locator('#askQ')).toHaveText('Saklayayım mı?'); await page.click('#yes'); await expect(page.locator('#canvas .box[data-type=chart]')).toHaveCount(1);
  await page.getByLabel('Not ekle').dragTo(page.locator('#scroll'), { targetPosition: { x: 200, y: 420 } }); await page.click('#yes'); await expect(page.locator('#canvas .box')).toHaveCount(3);
  await say(page, 'hepsini sil'); await expect(page.locator('#canvas .box')).toHaveCount(0); await page.click('#undo'); await expect(page.locator('#canvas .box')).toHaveCount(3);
  await page.click('#tabCmd'); await page.locator('.cmd', { hasText: 'listeye market ekle' }).click(); await page.click('#send'); await expect(page.locator('#askNote')).toContainText('yoktu');
});
test('bozuk kayıt ve dar ekran', async ({ page }) => {
  await setup(page); await login(page); await add(page, 'Not: a'); await add(page, 'saat koy');
  await page.evaluate(() => { const k = 'tuval:canvas:ceyda', b = JSON.parse(localStorage[k]); b.push({ type: 'x' }, null); localStorage[k] = JSON.stringify(b); });
  await page.setViewportSize({ width: 390, height: 780 }); await page.reload(); await expect(page.locator('#canvas .box')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); await page.screenshot({ path: '/tmp/mobil.png' });
});
test('snapshot: sabit tuval', async ({ page }) => {
  await setup(page); await page.clock.setFixedTime(new Date('2026-12-24T12:00:00+03:00')); await login(page);
  await add(page, '15 Ocak final sınavıma geri sayım koy'); await add(page, 'Kitap hedefim %40 ilerleme'); await add(page, 'çalışma grafiği: Pzt 3, Sal 5'); await add(page, 'Not: Sabit not');
  await expect(page.locator('#canvas')).toHaveScreenshot('sabit-tuval.png', { maxDiffPixelRatio: 0.02 });
});
