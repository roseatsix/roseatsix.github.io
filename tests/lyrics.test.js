import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { furigana, bucket, toHiragana, hasKanji, BUCKETS } from '../tools/lyrics/dict.js';

test('furigana sits on the kanji, not on the kana around them', () => {
  assert.deepEqual(furigana('走って', 'ハシッテ'), [{ text: '走', rt: 'はし' }, { text: 'って' }]);
  assert.deepEqual(furigana('取り出す', 'とりだす'), [{ text: '取', rt: 'と' }, { text: 'り' }, { text: '出', rt: 'だ' }, { text: 'す' }]);
  assert.deepEqual(furigana('お茶', 'おちゃ'), [{ text: 'お' }, { text: '茶', rt: 'ちゃ' }]);
  assert.deepEqual(furigana('明日', 'あした'), [{ text: '明日', rt: 'あした' }]);
  assert.deepEqual(furigana('ありがとう', 'ありがとう'), [{ text: 'ありがとう' }]);
  assert.deepEqual(furigana('君', ''), [{ text: '君' }], 'no reading, no furigana');
});

test('kana helpers', () => {
  assert.equal(toHiragana('カタカナとひらがな'), 'かたかなとひらがな');
  assert.ok(hasKanji('夢を見た'));
  assert.ok(!hasKanji('ゆめ'));
});

test('the page finds words in the file the builder put them in', () => {
  for (const w of ['君', '夢', '輝く', '涙', 'なみだ', '空']) {
    const file = new URL(`../assets/vendor/ja/words/${String(bucket(w)).padStart(2, '0')}.json`, import.meta.url);
    const data = JSON.parse(readFileSync(file, 'utf8'));
    assert.ok(data[w], `${w} is in its file`);
  }
  assert.ok(bucket('夢') < BUCKETS);
});

test('kanji data has meanings and readings', () => {
  const k = JSON.parse(readFileSync(new URL('../assets/vendor/ja/kanji.json', import.meta.url), 'utf8'));
  const [meanings, on, kun, jlpt, grade] = k['夢'];
  assert.ok(meanings.includes('dream'));
  assert.ok(on.includes('ム'));
  assert.ok(kun.some(r => r.startsWith('ゆめ')));
  assert.ok(jlpt > 0 && grade > 0);
});

import * as K from '../tools/lyrics/kana.js';

test('kana to romaji, with combinations, small っ and long ー', () => {
  assert.equal(K.toRomaji('ありがとう'), 'arigatou');
  assert.equal(K.toRomaji('ちょっと'), 'chotto');
  assert.equal(K.toRomaji('マッチ'), 'matchi');
  assert.equal(K.toRomaji('ラーメン'), 'raamen');
  assert.equal(K.toRomaji('ファイト'), 'faito');
  assert.equal(K.toRomaji('夢を見た'), '夢wo見ta', 'kanji stay as they are');
  assert.deepEqual(K.units('きゃっ').map(u => [u.k, u.r]), [['きゃ', 'kya'], ['っ', "'"]]);
});

test('romaji only over the kana you do not know', () => {
  assert.equal(K.readingFor('ゆめ', { め: true }), 'yuめ');
  assert.equal(K.readingFor('ゆめ', { ゆ: true, め: true }), 'ゆめ');
});

test('the charts', () => {
  const basic = K.allKana('hira').filter(c => c.section === 'basic');
  assert.equal(basic.length, 46);
  assert.equal(K.allKana('kata').filter(c => c.section === 'basic').length, 46);
  assert.ok(K.allKana('kata').some(c => c.k === 'ファ'), 'katakana has the extra sounds');
  assert.equal(K.countKana(['あいあ', 'ア']).get('あ'), 2);
});

test('practice: a beginner gets a few new kana, each asked twice, never twice in a row', () => {
  let seed = 1; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 20; i++) {
    const deck = K.buildDeck({ script: 'hira', rand });
    assert.ok(deck.length <= 10);
    assert.ok(new Set(deck).size <= 7, 'only a handful of new ones');
    deck.forEach((k, n) => assert.notEqual(k, deck[n - 1]));
  }
  // the kana in your songs come first among the new ones
  const counts = new Map([['の', 50]]);
  assert.ok(K.buildDeck({ script: 'hira', counts, rand }).includes('の'));
  // ones you're learning are always asked
  assert.ok(K.buildDeck({ script: 'kata', streak: { ヲ: 1 }, rand }).includes('ヲ'));
});

test('practice: four different answers, including the look-alikes', () => {
  for (const k of ['シ', 'ぬ', 'ぢ', 'きゃ']) {
    const opts = K.choices(k);
    assert.equal(opts.length, 4);
    assert.equal(new Set(opts).size, 4);
    assert.ok(opts.includes(K.romajiOf(k)));
  }
  assert.ok(K.choices('シ').includes('tsu'), 'シ is asked against ツ');
});

test('stroke order is in the file the page looks in, strokes in order', async () => {
  const { shardOf } = await import('../tools/lyrics/strokes.js');
  for (const [ch, n] of [['夢', 13], ['輝', 15], ['シ', 3], ['あ', 3]]) {
    const file = new URL(`../assets/vendor/ja/strokes/${String(shardOf(ch)).padStart(2, '0')}.json`, import.meta.url);
    const [paths, nums] = JSON.parse(readFileSync(file, 'utf8'))[ch];
    assert.equal(paths.length, n, `${ch} has ${n} strokes`);
    assert.equal(nums.length, n);
    assert.ok(paths.every(d => d.startsWith('M')));
  }
});
