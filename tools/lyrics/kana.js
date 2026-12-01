/* ==========================================================
   Hiragana and katakana: the charts, romaji, and the pure parts
   of practice (which kana to ask, which answers to offer).
   No DOM here, so it all works in Node too (tests/lyrics.test.js).

   A "unit" is what you read as one sound: か, きゃ, ファ; a small
   っ doubles the next consonant; ー makes the vowel before it long.
   ========================================================== */

const toKata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const row = (kana, romaji) => [...kana].map((k, i) => (k === '・' ? null : { k, r: romaji[i] }));

/* hiragana rows, gojūon order; katakana is the same shifted */
const BASIC = [
  row('あいうえお', ['a', 'i', 'u', 'e', 'o']),
  row('かきくけこ', ['ka', 'ki', 'ku', 'ke', 'ko']),
  row('さしすせそ', ['sa', 'shi', 'su', 'se', 'so']),
  row('たちつてと', ['ta', 'chi', 'tsu', 'te', 'to']),
  row('なにぬねの', ['na', 'ni', 'nu', 'ne', 'no']),
  row('はひふへほ', ['ha', 'hi', 'fu', 'he', 'ho']),
  row('まみむめも', ['ma', 'mi', 'mu', 'me', 'mo']),
  row('や・ゆ・よ', ['ya', '', 'yu', '', 'yo']),
  row('らりるれろ', ['ra', 'ri', 'ru', 're', 'ro']),
  row('わ・・・を', ['wa', '', '', '', 'wo']),
  row('ん・・・・', ['n']),
];
const MARKS = [
  row('がぎぐげご', ['ga', 'gi', 'gu', 'ge', 'go']),
  row('ざじずぜぞ', ['za', 'ji', 'zu', 'ze', 'zo']),
  row('だぢづでど', ['da', 'ji', 'zu', 'de', 'do']),
  row('ばびぶべぼ', ['ba', 'bi', 'bu', 'be', 'bo']),
  row('ぱぴぷぺぽ', ['pa', 'pi', 'pu', 'pe', 'po']),
];
const COMBOS = [['き', 'ky'], ['し', 'sh'], ['ち', 'ch'], ['に', 'ny'], ['ひ', 'hy'], ['み', 'my'], ['り', 'ry'], ['ぎ', 'gy'], ['じ', 'j'], ['び', 'by'], ['ぴ', 'py']]
  .map(([k, c]) => [['ゃ', 'a'], ['ゅ', 'u'], ['ょ', 'o']].map(([s, v]) => ({ k: k + s, r: c + v })));
/* sounds katakana spells for foreign words */
const EXTRAS = [
  [['ファ', 'fa'], ['フィ', 'fi'], ['フェ', 'fe'], ['フォ', 'fo']],
  [['ティ', 'ti'], ['ディ', 'di'], ['トゥ', 'tu'], ['デュ', 'dyu']],
  [['ウィ', 'wi'], ['ウェ', 'we'], ['ウォ', 'wo'], ['ヴ', 'vu']],
  [['シェ', 'she'], ['ジェ', 'je'], ['チェ', 'che'], ['ヴァ', 'va']],
].map(r => r.map(([k, r2]) => ({ k, r: r2 })));

const mapRows = (rows, f) => rows.map(r => r.map(c => (c ? { k: f(c.k), r: c.r } : null)));

/** The chart for 'hira' or 'kata': [{ id, title, cols, rows: [[{ k, r } | null]] }]. */
export function chart(script) {
  const f = script === 'kata' ? toKata : s => s;
  const sections = [
    { id: 'basic', title: 'Basic', cols: 5, rows: mapRows(BASIC, f) },
    { id: 'marks', title: 'With ゛ and ゜', cols: 5, rows: mapRows(MARKS, f) },
    { id: 'combo', title: 'Combinations', cols: 3, rows: mapRows(COMBOS, f) },
  ];
  if (script === 'kata') sections.push({ id: 'extra', title: 'For foreign words', cols: 4, rows: EXTRAS });
  sections.push({ id: 'small', title: script === 'kata' ? 'Small ッ and long ー' : 'Small っ', cols: 3,
    rows: [script === 'kata' ? [{ k: 'ッ', r: 'pause' }, { k: 'ー', r: 'long' }, null] : [{ k: 'っ', r: 'pause' }, null, null]] });
  return sections;
}

