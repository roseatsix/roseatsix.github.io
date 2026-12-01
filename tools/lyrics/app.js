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
   ========================================================== */

import { mountHeader } from '../../assets/js/ui/header.js';
import * as S from '../../assets/js/core/session.js';
import { openStore } from '../../assets/js/core/store.js';
import { openDialog, esc, toast, busy, localChoice } from '../../assets/js/ui/dom.js';
import * as D from './dict.js';
import * as K from './kana.js';
import { mountStrokes } from './strokes.js';

const main = document.getElementById('lyrics');
const tabs = document.querySelector('.tabs');
const store = openStore('lyrics');

const PREF = 'ras-lyrics-furigana', SCRIPT_PREF = 'ras-lyrics-kana';
const readPref = (key, dflt) => { try { return localStorage.getItem(key) || dflt; } catch (e) { return dflt; } };
const writePref = (key, v) => { try { localStorage.setItem(key, v); } catch (e) { /* ignore */ } };
const ui = { loaded: false, view: 'songs', song: null, furigana: readPref(PREF, 'all'), kanjiFilter: 'learn', kanaScript: readPref(SCRIPT_PREF, 'hira') };
let items = new Map();
const tokenCache = new Map();   // song id → { text, lines: [[token]] }

const songs = () => [...items].filter(([k]) => k.startsWith('song:')).map(([k, v]) => ({ id: k.slice(5), ...v }))
  .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
const savedWords = () => [...items].filter(([k]) => k.startsWith('word:')).map(([k, v]) => ({ key: k, ...v })).sort((a, b) => (b.at || 0) - (a.at || 0));
const knownKanji = () => (items.get('known') || {}).kanji || {};
const knownKana = () => (items.get('known') || {}).kana || {};
const kanaStreak = () => (items.get('known') || {}).kanaStreak || {};
const save = (key, data) => store.put(key, data).catch(err => { toast("Couldn't save. " + (err.message || '')); throw err; });
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
const wordKey = (w, r) => 'word:' + w + '|' + r;

const ICON = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19h3.5L18.5 9a2.1 2.1 0 0 0-3-3L5.5 16z"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4-7 4V4.5a1 1 0 0 1 1-1z"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>',
};

/* ---------- kanji counts across your songs ---------- */

function kanjiCounts() {
  const m = new Map();
  for (const s of songs()) {
    for (const ch of s.text || '') {
      if (!D.isKanji(ch) || ch === '々') continue;
      const e = m.get(ch) || { ch, count: 0, songs: new Set() };
      e.count++; e.songs.add(s.id);
      m.set(ch, e);
    }
  }
  return [...m.values()].sort((a, b) => b.count - a.count || b.songs.size - a.songs.size);
}

/* ---------- views ---------- */

function gate(st) {
  const copy = {
    signedOut: ['Your songs are private', 'Sign in with Google to start. Lyrics and words are encrypted on your device before they sync.', 'Sign in'],
    unconfigured: ['Use it on this device', "Sign-in isn't connected on this copy of the site, but your data can stay on this device.", null],
    needsSetup: ['Set up your vault', 'Choose a passphrase to encrypt your data.', 'Set up vault'],
    locked: ['Unlock your songs', 'Enter your passphrase to open them on this device.', 'Unlock'],
    denied: ["Can't open your data", 'The database refused access for this account.', null],
    error: ['Something went wrong', st.error || '', 'Try again'],
  }[st.status];
  if (!copy) return '<div class="gate"><span class="spinner" aria-hidden="true"></span><p>Opening…</p></div>';
  return `<div class="gate"><svg class="gate-blossom" aria-hidden="true"><use href="#blossom"/></svg><h1>${esc(copy[0])}</h1><p>${esc(copy[1])}</p>
    ${copy[2] ? `<button class="btn btn-primary" type="button" data-act="gate">${esc(copy[2])}</button>` : ''}${localChoice(st)}</div>`;
}

