/* ==========================================================
   What's this barcode? Asks the free, community-made databases
   Open Food Facts (food and drink), Open Beauty Facts (toiletries,
   cosmetics) and Open Products Facts (everything else).
   Only the barcode number is sent; no account, no key.

   Coverage of Indonesian products is partial: when nothing is
   found, the inventory remembers the name you give it instead
   (items keep their barcode).
   ========================================================== */

const SOURCES = [
  { kind: 'food', host: 'https://world.openfoodfacts.org' },
  { kind: 'beauty', host: 'https://world.openbeautyfacts.org' },
  { kind: 'product', host: 'https://world.openproductsfacts.org' },
];
const FIELDS = 'product_name,product_name_id,product_name_en,generic_name,brands,quantity';

/** Product barcodes (EAN-8, UPC-A, EAN-13, GTIN-14) are worth looking up; other codes aren't. */
export const isProductCode = code => /^\d{8}$|^\d{12,14}$/.test(String(code || ''));

const clean = s => String(s || '').replace(/\s+/g, ' ').trim();

/** The name to show for a database record: brand + product name (+ size), without repeating the brand. */
export function productName(p) {
  if (!p) return '';
  const name = clean(p.product_name_id || p.product_name_en || p.product_name || p.generic_name);
  if (!name) return '';
  const brand = clean(String(p.brands || '').split(',')[0]);
  const withBrand = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  const size = clean(p.quantity);
  return size && !withBrand.toLowerCase().includes(size.toLowerCase()) ? `${withBrand} ${size}` : withBrand;
}

/** { name, kind: 'food'|'beauty'|'product', source } or null. */
export async function lookupProduct(code, { timeout = 7000, fetchFn = fetch } = {}) {
  if (!isProductCode(code)) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const ask = async src => {
      const res = await fetchFn(`${src.host}/api/v2/product/${code}.json?fields=${FIELDS}`, { signal: ctl.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('not found');
      const body = await res.json();
      const name = body && body.status === 1 ? productName(body.product) : '';
      if (!name) throw new Error('not found');
      return { name, kind: src.kind, source: src.host.replace('https://world.', '') };
    };
    // all three at once; the first that knows it wins (food first if several do)
    const results = await Promise.allSettled(SOURCES.map(ask));
    const hit = results.find(r => r.status === 'fulfilled');
    return hit ? hit.value : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(t);
  }
}
