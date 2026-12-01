/* Generate from DOCX: its data (store "docgen", see app.js), reading a
   template, and working out values, formulas and the finished file. */

import { openStore } from '../../assets/js/core/store.js';
import { toast } from '../../assets/js/ui/dom.js';
import * as L from '../documents/lib.js';
import * as E from './engine.js';

export const main = document.getElementById('gen');
export const store = openStore('docgen');
export const ui = { loaded: false, tpl: null, view: 'form', drafts: {}, filter: '', editFile: null, editor: null };
export let items = new Map();
export const setItems = m => { items = m; };

export const KINDS = { text: 'Text', longtext: 'Long text', number: 'Number', date: 'Date', month: 'Month', year: 'Year', choice: 'Choice', formula: 'Formula', auto: 'Auto choice' };
export const COMPUTED = new Set(['formula', 'auto']);   // filled in by the app, not typed
export const CHUNK = 450000;
export const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const ICON = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5"/><path d="M8.5 13h6M8.5 16.5h4"/><path d="M18 2.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>',
  dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/></svg>',
  load: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v4.5h4.5"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19h3.5L18.5 9a2.1 2.1 0 0 0-3-3L5.5 16z"/></svg>',
  back1: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H8"/><path d="m12 7-5 5 5 5"/></svg>',
};


/* ---------- data helpers ---------- */

export const tplKey = id => 'tpl:' + id;
export const getTpl = id => { const t = items.get(tplKey(id)); return t ? { id, ...t } : null; };
export const templates = () => [...items].filter(([k]) => k.startsWith('tpl:')).map(([k, v]) => ({ id: k.slice(4), ...v }))
  .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
export const entriesOf = id => [...items].filter(([k]) => k.startsWith(`entry:${id}:`)).map(([k, v]) => ({ key: k, ...v }))
  .sort((a, b) => b.ts - a.ts);