function songsView() {
  const list = songs();
  const known = knownKanji();
  if (!list.length) {
    return `<section class="view"><div class="panel empty-panel ly-empty">
      <h2>Learn Japanese from your songs</h2>
      <p>Paste the lyrics of a song you love. You'll read it with furigana, tap any word for its reading and meaning, and see which kanji your songs use most, so you learn those first.</p>
      <p class="hint">The first song downloads the Japanese dictionary (about 25 MB, once). After that it works offline.</p>
      <p class="hint">Still learning hiragana and katakana? <a href="#/kana">Start with Kana</a>; romaji can show over the ones you don't know yet.</p>
      <button class="btn btn-primary" type="button" data-act="add">Add a song</button>
    </div></section>`;
  }
  return `<section class="view"><ul class="ly-songs">${list.map(s => {
    const ks = new Set([...(s.text || '')].filter(D.isKanji));
    const k = [...ks].filter(c => known[c]).length;
    return `<li><a class="panel ly-song-card" href="#/song/${s.id}">
      <span class="ly-song-title" lang="ja">${esc(s.title || 'Untitled')}</span>
      <span class="ly-song-artist">${esc(s.artist || '')}</span>
      <span class="ly-song-stat">${ks.size ? `${k} of ${ks.size} kanji known` : 'No kanji'}</span>
      ${ks.size ? `<span class="ly-bar" aria-hidden="true"><span style="width:${Math.round(100 * k / ks.size)}%"></span></span>` : ''}
    </a></li>`;
  }).join('')}</ul></section>`;
}

function songView(s) {
  // "New only": just on kanji you haven't marked as known; "Romaji": also romaji over kana you don't know yet
  const modes = [['all', 'Furigana'], ['new', 'New only'], ['romaji', 'Romaji'], ['off', 'Off']];
  return `<section class="view ly-detail">
    <div class="ly-head">
      <a class="icon-btn" href="#/" aria-label="All songs">${ICON.back}</a>
      <div class="ly-head-text"><h1 lang="ja">${esc(s.title || 'Untitled')}</h1>${s.artist ? `<p lang="ja">${esc(s.artist)}</p>` : ''}</div>
      <button class="icon-btn" type="button" data-act="edit-song" data-id="${s.id}" aria-label="Edit song">${ICON.edit}</button>
    </div>
    <div class="segmented ly-modes" role="group" aria-label="Readings">${modes.map(([k, l]) => `<button type="button" data-furi="${k}" aria-pressed="${ui.furigana === k}">${l}</button>`).join('')}</div>
    <div class="panel ly-text" lang="ja" data-text><div class="gate"><span class="spinner" aria-hidden="true"></span><p>Reading the lyrics…</p><p class="hint">The first time, the dictionary downloads (about 25 MB).</p></div></div>
    <p class="hint ly-tip" data-tip>${tipFor()}</p>
  </section>`;
}

const tipFor = () => (ui.furigana === 'romaji'
  ? 'Romaji shows over the kana you don\'t know yet, and goes as you learn them in <a href="#/kana">Kana</a>.'
  : 'Tap a word for its reading, meaning and kanji.');

/** Kana with romaji over the ones you don't know yet. */
const withRomaji = (text, known) => K.units(text).map(u => (u.k && !known[u.k] && u.r
  ? `<ruby class="ly-ro">${esc(u.text)}<rt>${esc(u.r)}</rt></ruby>` : esc(u.text))).join('');