/** Every learnable kana of a script, in chart order: [{ k, r, section }]. */
export function allKana(script) {
  const out = [];
  for (const s of chart(script)) for (const r of s.rows) for (const c of r) if (c) out.push({ ...c, section: s.id });
  return out;
}

/* kana → romaji, both scripts, plus small kana on their own */
const ROMAJI = new Map();
for (const script of ['hira', 'kata']) for (const c of allKana(script)) if (!/^(pause|long)$/.test(c.r)) ROMAJI.set(c.k, c.r);
for (const [k, r] of [['ぁ', 'a'], ['ぃ', 'i'], ['ぅ', 'u'], ['ぇ', 'e'], ['ぉ', 'o'], ['ゃ', 'ya'], ['ゅ', 'yu'], ['ょ', 'yo'], ['ゎ', 'wa'], ['ゔ', 'vu']]) {
  ROMAJI.set(k, r); ROMAJI.set(toKata(k), r);
}
export const romajiOf = k => ROMAJI.get(k) || '';

export const isKana = ch => /[ぁ-ゖァ-ヺー]/.test(ch);
export const scriptOf = k => (/[ァ-ヺー]/.test(k) ? 'kata' : 'hira');

/**
 * Text → units: [{ text, k?, r? }]. Kana units have k (what you learn: か,
 * きゃ, っ) and r (romaji as read here: って → "t", らー → "a"); anything
 * else is plain text.
 */
export function units(str) {
  const out = [];
  const chars = [...String(str || '')];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i], two = ch + (chars[i + 1] || '');
    if (chars[i + 1] && ROMAJI.has(two)) { out.push({ text: two, k: two, r: ROMAJI.get(two) }); i++; continue; }
    if (ROMAJI.has(ch)) { out.push({ text: ch, k: ch, r: ROMAJI.get(ch) }); continue; }
    if (ch === 'っ' || ch === 'ッ' || ch === 'ー') { out.push({ text: ch, k: ch, r: '' }); continue; }
    const last = out[out.length - 1];
    if (last && !last.k) last.text += ch; else out.push({ text: ch });
  }
  // fill in the sounds that depend on their neighbours
  out.forEach((u, i) => {
    if (u.k === 'っ' || u.k === 'ッ') {
      const next = out[i + 1] && out[i + 1].r;
      u.r = next ? (next.startsWith('ch') ? 't' : next[0]) : "'";
    } else if (u.k === 'ー') {
      const prev = out[i - 1] && out[i - 1].r;
      u.r = prev && /[aeiou]$/.test(prev) ? prev.slice(-1) : '-';
    }
  });
  return out;
}

/** Kana to romaji ("ありがとう" → "arigatou"); other characters stay. */
export const toRomaji = s => units(s).map(u => (u.k ? u.r : u.text)).join('');

/** A reading with only the kana you don't know yet turned into romaji: "ゆめ" with ゆ unknown → "yuめ". */
export const readingFor = (s, known) => units(s).map(u => (u.k && !known[u.k] ? u.r : u.text)).join('');

/** How often each kana unit appears in some texts: Map k → count. */
export function countKana(texts) {
  const m = new Map();
  for (const t of texts) for (const u of units(t)) if (u.k) m.set(u.k, (m.get(u.k) || 0) + 1);
  return m;
}

