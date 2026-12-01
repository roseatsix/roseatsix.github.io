/* Generate from DOCX: the pages (template list, form, fields, history),
   editing a .docx's text, and the form's behaviour. */

import * as S from '../../assets/js/core/session.js';
import { esc, toast, localChoice } from '../../assets/js/ui/dom.js';
import * as L from '../documents/lib.js';
import * as E from './engine.js';
import * as X from './editor.js';
import { main, ui, items, KINDS, COMPUTED, DOCX, ICON, tplKey, getTpl, templates, entriesOf, fieldList, newId, save, templateBytes, fmtTs, readTemplate, saveTemplate, computeAll, fileNameFor, buildDocx } from './data.js';

/* ---------- views ---------- */

export function gate(st) {
  const copy = {
    signedOut: ['Your templates are private', 'Sign in with Google to start. Templates and history are encrypted on your device before they sync.', 'Sign in'],
    unconfigured: ['Use it on this device', "Sign-in isn't connected on this copy of the site, but your data can stay on this device.", null],
    needsSetup: ['Set up your vault', 'Choose a passphrase to encrypt your data.', 'Set up vault'],
    locked: ['Unlock your templates', 'Enter your passphrase to open them on this device.', 'Unlock'],
    denied: ["Can't open your data", 'The database refused access for this account.', null],
    error: ['Something went wrong', st.error || '', 'Try again'],
  }[st.status];
  if (!copy) return '<div class="gate"><span class="spinner" aria-hidden="true"></span><p>Opening…</p></div>';
  return `<div class="gate"><svg class="gate-blossom" aria-hidden="true"><use href="#blossom"/></svg><h1>${esc(copy[0])}</h1><p>${esc(copy[1])}</p>
    ${copy[2] ? `<button class="btn btn-primary" type="button" data-act="gate">${esc(copy[2])}</button>` : ''}${localChoice(st)}</div>`;
}

export function guideHtml() {
  const row = (fmt, out) => `<tr><td><code>{{nama${fmt ? ':' + esc(fmt) : ''}}}</code></td><td>${esc(out)}</td></tr>`;
  return `
    <details class="panel g-guide">
      <summary class="panel-head"><h2>How to write placeholders</h2><span class="count">guide</span></summary>
      <p>In Word or Pages, type the field name between double braces where a value should go: <code>{{nama}}</code>. Add formats after a colon. Use the same field in several places with different formats, e.g. <code>{{jumlah:rp}}</code> and <code>{{jumlah:terbilang_rp}}</code>.</p>
      <h3>Text</h3><table class="g-table">${E.FORMAT_HELP.text.map(([f, o]) => row(f, o)).join('')}</table>
      <h3>Numbers and formulas</h3><table class="g-table">${E.FORMAT_HELP.number.map(([f, o]) => row(f, o)).join('')}</table>
      <h3>Dates</h3><table class="g-table">${E.FORMAT_HELP.date.map(([f, o]) => row(f, o)).join('')}</table>
      <p class="hint">Formats combine left to right: <code>{{jumlah:terbilang:upper}}</code>. Merge fields made in Word desktop (Insert › Field › MergeField) also work.</p>
    </details>`;
}

export function listView() {
  const list = templates();
  return `
    <section class="view">
      ${list.length ? `<ul class="g-tpls">${list.map(t => {
        const n = entriesOf(t.id).length;
        const fields = fieldList(t);
        return `<li><a class="panel g-tpl" href="#/t/${t.id}">
          <span class="g-tpl-icon">${ICON.doc}</span>
          <span class="g-tpl-main"><span class="g-tpl-name">${esc(t.name)}</span>
            <span class="meta"><span>${fields.length} field${fields.length === 1 ? '' : 's'}</span><span>${n} generated</span><span>${L.fmtSize(t.size || 0)}</span></span></span>
        </a></li>`;
      }).join('')}</ul>` : `
        <div class="panel empty-panel">
          <h2>No templates yet</h2>
          <p>Upload a Word document (.docx) with placeholders like <code>{{nama}}</code> or <code>{{jumlah:rp}}</code>. You'll get a form to fill in, and a finished document each time.</p>
        </div>`}
      <label class="dropzone g-upload">
        <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-upload hidden>
        <span class="dropzone-icon">${ICON.plus}</span>
        <span class="dropzone-text"><strong>Add a template</strong><small>Choose a .docx file</small></span>
      </label>
      <label class="dropzone g-upload g-editfile">
        <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-edit-file hidden>
        <span class="dropzone-icon">${ICON.edit}</span>
        <span class="dropzone-text"><strong>Edit a Word file</strong><small>Change the words in any .docx without Word; its formatting stays as it is</small></span>
      </label>
      ${guideHtml()}
    </section>`;
}

