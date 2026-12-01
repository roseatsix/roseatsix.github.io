#!/usr/bin/env node
/* ==========================================================
   Keeps the generated parts of the site up to date:

   - sw.js: SHELL (every file the site needs offline), VENDOR
     (the OCR files, kept in their own long-lived cache) and,
     with --release, VERSION / VENDOR_VERSION (hashes of the
     files, so caches change exactly when the files do).
   - every page: the Content-Security-Policy <meta> tag.

     node scripts/build.mjs            update sw.js and the pages
     node scripts/build.mjs --check    fail if either is out of date
     node scripts/build.mjs --release  as the deploy runs it: also
                                       stamp the versions, and allow
                                       a custom sign-in domain

   No dependencies; Node 18+.
   ========================================================== */

import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = new Set(process.argv.slice(2));

/* Files that are never part of the published site. */
const NOT_SITE = [
  /^\./, /^scripts\//, /^tests\//, /^node_modules\//, /\.md$/i, /^firestore\.rules$/,
  /^package(-lock)?\.json$/, /^sw\.js$/, /LICENSE[^/]*\.txt$/, /VERSION\.txt$/,
];
/* OCR, barcode reader and Japanese dictionaries: large, rarely change, cached separately (see sw.js). */
const IS_VENDOR = /^assets\/vendor\/(tesseract|zxing|kuromoji|ja)\//;
/* Not worth keeping offline: icon sizes only used at install time. */
const NOT_OFFLINE = [/^assets\/icons\/(?!apple-touch-icon|icon-192)/];

export function listFiles(dir = ROOT) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(ROOT, full).split(sep).join('/');
    if (NOT_SITE.some(re => re.test(rel))) continue;
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else out.push(rel);
  }
  return out.sort();
}

export const FIREBASE_SDK = (() => {
  const m = readFileSync(join(ROOT, 'assets/js/config.js'), 'utf8').match(/FIREBASE_SDK\s*=\s*'([^']+)'/);
  return m ? m[1] : null;
})();
export const FIREBASE_MODULES = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js', 'firebase-app-check.js'];

export function shellOf(files) {
  const urls = [];
  for (const f of files) {
    if (IS_VENDOR.test(f) || NOT_OFFLINE.some(re => re.test(f))) continue;
    if (f === 'index.html') urls.push('/');
    else if (f.endsWith('/index.html')) urls.push('/' + f.slice(0, -'index.html'.length));
    urls.push('/' + f);
  }
  return urls;
}
export const vendorOf = files => files.filter(f => IS_VENDOR.test(f)).map(f => '/' + f);

function hashOf(files) {
  const h = createHash('sha256');
  for (const f of files) { h.update(f); h.update(readFileSync(join(ROOT, f))); }
  return h.digest('hex').slice(0, 10);
}

/* ---------- Content-Security-Policy ---------- */

/* Where each kind of thing may come from. Firebase sign-in uses
   apis.google.com and a frame on the project's sign-in domain;
   App Check uses reCAPTCHA; holidays come from two public APIs. */
export function policy(extraFrames = []) {
  const p = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'wasm-unsafe-eval'", 'https://www.gstatic.com', 'https://apis.google.com', 'https://www.google.com/recaptcha/'],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com'],
    'img-src': ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com', 'https://www.gstatic.com'],
    'connect-src': ["'self'", 'https://*.googleapis.com', 'https://www.google.com/recaptcha/', 'https://raw.githubusercontent.com', 'https://date.nager.at',
      // product names for scanned barcodes (only the barcode number is sent)
      'https://world.openfoodfacts.org', 'https://world.openbeautyfacts.org', 'https://world.openproductsfacts.org',
      'http://127.0.0.1:9099', 'http://127.0.0.1:8080'],
    'worker-src': ["'self'", 'blob:'],
    'frame-src': ["'self'", 'https://*.firebaseapp.com', 'https://*.web.app', 'https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/', ...extraFrames],
    'media-src': ["'self'", 'blob:', 'data:'],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
  return Object.entries(p).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ');
}

