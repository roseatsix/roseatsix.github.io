/* Lyrics: sheets for a word and a kanji, and adding or editing a song. */

import { openDialog, esc, toast, busy } from '../../assets/js/ui/dom.js';
import * as D from './dict.js';
import { mountStrokes } from './strokes.js';
import { store, ui, items, songs, knownKanji, save, newId, wordKey, ICON, kanjiCounts } from './data.js';
import { drawLyrics, render } from './views.js';

/* ---------- sheets: a word, a kanji ---------- */

export function kanjiBlock(ch, info, known) {
  if (!info) return `<li class="ly-kb"><span class="ly-kb-ch">${esc(ch)}</span><span class="ly-kb-info"><span class="hint">Not in the kanji dictionary.</span></span></li>`;
  const tags = [D.jlptLabel(info.jlpt) && `JLPT ${D.jlptLabel(info.jlpt)}`, info.grade && info.grade <= 6 ? `grade ${info.grade}` : info.grade ? 'secondary school' : '', info.strokes && `${info.strokes} strokes`].filter(Boolean);
  return `<li class="ly-kb">
    <span class="ly-kb-ch" lang="ja">${esc(ch)}</span>
    <span class="ly-kb-info">
      <span class="ly-kb-mean">${esc(info.meanings.join(', '))}</span>
      <span class="ly-kb-read" lang="ja">${info.kun.length ? `<span>訓 ${esc(info.kun.slice(0, 3).join('、'))}</span>` : ''}${info.on.length ? `<span>音 ${esc(info.on.slice(0, 3).join('、'))}</span>` : ''}</span>
      ${tags.length ? `<span class="ly-kb-tags">${esc(tags.join(' · '))}</span>` : ''}
    </span>
    <span class="ly-kb-so">
      <button type="button" class="btn btn-sm ${known ? 'btn-primary' : 'btn-ghost'} ly-kb-known" data-known="${esc(ch)}" aria-pressed="${!!known}">${known ? 'Known' : 'I know it'}</button>
      <button type="button" class="btn btn-sm btn-ghost" data-so="${esc(ch)}" aria-expanded="false">Stroke order</button>
    </span>
    <div class="so" data-so-box="${esc(ch)}" hidden></div>
  </li>`;
}

export async function toggleKnown(ch) {
  const cur = { ...(items.get('known') || {}) };
  const k = { ...(cur.kanji || {}) };
  if (k[ch]) delete k[ch]; else k[ch] = true;
  await save('known', { ...cur, kanji: k });
  return !!k[ch];
}

/** Show or hide a kanji's stroke order under its block. */
export async function toggleStrokes(btn) {
  const box = btn.closest('.ly-kb').querySelector('[data-so-box]');
  const open = box.hidden;
  box.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  if (open && !box.dataset.ready) {
    box.dataset.ready = '1';
    box.innerHTML = '<p class="hint">Loading…</p>';
    if (!(await mountStrokes(box, btn.dataset.so)) && !box.innerHTML) box.innerHTML = '<p class="hint">No stroke order for this one.</p>';
  }
}

export function openWordSheet(t, lineText, song) {
  return openDialog({
    label: t.base,
    render(el) {
      el.classList.add('ly-sheet');
      el.innerHTML = `<div class="ly-sheet-head" lang="ja"><h2>${esc(t.base)}</h2>${t.base !== t.surface ? `<p class="hint">written here as ${esc(t.surface)}</p>` : ''}</div><div data-body><p class="hint">Looking it up…</p></div>`;
      (async () => {
        const body = el.querySelector('[data-body]');
        let entries = [];
        try { entries = await D.lookup(t); } catch (e) { /* offline and not cached yet */ }
        const chars = [...new Set([...t.surface + t.base].filter(c => D.isKanji(c) && c !== '々'))];
        const infos = await Promise.all(chars.map(c => D.kanjiInfo(c).catch(() => null)));
        const known = knownKanji();
        const reading = entries[0] ? entries[0].readings[0] : (t.base === t.surface ? t.reading : '');
        const meaning = entries[0] ? entries[0].senses[0][1].split('; ').slice(0, 2).join('; ') : '';
        const key = wordKey(t.base, reading || t.reading);
        const saved = () => items.has(key);
        body.innerHTML = `
          ${reading ? `<p class="ly-sheet-r" lang="ja">${esc(reading)}</p>` : ''}
          ${entries.length ? entries.map(en => `
            <div class="ly-entry">
              ${entries.length > 1 ? `<p class="ly-entry-forms" lang="ja">${esc([...en.forms, ...en.readings].slice(0, 4).join('・'))}</p>` : ''}
              <ol>${en.senses.map(([pos, m]) => `<li>${pos ? `<span class="ly-pos">${esc(pos)}</span>` : ''}${esc(m)}</li>`).join('')}</ol>
            </div>`).join('')
          : `<p class="hint">Not in the built-in dictionary (it has the 30,000 most-used words). <a href="https://jisho.org/search/${encodeURIComponent(t.base)}" target="_blank" rel="noopener">Look it up on Jisho</a>.</p>`}
          ${chars.length ? `<h3>Kanji</h3><ul class="ly-kbs">${chars.map((c, i) => kanjiBlock(c, infos[i], known[c])).join('')}</ul>` : ''}
          <div class="dialog-actions"><button class="btn ${saved() ? 'btn-ghost' : 'btn-primary'}" type="button" data-save>${ICON.star}${saved() ? 'Saved' : 'Save word'}</button></div>`;
        body.addEventListener('click', async e => {
          const so = e.target.closest('[data-so]');
          if (so) return toggleStrokes(so);
          const kb = e.target.closest('[data-known]');
          if (kb) {
            const now = await toggleKnown(kb.dataset.known);
            kb.textContent = now ? 'Known' : 'I know it';
            kb.classList.toggle('btn-primary', now); kb.classList.toggle('btn-ghost', !now);
            kb.setAttribute('aria-pressed', String(now));
            return;
          }
          const sv = e.target.closest('[data-save]');
          if (sv) {
            if (saved()) { await store.remove(key); sv.innerHTML = `${ICON.star}Save word`; sv.classList.replace('btn-ghost', 'btn-primary'); return; }
            await save(key, { w: t.base, r: reading || t.reading, m: meaning, song: song.id, line: lineText.trim().slice(0, 120), at: Date.now() });
            sv.innerHTML = `${ICON.star}Saved`; sv.classList.replace('btn-primary', 'btn-ghost');
            toast(`Saved ${t.base}`);
          }
        });
      })();
    },
  }).then(() => { if (ui.view === 'song') drawLyrics({ id: ui.song, ...items.get('song:' + ui.song) }); });
}

