import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge3, mergeItem, same } from '../assets/js/core/merge.js';

test('same() ignores key order and undefined fields', () => {
  assert.ok(same({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1, d: undefined }));
  assert.ok(!same([1, 2], [2, 1]));
});

test('changes to different fields are both kept', () => {
  const base = { title: 'Milk', note: '', tags: { a: 1 } };
  const local = { ...base, title: 'Oat milk' };
  const remote = { ...base, note: 'the big one', tags: { a: 1, b: 2 } };
  const conflicts = [];
  assert.deepEqual(merge3(base, local, remote, [], conflicts), { title: 'Oat milk', note: 'the big one', tags: { a: 1, b: 2 } });
  assert.equal(conflicts.length, 0);
});

test('the same field changed on both sides: local wins, conflict reported', () => {
  const conflicts = [];
  const out = merge3({ n: 1 }, { n: 2 }, { n: 3 }, [], conflicts);
  assert.deepEqual(out, { n: 2 });
  assert.deepEqual(conflicts, [{ path: ['n'], local: 2, remote: 3 }]);
});

test('a field removed on one side stays removed', () => {
  assert.deepEqual(merge3({ a: 1, b: 2 }, { a: 1 }, { a: 1, b: 2, c: 3 }), { a: 1, c: 3 });
});

test('arrays are one value, not merged element by element', () => {
  const conflicts = [];
  assert.deepEqual(merge3({ l: [1] }, { l: [1, 2] }, { l: [1, 3] }, [], conflicts), { l: [1, 2] });
  assert.equal(conflicts.length, 1);
});

test('an edit beats a delete on the other device', () => {
  const base = { data: { t: 'a' }, deleted: false };
  const conflicts = [];
  const out = mergeItem(base, { data: { t: 'b' }, deleted: false }, { data: { t: 'a' }, deleted: true }, conflicts);
  assert.deepEqual(out, { data: { t: 'b' }, deleted: false });
  assert.equal(conflicts.length, 1);
});

test('a delete with no edits elsewhere stays deleted', () => {
  const base = { data: { t: 'a' }, deleted: false };
  assert.equal(mergeItem(base, base, { data: { t: 'a' }, deleted: true }).deleted, true);
});
