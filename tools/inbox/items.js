/* ==========================================================
   Inbox items, shared by the Inbox page and the hub's quick
   capture: in:<id> = { kind: 'text'|'link'|'photo', text, url,
   photo, source, createdAt, sorted, movedTo }.
   ========================================================== */

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/i;

export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

/** Text (maybe with a link in it) → an item, or null when it's empty. */
export function fromText(text, url = '') {
  text = (text || '').trim();
  url = (url || '').trim();
  if (!url) { const m = text.match(URL_RE); if (m) url = m[0].replace(/[).,;!?]+$/, ''); }
  if (url) {
    const rest = text.replace(url, '').trim();
    return { kind: 'link', url, text: rest };
  }
  return text ? { kind: 'text', text } : null;
}

/** The stored form of a new item. */
export const newItem = (item, source) => ({ ...item, source, createdAt: Date.now(), sorted: null, movedTo: null });
