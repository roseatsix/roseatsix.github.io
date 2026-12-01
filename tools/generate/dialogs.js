/* Generate from DOCX: dialogs (a saved entry, auto choice and formula
   builders) and saving a template's settings. */

import { openDialog, esc, toast, busy } from '../../assets/js/ui/dom.js';
import * as E from './engine.js';
import { ui, items, KINDS, ICON, tplKey, fieldList, clone, save, fmtTs, makeGetter, computeAll, fileNameFor } from './data.js';
import { fieldBlock, labelsOf, render, readForm, refreshComputed, missingReason, validate } from './views.js';

/* ---------- dialogs ---------- */

export function openEntryDialog(t, entry) {
  return openDialog({
    label: 'Edit entry',
    render(el, close) {
      el.closest('dialog').classList.add('is-wide');
      const fields = fieldList(t).filter(f => f.inDoc || f.kind === 'formula');
      el.innerHTML = `
        <h2>Edit entry</h2>
        <p>${esc(fmtTs(entry.ts))}. Saving recalculates formulas; download it again to get the updated document.</p>
        <form class="g-form" novalidate>
          <div class="g-fields">${fields.map(f => fieldBlock(t, f, entry.values?.[f.key], 'e')).join('')}</div>
          <div class="form-error" role="alert"></div>
          <div class="dialog-actions"><button class="btn btn-ghost" type="button" data-cancel>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>
        </form>`;
      const form = el.querySelector('form');
      const refresh = () => refreshComputed(t, form, readForm(form, t), entry.ts);
      refresh();
      form.addEventListener('input', refresh);
      form.addEventListener('change', refresh);
      el.querySelector('[data-cancel]').addEventListener('click', () => close());
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const values = readForm(form, t);
        const msg = validate(t, values, form);
        if (msg) { form.querySelector('.form-error').textContent = msg; return; }
        const { computed } = computeAll(t, values, entry.ts);
        const { key, ...rest } = entry;
        await busy(form.querySelector('[type=submit]'), 'Saving…', () => save(key, { ...rest, values, computed, fileName: fileNameFor(t, values, computed, entry.ts) }));
        toast('Entry updated');
        close();
      });
    },
  });
}