/** Fill in a song's lyrics once the tokenizer is ready. */
async function drawLyrics(s) {
  const box = main.querySelector('[data-text]');
  if (!box) return;
  let cached = tokenCache.get(s.id);
  if (!cached || cached.text !== s.text) {
    let tok;
    try { tok = await D.tokenizer(); }
    catch (e) { box.innerHTML = `<p class="empty">${esc(e.message || "The dictionary couldn't load.")}</p>`; return; }
    cached = { text: s.text, lines: String(s.text || '').split(/\r?\n/).map(l => D.tokens(tok, l)) };
    tokenCache.set(s.id, cached);
  }
  if (ui.song !== s.id || !main.contains(box)) return;
  const known = knownKanji(), kana = knownKana(), roma = ui.furigana === 'romaji';
  const showRt = t => ui.furigana === 'all' || roma || (ui.furigana === 'new' && [...t.surface].some(c => D.isKanji(c) && !known[c]));
  box.innerHTML = cached.lines.map((line, li) => {
    if (!line.length || !line.some(t => t.surface.trim())) return '<div class="ly-line is-blank"></div>';
    return `<div class="ly-line">${line.map((t, ti) => {
      const parts = D.furigana(t.surface, t.reading);
      const html = parts.map(p => {
        if (p.rt && showRt(t)) return `<ruby>${esc(p.text)}<rt>${esc(roma ? K.readingFor(p.rt, kana) : p.rt)}</rt></ruby>`;
        return roma ? withRomaji(p.text, kana) : esc(p.text);
      }).join('');
      return t.word ? `<button type="button" class="ly-w" data-li="${li}" data-ti="${ti}">${html}</button>` : `<span class="ly-p">${html}</span>`;
    }).join('')}</div>`;
  }).join('');
}

/* ---------- kana ---------- */

const PLAIN = c => !/^(pause|long)$/.test(c.r);
function kanaCounts() { return K.countKana(songs().map(s => s.text || '')); }
const scriptName = sc => (sc === 'kata' ? 'katakana' : 'hiragana');

function kanaView() {
  const sc = ui.kanaScript;
  const known = knownKana(), streak = kanaStreak(), counts = kanaCounts();
  const all = K.allKana(sc).filter(PLAIN);
  const basic = all.filter(c => c.section === 'basic');
  const nb = basic.filter(c => known[c.k]).length, na = all.filter(c => known[c.k]).length;
  const next = all.filter(c => !known[c.k] && counts.get(c.k)).sort((a, b) => counts.get(b.k) - counts.get(a.k)).slice(0, 10);
  const cell = c => {
    if (!c) return '<li class="is-gap" aria-hidden="true"></li>';
    const st = known[c.k] ? 'is-known' : streak[c.k] > 0 ? 'is-learning' : '';
    const n = counts.get(c.k) || 0;
    return `<li><button type="button" class="ly-kana-c ${st}" data-kana="${esc(c.k)}" aria-label="${esc(c.k)}, ${esc(c.r)}${known[c.k] ? ', known' : ''}">
      <span class="ly-kana-ch" lang="ja">${esc(c.k)}</span><span class="ly-kana-r">${esc(c.r)}</span>
      ${n ? `<span class="ly-kana-n" title="${n} in your songs">${n}</span>` : ''}
      ${st === 'is-learning' ? `<span class="ly-kana-dots" aria-hidden="true">${'●'.repeat(streak[c.k])}${'○'.repeat(Math.max(0, K.STREAK_TO_KNOW - streak[c.k]))}</span>` : ''}
    </button></li>`;
  };
  return `<section class="view">
    <div class="segmented seg-2" role="group" aria-label="Script">${[['hira', 'Hiragana · ひ'], ['kata', 'Katakana · カ']]
      .map(([k, l]) => `<button type="button" data-script="${k}" aria-pressed="${sc === k}">${l}</button>`).join('')}</div>
    <div class="panel ly-kana-sum">
      <div><p class="ly-kana-big">${nb} <span>of ${basic.length}</span></p><p class="hint">basic ${scriptName(sc)} known${na > nb ? ` · ${na} of ${all.length} in all` : ''}</p></div>
      <a class="btn btn-primary" href="#/kana-practice">Practice</a>
    </div>
    ${next.length ? `<div class="ly-kana-next"><p class="hint">In your songs the most, not known yet:</p><div class="ly-chips" lang="ja">${next.map(c => `<button type="button" class="ly-chip" data-kana="${esc(c.k)}">${esc(c.k)}<span>${counts.get(c.k)}</span></button>`).join('')}</div></div>` : ''}
    ${K.chart(sc).map(sec => `<div class="ly-kana-sec"><h3>${esc(sec.title)}</h3>
      <ul class="ly-kana cols-${sec.cols}">${sec.rows.flat().map(cell).join('')}</ul></div>`).join('')}
    <p class="hint">Get a kana right in ${K.STREAK_TO_KNOW} practice rounds in a row and it counts as known. You can also tap one and mark it yourself.</p>
  </section>`;
}

