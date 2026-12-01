/* ==========================================================
   Generate from DOCX.

   Store "docgen" (encrypted, synced):
     tpl:<id>      { name, fileName, size, chunks, fileNamePattern,
                     fields: { <key>: { label, kind, order, inDoc, formats,
                                        options, formula, auto, maxlen, required } },
                     (auto: { from, rules: [{ op, value, text }], otherwise }, see engine.js)
                     createdAt, updatedAt }
     bin:<id>:<n>  { data }          the .docx, base64, in chunks
     entry:<id>:<ts> { tpl, ts, values, computed, fileName }

   The code: data.js (state, reading templates, values and files),
   views.js (pages and the form), dialogs.js; this file routes and
   handles events.
   ========================================================== */

import { mountHeader } from '../../assets/js/ui/header.js';
import * as S from '../../assets/js/core/session.js';
import { openDialog, esc, toast, busy } from '../../assets/js/ui/dom.js';
import { openBackupDialog } from '../../assets/js/ui/backup.js';
import * as L from '../documents/lib.js';
import * as E from './engine.js';
import { main, store, ui, items, COMPUTED, DOCX, tplKey, getTpl, entriesOf, fieldList, newId, templateBytes, fmtTs, readTemplate, saveTemplate, fileNameFor, buildDocx, setItems } from './data.js';
import { gate, defaultValues, render, editorDirty, readForm, refreshComputed, generate } from './views.js';
import { openEntryDialog, openAutoBuilder, openFormulaBuilder, updateTpl } from './dialogs.js';

/* ---------- events ---------- */

let lastHash = location.hash;
function onRoute() {
  // leaving the editor with changes that aren't saved: ask first
  if (editorDirty() && !confirm('Leave without saving your changes to this document?')) { history.replaceState(null, '', lastHash); return; }
  lastHash = location.hash;
  const [, kind, id, sub] = (location.hash || '').split('/');
  ui.tpl = kind === 't' && id ? id : null;
  ui.view = kind === 'edit' ? 'edit-file' : sub === 'fields' ? 'fields' : sub === 'edit' ? 'edit-tpl' : 'form';
  document.querySelector('.toolbar-title').textContent = ui.tpl || ui.view === 'edit-file' ? '' : 'Templates';
  document.querySelector('.toolbar').hidden = ui.view.startsWith('edit');
  render();
  window.scrollTo({ top: 0 });
}

main.addEventListener('change', async e => {
  const el = e.target;
  // upload a new template
  if (el.matches('[data-upload]') && el.files[0]) {
    const file = el.files[0]; el.value = '';
    try {
      const { bytes, found } = await readTemplate(file);
      const id = newId();
      toast('Saving template…');
      await saveTemplate(id, null, file, bytes, found);
      toast(found.length ? `Found ${found.length} field${found.length === 1 ? '' : 's'}` : 'No placeholders found yet. See the guide below.');
      location.hash = `#/t/${id}/fields`;
    } catch (err) { toast(err.message); }
    return;
  }
  if (el.matches('[data-edit-file]') && el.files[0]) {
    const file = el.files[0]; el.value = '';
    if (!/\.docx$/i.test(file.name)) { toast('Choose a Word file (.docx).'); return; }
    ui.editFile = { id: newId(), name: file.name, bytes: await L.readBytes(file), back: '#/' };
    location.hash = '#/edit';
    return;
  }
  if (el.matches('[data-replace]') && el.files[0]) {
    const file = el.files[0]; el.value = '';
    const t = getTpl(ui.tpl);
    try {
      const { bytes, found } = await readTemplate(file);
      const before = new Set(fieldList(t).filter(f => f.inDoc).map(f => f.key));
      await saveTemplate(t.id, items.get(tplKey(t.id)), file, bytes, found);
      const added = found.filter(p => !before.has(p.key)).length;
      toast(`Template replaced${added ? `, ${added} new field${added === 1 ? '' : 's'}` : ''}`);
    } catch (err) { toast(err.message); }
    return;
  }
  // template settings
  if (el.dataset.tpl) { const v = el.value.trim(); if (el.dataset.tpl === 'name' && !v) return render(); await updateTpl(ui.tpl, x => { x[el.dataset.tpl] = v; }); return; }
  const row = el.closest('.g-setrow');
  if (row && el.dataset.f) {
    const k = row.dataset.key, prop = el.dataset.f;
    await updateTpl(ui.tpl, x => {
      const f = x.fields[k];
      if (prop === 'required') f.required = el.checked;
      else if (prop === 'maxlen') f.maxlen = Math.max(0, parseInt(el.value, 10) || 0);
      else if (prop === 'options') f.options = el.value.split('\n').map(s => s.trim()).filter(Boolean);
      else if (prop === 'label') f.label = el.value.trim() || E.labelOf(k);
      else if (prop === 'kind') { f.kind = el.value; if (f.kind === 'formula' && !f.formula) f.formula = []; if (f.kind === 'auto' && !f.auto) f.auto = { from: '', rules: [], otherwise: '' }; }
    });
    return;
  }
  // form edits keep a draft
  const form = el.closest('[data-form=gen]');
  if (form) { ui.drafts[ui.tpl] = readForm(form, getTpl(ui.tpl)); refreshComputed(getTpl(ui.tpl)); }
});

