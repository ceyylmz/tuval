// Yerel hesap ve kalıcılık (localStorage). PIN düz metin saklanmaz, PBKDF2 özeti tutulur.
import { validateBox, COLS } from './schema.js';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const hexOf = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function hash(pin, salt) {
  const e = new TextEncoder(), key = await crypto.subtle.importKey('raw', e.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hexOf(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode(salt), iterations: 150000 }, key, 256));
}
export const keyOf = name => name.trim().toLocaleLowerCase('tr');
export async function login(name, pin) {
  name = name.trim();
  if (!/^[\p{L}\d._-]{2,24}$/u.test(name)) throw new Error('Kullanıcı adı 2-24 karakter olmalı; harf, rakam, nokta, tire kullanabilirsin.');
  if (pin.length < 4) throw new Error('PIN en az 4 hane olmalı.');
  const k = 'tuval:user:' + keyOf(name), u = read(k);
  if (u) { if (await hash(pin, u.salt) !== u.hash) throw new Error('PIN hatalı. Bu kullanıcı adı bu tarayıcıda zaten var.'); }
  else { const salt = hexOf(crypto.getRandomValues(new Uint8Array(16))); write(k, { name, salt, hash: await hash(pin, salt) }); }
  write('tuval:session', name);
}
export const session = () => { const n = read('tuval:session'); return typeof n === 'string' && read('tuval:user:' + keyOf(n)) ? n : null; };
export const logout = () => localStorage.removeItem('tuval:session');
export function saveBoxes(user, boxes) { try { write('tuval:canvas:' + keyOf(user), boxes); return true; } catch { return false; } }
export function loadBoxes(user) {
  const raw = read('tuval:canvas:' + keyOf(user)); if (!Array.isArray(raw)) return [];
  return raw.flatMap(b => { const v = validateBox(b); return v.ok && typeof b.id === 'string' && Number.isInteger(b.x) && Number.isInteger(b.y) && b.x >= 0 && b.x < COLS && b.y >= 0 && b.y < 1000 ? [{ ...v.box, id: b.id, x: Math.min(b.x, COLS - v.box.w), y: b.y }] : []; });
}
