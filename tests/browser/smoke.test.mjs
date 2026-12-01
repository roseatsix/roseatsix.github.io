/* Opens every page in a real browser (Chromium, through Playwright), on a
   phone and on a desktop, and checks the things unit tests can't see:
   no script errors, nothing wider than the screen, the header and the
   phone tab bar fit, and each tool opens with "Use on this device only".

   Not part of `npm test` (that needs no dependencies). Run it with
     npm i --no-save playwright && npx playwright install chromium
     npm run test:browser
   CI does the same (.github/workflows/test.yml). */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import { ROOT } from '../../scripts/build.mjs';
import { TOOLS } from '../../assets/js/tools-list.js';

// require() also finds a Playwright installed globally (NODE_PATH).
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.gz': 'application/gzip', '.txt': 'text/plain',
};

let server, base, browser;

before(async () => {
  server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = join(ROOT, path);
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try {
      if ((await stat(file)).isDirectory()) { res.writeHead(301, { location: path + '/' }).end(); return; }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(await readFile(file));
    } catch (e) {
      res.writeHead(404).end();
    }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

const PAGES = ['', ...TOOLS.filter(t => t.status === 'ready').map(t => t.href)];
const SIZES = {
  'small phone': devices['iPhone SE'],
  phone: devices['iPhone 13'],
  desktop: { viewport: { width: 1280, height: 900 } },
};

/* Boxes of the header's pieces, and whether any two of them overlap. */
function headerProblems() {
  const out = [];
  const box = el => el && el.getBoundingClientRect();
  const visible = el => el && el.offsetParent !== null && box(el).width > 0;
  const parts = [
    document.querySelector('.crumbs .brand-mark') || document.querySelector('.brand-mark'),
    document.querySelector('.crumb'),
    ...document.querySelectorAll('.topbar-actions > *'),
  ].filter(visible);
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = box(parts[i]), b = box(parts[j]);
      const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
        && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      if (overlap) out.push(`${parts[i].className || parts[i].id} overlaps ${parts[j].className || parts[j].id}`);
    }
  }
  for (const b of document.querySelectorAll('.account-slot .btn')) {
    if (b.getBoundingClientRect().height > 52) out.push('the account button wraps onto two lines');
  }
  return out;
}

/* Phone tab bar: every tab's name is shown and fits. */
function tabProblems() {
  const out = [];
  for (const label of document.querySelectorAll('.toolbar > .tabs .tab-label')) {
    if (label.offsetParent === null) continue;
    if (label.getBoundingClientRect().width < 8) out.push(`tab "${label.textContent}" has no visible name`);
    else if (label.scrollWidth > label.clientWidth + 1) out.push(`tab "${label.textContent}" is cut off`);
  }
  return out;
}

for (const [sizeName, size] of Object.entries(SIZES)) {
  for (const page of PAGES) {
    test(`${page || 'hub'} on a ${sizeName}`, async () => {
      const ctx = await browser.newContext(size);
      // Stay offline from other sites: fonts and the like may fail, the page must not.
      await ctx.route(url => !url.href.startsWith(base), route => route.abort());
      const pg = await ctx.newPage();
      const errors = [];
      pg.on('pageerror', e => errors.push(e.message));
      try {
        await pg.goto(base + page, { waitUntil: 'load' });
        await pg.waitForTimeout(400);

        const local = pg.locator('[data-local-start]');
        if (await local.count()) {
          await local.first().click();
          await pg.waitForFunction(() => !document.querySelector('.gate'), null, { timeout: 5000 });
        }
        await pg.waitForTimeout(300);

        assert.deepEqual(errors, [], 'script errors');
        const wide = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(wide <= 0, `the page is ${wide}px wider than the screen`);
        assert.deepEqual(await pg.evaluate(headerProblems), [], 'header');
        assert.deepEqual(await pg.evaluate(tabProblems), [], 'tab bar');
      } finally {
        await ctx.close();
      }
    });
  }
}
