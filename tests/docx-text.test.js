import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../tools/generate/docx-text.js';

const DOC = `<w:document><w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t>Laporan</w:t></w:r><w:r><w:t xml:space="preserve"> Bulanan</w:t></w:r></w:p>
<w:p><w:pPr><w:jc w:val="center"/><w:rPr><w:i/></w:rPr></w:pPr></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:rPr><w:i/></w:rPr><w:t>Nama &amp; alamat</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
<w:p><w:r><w:t>Total Rp</w:t></w:r><w:r><w:rPr><w:b w:val="0"/></w:rPr><w:t>1.000</w:t></w:r></w:p>
</w:body></w:document>`;

test('reads paragraphs, text, styles, tables and run formatting', () => {
  const part = D.parsePart(DOC);
  assert.equal(part.paras.length, 4);
  assert.equal(part.paras[0].style, 'Heading1');
  assert.deepEqual(part.paras[0].nodes.map(n => n.text), ['Laporan', ' Bulanan']);
  assert.equal(part.paras[0].nodes[0].look.b, true);
  assert.equal(part.paras[0].nodes[0].look.size, 16);
  assert.equal(part.paras[0].nodes[1].look.b, false);
  assert.equal(part.paras[1].nodes.length, 0);
  assert.equal(part.paras[1].align, 'center');
  assert.equal(part.paras[2].inTable, true);
  assert.equal(part.paras[2].nodes[0].text, 'Nama & alamat');
  assert.equal(part.paras[2].nodes[0].look.i, true);
  assert.equal(part.paras[3].nodes[1].look.b, false, 'w:val="0" means off');
});

test('unchanged text gives back the exact same XML', () => {
  assert.equal(D.serializePart(D.parsePart(DOC)), DOC);
});

test('edits change only the text nodes; formatting stays', () => {
  const part = D.parsePart(DOC);
  part.paras[0].nodes[1].text = ' Tahunan <final>';
  part.paras[1].added = 'Ditulis di Bandung';
  const out = D.serializePart(part);
  assert.match(out, /<w:rPr><w:b\/><w:sz w:val="32"\/><\/w:rPr><w:t>Laporan<\/w:t>/);
  assert.match(out, /<w:t xml:space="preserve"> Tahunan &lt;final&gt;<\/w:t>/);
  // the new text in the empty paragraph gets the paragraph's own run formatting
  assert.match(out, /<w:rPr><w:i\/><\/w:rPr><\/w:pPr><w:r><w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">Ditulis di Bandung<\/w:t><\/w:r><\/w:p>/);
  // everything else is byte for byte the same
  assert.equal(out.replace(/ Tahunan &lt;final&gt;/, ' Bulanan').replace(/<w:r><w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">Ditulis di Bandung<\/w:t><\/w:r>/, ''), DOC);
  assert.ok(D.changed(part));
});

test('find and replace, also across runs, keeps the first run’s formatting', () => {
  const part = D.parsePart(DOC);
  assert.equal(D.replaceAll(part, 'laporan bulanan', 'Rekap Mingguan'), 1);
  assert.deepEqual(part.paras[0].nodes.map(n => n.text), ['Rekap Mingguan', '']);
  assert.equal(D.replaceAll(part, 'Rp1', 'IDR 1', { matchCase: true }), 1);
  assert.deepEqual(part.paras[3].nodes.map(n => n.text), ['Total IDR 1', '.000']);
  assert.equal(D.replaceAll(part, 'nothing here', 'x'), 0);
  const out = D.serializePart(part);
  assert.match(out, /<w:b\/><w:sz w:val="32"\/><\/w:rPr><w:t xml:space="preserve">Rekap Mingguan<\/w:t>/);
});

test('several matches in one paragraph', () => {
  const part = D.parsePart('<w:p><w:r><w:t>a-b-a-b</w:t></w:r></w:p>');
  assert.equal(D.replaceAll(part, 'a', 'xyz'), 2);
  assert.equal(D.paraText(part.paras[0]), 'xyz-b-xyz-b');
});

test('splicing at a run boundary goes into the run that starts there', () => {
  const nodes = [{ text: 'ab' }, { text: 'cd' }];
  D.spliceNodes(nodes, 2, 3, 'X');
  assert.deepEqual(nodes.map(n => n.text), ['ab', 'Xd']);
});

test('empty paragraphs written as one tag (<w:p/>) can be typed into', () => {
  const xml = '<w:body><w:p w:rsidR="00AB"/><w:p><w:r><w:t>Next</w:t></w:r></w:p><w:p/></w:body>';
  const part = D.parsePart(xml);
  assert.deepEqual(part.paras.map(p => D.paraText(p)), ['', 'Next', '']);
  assert.equal(D.serializePart(part), xml);
  part.paras[0].added = 'Bandung, 29 November';
  part.paras[2].added = 'Akhir';
  assert.equal(D.serializePart(part), '<w:body><w:p w:rsidR="00AB"><w:r><w:t xml:space="preserve">Bandung, 29 November</w:t></w:r></w:p><w:p><w:r><w:t>Next</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Akhir</w:t></w:r></w:p></w:body>');
});
