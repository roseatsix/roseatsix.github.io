/* ==========================================================
   rose at six: offline support.

   Pages and scripts load from the network first (so updates show
   up straight away), falling back to the copy saved on this device
   when you're offline or the connection is very slow. The pinned
   Firebase SDK, fonts and the OCR engine are served from the saved copy.
   Your data itself is never stored here; Firestore keeps its own
   encrypted offline cache.
   ========================================================== */

/* The lists and versions below are written by scripts/build.mjs:
   run it after adding or removing files. The deploy stamps the
   versions with hashes of the files, so each update gets a fresh
   cache, and the OCR files keep theirs until they change. */
const VERSION = /* BUILD:VERSION */ 'ras-dev' /* END:VERSION */;
const VENDOR_VERSION = /* BUILD:VENDOR_VERSION */ 'ras-vendor-dev' /* END:VENDOR_VERSION */;
const SHARE_CACHE = 'ras-share';
const NETWORK_TIMEOUT = 4000;

const SHELL = /* BUILD:SHELL */ [
  '/assets/css/components.css',
  '/assets/css/style.css',
  '/assets/favicon-beacon.svg',
  '/assets/favicon-dawn.svg',
  '/assets/favicon-slate.svg',
  '/assets/favicon.svg',
  '/assets/icons/apple-touch-icon.png',
  '/assets/icons/icon-192.png',
  '/assets/js/config.js',
  '/assets/js/core/backup.js',
  '/assets/js/core/crypto.js',
  '/assets/js/core/firebase.js',
  '/assets/js/core/ics.js',
  '/assets/js/core/idb.js',
  '/assets/js/core/merge.js',
  '/assets/js/core/session.js',
  '/assets/js/core/store.js',
  '/assets/js/hub-search.js',
  '/assets/js/hub-today.js',
  '/assets/js/hub.js',
  '/assets/js/receipt/parse.js',
  '/assets/js/receipt/review.js',
  '/assets/js/receipt/scan.js',
  '/assets/js/scan/barcode.js',
  '/assets/js/scan/product.js',
  '/assets/js/theme-boot.js',
  '/assets/js/tools-list.js',
  '/assets/js/ui/appearance.js',
  '/assets/js/ui/backup.js',
  '/assets/js/ui/dom.js',
  '/assets/js/ui/header.js',
  '/assets/js/ui/name-list.js',
  '/assets/js/ui/palette.js',
  '/assets/js/ui/theme-controls.js',
  '/assets/js/ui/vault-dialogs.js',
  '/assets/manifest-beacon.webmanifest',
  '/assets/manifest-dawn.webmanifest',
  '/assets/manifest-slate.webmanifest',
  '/assets/manifest.webmanifest',
  '/assets/vendor/jszip.min.js',
  '/assets/vendor/pdf-lib.min.js',
  '/assets/vendor/pdfjs/pdf.min.mjs',
  '/assets/vendor/pdfjs/pdf.worker.min.mjs',
  '/',
  '/index.html',
  '/tools/documents/app.js',
  '/tools/documents/documents.css',
  '/tools/documents/',
  '/tools/documents/index.html',
  '/tools/documents/lib.js',
  '/tools/documents/more.js',
  '/tools/generate/app.js',
  '/tools/generate/data.js',
  '/tools/generate/dialogs.js',
  '/tools/generate/docx-text.js',
  '/tools/generate/editor.js',
  '/tools/generate/engine.js',
  '/tools/generate/generate.css',
  '/tools/generate/',
  '/tools/generate/index.html',
  '/tools/generate/views.js',
  '/tools/inbox/app.js',
  '/tools/inbox/inbox.css',
  '/tools/inbox/',
  '/tools/inbox/index.html',
  '/tools/inbox/items.js',
  '/tools/inventory/catalogue.js',
  '/tools/inventory/common.js',
  '/tools/inventory/dialogs.js',
  '/tools/inventory/',
  '/tools/inventory/index.html',
  '/tools/inventory/inventory.css',
  '/tools/inventory/inventory.js',
  '/tools/inventory/model.js',
  '/tools/inventory/quick.js',
  '/tools/inventory/settings.js',
  '/tools/inventory/views.js',
  '/tools/journal/dialogs.js',
  '/tools/journal/fields.js',
  '/tools/journal/holidays.js',
  '/tools/journal/',
  '/tools/journal/index.html',
  '/tools/journal/journal.css',
  '/tools/journal/journal.js',
  '/tools/journal/model.js',
  '/tools/journal/views.js',
  '/tools/learn/app.js',
  '/tools/learn/cases.js',
  '/tools/learn/code.js',
  '/tools/learn/demos.js',
  '/tools/learn/',
  '/tools/learn/index.html',
  '/tools/learn/learn.css',
  '/tools/learn/runner.js',
  '/tools/lyrics/app.js',
  '/tools/lyrics/data.js',
  '/tools/lyrics/dict.js',
  '/tools/lyrics/',
  '/tools/lyrics/index.html',
  '/tools/lyrics/kana.js',
  '/tools/lyrics/lyrics.css',
  '/tools/lyrics/sheets.js',
  '/tools/lyrics/strokes.js',
  '/tools/lyrics/views.js',
  '/tools/split/app.js',
  '/tools/split/',
  '/tools/split/index.html',
  '/tools/split/model.js',
  '/tools/split/share.js',
  '/tools/split/split.css',
  '/tools/subscriptions/app.js',
  '/tools/subscriptions/autolog.js',
  '/tools/subscriptions/',
  '/tools/subscriptions/index.html',
  '/tools/subscriptions/model.js',
  '/tools/subscriptions/subs.css',
  'https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js',
  'https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js',
  'https://www.gstatic.com/firebasejs/13.2.0/firebase-app-check.js',
] /* END:SHELL */;