async function saveKana(kana, kanaStreakMap) {
  const cur = items.get('known') || {};
  await save('known', { ...cur, kana, kanaStreak: kanaStreakMap });
}

function openKanaSheet(k) {
  const r = K.romajiOf(k) || ({ 'っ': 'pause', 'ッ': 'pause', 'ー': 'long' })[k] || '';
  const other = K.scriptOf(k) === 'kata' ? k.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)) : k.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
  const note = { 'っ': 'A small っ is a short pause: the next sound doubles (きって is kitte).', 'ッ': 'A small ッ is a short pause: the next sound doubles (マッチ is matchi).', 'ー': 'ー makes the vowel before it long (ラーメン is raamen).', 'を': 'Sounds like o; it marks the object (パンを食べる).', 'ん': 'The only kana that is just a consonant.' }[k];
  const lines = [];
  for (const s of songs()) for (const l of String(s.text || '').split(/\r?\n/)) if (l.includes(k) && lines.length < 6) lines.push({ l: l.trim(), s });
  const count = kanaCounts().get(k) || 0;
  return openDialog({
    label: k,
    render(el) {
      el.classList.add('ly-sheet');
      const draw = () => {
        const known = !!knownKana()[k], st = kanaStreak()[k] || 0;
        const looks = K.lookalikes(k);
        el.innerHTML = `
          <div class="ly-kana-head"><span class="ly-kana-hero" lang="ja">${esc(k)}</span>
            <span><span class="ly-kana-hero-r">${esc(r)}</span>${other !== k ? `<span class="hint" lang="ja">${K.scriptOf(k) === 'kata' ? 'hiragana' : 'katakana'}: ${esc(other)}</span>` : ''}</span></div>
          <div class="so" data-so-kana></div>
          ${note ? `<p>${esc(note)}</p>` : ''}
          ${looks.length ? `<p class="hint" lang="ja">Easy to mix up with ${looks.map(l => `<strong>${esc(l)}</strong> ${esc(K.romajiOf(l))}`).join(', ')}</p>` : ''}
          <p class="hint">${count ? `${count === 1 ? 'Once' : `${count} times`} in your songs` : 'Not in your songs yet'}${st && !known ? ` · right in ${st} of ${K.STREAK_TO_KNOW} rounds in a row` : ''}</p>
          ${lines.length ? `<h3>In your songs</h3><ul class="ly-uses" lang="ja">${lines.map(x => `<li><a href="#/song/${x.s.id}">${esc(x.l).split(esc(k)).join(`<mark>${esc(k)}</mark>`)}</a><span class="hint">${esc(x.s.title || '')}</span></li>`).join('')}</ul>` : ''}
          <div class="dialog-actions"><button type="button" class="btn ${known ? 'btn-primary' : 'btn-ghost'}" data-kana-known aria-pressed="${known}">${known ? 'Known' : 'I know it'}</button></div>`;
      };
      draw();
      mountStrokes(el.querySelector('[data-so-kana]'), k);
      el.addEventListener('click', async e => {
        if (e.target.closest('a[href^="#/song/"]')) return el.closest('dialog').close();
        const b = e.target.closest('[data-kana-known]');
        if (!b) return;
        const kana = { ...knownKana() }, streak = { ...kanaStreak() };
        if (kana[k]) { delete kana[k]; delete streak[k]; } else kana[k] = true;
        await saveKana(kana, streak);
        b.textContent = kana[k] ? 'Known' : 'I know it';
        b.classList.toggle('btn-primary', !!kana[k]); b.classList.toggle('btn-ghost', !kana[k]);
        b.setAttribute('aria-pressed', String(!!kana[k]));
      });
    },
  }).then(() => { if (ui.view === 'kana') render(); });
}

