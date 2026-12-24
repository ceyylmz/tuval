import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { validateBox, validateDecision } from '../docs/schema.js'; import { applyDecision, localParse, parseDate } from '../docs/local.js';
import { findSpot, settle, overlap } from '../docs/grid.js'; import { matches } from './check.js'; import { decide, server } from '../server/server.js';
const g = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url)));

for (const c of g.cases) test('golden (basit mod): ' + c.intent, () => {
  const d = validateDecision(localParse(c.intent, { now: g.now }));
  assert.equal(d.ok, true, d.error); assert.equal(d.action, 'create'); assert.ok(matches(d.box, c.expect), JSON.stringify(d.box));
});
test('şema: geçersiz çıktılar reddedilir', () => {
  for (const b of [null, [], 'x', { type: 'html', title: 'x' }, { type: 'constructor' }, { type: 'note', title: 'x' }, { type: 'note', text: 5 },
    { type: 'link', url: 'javascript:alert(1)' }, { type: 'countdown', target: 'yarın' }, { type: 'countdown', target: '2027-02-31T09:00' },
    { type: 'progress', percent: 400 }, { type: 'chart', labels: ['a'], values: [1, 2] }, { type: 'clock', timezone: 'Mars/Olympus' }, { type: 'note', text: 'a', w: 99 }])
    assert.equal(validateBox(b).ok, false, JSON.stringify(b));
});
test('şema: katalog dışı alanlar atılır', () => assert.equal('html' in validateBox({ type: 'note', text: 'a', html: '<script>' }).box, false));
test('update eski alanları korur, tipi değiştirmez', () => {
  const old = { id: 'a', type: 'countdown', title: 'Final', color: 'koyu', w: 4, h: 3, target: '2027-01-15T09:00', start: '2026-12-24T12:00' };
  const v = validateDecision({ action: 'update', id: 'a', box: { type: 'note', title: 'Final', showProgress: true } }, [old]);
  assert.equal(v.box.type, 'countdown'); assert.equal(v.box.target, old.target); assert.equal(v.box.start, old.start); assert.equal(v.box.showProgress, true);
  assert.equal(validateDecision({ action: 'delete', id: 'yok' }, [old]).ok, false);
});
test('basit mod: düzenleme ve silme', () => {
  const boxes = [{ id: 'a', type: 'countdown', title: 'Final', color: 'koyu', w: 4, h: 3, target: '2027-01-15T09:00' }, { id: 'b', type: 'note', title: 'Not', color: 'sari', w: 3, h: 3, text: 'x' }];
  assert.deepEqual(localParse('geri sayıma ilerleme çubuğu ekle', { boxes }).box, { showProgress: true });
  assert.equal(localParse('geri sayıma ilerleme çubuğu ekle', { boxes: [...boxes, { id: 'c', type: 'progress', title: 'İlerleme', color: 'beyaz', w: 4, h: 2, percent: 4 }] }).id, 'a');
  assert.equal(localParse('notu sil', { boxes }).id, 'b'); assert.equal(localParse('notu sil', { boxes }).action, 'delete');
  assert.equal(localParse('mavi yap', { boxes, targetId: 'b' }).box.color, 'mavi');
  assert.equal(localParse('mavi not ekle', { boxes }).action, 'create');
  assert.equal(localParse('bana şiir oku', { boxes }).action, 'none');
});
test('basit mod: kısa istekler', () => {
  for (const [q, type] of [['başlık ekle', 'heading'], ['Title ekle', 'heading'], ['bir başlık koy', 'heading'], ['liste ekle', 'todo'], ['yazı ekle', 'note'], ['not ekle', 'note'], ['todo ekle', 'todo'], ['saat ekle', 'clock'], ['geri sayım ekle', 'countdown']])
    for (const boxes of [[], [{ id: 'h', type: 'heading', title: 'Başlık', color: 'beyaz', w: 6, h: 2 }]]) { const d = validateDecision(localParse(q, { boxes, now: g.now }), boxes); assert.equal(d.action, 'create', q); assert.equal(d.box.type, type, q); }
  const h = [{ id: 'h', type: 'heading', title: 'Başlık', color: 'beyaz', w: 6, h: 2 }];
  assert.equal(localParse('başlığı Merhaba yap', { boxes: h }).box.title, 'Merhaba'); assert.equal(localParse('başlığı mavi yap', { boxes: h }).box.color, 'mavi');
  assert.equal(localParse('Merhaba Ceyda diye başlık koy', {}).box.title, 'Merhaba Ceyda');
});
test('tarih: geçmiş gün gelecek yıla kayar', () => { assert.equal(parseDate('3 Mart 14:30', g.now), '2027-03-03T14:30'); assert.equal(parseDate('3 gün sonra', g.now), '2026-12-27T09:00'); });
test('ızgara: çakışma kalmaz, sabit kutu yerinde durur', () => {
  const bs = [{ id: 'a', x: 0, y: 0, w: 4, h: 3 }, { id: 'b', x: 2, y: 1, w: 4, h: 3 }, { id: 'c', x: 0, y: 2, w: 6, h: 2 }], pos = settle(bs, bs[1]);
  const out = bs.map(b => ({ ...b, ...pos.get(b.id) })); assert.deepEqual(pos.get('b'), { x: 2, y: 1 });
  for (const a of out) for (const b of out) assert.equal(overlap(a, b), false); assert.deepEqual(findSpot([bs[0]], 4, 2), { x: 4, y: 0 });
});
const ans = (o, conf = 0.95) => ({ answers: Object.fromEntries(Object.entries({ action: 'create', type: 'note', color: 'none', ...o }).map(([k, choice]) => [k, { type: 'choice', choice, confidence: conf }])) });
test('sunucu: karar modeli yalnızca sunulan seçenekleri döndürebilir, hatalar güvenli', async t => {
  const real = globalThis.fetch; t.after(() => { globalThis.fetch = real; }); let sent;
  const reply = (body, status = 200) => { globalThis.fetch = async (u, o) => { sent = { u, ...JSON.parse(o.body) }; return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }); }; };
  const ask = boxes => decide({ text: 'x', boxes }, 'test');
  reply(ans({ type: 'heading' })); assert.equal((await ask()).type, 'heading'); assert.match(sent.u, /v1beta\/decisions$/); assert.equal(sent.model, 'gemini-decision-2'); assert.equal(sent.questions.target, undefined);
  reply(ans({ action: 'update', target: 'k1', change: 'bigger' })); assert.equal((await ask([{ id: 'k1', type: 'note', title: 'N' }])).target, 'k1'); assert.deepEqual(Object.keys(sent.questions.target.criteria), ['none', 'k1']);
  reply(ans({ type: 'iframe' })); await assert.rejects(() => ask(), { status: 422 }); reply('bozuk {'); await assert.rejects(() => ask(), { status: 422 });
  reply('kota', 429); await assert.rejects(() => ask(), { status: 429 }); reply('x', 500); await assert.rejects(() => ask(), { status: 502 });
  let n = 0; globalThis.fetch = async () => ++n < 2 ? new Response('yoğun', { status: 503 }) : new Response(JSON.stringify(ans({}))); assert.equal((await ask()).type, 'note'); assert.equal(n, 2);
  globalThis.fetch = async () => { throw new DOMException('t', 'TimeoutError'); }; await assert.rejects(() => ask(), { status: 504 });
  await assert.rejects(() => decide({ text: 'x' }, ''), { status: 503 });
});
test('karar → kutu: alanları kod çıkarır', () => {
  const D = (o, c = 0.9) => ({ action: 'create', type: 'note', color: 'none', target: 'none', change: 'content', confidence: { action: c, type: c, color: c }, ...o });
  for (const [text, type, want] of [['üstte kocaman adım yazsın: Ceyda', 'heading', { title: 'Ceyda' }], ['15 Ocakta finalim var ne kadar kaldı', 'countdown', { target: '2027-01-15T09:00' }], ["Ankara'da yağmur yağacak mı", 'weather', { city: 'Ankara' }], ['yarın dişçiye git', 'note', { text: 'yarın dişçiye git' }], ['süt, ekmek, yumurta almam lazım', 'todo', {}], ['45 dakika odaklanacağım', 'timer', { minutes: 45 }], ['tezin %60 kadarı bitti', 'progress', { percent: 60 }]]) {
    const v = validateDecision(applyDecision(D({ type }), text, { now: g.now })); assert.equal(v.ok, true, text); assert.equal(v.box.type, type); for (const k in want) assert.equal(v.box[k], want[k], text);
  }
  for (const c of g.cases) { const v = validateDecision(applyDecision(D({ type: c.expect.type }), c.intent, { now: g.now })); assert.ok(v.ok && matches(v.box, c.expect), c.intent + JSON.stringify(v)); }
  assert.equal(applyDecision(D({}, 0.3), 'x').action, 'none');
  const boxes = [{ id: 'k1', type: 'heading', title: 'Başlık', color: 'beyaz', w: 6, h: 2 }];
  assert.deepEqual(applyDecision(D({ action: 'update', target: 'k1', change: 'color', color: 'mavi' }), 'x', { boxes }).box, { color: 'mavi' });
  assert.equal(applyDecision(D({ action: 'update', target: 'k1', change: 'bigger' }), 'x', { boxes }).box.w, 8); assert.deepEqual(applyDecision(D({ action: 'update', target: 'k1', change: 'top' }), 'x', { boxes }).dirs, ['top']); assert.equal(applyDecision(D({ action: 'delete', target: 'k1' }), 'x', { boxes }).id, 'k1');
});
test('sunucu: yalnızca izinli kaynak ve geçerli istek', async t => {
  await new Promise(r => server.listen(0, r)); t.after(() => server.close()); const u = `http://localhost:${server.address().port}`;
  const post = (origin, body) => fetch(u + '/api/intent', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body });
  assert.equal((await post('https://kotu.example', '{}')).status, 403); assert.equal((await post('http://localhost:8080', '{bozuk')).status, 400);
  const h = await fetch(u + '/health', { headers: { origin: 'http://localhost:8080' } }); assert.equal(h.headers.get('access-control-allow-origin'), 'http://localhost:8080');
});
test('komutlar: her kutu tipi komutla değişir', () => {
  const bs = [
    { id: 'he', type: 'heading', title: 'Başlık', color: 'beyaz', w: 6, h: 2 }, { id: 'no', type: 'note', title: 'Not', color: 'sari', w: 3, h: 3, text: 'süt al' },
    { id: 'to', type: 'todo', title: 'Yapılacaklar', color: 'yesil', w: 3, h: 4, items: [{ t: 'spor', done: false }, { t: 'market', done: false }] },
    { id: 'co', type: 'countdown', title: 'Final sınavı', color: 'koyu', w: 4, h: 3, target: '2027-01-15T09:00' }, { id: 'cl', type: 'clock', title: 'Saat', color: 'beyaz', w: 3, h: 2 },
    { id: 'we', type: 'weather', title: 'İstanbul hava durumu', color: 'mavi', w: 3, h: 3, city: 'İstanbul' }, { id: 'ch', type: 'chart', title: 'Grafik', color: 'beyaz', w: 5, h: 4, chartType: 'bar', labels: ['a'], values: [1] },
    { id: 'li', type: 'link', title: 'GitHub', color: 'beyaz', w: 3, h: 2, url: 'https://github.com' }, { id: 'pr', type: 'progress', title: 'İlerleme', color: 'beyaz', w: 4, h: 2, percent: 40 },
    { id: 'st', type: 'stat', title: 'Bütçe', color: 'krem', w: 3, h: 2, value: '100' }, { id: 'ti', type: 'timer', title: 'Pomodoro', color: 'pembe', w: 3, h: 3, minutes: 25 }];
  const run = (q, o = {}) => localParse(q, { boxes: bs, now: g.now, ...o });
  for (const [q, id, want] of [
    ['title’ı Merhaba yap', 'he', { title: 'Merhaba' }], ["title'ı Merhaba dünya olarak değiştir", 'he', { title: 'Merhaba dünya' }], ['başlığı değiştir: Selam', 'he', { title: 'Selam' }], ['başlığa Hoş geldin yaz', 'he', { title: 'Hoş geldin' }], ['titleda Merhaba yazsın', 'he', { title: 'Merhaba' }],
    ['başlığı kırmızı yap', 'he', { color: 'kirmizi' }], ['notu yarın sınav var yap', 'no', { text: 'yarın sınav var' }], ['notta süt yerine ekmek yaz', 'no', { title: 'Not', text: 'ekmek al' }], ['notu mavi yap', 'no', { color: 'mavi' }], ['notun başlığını Alışveriş yap', 'no', { title: 'Alışveriş' }],
    ['listeye süt ekle', 'to', { items: [...bs[2].items, { t: 'süt', done: false }] }], ['listede sporu tamamla', 'to', { items: [{ t: 'spor', done: true }, bs[2].items[1]] }], ['listeden marketi çıkar', 'to', { items: [bs[2].items[0]] }],
    ['geri sayımı 20 Ocak 14:00 yap', 'co', { target: '2027-01-20T14:00' }], ['final sınavını büyüt', 'co', { w: 6, h: 4 }], ['saati Londra yap', 'cl', { timezone: 'Europe/London', title: 'Londra' }], ['havayı Ankara yap', 'we', { city: 'Ankara', title: 'Ankara hava durumu' }],
    ['grafiği çizgi yap', 'ch', { chartType: 'line' }], ['grafiği değiştir: Oca 5, Şub 8', 'ch', { labels: ['Oca', 'Şub'], values: [5, 8] }], ['linki youtube.com yap', 'li', { url: 'https://youtube.com', title: 'youtube.com' }], ['ilerlemeyi %70 yap', 'pr', { percent: 70 }],
    ['bütçeyi 15000 tl yap', 'st', { value: '15000', unit: '₺' }], ['pomodoroyu 50 dakika yap', 'ti', { minutes: 50 }]]) {
    const d = run(q); assert.equal(d.action, 'update', q + ' ' + JSON.stringify(d)); assert.equal(d.id, id, q); assert.deepEqual(d.box, want, q); assert.equal(validateDecision(d, bs).ok, true, q); assert.equal(d.sure, true);
  }
  for (const [q, id, action] of [['başlığı sil', 'he', 'delete'], ['notu kopyala', 'no', 'duplicate'], ['title’ı değiştir', 'he', 'focus'], ['titleda bunu değiştir', 'he', 'focus'], ['grafiği en üste taşı', 'ch', 'move'], ['başlığı ortala', 'he', 'move']]) { const d = run(q); assert.equal(d.action, action, q + JSON.stringify(d)); assert.equal(d.id, id, q); }
  assert.deepEqual(run('notu sağa taşı').dirs, ['right']); assert.deepEqual(run('bunu mavi yap', { lastId: 'ti' }).id, 'ti'); assert.equal(run('bunu sil', { lastId: 'no' }).id, 'no'); assert.equal(run('büyüt', { lastId: 'no' }).id, 'no');
  assert.equal(run('Selam', { targetId: 'he', awaiting: true }).box.title, 'Selam'); assert.equal(run('geri al').action, 'undo'); assert.equal(run('hepsini sil').action, 'clear');
});
test('komutlar: kutu yoksa bildirir ve ekler', () => {
  const d = localParse('title’ı Merhaba yap', { now: g.now }); assert.equal(d.action, 'create'); assert.equal(d.box.title, 'Merhaba'); assert.match(d.notice, /yoktu/); assert.equal(validateDecision(d).ok, true);
  for (const q of ['title’ı değiştir', 'notu düzenle', 'listeye süt ekle', 'havayı Ankara yap', 'grafiği büyüt', 'saati Londra yap']) { const r = localParse(q, { now: g.now }); assert.equal(r.action, 'create', q + JSON.stringify(r)); assert.ok(r.notice, q); assert.equal(validateDecision(r).ok, true, q); }
  assert.equal(localParse('başlığı sil', {}).action, 'none'); assert.equal(localParse('bunu mavi yap', {}).action, 'none');
  for (const q of ['bir başlık ekle', 'mavi bir not yap', 'grafik ekle', 'hava durumu ekle', 'link ekle', 'sayı ekle', 'ilerleme ekle']) assert.equal(localParse(q, { now: g.now }).notice, undefined, q);
});
test('yan paneldeki her örnek komut çalışır', async () => {
  const { ADD, GENERAL, BY_TYPE } = await import('../docs/commands.js'); const { CATALOG, DEFAULTS } = await import('../docs/schema.js');
  for (const q of ADD) { const d = localParse(q, { now: g.now }); assert.equal(d.action, 'create', q); assert.equal(d.notice, undefined, q); assert.equal(validateDecision(d).ok, true, q); }
  for (const [type, list] of Object.entries(BY_TYPE)) { const c = CATALOG[type], b = { id: 'x', type, title: c.name, color: c.color, w: c.w, h: c.h, ...DEFAULTS[type] };
    for (const q of [...list, ...GENERAL[0][1]]) { const d = localParse(q, { boxes: [b], lastId: 'x', now: g.now }); assert.ok(['update', 'move', 'duplicate', 'delete'].includes(d.action), `${type}: ${q} ${JSON.stringify(d)}`); if (d.action === 'update') assert.equal(validateDecision(d, [b]).ok, true, type + q); } }
  assert.equal(Object.keys(BY_TYPE).length, Object.keys(CATALOG).length);
});
