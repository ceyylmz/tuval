// 12 sütunlu ızgara: boş yer bulma ve çakışan kutuları aşağı itme.
import { COLS } from './schema.js';
export const overlap = (a, b) => a.id !== b.id && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export function findSpot(boxes, w, h) {
  for (let y = 0; ; y++) for (let x = 0; x <= COLS - w; x++) if (!boxes.some(b => overlap({ id: null, x, y, w, h }, b))) return { x, y };
}
/** fixed yerinde kalır; ona ya da birbirine çarpan kutular aşağı kayar. Yeni konumları döndürür. */
export function settle(boxes, fixed) {
  const placed = fixed ? [fixed] : [];
  for (const b of boxes.filter(b => b.id !== fixed?.id).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const n = { ...b }; let hit;
    while ((hit = placed.find(p => overlap(n, p)))) n.y = hit.y + hit.h;
    placed.push(n);
  }
  return new Map(placed.map(b => [b.id, { x: b.x, y: b.y }]));
}
