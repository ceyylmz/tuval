// Tuval API: Gemini anahtarını gizli tutar, niyeti doğrulanmış kutu tanımına çevirir.
// Hiçbir şey saklamaz. Bağımlılığı yoktur (Node 20.12+).
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { RESPONSE_SCHEMA, validateDecision } from '../docs/schema.js';
import { SYSTEM } from './prompt.js';

try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch {}
const PORT = process.env.PORT || 3000;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:8080').split(',').map(s => s.trim());
const TIMEOUT = 13000, RETRY = [500, 502, 503, 504], PER_MINUTE = 20;

class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

export async function decide({ text, boxes = [], targetId = null, now }, key = process.env.GEMINI_API_KEY) {
  if (!key) throw new ApiError(503, 'Sunucuda Gemini anahtarı tanımlı değil.');
  const prompt = `Şimdi: ${now}\nHedef kutu id: ${targetId || 'yok'}\nTuvaldeki kutular: ${JSON.stringify(boxes)}\n\nKullanıcının isteği: ${text}`;
  let r;
  const signal = AbortSignal.timeout(TIMEOUT); // bütün denemeler için toplam süre
  const call = () => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 2048, responseMimeType: 'application/json', responseJsonSchema: RESPONSE_SCHEMA },
      }),
    });
  try {
    r = await call();
    // Gemini yoğunken geçici 5xx dönebiliyor: kısa arayla en fazla iki kez daha dene
    for (const wait of [500, 1200]) if (RETRY.includes(r.status)) { console.warn('Gemini', r.status, 'yeniden deneniyor'); await new Promise(ok => setTimeout(ok, wait)); r = await call(); }
  } catch (e) {
    throw new ApiError(504, e.name === 'TimeoutError' ? 'Yapay zekâ zamanında yanıt vermedi.' : 'Yapay zekâya bağlanılamadı.');
  }
  if (!r.ok) {
    console.error('Gemini', r.status, (await r.text().catch(() => '')).slice(0, 300));
    throw r.status === 429 ? new ApiError(429, 'Ücretsiz yapay zekâ kotası doldu, biraz sonra yeniden dene.') : new ApiError(502, 'Yapay zekâ servisi hata verdi.');
  }
  let raw;
  try {
    const data = await r.json();
    raw = JSON.parse((data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''));
  } catch { throw new ApiError(502, 'Yapay zekânın yanıtı okunamadı.'); }
  const v = validateDecision(raw, boxes);
  if (!v.ok) throw new ApiError(422, `Yapay zekâ geçersiz bir kutu tarif etti (${v.error}).`);
  const { ok, ...decision } = v;
  return decision;
}

const hits = new Map();
function limited(ip) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const list = (hits.get(ip) || []).filter(t => now - t < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > PER_MINUTE;
}
async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 60000) throw new ApiError(413, 'İstek çok büyük.'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new ApiError(400, 'Geçersiz istek.'); }
}

export const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const headers = { 'content-type': 'application/json; charset=utf-8', vary: 'Origin' };
  if (ORIGINS.includes(origin)) headers['access-control-allow-origin'] = origin;
  const send = (status, body) => { res.writeHead(status, headers); res.end(body ? JSON.stringify(body) : undefined); };
  try {
    if (req.method === 'OPTIONS') {
      headers['access-control-allow-methods'] = 'GET, POST'; headers['access-control-allow-headers'] = 'content-type';
      return send(204);
    }
    if (req.method === 'GET' && ['/', '/health'].includes(req.url)) return send(200, { ok: true, ai: !!process.env.GEMINI_API_KEY, model: MODEL, version: (process.env.RENDER_GIT_COMMIT || 'yerel').slice(0, 7) });
    if (req.method !== 'POST' || req.url !== '/api/intent') return send(404, { error: 'Bulunamadı' });
    if (origin && !ORIGINS.includes(origin)) return send(403, { error: 'Bu siteye izin verilmiyor.' });
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
    if (limited(ip)) return send(429, { error: 'Çok hızlı gidiyorsun, bir dakika sonra yeniden dene.' });
    const b = await readBody(req);
    if (typeof b?.text !== 'string' || !b.text.trim() || b.text.length > 1000) throw new ApiError(400, 'İstek boş ya da çok uzun.');
    const boxes = Array.isArray(b.boxes) ? b.boxes.slice(0, 60).filter(x => x && typeof x === 'object') : [];
    const now = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(b.now) ? b.now : new Date().toISOString().slice(0, 16);
    send(200, await decide({ text: b.text.trim(), boxes, targetId: typeof b.targetId === 'string' ? b.targetId.slice(0, 40) : null, now }));
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    if (!res.headersSent) send(e.status || 500, { error: e instanceof ApiError ? e.message : 'Sunucuda beklenmeyen bir hata oldu.' });
  }
});

if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  server.listen(PORT, () => console.log(`Tuval API → :${PORT} (${MODEL}, anahtar ${process.env.GEMINI_API_KEY ? 'var' : 'YOK'})`));
