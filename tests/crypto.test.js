/* The vault's encryption (Web Crypto, which Node has too). Uses few
   PBKDF2 rounds so the tests are quick; the site uses 600,000. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../assets/js/core/crypto.js';

const FAST = 1000;

test('the master secret opens with the passphrase, and only with it', async () => {
  const master = C.randomBytes(32);
  const sealed = await C.sealMaster(master, 'correct horse', FAST);
  assert.deepEqual(await C.openMaster(sealed, 'correct horse'), master);
  await assert.rejects(C.openMaster(sealed, 'wrong horse'), C.WrongSecretError);
});

test('passphrases are compared after Unicode normalisation', async () => {
  const master = C.randomBytes(32);
  const sealed = await C.sealMaster(master, 'café', FAST);         // é as one character
  assert.deepEqual(await C.openMaster(sealed, 'café'), master);   // e + combining accent
});

test('recovery codes: format, and forgiving input', async () => {
  const code = C.makeRecoveryCode();
  assert.match(code, /^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
  const typed = code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l');
  assert.equal(C.normalizeRecoveryCode(typed), code.replace(/-/g, ''));
  const master = C.randomBytes(32);
  const sealed = await C.sealMaster(master, C.normalizeRecoveryCode(code), FAST);
  assert.deepEqual(await C.openMaster(sealed, C.normalizeRecoveryCode(typed)), master);
});

test('items round-trip, and are tied to their id', async () => {
  const { dataKey, idKey } = await C.deriveKeys(C.randomBytes(32));
  const value = { text: 'Kopi', amount: 25000, nested: { ok: true } };
  const { iv, ct } = await C.encryptJSON(dataKey, value, 'ras/item/v1/abc');
  assert.deepEqual(await C.decryptJSON(dataKey, iv, ct, 'ras/item/v1/abc'), value);
  // the same ciphertext moved to another item's id must not open
  await assert.rejects(C.decryptJSON(dataKey, iv, ct, 'ras/item/v1/xyz'));
  // ids are stable and opaque
  assert.equal(await C.tag(idKey, 'journal/log:1'), await C.tag(idKey, 'journal/log:1'));
  assert.notEqual(await C.tag(idKey, 'journal/log:1'), await C.tag(idKey, 'journal/log:2'));
  assert.match(await C.tag(idKey, 'x'), /^[A-Za-z0-9_-]{24}$/);
});

test('different masters give different keys', async () => {
  const a = await C.deriveKeys(C.randomBytes(32));
  const b = await C.deriveKeys(C.randomBytes(32));
  const { iv, ct } = await C.encryptJSON(a.dataKey, 1, 'x');
  await assert.rejects(C.decryptJSON(b.dataKey, iv, ct, 'x'));
});

test('password-protected backups', async () => {
  const blob = await C.encryptWithPassword({ hello: 'world' }, 'pw', FAST);
  assert.deepEqual(await C.decryptWithPassword(blob, 'pw'), { hello: 'world' });
  await assert.rejects(C.decryptWithPassword(blob, 'nope'), C.WrongSecretError);
});
