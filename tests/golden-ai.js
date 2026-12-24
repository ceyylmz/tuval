// Golden set'i gerçek modele sorar. Örnek: node tests/golden-ai.js https://tuval-api-ceyylmz.onrender.com
import { readFileSync } from 'node:fs'; import { validateDecision } from '../docs/schema.js'; import { matches } from './check.js';
const url = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const g = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url)));
let schema = 0, type = 0, full = 0; const RUNS = 2; let same = 0;
for (const c of g.cases) {
  const out = [];
  for (let i = 0; i < RUNS; i++) {
    const r = await fetch(url + '/api/intent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: c.intent, boxes: [], now: g.now }) }).catch(e => ({ ok: false, json: async () => ({ error: e.message }) }));
    out.push(await r.json()); await new Promise(r => setTimeout(r, 4500)); // dakikalık sınıra takılmamak için
  }
  const v = validateDecision(out[0]), t = v.ok && v.box?.type === c.expect.type, f = t && matches(v.box, c.expect);
  const s = JSON.stringify(out[0].box) === JSON.stringify(out[1].box);
  schema += v.ok; type += t; full += f; same += s;
  console.log(`${f ? '✓' : t ? '~' : '✗'} ${c.intent} → ${out[0].box ? JSON.stringify(out[0].box) : out[0].error || out[0].reply}${s ? '' : '  (iki çalıştırma farklı)'}`);
}
const n = g.cases.length;
console.log(`\nŞema geçerli ${schema}/${n} · tip doğru ${type}/${n} · alanlar doğru ${full}/${n} · iki çalıştırma aynı ${same}/${n}`);
process.exitCode = type === n ? 0 : 1;
