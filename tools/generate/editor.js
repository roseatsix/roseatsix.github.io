/* ==========================================================
   The text editor for .docx files (Generate from DOCX).

   For when Word isn't installed: Pages can open a .docx but
   rewrites its formatting when it exports one. Here only the
   words change (see docx-text.js), so the file keeps every style,
   table, header, image and spacing it had.

   Each paragraph is an editable line; its runs are spans that
   show their bold/italic/underline/size. Enter moves to the next
   paragraph instead of splitting it (the document's structure
   stays as it is), pasting pastes plain text, and the formatting
   shortcuts are off.
   ========================================================== */

import * as L from '../documents/lib.js';
import * as D from './docx-text.js';
import { esc, toast } from '../../assets/js/ui/dom.js';
import * as E from './engine.js';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const LABEL = path => /header/.test(path) ? 'Header' : /footer/.test(path) ? 'Footer' : /footnotes/.test(path) ? 'Footnotes' : /endnotes/.test(path) ? 'Endnotes' : 'Document';
const ORDER = { Header: 0, Document: 1, Footnotes: 2, Endnotes: 3, Footer: 4 };

/** Open a .docx: its zip and every part with text in it. */
export async function openDocx(bytes) {
  const JSZip = await L.jszip();
  let zip;
  try { zip = await JSZip.loadAsync(bytes); } catch (e) { throw new Error("Couldn't open this file as a Word document (.docx)."); }
  if (!zip.file('word/document.xml')) throw new Error("This doesn't look like a Word document.");
  const parts = [];
  for (const path of Object.keys(zip.files)) {
    if (!E.isTextPart(path)) continue;
    const part = D.parsePart(await zip.file(path).async('string'));
    if (path !== 'word/document.xml' && !part.paras.some(p => p.nodes.some(n => n.text.trim()))) continue;   // empty headers etc.
    parts.push({ path, label: LABEL(path), part });
  }
  parts.sort((a, b) => ORDER[a.label] - ORDER[b.label]);
  return { zip, parts };
}

export const isChanged = doc => doc.parts.some(p => D.changed(p.part));