/* Learn runs your practice code in a sandboxed frame (no access to
   the site or your data). That frame inherits this page's policy, so
   the runner marks the frame's scripts with this nonce. */
export const LEARN_NONCE = 'ras-learn-runner';

export const pages = files => files.filter(f => f.endsWith('.html'));
export function policyFor(page, extraFrames) {
  const p = policy(extraFrames);
  return page === 'tools/learn/index.html' ? p.replace("script-src 'self'", `script-src 'self' 'nonce-${LEARN_NONCE}'`) : p;
}

const META_RE = /\n?[ \t]*<meta http-equiv="Content-Security-Policy"[^>]*>/;
export function withPolicy(html, csp) {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${csp}">`;
  const stripped = html.replace(META_RE, '');
  const out = stripped.replace(/(<meta charset="utf-8">)/i, `$1\n  ${tag}`);
  if (out === stripped) throw new Error('No <meta charset="utf-8"> to put the policy after');
  return out;
}

/* A sign-in domain other than the default *.firebaseapp.com / *.web.app. */
function customAuthDomain() {
  const m = readFileSync(join(ROOT, 'assets/js/config.js'), 'utf8').match(/"authDomain":\s*"([^"]+)"/);
  if (!m || /\.(firebaseapp\.com|web\.app)$/.test(m[1])) return [];
  return ['https://' + m[1]];
}

/* ---------- sw.js ---------- */

const list = urls => '[\n' + urls.map(u => `  '${u}',`).join('\n') + '\n]';
function replaceBlock(src, name, body) {
  const re = new RegExp(`(/\\* BUILD:${name} \\*/)[\\s\\S]*?(/\\* END:${name} \\*/)`);
  if (!re.test(src)) throw new Error(`sw.js has no BUILD:${name} block`);
  return src.replace(re, `$1 ${body} $2`);
}

export function buildSw(src, files, release) {
  const shell = shellOf(files);
  const vendor = vendorOf(files);
  const sdk = FIREBASE_MODULES.map(m => `${FIREBASE_SDK}/${m}`);
  let out = replaceBlock(src, 'SHELL', list([...shell, ...sdk]));
  out = replaceBlock(out, 'VENDOR', list(vendor));
  if (release) {
    const shellFiles = files.filter(f => !IS_VENDOR.test(f) && !NOT_OFFLINE.some(re => re.test(f)));
    out = replaceBlock(out, 'VERSION', `'ras-${hashOf(shellFiles)}'`);
    out = replaceBlock(out, 'VENDOR_VERSION', `'ras-vendor-${hashOf(files.filter(f => IS_VENDOR.test(f)))}'`);
  }
  return out;
}

/* ---------- run ---------- */

function main() {
  const files = listFiles();
  const release = args.has('--release');
  const check = args.has('--check');
  const extra = release ? customAuthDomain() : [];
  const stale = [];

  const swPath = join(ROOT, 'sw.js');
  const sw = readFileSync(swPath, 'utf8');
  const nextSw = buildSw(sw, files, release);
  if (nextSw !== sw) { stale.push('sw.js'); if (!check) writeFileSync(swPath, nextSw); }

  for (const page of pages(files)) {
    const path = join(ROOT, page);
    const html = readFileSync(path, 'utf8');
    const next = withPolicy(html, policyFor(page, extra));
    if (next !== html) { stale.push(page); if (!check) writeFileSync(path, next); }
  }

  if (check) {
    if (stale.length) { console.error(`Out of date: ${stale.join(', ')}\nRun: node scripts/build.mjs`); process.exit(1); }
    console.log('sw.js and page policies are up to date.');
  } else {
    console.log(stale.length ? `Updated ${stale.join(', ')}` : 'Nothing to update.');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
