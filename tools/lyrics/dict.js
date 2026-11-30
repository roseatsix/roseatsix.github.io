/* ==========================================================
   Japanese for the Lyrics tool, all on the device:

   - kuromoji (assets/vendor/kuromoji/) splits text into words and
     gives each its reading and dictionary form;
   - JMdict words and KANJIDIC2 kanji (assets/vendor/ja/, built by
     scripts/ja/build-dict.py; EDRDG, CC BY-SA 4.0) give meanings.

   The first use downloads about 25 MB (kept for offline use).
   The pure helpers (furigana, bucket, kana) work in Node too.
   ========================================================== */

const KUROMOJI = '/assets/vendor/kuromoji/';
const JA = '/assets/vendor/ja/';
export const BUCKETS = 32;

/* ---------- pure helpers ---------- */

export const isKanji = ch => /[㐀-䶿一-鿿豈-﫿々〆ヶ]/.test(ch);
export const hasKanji = s => [...String(s || '')].some(isKanji);
/** カタカナ → ひらがな (other characters unchanged). */
export const toHiragana = s => String(s || '').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** Which dictionary file holds a spelling: FNV-1a over UTF-16 units, as in scripts/ja/build-dict.py. */
export function bucket(key) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h % BUCKETS;
}

/**
 * Furigana for one word: [{ text, rt }] where rt (the reading) is set only on
 * the kanji parts. "走って" + "はしって" → [{走, はし}, {って}];
 * "取り出す" + "とりだす" → [{取, と}, {り}, {出, だ}, {す}].
 * Kana in the word are anchors; whatever sits between them is the kanji's reading.
 */
export function furigana(surface, reading) {
  const s = String(surface || ''), r = toHiragana(reading || '');
  if (!hasKanji(s) || !r) return [{ text: s }];
  const parts = [];
  for (const ch of s) {
    const k = isKanji(ch);
    const last = parts[parts.length - 1];
    if (last && last.k === k) last.text += ch; else parts.push({ text: ch, k });
  }
  const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^' + parts.map(p => (p.k ? '(.+?)' : `(${esc(toHiragana(p.text))})`)).join('') + '$');
  const m = r.match(re);
  if (!m) return [{ text: s, rt: r }];            // can't line up: the whole word gets the reading
  return parts.map((p, i) => (p.k ? { text: p.text, rt: m[i + 1] } : { text: p.text }));
}

/* ---------- the tokenizer ---------- */

let tokP = null;
function script(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src; el.onload = resolve; el.onerror = () => reject(new Error("The Japanese dictionary couldn't load. Check your connection."));
    document.head.appendChild(el);
  });
}
/** Resolves to a kuromoji tokenizer (downloads its dictionary the first time). */
export function tokenizer() {
  if (!tokP) {
    tokP = (async () => {
      if (!window.kuromoji) await script(KUROMOJI + 'kuromoji.js');
      return new Promise((resolve, reject) => window.kuromoji.builder({ dicPath: KUROMOJI + 'dict/' }).build((err, t) => (err ? reject(err) : resolve(t))));
    })().catch(e => { tokP = null; throw e; });
  }
  return tokP;
}

/** A line → words: { surface, base, reading (hiragana), pos, word (worth tapping) }. */
export function tokens(tok, line) {
  return tok.tokenize(line).map(t => {
    const pos = t.pos || '';
    const reading = t.reading && t.reading !== '*' ? toHiragana(t.reading) : '';
    return {
      surface: t.surface_form,
      base: t.basic_form && t.basic_form !== '*' ? t.basic_form : t.surface_form,
      reading,
      pos,
      // particles, symbols and spaces aren't looked up
      word: !/^(記号|助詞|助動詞|フィラー)$/.test(pos) && /[぀-ヿ㐀-鿿]/.test(t.surface_form),
    };
  });
}

/* ---------- dictionaries ---------- */

const shards = new Map();
async function shard(n) {
  if (!shards.has(n)) {
    shards.set(n, fetch(`${JA}words/${String(n).padStart(2, '0')}.json`).then(r => { if (!r.ok) throw new Error('dictionary'); return r.json(); })
      .catch(e => { shards.delete(n); throw e; }));
  }
  return shards.get(n);
}

/**
 * Dictionary entries for a word: [{ forms, readings, senses: [[pos, meanings]], common }].
 * Tries the dictionary form, then the word as written; prefers entries with the same reading.
 */
export async function lookup({ surface, base, reading }) {
  const keys = [...new Set([base, surface].filter(Boolean))];
  for (const key of keys) {
    const list = (await shard(bucket(key)))[key];
    if (!list || !list.length) continue;
    const entries = list.map(([forms, readings, senses, common]) => ({ forms, readings, senses, common: !!common }));
    if (reading && hasKanji(key)) {
      // the reading of a conjugated word starts like its dictionary reading (走っ / はしっ → はしる)
      const head = reading.slice(0, Math.max(1, reading.length - 2));
      const same = entries.filter(e => e.readings.some(r => toHiragana(r).startsWith(head)));
      if (same.length) return same.slice(0, 3);
    }
    return entries.slice(0, 3);
  }
  return [];
}

let kanjiP = null;
/** { meanings, on, kun, jlpt, grade, freq, strokes } for a kanji, or null. */
export async function kanjiInfo(ch) {
  if (!kanjiP) kanjiP = fetch(JA + 'kanji.json').then(r => r.json()).catch(e => { kanjiP = null; throw e; });
  const k = (await kanjiP)[ch];
  return k ? { meanings: k[0], on: k[1], kun: k[2], jlpt: k[3], grade: k[4], freq: k[5], strokes: k[6] } : null;
}
export async function allKanjiInfo() {
  if (!kanjiP) kanjiP = fetch(JA + 'kanji.json').then(r => r.json()).catch(e => { kanjiP = null; throw e; });
  return kanjiP;
}

/** Old JLPT levels in KANJIDIC (1–4) shown as today's N-levels, roughly: 4→N5, 3→N4, 2→N3/N2, 1→N1. */
export const jlptLabel = n => ({ 4: 'N5', 3: 'N4', 2: 'N3–N2', 1: 'N1' })[n] || '';