/** Rules for an auto choice: from which field, and which text for which value. */
export function openAutoBuilder(t, key) {
  const f = t.fields[key];
  const auto = clone(f.auto || { from: '', rules: [], otherwise: '' });
  if (!auto.rules.length) auto.rules.push({ op: 'gt', value: '0', text: '' });
  const sources = fieldList(t).filter(x => x.key !== key);
  const opOptions = cur => Object.entries(E.AUTO_OPS).map(([k, o]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  return openDialog({
    label: 'Auto choice rules',
    render(el, close) {
      el.closest('dialog').classList.add('is-wide');
      const draw = () => {
        el.innerHTML = `
          <h2>${esc(f.label || key)}</h2>
          <p>Filled in for you from another field: the first rule that matches gives the text. Use it like any field: <code>{{${esc(key)}}}</code>, or <code>{{${esc(key)}:upper}}</code>.</p>
          <label class="field"><span class="field-label">Look at</span>
            <select class="input" data-a="from"><option value="">Choose a field…</option>${sources.map(x => `<option value="${esc(x.key)}" ${x.key === auto.from ? 'selected' : ''}>${esc(x.label || x.key)} (${esc(KINDS[x.kind] || x.kind)})</option>`).join('')}</select></label>
          <ul class="g-rules">${auto.rules.map((r, i) => `
            <li class="g-rule" data-i="${i}">
              <span class="g-rule-if">If it</span>
              <select class="input" data-r="op" aria-label="Condition">${opOptions(r.op)}</select>
              <input class="input" data-r="value" value="${esc(r.value ?? '')}" placeholder="value" aria-label="Value" ${E.AUTO_OPS[r.op]?.noValue ? 'hidden' : ''}>
              <span class="g-rule-then">write</span>
              <input class="input" data-r="text" value="${esc(r.text ?? '')}" placeholder="text" aria-label="Text to write">
              <button class="icon-btn" type="button" data-del="${i}" aria-label="Remove rule">${ICON.x}</button>
            </li>`).join('')}</ul>
          <button class="btn btn-ghost btn-sm" type="button" data-addrule>${ICON.plus}Add a rule</button>
          <label class="field"><span class="field-label">Otherwise write</span><input class="input" data-a="otherwise" value="${esc(auto.otherwise || '')}" placeholder="(leave empty for nothing)"></label>
          <div class="g-try"><label class="field"><span class="field-label">Try a value</span><input class="input" data-try placeholder="e.g. 1500, Lunas, 2026-03-18"></label><span class="g-try-out" data-tryout></span></div>
          <div class="form-error" role="alert"></div>
          <div class="dialog-actions"><button class="btn btn-ghost" type="button" data-cancel>Cancel</button><button class="btn btn-primary" type="button" data-ok>Save</button></div>`;
      };
      const read = () => {
        auto.from = el.querySelector('[data-a=from]').value;
        auto.otherwise = el.querySelector('[data-a=otherwise]').value;
        el.querySelectorAll('.g-rule').forEach(li => {
          const r = auto.rules[li.dataset.i];
          r.op = li.querySelector('[data-r=op]').value; r.value = li.querySelector('[data-r=value]').value.trim(); r.text = li.querySelector('[data-r=text]').value;
        });
      };
      const tryIt = () => {
        const v = el.querySelector('[data-try]').value;
        el.querySelector('[data-tryout]').textContent = v === '' && !auto.rules.some(r => r.op === 'empty') ? '' : `→ ${E.autoChoice(auto, v) || '(nothing)'}`;
      };
      draw();
      el.addEventListener('input', () => { read(); tryIt(); });
      el.addEventListener('change', e => {
        if (e.target.dataset.r === 'op') { read(); const keep = el.querySelector('[data-try]').value; draw(); el.querySelector('[data-try]').value = keep; tryIt(); }
      });
      el.addEventListener('click', async e => {
        if (e.target.closest('[data-addrule]')) { read(); auto.rules.push({ op: 'eq', value: '', text: '' }); draw(); return; }
        const del = e.target.closest('[data-del]');
        if (del) { read(); auto.rules.splice(Number(del.dataset.del), 1); draw(); return; }
        if (e.target.closest('[data-cancel]')) return close();
        if (e.target.closest('[data-ok]')) {
          read();
          if (!auto.from) { el.querySelector('.form-error').textContent = 'Choose the field to look at.'; return; }
          auto.rules = auto.rules.filter(r => r.text !== '' || r.value !== '');
          await updateTpl(t.id, x => { x.fields[key].auto = auto; });
          close(true);
        }
      });
    },
  });
}

/** Tap-to-build formulas: fields, previous values, operators and numbers. */
export function openFormulaBuilder(t, key) {
  const f = t.fields[key];
  let tokens = clone(f.formula || []);
  let prevMode = false;
  const sources = fieldList(t).filter(x => x.key !== key && ['number', 'year', 'formula'].includes(x.kind));
  const labels = labelsOf(t);
  const sample = ui.drafts[t.id] || {};
  return openDialog({
    label: 'Formula',
    render(el, close) {
      el.closest('dialog').classList.add('is-wide');
      const tokenHtml = x => x.k === 'f' ? `<span class="g-tok is-field">${esc(labels[x.v] || x.v)}</span>`
        : x.k === 'p' ? `<span class="g-tok is-prev">previous ${esc(labels[x.v] || x.v)}</span>`
        : x.k === 'n' ? `<span class="g-tok is-num">${esc(x.v)}</span>`
        : x.k === 'abs' ? '<span class="g-tok is-op">abs(</span>'
        : `<span class="g-tok is-op">${esc({ '*': '×', '/': '÷', '-': '−' }[x.v] || x.v || x.k)}</span>`;
      const draw = () => {
        el.querySelector('[data-expr]').innerHTML = tokens.length ? tokens.map(tokenHtml).join('') : '<span class="g-tok-empty">Tap fields and operators below</span>';
        let res;
        try {
          const probe = { ...t, fields: { ...t.fields, [key]: { ...f, formula: tokens } } };
          const v = makeGetter(probe, sample, Date.now()).get(key, false);
          res = v == null ? (missingReason(probe, key, sample, Date.now()) || 'No result yet') + ' · it will calculate on the form' : `= ${E.fmtAngka(v)}`;
          el.querySelector('[data-res]').classList.remove('is-err');
        } catch (e) { res = e.message; el.querySelector('[data-res]').classList.add('is-err'); }
        el.querySelector('[data-res]').textContent = tokens.length ? res : '';
        el.querySelectorAll('[data-prev-toggle]').forEach(b => b.setAttribute('aria-pressed', String(prevMode)));
      };
      el.innerHTML = `
        <h2>Formula: ${esc(f.label || key)}</h2>
        <div class="g-expr" data-expr></div>
        <p class="g-res" data-res></p>
        <h3>Fields</h3>
        <div class="g-palette">
          <button type="button" class="g-key-btn is-toggle" data-prev-toggle aria-pressed="false" title="Next field you tap uses the value from the previous entry">Previous entry</button>
          ${sources.map(s => `<button type="button" class="g-key-btn is-field" data-field="${s.key}">${esc(s.label || s.key)}</button>`).join('') || '<span class="hint">No number fields yet. Set a field\'s kind to Number first.</span>'}
        </div>
        <h3>Operators</h3>
        <div class="g-palette g-ops">
          ${[['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷']].map(([v, l]) => `<button type="button" class="g-key-btn is-op" data-op="${v}">${l}</button>`).join('')}
          <button type="button" class="g-key-btn is-op" data-paren="(">(</button><button type="button" class="g-key-btn is-op" data-paren=")">)</button>
          <button type="button" class="g-key-btn is-op" data-abs>abs(</button>
          <span class="g-numin"><input class="input" inputmode="decimal" placeholder="Number" data-num aria-label="Number"><button type="button" class="g-key-btn" data-addnum>Add</button></span>
        </div>
        <div class="button-row g-edit-btns">
          <button type="button" class="btn btn-ghost btn-sm" data-undo>${ICON.back1}Undo</button>
          <button type="button" class="btn btn-ghost btn-sm" data-clear>Clear</button>
        </div>
        <p class="hint">Example, change in % from the previous entry: <code>( total − previous total ) ÷ previous total × 100</code>. Print it with <code>{{${esc(key)}:abs:persen}}</code> and the direction with <code>{{${esc(key)}:tanda(naik|turun|tetap)}}</code>.</p>
        <div class="dialog-actions"><button class="btn btn-ghost" type="button" data-cancel>Cancel</button><button class="btn btn-primary" type="button" data-save>Save formula</button></div>`;
      draw();
      el.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.field) { tokens.push({ k: prevMode ? 'p' : 'f', v: b.dataset.field }); prevMode = false; }
        else if (b.matches('[data-prev-toggle]')) prevMode = !prevMode;
        else if (b.dataset.op) tokens.push({ k: 'op', v: b.dataset.op });
        else if (b.dataset.paren) tokens.push({ k: b.dataset.paren });
        else if (b.matches('[data-abs]')) tokens.push({ k: 'abs' });
        else if (b.matches('[data-addnum]')) {
          const inp = el.querySelector('[data-num]');
          const n = E.parseNumber(inp.value);
          if (n == null) { toast('Type a number first'); return; }
          tokens.push({ k: 'n', v: String(n) }); inp.value = '';
        }
        else if (b.matches('[data-undo]')) tokens.pop();
        else if (b.matches('[data-clear]')) tokens = [];
        else if (b.matches('[data-cancel]')) return close();
        else if (b.matches('[data-save]')) {
          try { E.evalFormula(tokens, () => 1); } catch (err) { toast(err.message); return; }
          updateTpl(t.id, x => { x.fields[key].formula = tokens; }).then(() => close(true));
          return;
        } else return;
        draw();
      });
      el.querySelector('[data-num]').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('[data-addnum]').click(); } });
    },
  });
}

export async function updateTpl(id, mutate) {
  const cur = items.get(tplKey(id));
  if (!cur) return;
  const next = clone(cur);
  mutate(next);
  next.updatedAt = Date.now();
  await save(tplKey(id), next);
}