main.addEventListener('input', e => {
  const form = e.target.closest('[data-form=gen]');
  if (form) { ui.drafts[ui.tpl] = readForm(form, getTpl(ui.tpl)); refreshComputed(getTpl(ui.tpl)); }
});

main.addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  if (form.dataset.form !== 'gen') return;
  const t = getTpl(ui.tpl);
  const btn = form.querySelector('[type=submit]');
  try { await busy(btn, 'Generating…', () => generate(t, form)); }
  catch (err) { form.querySelector('.form-error').textContent = err.message || "Couldn't generate the document."; }
});

main.addEventListener('click', async e => {
  const b = e.target.closest('[data-act], [data-move], [data-remove], [data-build], [data-rules]');
  if (!b) return;
  const t = ui.tpl ? getTpl(ui.tpl) : null;
  if (b.dataset.move || b.matches('[data-remove]') || b.matches('[data-build]') || b.matches('[data-rules]')) {
    const k = b.closest('.g-setrow').dataset.key;
    if (b.matches('[data-build]')) return openFormulaBuilder(t, k);
    if (b.matches('[data-rules]')) return openAutoBuilder(t, k);
    if (b.matches('[data-remove]')) return updateTpl(t.id, x => { delete x.fields[k]; });
    const list = fieldList(t), i = list.findIndex(f => f.key === k), j = i + Number(b.dataset.move);
    if (j < 0 || j >= list.length) return;
    return updateTpl(t.id, x => { const a = x.fields[list[i].key].order; x.fields[list[i].key].order = x.fields[list[j].key].order; x.fields[list[j].key].order = a; });
  }
  const entry = b.dataset.key ? { key: b.dataset.key, ...items.get(b.dataset.key) } : null;
  switch (b.dataset.act) {
    case 'gate': if (S.getState().status === 'error') return S.retry(); return document.querySelector('#account-slot [data-act]')?.click();
    case 'clear': ui.drafts[t.id] = defaultValues(t); return render();
    case 'load':
      ui.drafts[t.id] = { ...entry.values };
      render();
      toast(`Loaded ${fmtTs(entry.ts)} into the form`);
      return window.scrollTo({ top: 0, behavior: 'smooth' });
    case 'dl':
      try {
        const blob = await busy(b, '', () => buildDocx(t, entry.values || {}, entry.computed || {}));
        await L.resultCard(blob, entry.fileName || fileNameFor(t, entry.values, entry.computed, entry.ts)).querySelector('a').click();
      } catch (err) { toast(err.message); }
      return;
    case 'edit': return openEntryDialog(t, entry);
    case 'del':
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.classList.add('is-armed'); b.title = 'Tap again to delete'; toast('Tap again to delete this entry'); setTimeout(() => { delete b.dataset.armed; b.classList.remove('is-armed'); }, 3000); return; }
      await store.remove(entry.key); toast('Entry deleted'); return;
    case 'csv': return exportCsv(t);
    case 'add-formula': {
      let n = 1, k;
      do { k = `hitung_${n++}`; } while (t.fields[k]);
      await updateTpl(t.id, x => { x.fields[k] = { label: `Formula ${n - 1}`, kind: 'formula', formula: [], inDoc: false, formats: [], order: Math.max(0, ...Object.values(x.fields).map(f => f.order ?? 0)) + 10 }; });
      return openFormulaBuilder(getTpl(t.id), k);
    }
    case 'download-tpl':
      try { const blob = new Blob([templateBytes(t)], { type: DOCX }); L.resultCard(blob, t.fileName || `${t.name}.docx`).querySelector('a').click(); }
      catch (err) { toast(err.message); }
      return;
    case 'delete-tpl': return openDeleteTpl(t);
  }
});

