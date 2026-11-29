import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../tools/generate/engine.js';

test('terbilang', () => {
  assert.equal(E.terbilang(0), 'Nol');
  assert.equal(E.terbilang(11), 'Sebelas');
  assert.equal(E.terbilang(1000), 'Seribu');
  assert.equal(E.terbilang(1250000.5), 'Satu Juta Dua Ratus Lima Puluh Ribu Koma Lima');
  assert.equal(E.terbilang(-21), 'Minus Dua Puluh Satu');
});

test('parseNumber accepts Indonesian and English separators', () => {
  assert.equal(E.parseNumber('1.295.957.358,50'), 1295957358.5);
  assert.equal(E.parseNumber('1,295,957,358.50'), 1295957358.5);
  assert.equal(E.parseNumber('Rp 12.500'), 12500);
  assert.equal(E.parseNumber('-12'), -12);
  assert.equal(E.parseNumber(''), null);
});

test('formats', () => {
  const f = s => E.parseFormats(s);
  assert.equal(E.formatValue('1250000', 'number', f(':rp')), 'Rp1.250.000,00');
  assert.equal(E.formatValue('1250000', 'number', f(':terbilang_rp')), 'Satu Juta Dua Ratus Lima Puluh Ribu Rupiah');
  assert.equal(E.formatValue('-5', 'number', f(':abs:persen')), '5,00%');
  assert.equal(E.formatValue('-5', 'number', f(':tanda(naik|turun|tetap)')), 'turun');
  assert.equal(E.formatValue('ani wijaya', 'text', f(':upper')), 'ANI WIJAYA');
  assert.equal(E.formatValue('2026-03-18', 'date', f('')), '18 Maret 2026');
  assert.equal(E.formatValue('2026-03-18', 'date', f(':panjang')), 'Rabu, 18 Maret 2026');
});

test('placeholders split across Word runs are found and filled', () => {
  const xml = '<w:p><w:r><w:t>Dear {{na</w:t></w:r><w:r><w:t>ma:upper}}, total {{jumlah:rp0}}</w:t></w:r></w:p>';
  const found = E.scanPlaceholders([xml]);
  assert.deepEqual(found.map(p => [p.key, p.formats.map(x => x.name)]), [['nama', ['upper']], ['jumlah', ['rp0']]]);
  const out = E.fillPart(xml, (key, formats) => E.formatValue({ nama: 'ani', jumlah: '12500' }[key], key === 'jumlah' ? 'number' : 'text', formats));
  const text = [...out.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
  assert.equal(text, 'Dear ANI, total Rp12.500');
});

test('inserted values are escaped for XML', () => {
  const out = E.fillPart('<w:p><w:r><w:t>{{x}}</w:t></w:r></w:p>', () => 'A & B <c>');
  assert.match(out, /A &amp; B &lt;c&gt;/);
});

test('auto choice: numbers, like tanda but with any threshold', () => {
  const auto = { from: 'selisih', rules: [{ op: 'gt', value: '0', text: 'naik' }, { op: 'lt', value: '0', text: 'turun' }], otherwise: 'tetap' };
  assert.equal(E.autoChoice(auto, '1.500'), 'naik');
  assert.equal(E.autoChoice(auto, -2), 'turun');
  assert.equal(E.autoChoice(auto, '0'), 'tetap');
  const grade = { rules: [{ op: 'gte', value: '90', text: 'A' }, { op: 'gte', value: '75', text: 'B' }], otherwise: 'C' };
  assert.deepEqual([95, 90, 80, 10].map(n => E.autoChoice(grade, n)), ['A', 'A', 'B', 'C']);
  assert.equal(E.autoChoice(grade, ''), 'C', 'empty never counts as a number');
});

test('auto choice: text, choices, dates and empty', () => {
  const status = { rules: [{ op: 'eq', value: 'lunas', text: 'Sudah dibayar' }, { op: 'has', value: 'cicil', text: 'Dibayar bertahap' }, { op: 'empty', text: '-' }], otherwise: 'Belum dibayar' };
  assert.equal(E.autoChoice(status, 'Lunas'), 'Sudah dibayar');
  assert.equal(E.autoChoice(status, 'Cicilan 2'), 'Dibayar bertahap');
  assert.equal(E.autoChoice(status, ''), '-');
  assert.equal(E.autoChoice(status, 'DP'), 'Belum dibayar');
  const due = { rules: [{ op: 'lt', value: '01/07/2026', text: 'Semester 1' }], otherwise: 'Semester 2' };
  assert.equal(E.autoChoice(due, '2026-03-18'), 'Semester 1');
  assert.equal(E.autoChoice(due, '2026-09-01'), 'Semester 2');
  assert.equal(E.autoChoice({ rules: [{ op: 'ne', value: '0', text: 'ada' }] }, '5'), 'ada');
  assert.match(E.autoText({ from: 'selisih', rules: [{ op: 'gt', value: '0', text: 'naik' }], otherwise: 'tetap' }, { selisih: 'Selisih' }), /^From Selisih: is more than 0 → naik; otherwise tetap$/);
});