/* kana that are easy to mix up */
const LOOKALIKES = [
  'さち', 'さき', 'わねれ', 'ぬめ', 'るろ', 'はほ', 'いり', 'あお', 'こに', 'うら', 'たな', 'まも', 'くへ', 'しつ', 'ゆよ',
  'シツ', 'ソン', 'シン', 'ソリ', 'クケタ', 'ワウフ', 'スヌ', 'チテ', 'コユ', 'マア', 'ノメ', 'セサ', 'ルレ', 'ナメ', 'ヨユ', 'ラヲ', 'ハヘ',
];
export function lookalikes(k) {
  const out = new Set();
  for (const g of LOOKALIKES) if (g.includes(k)) for (const c of g) if (c !== k) out.add(c);
  return [...out];
}

/* ---------- practice ---------- */

export const STREAK_TO_KNOW = 3;        // right in this many rounds in a row → known
const NEW_PER_ROUND = 4;                // a few new ones at a time

/**
 * Which kana to ask in one round of `script`.
 *   known:  { k: true }     streak: { k: n }     counts: Map k → uses in your songs
 * In order of need: ones you're learning, then a few new ones (the basic chart
 * first, the most used in your songs first), their look-alikes, then a few
 * you know, to keep them fresh.
 */
export function buildDeck({ script, known = {}, streak = {}, counts = new Map(), size = 10, rand = Math.random }) {
  const pool = allKana(script).filter(c => !/^(pause|long)$/.test(c.r));
  const order = new Map(pool.map((c, i) => [c.k, i]));
  const sectionRank = { basic: 0, marks: 1, combo: 2, extra: 3 };
  const unknown = pool.filter(c => !known[c.k]);
  const learning = unknown.filter(c => streak[c.k] > 0);
  const fresh = unknown.filter(c => !(streak[c.k] > 0))
    .sort((a, b) => sectionRank[a.section] - sectionRank[b.section] || (counts.get(b.k) || 0) - (counts.get(a.k) || 0) || order.get(a.k) - order.get(b.k));
  const deck = [];
  const add = k => { if (deck.length < size && !deck.includes(k)) deck.push(k); };
  learning.forEach(c => add(c.k));
  fresh.slice(0, Math.max(0, NEW_PER_ROUND - Math.max(0, learning.length - 4))).forEach(c => add(c.k));
  for (const k of [...deck]) for (const l of lookalikes(k)) if (order.has(l)) add(l);
  const review = pool.filter(c => known[c.k] && !deck.includes(c.k)).sort(() => rand() - 0.5);
  review.forEach(c => add(c.k));
  // not enough to fill a round (you're just starting): ask the same ones again
  const unique = deck.length;
  for (let i = 0; unique && deck.length < Math.min(size, unique * 2); i++) deck.push(deck[i]);
  // shuffle, never the same one twice in a row: each time take one of those with the most copies left
  const rest = deck.sort(() => rand() - 0.5);
  const out = [];
  while (rest.length) {
    const left = k => rest.filter(x => x === k).length;
    const ok = rest.filter(k => k !== out[out.length - 1]);
    const most = Math.max(0, ...ok.map(left));
    const pick = ok.find(k => left(k) === most) || rest[0];
    rest.splice(rest.indexOf(pick), 1);
    out.push(pick);
  }
  return out;
}

/** Four romaji to pick from for a kana: the answer, the look-alikes' sounds, then others from the same part of the chart. */
export function choices(k, rand = Math.random) {
  const answer = romajiOf(k);
  const script = scriptOf(k);
  const all = allKana(script).filter(c => !/^(pause|long)$/.test(c.r));
  const me = all.find(c => c.k === k);
  const out = [answer];
  const add = r => { if (r && out.length < 4 && !out.includes(r)) out.push(r); };
  lookalikes(k).forEach(l => add(romajiOf(l)));
  all.filter(c => c.section === (me ? me.section : 'basic')).sort(() => rand() - 0.5).forEach(c => add(c.r));
  all.sort(() => rand() - 0.5).forEach(c => add(c.r));
  return out.sort(() => rand() - 0.5);
}
