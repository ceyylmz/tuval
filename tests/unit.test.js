import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { validateBox, validateDecision } from '../docs/schema.js'; import { localParse, parseDate } from '../docs/local.js';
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
test('sunucu: Gemini hataları güvenli mesaja çevrilir', async t => {
  const real = globalThis.fetch; t.after(() => { globalThis.fetch = real; });
  const reply = (body, status = 200) => { globalThis.fetch = async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }); };
  const wrap = o => ({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] });
  const ask = () => decide({ text: 'x', now: g.now }, 'test');
  reply(wrap({ action: 'create', reply: 'ok', box: { type: 'note', title: 'N', text: 'a' } })); assert.equal((await ask()).box.type, 'note');
  reply(wrap('bozuk {')); await assert.rejects(ask, { status: 502 });
  reply(wrap({ action: 'create', reply: '', box: { type: 'iframe', title: 'x' } })); await assert.rejects(ask, { status: 422 });
  reply('kota', 429); await assert.rejects(ask, { status: 429 }); reply('x', 500); await assert.rejects(ask, { status: 502 });
  let n = 0; globalThis.fetch = async () => ++n < 2 ? new Response('yoğun', { status: 503 }) : new Response(JSON.stringify(wrap({ action: 'create', reply: 'ok', box: { type: 'note', title: 'N', text: 'a' } })));
  assert.equal((await ask()).box.type, 'note'); assert.equal(n, 2);
  globalThis.fetch = async () => { throw new DOMException('t', 'TimeoutError'); }; await assert.rejects(ask, { status: 504 });
  await assert.rejects(() => decide({ text: 'x' }, ''), { status: 503 });
});
test('sunucu: yalnızca izinli kaynak ve geçerli istek', async t => {
  await new Promise(r => server.listen(0, r)); t.after(() => server.close()); const u = `http://localhost:${server.address().port}`;
  const post = (origin, body) => fetch(u + '/api/intent', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body });
  assert.equal((await post('https://kotu.example', '{}')).status, 403); assert.equal((await post('http://localhost:8080', '{bozuk')).status, 400);
  const h = await fetch(u + '/health', { headers: { origin: 'http://localhost:8080' } }); assert.equal(h.headers.get('access-control-allow-origin'), 'http://localhost:8080');
});
