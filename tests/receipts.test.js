/* Receipt reading: each receipts/*.txt is the text OCR gives for a
   receipt, and expected.json is what parseReceipt should make of it.
   To add a case: paste the text from a real scan (remove anything
   private), run the tests, check the output by hand, add it here. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseReceipt, parseMoney, parseDate, check } from '../assets/js/receipt/parse.js';

const dir = new URL('./receipts/', import.meta.url);
const expected = JSON.parse(readFileSync(new URL('expected.json', dir), 'utf8'));

test('every sample receipt has an expected result', () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.txt')).sort();
  assert.deepEqual(files, Object.keys(expected).sort());
});

for (const [file, want] of Object.entries(expected)) {
  test(`reads ${file}`, () => {
    const r = parseReceipt(readFileSync(new URL(file, dir), 'utf8'));
    const { items, ...rest } = want;
    assert.deepEqual(r.items.map(i => [i.name, i.qty, i.price]), items, 'items');
    for (const [k, v] of Object.entries(rest)) assert.deepEqual(r[k], v, k);
    if (r.totalPrinted) assert.equal(check(r).diff, 0, 'adds up to the printed total');
  });
}

test('parseMoney understands Rupiah spellings', () => {
  for (const [s, n] of [['25.000', 25000], ['25,000', 25000], ['Rp 25.000', 25000], ['1.250.000', 1250000], ['125.000,00', 125000]]) {
    assert.equal(parseMoney(s), n, s);
  }
});

test('parseDate understands common receipt dates', () => {
  assert.equal(parseDate('12/10/2026 14:32'), '2026-10-12');
  assert.equal(parseDate('14 Nov 2026'), '2026-11-14');
  assert.equal(parseDate('2026-11-20 12:05'), '2026-11-20');
  assert.equal(parseDate('no date here'), null);
});