export function openKanjiSheet(ch) {
  const counts = kanjiCounts().find(k => k.ch === ch);
  return openDialog({
    label: ch,
    render(el) {
      el.classList.add('ly-sheet');
      el.innerHTML = `<div data-body><p class="hint">Looking it up…</p></div>`;
      (async () => {
        const info = await D.kanjiInfo(ch).catch(() => null);
        const lines = [];
        for (const s of songs()) for (const l of String(s.text || '').split(/\r?\n/)) if (l.includes(ch) && lines.length < 6) lines.push({ l: l.trim(), s });
        const body = el.querySelector('[data-body]');
        body.innerHTML = `
          <ul class="ly-kbs ly-kbs-big">${kanjiBlock(ch, info, knownKanji()[ch])}</ul>
          ${counts ? `<p class="hint">${counts.count === 1 ? 'Once' : `${counts.count} times`} in ${counts.songs.size} ${counts.songs.size === 1 ? 'song' : 'songs'}</p>` : ''}
          ${lines.length ? `<h3>In your songs</h3><ul class="ly-uses" lang="ja">${lines.map(x => `<li><a href="#/song/${x.s.id}">${esc(x.l).split(esc(ch)).join(`<mark>${esc(ch)}</mark>`)}</a><span class="hint" lang="ja">${esc(x.s.title || '')}</span></li>`).join('')}</ul>` : ''}`;
        const so = body.querySelector('[data-so]');
        if (so) toggleStrokes(so);
        body.addEventListener('click', async e => {
          const sb = e.target.closest('[data-so]');
          if (sb) return toggleStrokes(sb);
          const kb = e.target.closest('[data-known]');
          if (!kb) return;
          const now = await toggleKnown(ch);
          kb.textContent = now ? 'Known' : 'I know it';
          kb.classList.toggle('btn-primary', now); kb.classList.toggle('btn-ghost', !now);
        });
        body.addEventListener('click', e => { if (e.target.closest('a[href^="#/song/"]')) el.closest('dialog').close(); });
      })();
    },
  }).then(() => { if (ui.view === 'kanji') render(); });
}

/* ---------- adding and editing songs ---------- */

export function openSongDialog(id) {
  const cur = id ? items.get('song:' + id) : null;
  return openDialog({
    label: cur ? 'Edit song' : 'Add a song',
    render(el, close) {
      el.closest('dialog').classList.add('is-wide');
      el.innerHTML = `
        <h2>${cur ? 'Edit song' : 'Add a song'}</h2>
        <form class="ly-form">
          <div class="field-grid">
            <label class="field"><span class="field-label">Title</span><input class="input" name="title" value="${esc(cur ? cur.title : '')}" maxlength="120" lang="ja" required></label>
            <label class="field"><span class="field-label">Artist</span><input class="input" name="artist" value="${esc(cur ? cur.artist : '')}" maxlength="120" lang="ja"></label>
          </div>
          <label class="field"><span class="field-label">Lyrics (Japanese)</span>
            <textarea class="input ly-lyrics-in" name="text" rows="12" lang="ja" placeholder="Paste the lyrics here, one line per line." required>${esc(cur ? cur.text : '')}</textarea></label>
          <p class="hint">Kept private and encrypted, like everything else here.</p>
          <div class="form-error" role="alert"></div>
          <div class="dialog-actions">
            ${cur ? '<button class="btn btn-ghost danger-text" type="button" data-del>Delete</button><span class="spacer"></span>' : ''}
            <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
            <button class="btn btn-primary" type="submit">${cur ? 'Save' : 'Add'}</button>
          </div>
        </form>`;
      const form = el.querySelector('form');
      el.querySelector('[data-cancel]').addEventListener('click', () => close());
      el.querySelector('[data-del]')?.addEventListener('click', async e => {
        const b = e.currentTarget;
        if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to delete'; return; }
        await store.remove('song:' + id);
        close(); location.hash = '#/'; toast('Song deleted');
      });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const title = form.title.value.trim(), text = form.text.value.replace(/\r\n/g, '\n').trim();
        if (!title || !text) { el.querySelector('.form-error').textContent = 'A title and the lyrics, please.'; return; }
        if (!/[぀-ヿ㐀-鿿]/.test(text)) { el.querySelector('.form-error').textContent = "These lyrics don't have any Japanese in them."; return; }
        const sid = id || newId();
        await busy(form.querySelector('[type=submit]'), 'Saving…', () => save('song:' + sid, { title, artist: form.artist.value.trim(), text, createdAt: cur ? cur.createdAt : Date.now() }));
        close();
        location.hash = '#/song/' + sid;
      });
    },
  });
}