export const fieldList = t => Object.entries(t.fields || {}).map(([key, f]) => ({ key, ...f })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
export const clone = v => JSON.parse(JSON.stringify(v));
export const save = (key, data) => store.put(key, data).catch(err => { toast("Couldn't save. " + (err.message || '')); throw err; });

export function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64) {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function templateBytes(t) {
  let b64 = '';
  for (let n = 0; n < t.chunks; n++) {
    const c = items.get(`bin:${t.id}:${n}`);
    if (!c) throw new Error("This template's file hasn't finished syncing to this device yet. Try again in a moment.");
    b64 += c.data;
  }
  return fromB64(b64);
}

export const fmtTs = ts => new Date(ts).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/* ---------- reading a template ---------- */

export async function readTemplate(file) {
  if (!/\.docx$/i.test(file.name)) throw new Error('Choose a Word file (.docx). For an old .doc, open it in Word and save as .docx.');
  const bytes = await L.readBytes(file);
  const JSZip = await L.jszip();
  let zip;
  try { zip = await JSZip.loadAsync(bytes); } catch (e) { throw new Error("Couldn't open this file as a Word document."); }
  if (!zip.file('word/document.xml')) throw new Error("This doesn't look like a Word document.");
  const parts = [];
  for (const path of Object.keys(zip.files)) if (E.isTextPart(path)) parts.push(await zip.file(path).async('string'));
  const found = E.scanPlaceholders(parts);
  return { bytes, found };
}

export function mergeFields(old, found) {
  const fields = clone(old || {});
  for (const f of Object.values(fields)) f.inDoc = false;
  found.forEach((p, i) => {
    const cur = fields[p.key];
    if (cur) { cur.inDoc = true; cur.formats = p.formats; }
    else fields[p.key] = { label: E.labelOf(p.name), kind: E.guessKind(p.key, p.formats), order: 1000 + i, inDoc: true, formats: p.formats };
  });
  // keep the document's order for fields it contains
  const docOrder = new Map(found.map((p, i) => [p.key, i]));
  const others = Object.entries(fields).filter(([k]) => !docOrder.has(k)).sort((a, b) => (a[1].order ?? 0) - (b[1].order ?? 0));
  for (const [k, f] of Object.entries(fields)) if (docOrder.has(k)) f.order = docOrder.get(k) * 10;
  others.forEach(([, f], i) => { f.order = (found.length + i) * 10 + 5; });
  // formula fields not in the document stay (they can feed others); others are dropped if unused
  for (const [k, f] of Object.entries(fields)) if (!f.inDoc && f.kind !== 'formula') delete fields[k];
  return fields;
}

export async function saveTemplate(id, base, file, bytes, found) {
  const b64 = toB64(bytes);
  const chunks = Math.ceil(b64.length / CHUNK);
  for (let n = 0; n < chunks; n++) await store.put(`bin:${id}:${n}`, { data: b64.slice(n * CHUNK, (n + 1) * CHUNK) });
  for (let n = chunks; n < (base ? base.chunks : 0); n++) await store.remove(`bin:${id}:${n}`).catch(() => {});
  const t = {
    name: base ? base.name : file.name.replace(/\.docx$/i, ''),
    fileName: file.name, size: bytes.length, chunks,
    fileNamePattern: base ? base.fileNamePattern : '',
    fields: mergeFields(base && base.fields, found),
    createdAt: base ? base.createdAt : Date.now(), updatedAt: Date.now(),
  };
  await save(tplKey(id), t);
  return t;
}

/* ---------- values, formulas and generating ---------- */

/** Numeric value getter for formulas, relative to an entry time. */
export function makeGetter(t, values, beforeTs) {
  const fields = t.fields;
  let prevEntry;
  const prev = () => {
    if (prevEntry === undefined) prevEntry = entriesOf(t.id).find(e => e.ts < beforeTs) || null;
    return prevEntry;
  };
  const cache = {};
  const get = (key, isPrev, depth = 0) => {
    const f = fields[key];
    if (!f) return null;
    if (isPrev) {
      const pe = prev();
      if (!pe) return null;
      return E.parseNumber(f.kind === 'formula' ? pe.computed?.[key] : pe.values?.[key]);
    }
    if (f.kind === 'formula') {
      if (key in cache) return cache[key];
      return (cache[key] = E.evalFormula(f.formula || [], (k, p, d) => get(k, p, d), depth));
    }
    return E.parseNumber(values[key]);
  };
  return { get, prev };
}

export function computeAll(t, values, beforeTs) {
  const { get } = makeGetter(t, values, beforeTs);
  const out = {}, errors = {};
  for (const f of fieldList(t)) {
    if (f.kind !== 'formula') continue;
    try { const v = get(f.key, false); out[f.key] = v == null ? '' : v; }
    catch (e) { out[f.key] = ''; errors[f.key] = e.message; }
  }
  // auto choices read another field (typed, a formula, or another auto choice)
  const pick = (key, depth = 0) => {
    const f = t.fields[key];
    if (key in out && f.kind === 'auto') return out[key];
    if (depth > 20) throw new Error('An auto choice refers to itself');
    const src = f.auto && t.fields[f.auto.from];
    const raw = !src ? '' : src.kind === 'formula' ? out[f.auto.from] : src.kind === 'auto' ? pick(f.auto.from, depth + 1) : values[f.auto.from];
    return (out[key] = E.autoChoice(f.auto, raw));
  };
  for (const f of fieldList(t)) {
    if (f.kind !== 'auto') continue;
    try { pick(f.key); } catch (e) { out[f.key] = ''; errors[f.key] = e.message; }
  }
  return { computed: out, errors };
}

export function resolveText(t, values, computed) {
  return (key, formats) => {
    const f = t.fields[key];
    if (!f) return null;                                  // leave unknown placeholders visible
    if (f.kind === 'auto') return E.formatValue(computed[key], 'text', formats);
    const raw = f.kind === 'formula' ? computed[key] : values[key];
    return E.formatValue(raw, f.kind, formats);
  };
}

export function fileNameFor(t, values, computed, ts) {
  let name = (t.fileNamePattern || '').trim();
  if (name) {
    const r = resolveText(t, values, computed);
    name = name.replace(/\{\{\s*([^{}:]+?)\s*((?::[^{}]*?)*)\s*\}\}/g, (m, k, fm) => r(E.keyOf(k), E.parseFormats(fm)) ?? '');
  }
  if (!name.trim()) {
    const d = new Date(ts);
    name = `${t.name} ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) + '.docx';
}

export async function buildDocx(t, values, computed) {
  const JSZip = await L.jszip();
  const zip = await JSZip.loadAsync(templateBytes(t));
  const resolve = resolveText(t, values, computed);
  for (const path of Object.keys(zip.files)) {
    if (!E.isTextPart(path)) continue;
    const xml = await zip.file(path).async('string');
    zip.file(path, E.fillPart(xml, resolve), { createFolders: false });
  }
  return zip.generateAsync({ type: 'blob', mimeType: DOCX, compression: 'DEFLATE', compressionOptions: { level: 6 } });
}