/* Text recognition (receipts, Documents → Text & OCR) and the barcode
   reader (inventory): ~17 MB that
   rarely changes. Kept in its own cache so app updates don't download
   it again, and saved in the background so scanning works offline
   from the start. Of the three builds of the engine, only the one this
   browser will use is saved (the same check Tesseract makes). */
const VENDOR = /* BUILD:VENDOR */ [
  '/assets/vendor/ja/kanji.json',
  '/assets/vendor/ja/strokes/00.json',
  '/assets/vendor/ja/strokes/01.json',
  '/assets/vendor/ja/strokes/02.json',
  '/assets/vendor/ja/strokes/03.json',
  '/assets/vendor/ja/strokes/04.json',
  '/assets/vendor/ja/strokes/05.json',
  '/assets/vendor/ja/strokes/06.json',
  '/assets/vendor/ja/strokes/07.json',
  '/assets/vendor/ja/strokes/08.json',
  '/assets/vendor/ja/strokes/09.json',
  '/assets/vendor/ja/strokes/10.json',
  '/assets/vendor/ja/strokes/11.json',
  '/assets/vendor/ja/strokes/12.json',
  '/assets/vendor/ja/strokes/13.json',
  '/assets/vendor/ja/strokes/14.json',
  '/assets/vendor/ja/strokes/15.json',
  '/assets/vendor/ja/words/00.json',
  '/assets/vendor/ja/words/01.json',
  '/assets/vendor/ja/words/02.json',
  '/assets/vendor/ja/words/03.json',
  '/assets/vendor/ja/words/04.json',
  '/assets/vendor/ja/words/05.json',
  '/assets/vendor/ja/words/06.json',
  '/assets/vendor/ja/words/07.json',
  '/assets/vendor/ja/words/08.json',
  '/assets/vendor/ja/words/09.json',
  '/assets/vendor/ja/words/10.json',
  '/assets/vendor/ja/words/11.json',
  '/assets/vendor/ja/words/12.json',
  '/assets/vendor/ja/words/13.json',
  '/assets/vendor/ja/words/14.json',
  '/assets/vendor/ja/words/15.json',
  '/assets/vendor/ja/words/16.json',
  '/assets/vendor/ja/words/17.json',
  '/assets/vendor/ja/words/18.json',
  '/assets/vendor/ja/words/19.json',
  '/assets/vendor/ja/words/20.json',
  '/assets/vendor/ja/words/21.json',
  '/assets/vendor/ja/words/22.json',
  '/assets/vendor/ja/words/23.json',
  '/assets/vendor/ja/words/24.json',
  '/assets/vendor/ja/words/25.json',
  '/assets/vendor/ja/words/26.json',
  '/assets/vendor/ja/words/27.json',
  '/assets/vendor/ja/words/28.json',
  '/assets/vendor/ja/words/29.json',
  '/assets/vendor/ja/words/30.json',
  '/assets/vendor/ja/words/31.json',
  '/assets/vendor/kuromoji/dict/base.dat.gz',
  '/assets/vendor/kuromoji/dict/cc.dat.gz',
  '/assets/vendor/kuromoji/dict/check.dat.gz',
  '/assets/vendor/kuromoji/dict/tid.dat.gz',
  '/assets/vendor/kuromoji/dict/tid_map.dat.gz',
  '/assets/vendor/kuromoji/dict/tid_pos.dat.gz',
  '/assets/vendor/kuromoji/dict/unk.dat.gz',
  '/assets/vendor/kuromoji/dict/unk_char.dat.gz',
  '/assets/vendor/kuromoji/dict/unk_compat.dat.gz',
  '/assets/vendor/kuromoji/dict/unk_invoke.dat.gz',
  '/assets/vendor/kuromoji/dict/unk_map.dat.gz',
  '/assets/vendor/kuromoji/dict/unk_pos.dat.gz',
  '/assets/vendor/kuromoji/kuromoji.js',
  '/assets/vendor/tesseract/core/tesseract-core-lstm.wasm.js',
  '/assets/vendor/tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js',
  '/assets/vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js',
  '/assets/vendor/tesseract/lang/eng.traineddata.gz',
  '/assets/vendor/tesseract/lang/ind.traineddata.gz',
  '/assets/vendor/tesseract/tesseract.min.js',
  '/assets/vendor/tesseract/worker.min.js',
  '/assets/vendor/zxing/zxing-reader.js',
  '/assets/vendor/zxing/zxing_reader.wasm',
] /* END:VENDOR */;
const isVendor = path => /^\/assets\/vendor\/(tesseract|zxing|kuromoji|ja)\//.test(path);
// The Japanese dictionaries (~30 MB, Lyrics only) are saved when that tool is first opened, not for everyone.
const LAZY = path => /^\/assets\/vendor\/(kuromoji|ja)\//.test(path);

