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
