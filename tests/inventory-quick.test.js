import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLine, guessCategory } from '../tools/inventory/quick.js';

test('quantities however they are typed', () => {
  assert.deepEqual(parseLine('pens x5'), { name: 'Pens', qty: 5 });
  assert.deepEqual(parseLine('pens ×5'), { name: 'Pens', qty: 5 });
  assert.deepEqual(parseLine('Pulpen (3)'), { name: 'Pulpen', qty: 3 });
  assert.deepEqual(parseLine('3 gunting'), { name: 'Gunting', qty: 3 });
  assert.deepEqual(parseLine('2x charger'), { name: 'Charger', qty: 2 });
  assert.deepEqual(parseLine('masker 10 pcs'), { name: 'Masker', qty: 10 });
  assert.deepEqual(parseLine('- tissue box'), { name: 'Tissue box', qty: 1 });
  assert.deepEqual(parseLine('iPhone 15'), { name: 'IPhone 15', qty: 1 }, 'a model number is not a quantity');
  assert.equal(parseLine('   '), null);
});

test('category from what you filed before, then from common words', () => {
  const mine = [{ name: 'Gel pen black', category: 'stationery' }, { name: 'Yarn merino', category: 'other' }, { name: 'Yarn cotton', category: 'other' }];
  assert.equal(guessCategory('Gel pen blue', mine), 'stationery');
  assert.equal(guessCategory('Yarn acrylic', mine), 'other', 'learns your own categories, like yarn');
  assert.equal(guessCategory('Gunting kertas'), 'stationery');
  assert.equal(guessCategory('Rice cooker Miyako'), 'kitchen');
  assert.equal(guessCategory('Sikat gigi'), 'care');
  assert.equal(guessCategory('Kabel USB-C'), 'electronics');
  assert.equal(guessCategory('Indomie goreng'), 'pantry');
  assert.equal(guessCategory('Something odd'), '');
  assert.equal(guessCategory('Gunting', [], ['kitchen']), '', 'only categories you still use');
});

test('Indonesian phrases that would otherwise mislead', () => {
  assert.equal(guessCategory('3 buku tulis'), 'stationery');
  assert.equal(guessCategory('Buku resep'), 'books');
  assert.equal(guessCategory('Hand cream'), 'care');
  assert.equal(guessCategory('Gunting kuku'), 'care', 'nail clippers, not scissors');
});

test('the same thing in the same spot is found, wherever else it is', async () => {
  const { findSame } = await import('../tools/inventory/quick.js');
  const items = [
    { id: 'a', name: 'Pulpen', room: 'bedroom', spotId: 't1', status: 'owned' },
    { id: 'b', name: 'Pulpen', room: 'bedroom', spotId: 't2', status: 'owned' },
    { id: 'c', name: 'Lamp', room: 'bedroom', spotId: 't1', status: 'gone' },
  ];
  assert.equal(findSame(items, '  pulpen ', 'bedroom', 't1').id, 'a');
  assert.equal(findSame(items, 'Pulpen', 'bedroom', 't2').id, 'b');
  assert.equal(findSame(items, 'Pulpen', 'living', 't1'), null, 'another room is another place');
  assert.equal(findSame(items, 'Lamp', 'bedroom', 't1'), null, 'things you let go are not merged into');
});

test('merging keeps what was there and fills in the gaps', async () => {
  const { mergeInto } = await import('../tools/inventory/quick.js');
  const old = { name: 'Pulpen', qty: 5, category: 'stationery', room: 'bedroom', spotId: 't1', price: null, notes: 'Blue ones', acquired: null, condition: 'good' };
  const add = { name: 'pulpen', qty: 2, category: 'other', room: 'bedroom', spotId: 't1', price: 3000, notes: 'Pilot G2', acquired: '2026-11-01', condition: 'worn' };
  const m = mergeInto(old, add);
  assert.equal(m.qty, 7);
  assert.equal(m.name, 'Pulpen', 'keeps the name as first written');
  assert.equal(m.category, 'stationery', 'never overwritten');
  assert.equal(m.price, 3000, 'filled in, it was empty');
  assert.equal(m.acquired, '2026-11-01');
  assert.equal(m.condition, 'good');
  assert.equal(m.notes, 'Blue ones\nPilot G2');
  assert.equal(mergeInto(m, { qty: 1, notes: 'Pilot G2' }).notes, 'Blue ones\nPilot G2', 'the same note is not added twice');
});