async function coreForThisBrowser() {
  const ok = bytes => { try { return WebAssembly.validate(new Uint8Array(bytes)); } catch (e) { return false; } };
  const relaxed = ok([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,15,1,13,0,65,1,253,15,65,2,253,15,253,128,2,11]);
  const simd = ok([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]);
  return relaxed ? 'tesseract-core-relaxedsimd-lstm.wasm.js' : simd ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js';
}

async function saveVendor() {
  if (self.navigator && self.navigator.connection && self.navigator.connection.saveData) return;   // Data Saver on: wait until it's used
  const core = await coreForThisBrowser();
  const cache = await caches.open(VENDOR_VERSION);
  const wanted = VENDOR.filter(u => !LAZY(u) && (!u.includes('/core/') || u.endsWith('/' + core)));
  for (const url of wanted) {
    if (await cache.match(url)) continue;
    try { const res = await fetch(url); if (res.ok) await cache.put(url, res); } catch (e) { return; }   // offline: try next time
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // One missing file shouldn't stop the rest from being saved.
    await Promise.all(SHELL.map(url => cache.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Keep this version, the current OCR files and anything shared to the app that the inbox hasn't picked up yet.
    const keep = new Set([VERSION, VENDOR_VERSION, SHARE_CACHE]);
    for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
    await self.clients.claim();
  })());
  // Not awaited by activation: a big download shouldn't hold up the update.
  saveVendor().catch(() => {});
});

async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  // 'no-cache' asks the server whether each file changed, instead of using
  // the browser's short-lived copy, so all files of an update arrive together.
  const network = fetch(request, { cache: 'no-cache' }).then(res => {
    if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
    return res;
  });
  network.catch(() => {});   // handled below; avoid unhandled-rejection noise
  const cached = () => cache.match(request, { ignoreSearch: true });
  try {
    // Wait for the network, but not forever if a cached copy exists.
    const timeout = new Promise(resolve => setTimeout(resolve, NETWORK_TIMEOUT));
    let usedCache = false;
    const first = await Promise.race([network, timeout.then(async () => {
      const hit = await cached();
      if (hit) usedCache = true;
      return hit;
    })]);
    if (first) {
      // A slow network got the saved copy. If the real one turns out to be
      // newer, tell the page, so it can reload with matching files instead
      // of mixing old and new (e.g. new code with an old stylesheet).
      if (usedCache) {
        network.then(res => {
          if (res && res.ok && changed(first, res)) notifyStale();
        }).catch(() => {});
      }
      return first;
    }
    return await network;
  } catch (e) {
    const hit = await cached();
    if (hit) return hit;
    if (request.mode === 'navigate') {
      const home = await cache.match('/');
      if (home) return home;
    }
    throw e;
  }
}

const tagOf = res => res.headers.get('etag') || res.headers.get('last-modified') || '';
const changed = (a, b) => { const x = tagOf(a), y = tagOf(b); return !x || !y || x !== y; };

let staleTimer = null;
function notifyStale() {
  clearTimeout(staleTimer);    // one message for a burst of files
  staleTimer = setTimeout(async () => {
    for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage({ type: 'ras:stale' });
  }, 300);
}

/* Something was shared to the app. The service worker has no keys, so it
   parks the share in a cache on this device; the inbox page picks it up,
   encrypts and saves it, then deletes it from here. */
async function receiveShare(request) {
  try {
    const form = await request.formData();
    const cache = await caches.open(SHARE_CACHE);
    const base = `/__share/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const files = [];
    let i = 0;
    for (const f of form.getAll('photos')) {
      if (!f || typeof f === 'string' || !f.size) continue;
      const key = `${base}/file${i++}`;
      await cache.put(key, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream' } }));
      files.push({ key, name: f.name, type: f.type });
    }
    const meta = { title: form.get('title') || '', text: form.get('text') || '', url: form.get('url') || '', files };
    await cache.put(`${base}/meta`, new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }));
  } catch (e) { /* fall through to the inbox anyway */ }
  return Response.redirect('/tools/inbox/?shared=1', 303);
}

async function cacheFirst(request, name = VERSION) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  // Android "Share → rose at six" (see share_target in the manifest)
  if (request.method === 'POST' && url.origin === self.location.origin && url.pathname === '/tools/inbox/share') {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== 'GET') return;

  if (url.origin === self.location.origin) {
    if (url.pathname === '/sw.js') return;
    if (isVendor(url.pathname)) event.respondWith(cacheFirst(request, VENDOR_VERSION));   // changes only with VENDOR_VERSION
    else event.respondWith(networkFirst(request));
  } else if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    event.respondWith(cacheFirst(request));          // pinned version, never changes
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request));
  }
  // Everything else (Firebase sign-in and database, holidays) goes straight to the network.
});