/* practice: see a kana, pick its sound */
const kp = { script: 'hira', deck: [], i: 0, opts: [], picked: null, firstTry: 0, asked: new Set(), missed: new Set(), learned: [], known: {}, streak: {}, dirty: false };
function startKanaPractice() {
  Object.assign(kp, { script: ui.kanaScript, i: 0, picked: null, firstTry: 0, asked: new Set(), missed: new Set(), learned: [], known: { ...knownKana() }, streak: { ...kanaStreak() }, dirty: false });
  kp.deck = K.buildDeck({ script: kp.script, known: kp.known, streak: kp.streak, counts: kanaCounts() });
  kp.opts = kp.deck.length ? K.choices(kp.deck[0]) : [];
}
function flushKana() { if (!kp.dirty) return; kp.dirty = false; saveKana(kp.known, kp.streak).catch(() => {}); }

function kanaPracticeView() {
  if (!kp.deck.length || kp.script !== ui.kanaScript) startKanaPractice();
  if (kp.i >= kp.deck.length) {
    flushKana();
    const n = kp.asked.size;
    return `<section class="view ly-practice"><div class="panel ly-card is-end">
      <p class="ly-card-w" lang="ja">${kp.firstTry === n ? 'すごい' : 'お疲れさま'}</p>
      <p>${kp.firstTry} of ${n} right the first time.</p>
      ${kp.learned.length ? `<p>Now known: <span lang="ja" class="ly-learned">${kp.learned.map(esc).join(' ')}</span></p>` : ''}
      <div class="button-row"><button class="btn btn-ghost" type="button" data-act="kana-again">Another round</button><a class="btn btn-primary" href="#/kana">Done</a></div></div></section>`;
  }
  const k = kp.deck[kp.i], answer = K.romajiOf(k);
  const wrong = kp.picked && kp.picked !== answer;
  let fb = '';
  if (kp.picked === answer) fb = `<p class="ly-fb is-right">${esc(answer)}${kp.learned.includes(k) && kp.learned[kp.learned.length - 1] === k ? ' · now known' : ''}</p>`;
  else if (wrong) {
    const mix = K.lookalikes(k).find(l => K.romajiOf(l) === kp.picked);
    fb = `<p class="ly-fb is-wrong">It's <strong>${esc(answer)}</strong>.${mix ? ` <span lang="ja">${esc(mix)}</span> is ${esc(kp.picked)}.` : ''}</p>`;
  }
  return `<section class="view ly-practice">
    <p class="ly-count">${kp.i + 1} of ${kp.deck.length} · ${scriptName(kp.script)}</p>
    <div class="panel ly-card ly-kana-card"><p class="ly-card-w" lang="ja">${esc(k)}</p>${fb}</div>
    <div class="ly-picks">${kp.opts.map((o, n) => {
      const cls = kp.picked ? (o === answer ? ' is-right' : o === kp.picked ? ' is-wrong' : '') : '';
      return `<button type="button" class="btn ly-pick${cls}" data-pick="${esc(o)}" ${kp.picked ? 'disabled' : ''}><kbd>${n + 1}</kbd>${esc(o)}</button>`;
    }).join('')}</div>
    ${wrong ? '<button class="btn btn-primary ly-show" type="button" data-act="kana-next">Next</button>' : ''}
  </section>`;
}

