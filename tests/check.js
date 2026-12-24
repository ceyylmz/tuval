export function matches(box, expect) {
  return Object.entries(expect).every(([k, v]) => k === 'items' ? box.items?.length === v : JSON.stringify(box[k]) === JSON.stringify(v));
}
