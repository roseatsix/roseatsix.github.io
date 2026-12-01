/* ==========================================================
   Quick cataloguing: turning typed lines into items fast.

   parseLine("pens x5")      → { name: "Pens", qty: 5 }
   parseLine("3 gunting")    → { name: "Gunting", qty: 3 }
   guessCategory("pulpen", …) → "stationery"

   The category guess looks first at what you've already filed
   (if your "Pen" is in Stationery, a new "Gel pen" goes there too),
   then at common words in English and Indonesian. No dates, no
   reminders: just less typing.
   ========================================================== */

/** "pens x5", "pens ×5", "pens (5)", "5 pens", "5x pens", "pens 5 pcs" → name + quantity. */
export function parseLine(line) {
  let s = String(line || '').replace(/^\s*[-*•·]\s*/, '').replace(/\s+/g, ' ').trim();   // list bullets from a pasted list
  if (!s) return null;
  let qty = 1, m;
  if ((m = s.match(/^(.*?\S)\s*(?:[x×]\s*(\d{1,4})|\((\d{1,4})\)|\b(\d{1,4})\s*(?:pcs|pc|buah|biji|bh|pasang|set|lembar|pack)\.?)$/i))) {
    s = m[1]; qty = Number(m[2] || m[3] || m[4]);
  } else if ((m = s.match(/^(\d{1,4})\s*(?:[x×]\s*|(?:pcs|buah|biji|pasang|set|lembar|pack)\s+)?(\D.*)$/i))) {
    qty = Number(m[1]); s = m[2];
  }
  s = s.trim();
  if (!s) return null;
  return { name: s.charAt(0).toUpperCase() + s.slice(1), qty: Math.max(1, qty || 1) };
}

/* Common words for the built-in categories (English and Indonesian). */
export const WORDS = {
  kitchen: 'knife pisau plate piring bowl mangkok mangkuk glass gelas mug cup cangkir spoon sendok fork garpu pan panci wajan pot teflon spatula sutil ladle centong kettle teko blender mixer toaster rice cooker magic com cutting board talenan toples jar tumbler bottle botol container wadah tupperware chopsticks sumpit tray nampan oven microwave',
  stationery: 'pen pulpen pencil pensil marker spidol highlighter stabilo stapler staples gunting scissors notebook binder map folder tape selotip isolasi lakban glue lem ruler penggaris eraser penghapus paper kertas clip klip sharpener rautan envelope amplop sticky notes post-it cutter calculator kalkulator stamp stempel',
  clothing: 'shirt kaos kaus kemeja blouse pants celana jeans jacket jaket hoodie sweater cardigan dress rok skirt shoes sepatu sandal sandals slippers socks kaus kaki hat topi cap hijab kerudung jilbab scarf syal belt ikat pinggang bag tas backpack ransel wallet dompet underwear pajamas piyama coat',
  care: 'toothbrush sikat gigi toothpaste pasta gigi soap sabun shampoo sampo conditioner lotion sunscreen sunblock deodorant deodoran comb sisir brush towel handuk serum toner moisturizer pelembap skincare facial wash cleanser parfum perfume razor cukur cream krim lipstick lip balm makeup bedak cotton kapas tissue tisu nail',
  cleaning: 'broom sapu mop pel detergent deterjen sabun cuci cleaner pembersih rag lap sponge spons bucket ember dustpan pengki trash sampah bleach pemutih softener pewangi vacuum',
  electronics: 'charger cable kabel laptop phone hp handphone tablet ipad headphones headphone earphones earphone earbuds mouse keyboard speaker powerbank power bank adapter adaptor remote monitor router modem battery baterai usb flashdisk harddisk hdd ssd camera kamera printer lamp lampu senter flashlight console controller stick extension stopkontak colokan',
  books: 'book buku novel komik comic manga magazine majalah dvd cd vinyl album textbook kamus dictionary journal jurnal',
  decor: 'vase vas frame bingkai candle lilin poster painting lukisan plant tanaman figure figurine plush boneka mirror cermin clock jam dinding rug karpet curtain gorden ornament',
  furniture: 'table meja chair kursi wardrobe lemari shelf rak bed kasur ranjang sofa drawer laci desk stool bangku cabinet bookcase',
  health: 'medicine obat paracetamol vitamin plaster plester band-aid thermometer termometer mask masker antiseptic betadine salep ointment pills tablet syrup sirup minyak kayu putih freshcare inhaler',
  pantry: 'rice beras sugar gula salt garam oil minyak coffee kopi tea teh noodle noodles mie indomie sauce saus kecap milk susu flour tepung snack biscuit biskuit cereal sereal oats honey madu spice bumbu sambal butter mentega cheese keju egg telur bread roti',
};