function exportCsv(t) {
  const fields = fieldList(t).filter(f => f.inDoc || f.kind === 'formula');
  const rows = [['Created', ...fields.map(f => f.label || f.key)]];
  for (const e of entriesOf(t.id).slice().reverse()) {
    rows.push([new Date(e.ts).toISOString().replace('T', ' ').slice(0, 19), ...fields.map(f => COMPUTED.has(f.kind) ? (e.computed?.[f.key] ?? '') : (e.values?.[f.key] ?? ''))]);
  }
  const csv = '﻿' + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  L.resultCard(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${t.name} history.csv`).querySelector('a').click();
}

function openDeleteTpl(t) {
  const n = entriesOf(t.id).length;
  return openDialog({
    label: 'Delete template',
    render(el, close) {
      el.innerHTML = `
        <h2>Delete ${esc(t.name)}?</h2>
        <p>This removes the template${n ? ` and its <strong>${n} history ${n === 1 ? 'entry' : 'entries'}</strong>` : ''} from all your devices.</p>
        <div class="dialog-actions">
          <button class="btn btn-ghost" type="button" data-backup>Backup first</button><span class="spacer"></span>
          <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
          <button class="btn btn-primary erase-btn" type="button" data-go>Delete</button>
        </div>`;
      el.querySelector('[data-backup]').addEventListener('click', () => openBackupDialog());
      el.querySelector('[data-cancel]').addEventListener('click', () => close());
      el.querySelector('[data-go]').addEventListener('click', async ev => {
        await busy(ev.currentTarget, 'Deleting…', async () => {
          for (const e of entriesOf(t.id)) await store.remove(e.key);
          for (let i = 0; i < (t.chunks || 0); i++) await store.remove(`bin:${t.id}:${i}`).catch(() => {});
          await store.remove(tplKey(t.id));
        });
        close();
        location.hash = '#/';
        toast('Template deleted');
      });
    },
  });
}

document.querySelector('[data-act=add]')?.addEventListener('click', () => {
  if (!ui.loaded) return toast('Unlock first');
  if (ui.tpl) location.hash = `#/t/${ui.tpl}/fields`;
  else main.querySelector('[data-upload]')?.click();
});

store.subscribe(list => {
  setItems(new Map(list.map(i => [i.key, i.data])));
  const first = !ui.loaded;
  ui.loaded = true;
  if (first) return onRoute();
  const el = document.activeElement;
  if (el && main.contains(el) && el.matches('input:not([type=file]):not([type=checkbox]), textarea, select')) return;
  render();
});
S.onChange(st => { if (st.status !== 'unlocked') { ui.loaded = false; setItems(new Map()); render(); } });
addEventListener('hashchange', () => { if (ui.loaded) onRoute(); });
mountHeader({ autoUnlock: true });
render();