let advanceTimer = 0;
function pickKana(o) {
  if (kp.picked || kp.i >= kp.deck.length) return;
  const k = kp.deck[kp.i], right = o === K.romajiOf(k);
  kp.picked = o; kp.dirty = true;
  const first = !kp.asked.has(k);
  kp.asked.add(k);
  if (right) {
    if (first) kp.firstTry++;
    if (first) kp.streak[k] = (kp.streak[k] || 0) + 1;   // a kana asked twice in a round still counts once
    if (!kp.known[k] && kp.streak[k] >= K.STREAK_TO_KNOW) { kp.known[k] = true; delete kp.streak[k]; kp.learned.push(k); }
    else if (kp.known[k]) delete kp.streak[k];
  } else {
    kp.missed.add(k);
    kp.streak[k] = 0; delete kp.streak[k];
    if (kp.known[k]) delete kp.known[k];               // slipped: back to learning
    if (!kp.deck.slice(kp.i + 1).includes(k)) kp.deck.splice(Math.min(kp.deck.length, kp.i + 3), 0, k);   // again, a little later
  }
  render();
  if (right) { clearTimeout(advanceTimer); advanceTimer = setTimeout(nextKana, 650); }
}
function nextKana() {
  clearTimeout(advanceTimer);
  if (ui.view !== 'kana-practice') return;
  kp.i++; kp.picked = null;
  kp.opts = kp.i < kp.deck.length ? K.choices(kp.deck[kp.i]) : [];
  render();
}

function kanjiView() {
  const all = kanjiCounts();
  const known = knownKanji();
  const learn = all.filter(k => !known[k.ch]);
  const got = all.filter(k => known[k.ch]);
  const shown = ui.kanjiFilter === 'known' ? got : ui.kanjiFilter === 'all' ? all : learn;
  if (!all.length) return '<section class="view"><p class="empty">Add a song and its kanji show up here, the most used first.</p></section>';
  return `<section class="view">
    <p class="ly-intro">Kanji in your songs, the most used first. Learn from the top: each one you know makes more of your lyrics readable.</p>
    <div class="segmented" role="group" aria-label="Show">${[['learn', `To learn · ${learn.length}`], ['known', `Known · ${got.length}`], ['all', `All · ${all.length}`]]
      .map(([k, l]) => `<button type="button" data-kf="${k}" aria-pressed="${ui.kanjiFilter === k}">${l}</button>`).join('')}</div>
    <ul class="ly-kanji" lang="ja" data-kanji-grid>${shown.map(k => `
      <li><button type="button" class="ly-k${known[k.ch] ? ' is-known' : ''}" data-kanji="${esc(k.ch)}">
        <span class="ly-k-ch">${esc(k.ch)}</span>
        <span class="ly-k-mean" data-mean="${esc(k.ch)}"></span>
        <span class="ly-k-count">×${k.count}</span>
      </button></li>`).join('')}</ul>
  </section>`;
}

async function fillMeanings() {
  const els = main.querySelectorAll('[data-mean]');
  if (!els.length) return;
  let all;
  try { all = await D.allKanjiInfo(); } catch (e) { return; }
  els.forEach(el => { const k = all[el.dataset.mean]; el.textContent = k ? k[0][0] : ''; });
}

function wordsView() {
  const list = savedWords();
  const title = id => (items.get('song:' + id) || {}).title || '';
  if (!list.length) return '<section class="view"><p class="empty">Tap a word in a song and choose <strong>Save word</strong>. Your saved words wait here for when you feel like practising.</p></section>';
  return `<section class="view">
    <div class="ly-words-head"><span>${list.length} saved</span><a class="btn btn-primary btn-sm" href="#/practice">Practice</a></div>
    <ul class="panel ly-words" lang="ja">${list.map(w => `
      <li><span class="ly-word-main"><span class="ly-word-w">${esc(w.w)}</span><span class="ly-word-r">${esc(w.r || '')}</span></span>
        <span class="ly-word-m" lang="en">${esc(w.m || '')}</span>
        ${w.song ? `<a class="ly-word-song" href="#/song/${w.song}">${esc(title(w.song))}</a>` : ''}
        <button class="icon-btn ly-word-x" type="button" data-act="unsave" data-key="${esc(w.key)}" aria-label="Remove ${esc(w.w)}">${ICON.x}</button></li>`).join('')}</ul>
  </section>`;
}

