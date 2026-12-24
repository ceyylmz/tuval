// Tuval API: Gemini anahtarını gizli tutar, isteği karar modeline sorar.
// Hiçbir şey saklamaz. Bağımlılığı yoktur (Node 20.12+).
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { CATALOG } from '../docs/schema.js';
import { buildQuestions } from './questions.js';

try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch {}
const PORT = process.env.PORT || 3000;
const MODEL = process.env.DECISION_MODEL || 'gemini-decision-2';
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'http://localhost:8080').split(',').map(s => s.trim());
const TIMEOUT = 9000, RETRY = [500, 502, 503, 504], PER_MINUTE = 20;

class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }

/** Gemini Decision 2'ye sorar; yalnızca sunulan seçeneklerden oluşan bir karar döndürür. */
export async function decide({ text, boxes = [], targetId = null }, key = process.env.GEMINI_API_KEY) {
  if (!key) throw new ApiError(503, 'Sunucuda Gemini anahtarı tanımlı değil.');
  const questions = buildQuestions(boxes);
  const input = `Tuvaldeki kutular: ${boxes.map(b => `[${b.id}] ${CATALOG[b.type].name} "${b.title}"`).join(', ') || 'yok, tuval boş'}\nKullanıcının seçtiği kutu: ${targetId || 'yok'}\n\nKullanıcının isteği: ${text}`;
  const signal = AbortSignal.timeout(TIMEOUT); // bütün denemeler için toplam süre
  const call = () => fetch('https://generativelanguage.googleapis.com/v1beta/decisions', {
    method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ model: MODEL, input, questions }),
  });
  let r;
  try {
    r = await call();
    for (const wait of [300, 900]) if (RETRY.includes(r.status)) { console.warn('Gemini', r.status, 'yeniden deneniyor'); await new Promise(ok => setTimeout(ok, wait)); r = await call(); }
  } catch (e) {
    throw new ApiError(504, e.name === 'TimeoutError' ? 'Karar modeli zamanında yanıt vermedi.' : 'Karar modeline bağlanılamadı.');
  }
  if (!r.ok) {
    console.error('Gemini', r.status, (await r.text().catch(() => '')).slice(0, 300));
    throw r.status === 429 ? new ApiError(429, 'Ücretsiz yapay zekâ kotası doldu, biraz sonra yeniden dene.') : new ApiError(502, `Karar modeli hata verdi (${r.status}).`);
  }
  let answers; try { answers = (await r.json()).answers; } catch {}
  const out = { model: MODEL, confidence: {} };
  for (const [k, q] of Object.entries(questions)) {
    const a = answers?.[k];
    if (!a || !Object.hasOwn(q.criteria, a.choice)) throw new ApiError(422, 'Karar modelinden geçersiz bir yanıt geldi.');
    out[k] = a.choice; out.confidence[k] = Number(a.confidence) || 0;
  }
  return out;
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
    const boxes = Array.isArray(b.boxes) ? b.boxes.slice(0, 60).filter(x => x && typeof x.id === 'string' && /^[\w-]{1,40}$/.test(x.id) && x.id !== 'none' && Object.hasOwn(CATALOG, x.type) && typeof x.title === 'string') : [];
    send(200, await decide({ text: b.text.trim(), boxes, targetId: typeof b.targetId === 'string' ? b.targetId.slice(0, 40) : null }));
  } catch (e) {
    if (!(e instanceof ApiError)) console.error(e);
    if (!res.headersSent) send(e.status || 500, { error: e instanceof ApiError ? e.message : 'Sunucuda beklenmeyen bir hata oldu.' });
  }
});

if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  server.listen(PORT, () => console.log(`Tuval API → :${PORT} (${MODEL}, anahtar ${process.env.GEMINI_API_KEY ? 'var' : 'YOK'})`));