const PHRASES = [
  ['rice cooker', 'kitchen'], ['magic com', 'kitchen'], ['cutting board', 'kitchen'],
  ['sikat gigi', 'care'], ['pasta gigi', 'care'], ['facial wash', 'care'], ['gunting kuku', 'care'], ['potong kuku', 'care'],
  ['kaus kaki', 'clothing'], ['ikat pinggang', 'clothing'],
  ['buku tulis', 'stationery'], ['buku catatan', 'stationery'], ['hand cream', 'care'], ['body lotion', 'care'],
  ['power bank', 'electronics'], ['sticky notes', 'stationery'],
  ['kayu putih', 'health'], ['sabun cuci', 'cleaning'], ['jam dinding', 'decor'],
];
const VOCAB = Object.entries(WORDS).map(([cat, list]) => [cat, new Set(list.split(' '))]);

const words = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9-]+/g) || [];

/**
 * Best category for a name.
 *   items: your existing items ([{ name, category }]), learnt from first
 *   active: the category ids that can be chosen (renamed or removed ones are respected)
 * Returns a category id, or '' when nothing fits.
 */
export function guessCategory(name, items = [], active = null) {
  const ok = id => id && (!active || active.includes(id));
  const ws = words(name);
  if (!ws.length) return '';
  const full = ws.join(' ');

  // 1. what you've filed before: shared words, weighted by how often
  const score = new Map();
  for (const it of items) {
    if (!ok(it.category)) continue;
    const its = new Set(words(it.name));
    let hit = 0;
    for (const w of ws) if (w.length >= 3 && its.has(w)) hit++;
    if (hit) score.set(it.category, (score.get(it.category) || 0) + hit);
  }
  if (score.size) return [...score.entries()].sort((a, b) => b[1] - a[1])[0][0];

  // 2. two-word names first ("rice cooker", "sikat gigi"), then single common words
  for (const [phrase, cat] of PHRASES) if (ok(cat) && (' ' + full + ' ').includes(' ' + phrase + ' ')) return cat;
  let best = '', bestLen = 0;
  for (const w of ws) {
    if (w.length < 2) continue;
    for (const [cat, set] of VOCAB) if (ok(cat) && set.has(w) && w.length > bestLen) { best = cat; bestLen = w.length; }
  }
  return best;
}

/* ---------- the same thing again ---------- */

const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

/** Is it already catalogued in this room and spot? Same barcode, or the same name
    (capitals and spaces don't matter). Owned things only. */
export function findSame(items, name, room, spotId, barcode = '') {
  const here = i => (i.status || 'owned') === 'owned' && i.room === room && (i.spotId || '') === (spotId || '');
  if (barcode) { const byCode = items.find(i => here(i) && i.barcode === barcode); if (byCode) return byCode; }
  const n = norm(name);
  return items.find(i => here(i) && norm(i.name) === n) || null;
}

/**
 * Adding something that's already there: the quantities add up, and details
 * from the new entry fill only what the existing one doesn't have yet
 * (nothing you entered before is overwritten; new notes go below old ones).
 */
export function mergeInto(existing, incoming) {
  const out = { ...existing };
  out.qty = (Number(existing.qty) || 1) + (Number(incoming.qty) || 1);
  const empty = v => v == null || v === '' || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
  const SKIP = new Set(['qty', 'name', 'room', 'spot', 'spotId', 'status', 'createdAt', 'notes', 'condition', 'sentimental']);
  for (const [k, v] of Object.entries(incoming)) {
    if (SKIP.has(k) || empty(v)) continue;
    if (empty(existing[k])) out[k] = v;
  }
  const a = String(existing.notes || '').trim(), b = String(incoming.notes || '').trim();
  if (b && !a.includes(b)) out.notes = a ? `${a}\n${b}` : b;
  if (incoming.sentimental) out.sentimental = true;
  return out;
}
