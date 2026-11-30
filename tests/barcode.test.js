import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productName, isProductCode, lookupProduct } from '../assets/js/scan/product.js';
import { findSame } from '../tools/inventory/quick.js';

test('which codes are product barcodes', () => {
  assert.ok(isProductCode('089686010947'));
  assert.ok(isProductCode('8998866200301'));
  assert.ok(isProductCode('96385074'));
  assert.ok(!isProductCode('https://example.com'));
  assert.ok(!isProductCode('12345'));
});

test('a tidy name from a database record', () => {
  assert.equal(productName({ product_name: 'Mi Goreng', brands: 'Indomie,Indofood', quantity: '85 g' }), 'Indomie Mi Goreng 85 g');
  assert.equal(productName({ product_name_id: 'Indomie Goreng Rendang', brands: 'Indomie' }), 'Indomie Goreng Rendang', 'no brand twice');
  assert.equal(productName({ product_name: '', generic_name: 'Shampoo', brands: '' }), 'Shampoo');
  assert.equal(productName({ brands: 'X' }), '');
});

test('lookup asks the three databases and takes the one that knows it', async () => {
  const calls = [];
  const fetchFn = async url => {
    calls.push(url);
    const known = url.includes('openbeautyfacts');
    return { ok: true, json: async () => known ? { status: 1, product: { product_name: 'Sunscreen SPF 50', brands: 'Wardah', quantity: '40 ml' } } : { status: 0 } };
  };
  const hit = await lookupProduct('8993137696223', { fetchFn });
  assert.deepEqual(hit, { name: 'Wardah Sunscreen SPF 50 40 ml', kind: 'beauty', source: 'openbeautyfacts.org' });
  assert.equal(calls.length, 3);
  assert.ok(calls.every(u => u.includes('/api/v2/product/8993137696223.json')));
  assert.equal(await lookupProduct('8993137696223', { fetchFn: async () => ({ ok: false }) }), null);
  assert.equal(await lookupProduct('not-a-barcode', { fetchFn }), null, 'never sends non-product codes');
});

test('the same barcode in the same spot merges even under another name', () => {
  const items = [{ id: 'a', name: 'Indomie goreng', barcode: '089686010947', room: 'kitchen', spotId: 'p', status: 'owned' }];
  assert.equal(findSame(items, 'Indomie Mi Goreng 85 g', 'kitchen', 'p', '089686010947').id, 'a');
  assert.equal(findSame(items, 'Indomie Mi Goreng 85 g', 'kitchen', 'other', '089686010947'), null);
});