export function inputFor(t, f, value, idPrefix = 'v') {
  const id = `${idPrefix}-${f.key}`;
  const v = value ?? '';
  const max = f.maxlen ? ` maxlength="${f.maxlen}"` : '';
  const attrs = `id="${id}" data-key="${f.key}" ${f.required ? 'required' : ''}`;
  switch (f.kind) {
    case 'longtext': return `<textarea class="input" rows="3" ${attrs}${max}>${esc(v)}</textarea>`;
    case 'number': return `<input class="input g-num" inputmode="decimal" ${attrs} value="${esc(v)}" autocomplete="off">`;
    case 'date': return `<input class="input" type="date" ${attrs} value="${esc(v)}">`;
    case 'month': return `<select class="input" ${attrs}><option value="">Choose…</option>${E.MONTHS.map(m => `<option ${m === v ? 'selected' : ''}>${m}</option>`).join('')}</select>`;
    case 'year': return `<input class="input" type="number" inputmode="numeric" min="1900" max="2999" ${attrs} value="${esc(v)}">`;
    case 'choice': return `<select class="input" ${attrs}><option value="">Choose…</option>${(f.options || []).map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    case 'formula': return `<output class="input g-formula" ${attrs}></output>`;
    case 'auto': return `<output class="input g-formula g-auto" ${attrs}></output>`;
    default: return `<input class="input" ${attrs}${max} value="${esc(v)}" autocomplete="off">`;
  }
}

export function fieldBlock(t, f, value, prefix) {
  const wide = ['longtext', 'number', 'formula'].includes(f.kind) || (f.kind === 'text' && (f.maxlen || 0) > 40);
  return `
    <label class="field g-field ${wide ? 'is-wide' : ''}" data-field-wrap="${f.key}">
      <span class="field-label">${esc(f.label || f.key)}${f.required ? ' <b class="g-req">*</b>' : ''}</span>
      ${inputFor(t, f, value, prefix)}
      <span class="hint" data-hint="${f.key}">${f.kind === 'formula' ? esc(E.formulaText(f.formula, labelsOf(t))) : f.kind === 'auto' ? esc(E.autoText(f.auto, labelsOf(t))) : ''}</span>
    </label>`;
}

export const labelsOf = t => Object.fromEntries(fieldList(t).map(f => [f.key, f.label || f.key]));

export function formView(t) {
  const draft = ui.drafts[t.id] || (ui.drafts[t.id] = defaultValues(t));
  const entries = entriesOf(t.id);
  const fields = fieldList(t).filter(f => f.inDoc || f.kind === 'formula');
  return `
    <section class="view g-detail">
      <div class="g-top">
        <a class="icon-btn" href="#/" aria-label="All templates">${ICON.back}</a>
        <div class="g-title"><span class="g-h1">${esc(t.name)}</span>
          <span class="meta"><span>${fields.length} fields</span><span>${entries.length} generated</span></span></div>
        <a class="btn btn-ghost btn-sm" href="#/t/${t.id}/fields">Fields &amp; template</a>
      </div>

      <form class="panel g-form" data-form="gen" novalidate>
        <div class="g-fields">${fields.map(f => fieldBlock(t, f, draft[f.key], 'v')).join('')}</div>
        ${!fields.length ? '<p class="empty">This template has no placeholders yet. Add some like {{nama}} in Word and upload it again under "Fields & template".</p>' : ''}
        <div class="form-error" role="alert"></div>
        <div class="g-actions">
          <button class="btn btn-ghost" type="button" data-act="clear">Clear form</button>
          <button class="btn btn-primary" type="submit" ${fields.length ? '' : 'disabled'}>${ICON.dl}Generate .docx</button>
        </div>
        <div data-out></div>
      </form>

      <section class="panel">
        <div class="panel-head"><h2>History</h2><span class="count">${entries.length ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : ''}</span></div>
        ${entries.length ? `
          <ul class="g-history">${entries.map(e => historyRow(t, e)).join('')}</ul>
          <div class="button-row g-hist-actions"><button class="btn btn-ghost btn-sm" type="button" data-act="csv">Export CSV</button></div>`
        : '<p class="empty">Every document you generate is saved here with all its values, so you can download it again, edit it, or load it back into the form.</p>'}
      </section>
    </section>`;
}

export function historyRow(t, e) {
  const summary = fieldList(t).filter(f => f.inDoc && f.kind !== 'formula' && e.values && e.values[f.key])
    .slice(0, 3).map(f => E.formatValue(e.values[f.key], f.kind, []));
  return `
    <li class="g-entry">
      <span class="g-entry-main"><span class="g-entry-ts">${esc(fmtTs(e.ts))}</span>
        <span class="meta">${summary.map(s => `<span>${esc(s.length > 40 ? s.slice(0, 40) + '…' : s)}</span>`).join('')}</span></span>
      <span class="g-entry-actions">
        <button class="icon-btn" type="button" data-act="dl" data-key="${e.key}" aria-label="Download again" title="Download again">${ICON.dl}</button>
        <button class="icon-btn" type="button" data-act="load" data-key="${e.key}" aria-label="Load into form" title="Load into form">${ICON.load}</button>
        <button class="icon-btn" type="button" data-act="edit" data-key="${e.key}" aria-label="Edit" title="Edit">${ICON.edit}</button>
        <button class="icon-btn g-del" type="button" data-act="del" data-key="${e.key}" aria-label="Delete" title="Delete">${ICON.x}</button>
      </span>
    </li>`;
}

export function defaultValues(t) {
  const v = {};
  const now = new Date();
  for (const f of fieldList(t)) {
    if (f.kind === 'year') v[f.key] = String(now.getFullYear());
    if (f.kind === 'month') v[f.key] = E.MONTHS[now.getMonth()];
  }
  return v;
}

export function fieldsView(t) {
  const fields = fieldList(t);
  const fmtChips = f => (f.formats || []).map(x => `<code>:${esc(x.name)}${x.arg ? '(…)' : ''}</code>`).join(' ');
  return `
    <section class="view g-detail">
      <div class="g-top">
        <a class="icon-btn" href="#/t/${t.id}" aria-label="Back to the form">${ICON.back}</a>
        <div class="g-title"><span class="g-h1">Fields &amp; template</span><span class="meta"><span>${esc(t.name)}</span></span></div>
      </div>

      <section class="panel">
        <div class="panel-head"><h2>Template</h2></div>
        <div class="field-grid">
          <label class="field"><span class="field-label">Name</span><input class="input" data-tpl="name" value="${esc(t.name)}" maxlength="80"></label>
          <label class="field"><span class="field-label">File name for documents</span>
            <input class="input" data-tpl="fileNamePattern" value="${esc(t.fileNamePattern || '')}" placeholder="e.g. LPJ {{bulan}} {{tahun}}"></label>
        </div>
        <p class="hint">Leave the file name empty to use the template name and the date. Placeholders work there too.</p>
        <p class="meta g-fileinfo"><span>${esc(t.fileName || '')}</span><span>${L.fmtSize(t.size || 0)}</span><span>updated ${esc(fmtTs(t.updatedAt || t.createdAt))}</span></p>
        <div class="button-row">
          <a class="btn btn-ghost btn-sm" href="#/t/${t.id}/edit">${ICON.edit}Edit text</a>
          <label class="btn btn-ghost btn-sm">Replace .docx…<input type="file" accept=".docx" data-replace hidden></label>
          <button class="btn btn-ghost btn-sm" type="button" data-act="download-tpl">Download template</button>
          <button class="btn btn-ghost btn-sm danger-text" type="button" data-act="delete-tpl">Delete template…</button>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Fields</h2><span class="count">${fields.length}</span></div>
        <p class="hint">The kind decides the input on the form. How a value is printed comes from the placeholder's formats in the document.</p>
        <ul class="g-setup">${fields.map((f, i) => `
          <li class="g-setrow ${f.inDoc ? '' : 'is-extra'}" data-key="${f.key}">
            <div class="g-setrow-top">
              <span class="g-key"><code>{{${esc(f.key)}}}</code> ${fmtChips(f)} ${f.inDoc ? '' : '<em>not in the document</em>'}</span>
              <span class="g-order">
                <button class="icon-btn" type="button" data-move="-1" aria-label="Move up" ${i ? '' : 'disabled'}>${ICON.up}</button>
                <button class="icon-btn" type="button" data-move="1" aria-label="Move down" ${i < fields.length - 1 ? '' : 'disabled'}>${ICON.down}</button>
                ${!f.inDoc ? `<button class="icon-btn" type="button" data-remove aria-label="Remove">${ICON.x}</button>` : ''}
              </span>
            </div>
            <div class="g-setrow-grid">
              <label class="field"><span class="field-label">Label</span><input class="input" data-f="label" value="${esc(f.label || '')}" maxlength="60"></label>
              <label class="field"><span class="field-label">Kind</span><select class="input" data-f="kind">${Object.entries(KINDS).map(([k, n]) => `<option value="${k}" ${k === f.kind ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            </div>
            ${f.kind === 'choice' ? `<label class="field"><span class="field-label">Choices (one per line)</span><textarea class="input" rows="3" data-f="options">${esc((f.options || []).join('\n'))}</textarea></label>` : ''}
            ${f.kind === 'auto' ? `<div class="g-formula-row"><span class="g-formula-text">${esc(E.autoText(f.auto, labelsOf(t))) || '<em>No rules yet</em>'}</span>
              <button class="btn btn-ghost btn-sm" type="button" data-rules>${f.auto && f.auto.from ? 'Edit rules' : 'Set up rules'}</button></div>` : ''}
            ${f.kind === 'formula' ? `<div class="g-formula-row"><span class="g-formula-text">${esc(E.formulaText(f.formula, labelsOf(t))) || '<em>No formula yet</em>'}</span>
              <button class="btn btn-ghost btn-sm" type="button" data-build>${f.formula && f.formula.length ? 'Edit formula' : 'Build formula'}</button></div>` : ''}
            ${['text', 'longtext'].includes(f.kind) ? `<label class="field g-max"><span class="field-label">Max characters</span><input class="input" type="number" min="0" data-f="maxlen" value="${f.maxlen || ''}" placeholder="No limit"></label>` : ''}
            ${!COMPUTED.has(f.kind) ? `<label class="check"><input type="checkbox" data-f="required" ${f.required ? 'checked' : ''}><span>Required</span></label>` : ''}
          </li>`).join('')}</ul>
        <button class="btn btn-ghost btn-sm" type="button" data-act="add-formula">${ICON.plus}Add a formula field</button>
        <p class="hint">Formula fields can also be used only inside other formulas, without appearing in the document. An <strong>Auto choice</strong> field fills itself in from another field by rules you set, e.g. from <em>Selisih</em>: more than 0 → "naik", less than 0 → "turun", otherwise "tetap"; or from <em>Status</em>: is "Lunas" → "Sudah dibayar". Choose it as a field's kind.</p>
      </section>
      ${guideHtml()}
    </section>`;
}

export function render() {
  if (!ui.loaded) { main.innerHTML = gate(S.getState()); ui.editor = null; return; }
  if (ui.view === 'edit-file' || ui.view === 'edit-tpl') return renderEditor();
  ui.editor = null;
  const t = ui.tpl ? getTpl(ui.tpl) : null;
  if (ui.tpl && !t) { location.hash = '#/'; return; }
  main.innerHTML = !t ? listView() : ui.view === 'fields' ? fieldsView(t) : formView(t);
  if (t && ui.view === 'form') refreshComputed(t);
}

/* ---------- editing a .docx's text (editor.js) ---------- */

/* The editor stays on screen while data syncs in the background: it's only
   drawn again when you open a different file. */
export function renderEditor() {
  const key = ui.view === 'edit-tpl' ? 'tpl:' + ui.tpl : 'file:' + (ui.editFile && ui.editFile.id);
  if (ui.editor && ui.editor.key === key && main.querySelector('.dx')) return;
  let setup;
  if (ui.view === 'edit-tpl') {
    const t = getTpl(ui.tpl);
    if (!t) { location.hash = '#/'; return; }
    setup = {
      title: 'Edit template text', sub: t.name, back: `#/t/${t.id}/fields`, bytes: () => templateBytes(t),
      fields: fieldList(t).filter(f => f.kind !== 'formula' || f.inDoc).map(f => ({ key: f.key, label: f.label || f.key })),
      onSave: async bytes => {
        const file = new File([bytes], t.fileName || `${t.name}.docx`, { type: DOCX });
        const { found } = await readTemplate(file);
        const before = new Set(fieldList(t).filter(f => f.inDoc).map(f => f.key));
        await saveTemplate(t.id, items.get(tplKey(t.id)), file, bytes, found);
        const added = found.filter(p => !before.has(p.key)).length;
        toast(`Template saved${added ? `, ${added} new field${added === 1 ? '' : 's'}` : ''}`);
        location.hash = `#/t/${t.id}/fields`;
      },
    };
  } else {
    const f = ui.editFile;
    if (!f) { location.hash = '#/'; return; }
    setup = {
      title: 'Edit text', sub: f.name, back: f.back || '#/', bytes: () => f.bytes, fields: null,
      onSave: async bytes => {
        f.bytes = bytes;
        const card = L.resultCard(new Blob([bytes], { type: DOCX }), f.name, 'edited');
        card.querySelector('a').click();
        toast('Saved. The edited copy is downloading.');
      },
    };
  }
  ui.editor = { key, mounted: null };
  main.innerHTML = X.editorView(setup);
  const mine = ui.editor;
  (async () => {
    try {
      const doc = await X.openDocx(setup.bytes());
      if (ui.editor !== mine) return;
      mine.mounted = X.mountEditor(main, doc, { fields: setup.fields, onSave: setup.onSave });
    } catch (err) {
      main.querySelector('[data-dx-body]').innerHTML = `<p class="empty">${esc(err.message || "Couldn't open this document.")}</p>`;
    }
  })();
}

export const editorDirty = () => !!(ui.editor && ui.editor.mounted && ui.editor.mounted.isDirty());
addEventListener('beforeunload', e => { if (editorDirty()) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- form behaviour ---------- */

export function readForm(root, t) {
  const v = {};
  root.querySelectorAll('[data-key]').forEach(el => {
    if (el.tagName === 'OUTPUT' || el.tagName === 'BUTTON') return;
    if (t.fields[el.dataset.key] && !COMPUTED.has(t.fields[el.dataset.key].kind)) v[el.dataset.key] = el.value.trim();
  });
  return v;
}

export function refreshComputed(t, root = main, values = null, beforeTs = Date.now()) {
  const vals = values || ui.drafts[t.id] || {};
  const { computed, errors } = computeAll(t, vals, beforeTs);
  root.querySelectorAll('output[data-key]').forEach(o => {
    const k = o.dataset.key, v = computed[k];
    if (t.fields[k] && t.fields[k].kind === 'auto') {
      o.textContent = errors[k] ? '—' : v === '' || v == null ? '—' : String(v);
      const hint = root.querySelector(`[data-hint="${k}"]`);
      if (hint) { hint.textContent = errors[k] || E.autoText(t.fields[k].auto, labelsOf(t)) || 'No rules yet. Set them under Fields & template.'; hint.classList.toggle('is-err', !!errors[k]); }
      return;
    }
    o.textContent = errors[k] ? '—' : v === '' || v == null ? '—' : E.fmtAngka(v);
    const hint = root.querySelector(`[data-hint="${k}"]`);
    if (hint) {
      const why = (v === '' || v == null) && !errors[k] ? missingReason(t, k, vals, beforeTs) : '';
      hint.textContent = errors[k] || why || E.formulaText(t.fields[k].formula, labelsOf(t));
      hint.classList.toggle('is-err', !!errors[k]);
    }
  });
  root.querySelectorAll('.g-num[data-key]').forEach(inp => {
    const n = E.parseNumber(inp.value);
    const hint = root.querySelector(`[data-hint="${inp.dataset.key}"]`);
    if (hint) { hint.textContent = inp.value && n == null ? 'Not a number' : n != null ? E.fmtRp(n, 2) : ''; hint.classList.toggle('is-err', !!inp.value && n == null); }
    inp.classList.toggle('is-invalid', !!inp.value && n == null);
  });
  return { computed, errors };
}

/** Why a formula has no value yet: missing inputs, or no previous entry. */
export function missingReason(t, key, values, beforeTs, seen = new Set()) {
  if (seen.has(key)) return '';
  seen.add(key);
  const f = t.fields[key];
  const missing = new Set();
  let needsPrev = false;
  for (const tok of f.formula || []) {
    if (tok.k === 'p') needsPrev = true;
    if (tok.k !== 'f' || !t.fields[tok.v]) continue;
    const src = t.fields[tok.v];
    if (src.kind === 'formula') { const r = missingReason(t, tok.v, values, beforeTs, seen); if (r.startsWith('No previous')) needsPrev = true; else if (r) missing.add(src.label || tok.v); }
    else if (E.parseNumber(values[tok.v]) == null) missing.add(src.label || tok.v);
  }
  if (missing.size) return `Fill in ${[...missing].join(', ')}`;
  if (needsPrev && !entriesOf(t.id).some(e => e.ts < beforeTs)) return 'No previous entry yet, so this stays empty this time';
  if (!(f.formula || []).length) return 'No formula yet. Set it under Fields & template.';
  return '';
}

export function validate(t, values, root) {
  for (const f of fieldList(t)) {
    if (COMPUTED.has(f.kind) || !(f.inDoc)) continue;
    const v = values[f.key] || '';
    if (f.required && !v) return `${f.label || f.key} is required.`;
    if (v && f.kind === 'number' && E.parseNumber(v) == null) return `${f.label || f.key} isn't a number.`;
    if (v && f.maxlen && v.length > f.maxlen) return `${f.label || f.key} is longer than ${f.maxlen} characters.`;
  }
  void root;
  return '';
}

export async function generate(t, form) {
  const values = readForm(form, t);
  const err = form.querySelector('.form-error');
  err.textContent = validate(t, values, form);
  if (err.textContent) return;
  const ts = Date.now();
  const { computed, errors } = computeAll(t, values, ts);
  const bad = Object.keys(errors)[0];
  if (bad) { err.textContent = `${t.fields[bad].label || bad}: ${errors[bad]}`; return; }
  const out = form.querySelector('[data-out]');
  const blob = await buildDocx(t, values, computed);
  const fileName = fileNameFor(t, values, computed, ts);
  await save(`entry:${t.id}:${ts}`, { tpl: t.id, ts, values, computed, fileName });
  out.innerHTML = '';
  const card = L.resultCard(blob, fileName, 'saved to history');
  // change a few words in this one document before sending it on (formatting kept)
  const edit = document.createElement('button');
  edit.type = 'button'; edit.className = 'btn btn-ghost'; edit.innerHTML = `${ICON.edit}Edit text`;
  edit.addEventListener('click', async () => {
    ui.editFile = { id: newId(), name: fileName, bytes: new Uint8Array(await blob.arrayBuffer()), back: `#/t/${t.id}` };
    location.hash = '#/edit';
  });
  card.querySelector('.result-actions').prepend(edit);
  out.appendChild(card);
  out.querySelector('a').click();
}
