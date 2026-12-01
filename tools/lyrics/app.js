/* ==========================================================
   Lyrics: Japanese from the songs you love.

   Paste a song's lyrics and read them with furigana; tap a word
   for its reading, meanings and kanji; save words; see every kanji
   across your songs, most used first, and mark the ones you know.
   Learn hiragana and katakana first if you need to: romaji shows over
   the kana you don't know yet and fades as you learn them.
   Practice when you feel like it: no schedule, no streaks.

   Store "lyrics" (encrypted, synced):
     song:<id>   { title, artist, text, createdAt }
     word:<key>  { w, r, m, song, line, at }     a saved word
     known       { kanji: { <kanji>: true },   kanji you know
                   kana: { <kana>: true },     kana you know
                   kanaStreak: { <kana>: n } } right in n practice rounds in a row

   The code: data.js (state), views.js (pages), sheets.js (word and
   kanji sheets, the song dialog); this file routes and handles events.
   ========================================================== */

import { mountHeader } from '../../assets/js/ui/header.js';
import * as S from '../../assets/js/core/session.js';
import { toast } from '../../assets/js/ui/dom.js';
import { main, tabs, store, PREF, writePref, ui, items, tokenCache, songs, setItems } from './data.js';
import { gate, tipFor, drawLyrics, openKanaSheet, kp, startKanaPractice, flushKana, pickKana, nextKana, practice, startPractice, render } from './views.js';
import { openWordSheet, openKanjiSheet, openSongDialog } from './sheets.js';

/* ---------- routing and events ---------- */

function onRoute() {
  const [, kind, id] = (location.hash || '').split('/');
  if (ui.view === 'kana-practice') flushKana();
  ui.view = kind === 'song' && id ? 'song' : ['kanji', 'words', 'practice', 'kana', 'kana-practice'].includes(kind) ? kind : 'songs';
  ui.song = ui.view === 'song' ? id : null;
  if (ui.view === 'practice') startPractice();
  if (ui.view === 'kana-practice') startKanaPractice();
  const tab = ui.view === 'song' ? 'songs' : ui.view === 'practice' ? 'words' : ui.view === 'kana-practice' ? 'kana' : ui.view;
  tabs.querySelectorAll('[data-tab]').forEach(a => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  document.body.classList.toggle('ly-no-add', ['kana', 'kana-practice', 'practice'].includes(ui.view));   // nothing to add there
  render();
  window.scrollTo({ top: 0 });
}

main.addEventListener('click', async e => {
  const w = e.target.closest('.ly-w');
  if (w) {
    const c = tokenCache.get(ui.song);
    const t = c && c.lines[w.dataset.li] && c.lines[w.dataset.li][w.dataset.ti];
    if (t) openWordSheet(t, c.lines[w.dataset.li].map(x => x.surface).join(''), { id: ui.song });
    return;
  }
  const kn = e.target.closest('[data-kana]');
  if (kn) return openKanaSheet(kn.dataset.kana);
  const sc = e.target.closest('[data-script]');
  if (sc) { ui.kanaScript = sc.dataset.script; writePref(SCRIPT_PREF, ui.kanaScript); return render(); }
  const pk = e.target.closest('[data-pick]');
  if (pk) return pickKana(pk.dataset.pick);
  const k = e.target.closest('[data-kanji]');
  if (k) return openKanjiSheet(k.dataset.kanji);
  const f = e.target.closest('[data-furi]');
  if (f) {
    ui.furigana = f.dataset.furi;
    writePref(PREF, ui.furigana);
    main.querySelectorAll('[data-furi]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.furi === ui.furigana)));
    const tip = main.querySelector('[data-tip]'); if (tip) tip.innerHTML = tipFor();
    return drawLyrics({ id: ui.song, ...items.get('song:' + ui.song) });
  }
  const kf = e.target.closest('[data-kf]');
  if (kf) { ui.kanjiFilter = kf.dataset.kf; return render(); }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  switch (b.dataset.act) {
    case 'gate': if (S.getState().status === 'error') return S.retry(); return document.querySelector('#account-slot [data-act]')?.click();
    case 'add': return openSongDialog(null);
    case 'edit-song': return openSongDialog(b.dataset.id);
    case 'unsave': await store.remove(b.dataset.key); return;
    case 'show': practice.shown = true; return render();
    case 'got-it': practice.done++; practice.i++; practice.shown = false; return render();
    case 'again': practice.deck.push(practice.deck[practice.i]); practice.i++; practice.shown = false; return render();
    case 'practice-again': startPractice(); return render();
    case 'kana-next': return nextKana();
    case 'kana-again': startKanaPractice(); return render();
  }
});

addEventListener('keydown', e => {
  if (ui.view !== 'kana-practice' || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (/^[1-4]$/.test(e.key) && kp.opts[e.key - 1] && !kp.picked) { e.preventDefault(); pickKana(kp.opts[e.key - 1]); }
  else if (e.key === 'Enter' && kp.picked) { e.preventDefault(); nextKana(); }
});
addEventListener('pagehide', flushKana);

document.querySelector('.toolbar [data-act=add]')?.addEventListener('click', () => (ui.loaded ? openSongDialog(null) : toast('Unlock first')));

store.subscribe(list => {
  setItems(new Map(list.map(i => [i.key, i.data])));
  const first = !ui.loaded;
  ui.loaded = true;
  if (first) return onRoute();
  if (ui.view === 'practice' || ui.view === 'kana-practice') return;   // don't reshuffle a round in progress
  if (ui.view === 'song') {
    // the lyrics stay put while other things sync; only redraw if this song changed
    const s = items.get('song:' + ui.song);
    if (!s) { location.hash = '#/'; return; }
    const c = tokenCache.get(ui.song);
    if (c && c.text === s.text && main.querySelector('[data-text] .ly-line')) return;
  }
  if (document.querySelector('dialog[open]')) return;
  render();
});
S.onChange(st => { if (st.status !== 'unlocked') { ui.loaded = false; setItems(new Map()); render(); } });
addEventListener('hashchange', () => { if (ui.loaded) onRoute(); });
mountHeader({ autoUnlock: true });
render();