/* practice: show the word, then its reading and meaning; again or got it; no schedule */
const practice = { deck: [], i: 0, shown: false, done: 0 };
function startPractice() {
  const list = savedWords();
  practice.deck = list.map(w => w.key).sort(() => Math.random() - 0.5).slice(0, 15);
  practice.i = 0; practice.shown = false; practice.done = 0;
}
function practiceView() {
  if (!practice.deck.length) startPractice();
  if (!practice.deck.length) return '<section class="view"><p class="empty">Save some words first.</p></section>';
  if (practice.i >= practice.deck.length) {
    return `<section class="view ly-practice"><div class="panel ly-card is-end"><p class="ly-card-w">お疲れさま</p><p>${practice.done} words. That's it for now.</p>
      <div class="button-row"><button class="btn btn-ghost" type="button" data-act="practice-again">Another round</button><a class="btn btn-primary" href="#/words">Done</a></div></div></section>`;
  }
  const w = items.get(practice.deck[practice.i]) || {};
  return `<section class="view ly-practice">
    <p class="ly-count">${practice.i + 1} of ${practice.deck.length}</p>
    <div class="panel ly-card" lang="ja">
      <p class="ly-card-w">${esc(w.w || '')}</p>
      ${practice.shown ? `<p class="ly-card-r">${esc(w.r || '')}</p><p class="ly-card-m" lang="en">${esc(w.m || '')}</p>${w.line ? `<p class="ly-card-line">${esc(w.line)}</p>` : ''}` : ''}
    </div>
    <div class="ly-card-actions">${practice.shown
      ? '<button class="btn btn-ghost" type="button" data-act="again">Again later</button><button class="btn btn-primary" type="button" data-act="got-it">Got it</button>'
      : '<button class="btn btn-primary ly-show" type="button" data-act="show">Show</button>'}</div>
  </section>`;
}

function render() {
  if (!ui.loaded) { main.innerHTML = gate(S.getState()); return; }
  const s = ui.song ? items.get('song:' + ui.song) : null;
  if (ui.view === 'song' && !s) { location.hash = '#/'; return; }
  main.innerHTML = ui.view === 'song' ? songView({ id: ui.song, ...s })
    : ui.view === 'kanji' ? kanjiView()
    : ui.view === 'words' ? wordsView()
    : ui.view === 'practice' ? practiceView()
    : ui.view === 'kana' ? kanaView()
    : ui.view === 'kana-practice' ? kanaPracticeView()
    : songsView();
  if (ui.view === 'song') drawLyrics({ id: ui.song, ...s });
  if (ui.view === 'kanji') fillMeanings();
}

/* ---------- sheets: a word, a kanji ---------- */

function kanjiBlock(ch, info, known) {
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

async function toggleKnown(ch) {
  const cur = { ...(items.get('known') || {}) };
  const k = { ...(cur.kanji || {}) };
  if (k[ch]) delete k[ch]; else k[ch] = true;
  await save('known', { ...cur, kanji: k });
  return !!k[ch];
}

/** Show or hide a kanji's stroke order under its block. */
async function toggleStrokes(btn) {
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

function openWordSheet(t, lineText, song) {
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

function openKanjiSheet(ch) {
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

function openSongDialog(id) {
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
  items = new Map(list.map(i => [i.key, i.data]));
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
S.onChange(st => { if (st.status !== 'unlocked') { ui.loaded = false; items = new Map(); render(); } });
addEventListener('hashchange', () => { if (ui.loaded) onRoute(); });
mountHeader({ autoUnlock: true });
render();