/** The edited file. Parts nobody changed are written back untouched. */
export async function saveDocx(doc) {
  for (const p of doc.parts) {
    if (!D.changed(p.part)) continue;
    const xml = D.serializePart(p.part);
    doc.zip.file(p.path, xml, { createFolders: false });   // no extra folder entries: only the text changes
    p.part = D.parsePart(xml);   // what's saved is the new starting point
  }
  return doc.zip.generateAsync({ type: 'uint8array', mimeType: DOCX, compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

/* ---------- view ---------- */

const styleClass = s => /^(title)$/i.test(s) ? 'is-title' : /heading\s?1|judul\s?1/i.test(s) ? 'is-h1' : /heading\s?[2-9]|judul\s?[2-9]|subtitle/i.test(s) ? 'is-h2' : '';
const align = a => ({ center: 'center', right: 'right', end: 'right', both: 'justify' })[a] || '';

function paraHtml(p, pi, ji) {
  const cls = ['dx-p', styleClass(p.style), p.inTable ? 'in-table' : ''].filter(Boolean).join(' ');
  const st = align(p.align) ? ` style="text-align:${align(p.align)}"` : '';
  const spans = p.nodes.map((n, k) => {
    const l = n.look || {};
    const c = [l.b && 'b', l.i && 'i', l.u && 'u', l.s && 's', l.sup && 'sup', l.sub && 'sub'].filter(Boolean).join(' ');
    return `<span data-n="${k}"${c ? ` class="${c}"` : ''}>${esc(n.text)}</span>`;
  }).join('');
  return `<div class="${cls}"${st} contenteditable="true" spellcheck="true" data-part="${pi}" data-p="${ji}"${p.nodes.length ? '' : ' data-empty'}>${spans || esc(p.added || '')}</div>`;
}

export function editorBody(doc) {
  return doc.parts.map((pp, pi) => `
    <section class="dx-part">
      ${doc.parts.length > 1 ? `<h3 class="dx-part-name">${esc(pp.label)}</h3>` : ''}
      ${pp.part.paras.map((p, ji) => paraHtml(p, pi, ji)).join('')}
    </section>`).join('');
}

/**
 * The editor screen.
 *   title, sub: shown at the top; back: link for the back arrow
 *   fields: [{ key, label }] to offer "Insert field" (templates), or null
 *   saveLabel, onSave(bytes): what Save does
 */
export function editorView({ title, sub, back }) {
  return `
    <section class="view g-detail dx">
      <div class="g-top">
        <a class="icon-btn" href="${back}" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg></a>
        <div class="g-title"><span class="g-h1">${esc(title)}</span><span class="meta"><span>${esc(sub)}</span><span data-dirty></span></span></div>
        <button class="btn btn-primary" type="button" data-dx="save">Save</button>
      </div>
      <div class="panel dx-tools">
        <div class="dx-find">
          <input class="input" data-dx-find placeholder="Find" aria-label="Find" autocomplete="off">
          <input class="input" data-dx-repl placeholder="Replace with" aria-label="Replace with" autocomplete="off">
          <label class="check"><input type="checkbox" data-dx-case><span>Match case</span></label>
          <button class="btn btn-ghost btn-sm" type="button" data-dx="replace">Replace all</button>
        </div>
        <div class="dx-insert" data-dx-fields hidden>
          <select class="input" data-dx-field aria-label="Field to insert"></select>
          <input class="input" data-dx-newfield placeholder="New field name, e.g. tanggal" aria-label="New field name" autocomplete="off" hidden>
          <button class="btn btn-ghost btn-sm" type="button" data-dx="insert">Insert field</button>
        </div>
        <p class="hint">Only the words change: fonts, sizes, colours, tables, pictures, headers and spacing stay exactly as they are. Tap a line to edit it; Enter moves to the next line.</p>
      </div>
      <div class="panel dx-doc" data-dx-body><div class="gate"><span class="spinner" aria-hidden="true"></span><p>Opening the document…</p></div></div>
    </section>`;
}

/** Wire up an editor view in `root` for `doc`. */
export function mountEditor(root, doc, { fields = null, onSave }) {
  const body = root.querySelector('[data-dx-body]');
  const dirty = root.querySelector('[data-dirty]');
  const draw = () => { body.innerHTML = editorBody(doc); mark(); };
  const mark = () => { dirty.textContent = isChanged(doc) ? 'unsaved changes' : ''; };
  let lastRange = null;

  /* read a paragraph's text back into the model, run by run */
  const readPara = el => {
    const p = doc.parts[el.dataset.part].part.paras[el.dataset.p];
    if (!p.nodes.length) { p.added = el.textContent; return; }
    const texts = p.nodes.map(() => '');
    let last = 0;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      const host = t.parentElement.closest('[data-n]');
      const k = host && el.contains(host) ? Number(host.dataset.n) : last;   // text typed outside a run joins the run before it
      texts[k] += t.data;
      last = k;
    }
    p.nodes.forEach((n, k) => { n.text = texts[k].replace(/ /g, ' '); });
  };

  body.addEventListener('input', e => { const el = e.target.closest('.dx-p'); if (el) { readPara(el); mark(); } });
  body.addEventListener('beforeinput', e => {
    // no bold/italic/new paragraphs from the keyboard: the structure and formatting stay the document's
    if (/^format|insertParagraph|insertLineBreak/.test(e.inputType)) e.preventDefault();
  });
  body.addEventListener('keydown', e => {
    const el = e.target.closest('.dx-p');
    if (!el) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      const all = [...body.querySelectorAll('.dx-p')];
      const next = all[all.indexOf(el) + (e.shiftKey ? -1 : 1)];
      if (next) { next.focus(); const r = document.createRange(); r.selectNodeContents(next); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    }
    if ((e.ctrlKey || e.metaKey) && /^[biu]$/i.test(e.key)) e.preventDefault();
  });
  body.addEventListener('paste', e => {
    e.preventDefault();
    const text = (e.clipboardData.getData('text/plain') || '').replace(/\s*\r?\n\s*/g, ' ');
    document.execCommand('insertText', false, text);
  });
  body.addEventListener('drop', e => e.preventDefault());
  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    if (s.rangeCount && body.contains(s.anchorNode)) lastRange = s.getRangeAt(0).cloneRange();
  });

  // find and replace
  root.querySelector('[data-dx=replace]').addEventListener('click', () => {
    const find = root.querySelector('[data-dx-find]').value;
    if (!find) { toast('Type what to find'); return; }
    const repl = root.querySelector('[data-dx-repl]').value;
    const matchCase = root.querySelector('[data-dx-case]').checked;
    let n = 0;
    for (const pp of doc.parts) n += D.replaceAll(pp.part, find, repl, { matchCase });
    draw();
    toast(n ? `Replaced ${n} ${n === 1 ? 'time' : 'times'}` : 'Not found');
  });

  // insert a {{field}} where the cursor is (templates)
  if (fields) {
    const box = root.querySelector('[data-dx-fields]');
    box.hidden = false;
    const sel = box.querySelector('select');
    sel.innerHTML = fields.map(f => `<option value="${esc(f.key)}">${esc(f.label)} · {{${esc(f.key)}}}</option>`).join('') + '<option value="">New field…</option>';
    const nameIn = box.querySelector('[data-dx-newfield]');
    sel.addEventListener('change', () => { nameIn.hidden = !!sel.value; if (!sel.value) nameIn.focus(); });
    const btn = box.querySelector('[data-dx=insert]');
    btn.addEventListener('mousedown', e => e.preventDefault());   // keep the cursor where it is
    btn.addEventListener('click', () => {
      let key = sel.value;
      if (!key) {
        key = E.keyOf(nameIn.value);
        if (!key) { toast('Type a name for the new field'); nameIn.focus(); return; }
      }
      if (!lastRange) { toast('Tap in the text where the field should go'); return; }
      const el = lastRange.startContainer.nodeType === 1 ? lastRange.startContainer.closest?.('.dx-p') : lastRange.startContainer.parentElement?.closest('.dx-p');
      if (!el) { toast('Tap in the text where the field should go'); return; }
      el.focus();
      const s = getSelection(); s.removeAllRanges(); s.addRange(lastRange);
      document.execCommand('insertText', false, `{{${key}}}`);
      readPara(el); mark();
      lastRange = getSelection().getRangeAt(0).cloneRange();
    });
  }

  root.querySelector('[data-dx=save]').addEventListener('click', async e => {
    body.querySelectorAll('.dx-p').forEach(readPara);
    const b = e.currentTarget;
    b.disabled = true;
    try { await onSave(await saveDocx(doc)); draw(); }
    catch (err) { toast(err.message || "Couldn't save."); }
    finally { b.disabled = false; }
  });

  draw();
  return { isDirty: () => isChanged(doc) };
}
