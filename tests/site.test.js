/* Things that break quietly: the offline file list, the pages'
   security policies, and Learn's copies of the real code. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, listFiles, buildSw, pages, policyFor, withPolicy } from '../scripts/build.mjs';

const files = listFiles();
const read = f => readFileSync(join(ROOT, f), 'utf8');

test('sw.js lists every file (run: node scripts/build.mjs)', () => {
  const sw = read('sw.js');
  assert.equal(buildSw(sw, files, false), sw);
});

test('every page has the current security policy (run: node scripts/build.mjs)', () => {
  for (const page of pages(files)) {
    const html = read(page);
    assert.equal(withPolicy(html, policyFor(page, [])), html, page);
  }
});

test('the policy blocks inline code and plugins', () => {
  const p = policyFor('index.html', []);
  assert.doesNotMatch(p.match(/script-src [^;]*/)[0], /'unsafe-inline'|'unsafe-eval'/);
  assert.match(p, /object-src 'none'/);
});

test('no page runs inline script or inline event handlers', () => {
  for (const page of pages(files)) {
    const html = read(page);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${page}: inline <script>`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i, `${page}: inline event handler`);
  }
});

test('every local import in the site resolves to a real file', () => {
  for (const f of files.filter(f => /\.m?js$/.test(f) && !f.startsWith('assets/vendor/'))) {
    for (const m of read(f).matchAll(/(?:import|export)\s[^'"`;]*?from\s*'(\.{1,2}\/[^']+)'|import\(\s*'(\.{1,2}\/[^']+)'\s*\)/g)) {
      const spec = m[1] || m[2];
      const target = new URL(spec, 'file://' + join(ROOT, f)).pathname;
      assert.ok(existsSync(target), `${f} imports ${spec}`);
    }
  }
});

/* Learn copies real code into its case studies, sometimes shortened with "…".
   Each step's file must exist, and at least one line of its code must still
   be found in that file, or the step is about code that no longer exists. */
test('Learn case studies still match the code they show', async () => {
  const { CASES } = await import('../tools/learn/cases.js');
  const norm = s => s.replace(/\s+\/\/ .*$/, '').replace(/\s+/g, ' ').trim();   // one line, without a trailing comment
  const allJs = files.filter(f => f.endsWith('.js') && !f.startsWith('assets/vendor/')).map(read).join('\n');
  const stale = [];
  for (const c of CASES) for (const s of c.steps) {
    if (!s.file) continue;
    if (!existsSync(join(ROOT, s.file))) { stale.push(`${c.id} › ${s.title}: ${s.file} doesn't exist`); continue; }
    if (s.code) {
      const src = read(s.file).split('\n').map(norm).join(' ');
      const lines = s.code.split('\n').map(norm).filter(l => l.length > 3 && !l.includes('…') && !/^(\/\/|\/\*|\*)/.test(l));
      if (lines.length && !lines.some(l => src.includes(l))) stale.push(`${c.id} › ${s.title}: none of its code is in ${s.file}`);
    }
    for (const fn of s.stack || []) {
      const m = fn.match(/^([\w$]+)\(.*\)$/);      // only real calls like "collect()"; not descriptions
      if (m && !new RegExp(`\\b${m[1].replace(/\$/g, '\\$')}\\b`).test(allJs)) stale.push(`${c.id} › ${s.title}: no function called ${m[1]}`);
    }
  }
  assert.deepEqual(stale, []);
});
