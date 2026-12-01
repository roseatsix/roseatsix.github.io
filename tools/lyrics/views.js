/* Lyrics: the pages (songs, a song's lyrics, kana, kanji, words,
   practice) and render(). */

import * as S from '../../assets/js/core/session.js';
import { openDialog, esc, localChoice } from '../../assets/js/ui/dom.js';
import * as D from './dict.js';
import * as K from './kana.js';
import { mountStrokes } from './strokes.js';
import { main, ui, items, tokenCache, songs, savedWords, knownKanji, knownKana, kanaStreak, save, ICON, kanjiCounts } from './data.js';

/* ---------- views ---------- */

export function gate(st) {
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

export function songsView() {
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

export function songView(s) {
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

export const tipFor = () => (ui.furigana === 'romaji'
  ? 'Romaji shows over the kana you don\'t know yet, and goes as you learn them in <a href="#/kana">Kana</a>.'
  : 'Tap a word for its reading, meaning and kanji.');

/** Kana with romaji over the ones you don't know yet. */
export const withRomaji = (text, known) => K.units(text).map(u => (u.k && !known[u.k] && u.r
  ? `<ruby class="ly-ro">${esc(u.text)}<rt>${esc(u.r)}</rt></ruby>` : esc(u.text))).join('');

/** Fill in a song's lyrics once the tokenizer is ready. */
export async function drawLyrics(s) {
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

export const PLAIN = c => !/^(pause|long)$/.test(c.r);
export function kanaCounts() { return K.countKana(songs().map(s => s.text || '')); }
export const scriptName = sc => (sc === 'kata' ? 'katakana' : 'hiragana');

export function kanaView() {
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

export async function saveKana(kana, kanaStreakMap) {
  const cur = items.get('known') || {};
  await save('known', { ...cur, kana, kanaStreak: kanaStreakMap });
}

export function openKanaSheet(k) {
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
export const kp = { script: 'hira', deck: [], i: 0, opts: [], picked: null, firstTry: 0, asked: new Set(), missed: new Set(), learned: [], known: {}, streak: {}, dirty: false };
export function startKanaPractice() {
  Object.assign(kp, { script: ui.kanaScript, i: 0, picked: null, firstTry: 0, asked: new Set(), missed: new Set(), learned: [], known: { ...knownKana() }, streak: { ...kanaStreak() }, dirty: false });
  kp.deck = K.buildDeck({ script: kp.script, known: kp.known, streak: kp.streak, counts: kanaCounts() });
  kp.opts = kp.deck.length ? K.choices(kp.deck[0]) : [];
}
export function flushKana() { if (!kp.dirty) return; kp.dirty = false; saveKana(kp.known, kp.streak).catch(() => {}); }

export function kanaPracticeView() {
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

export let advanceTimer = 0;
export function pickKana(o) {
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
export function nextKana() {
  clearTimeout(advanceTimer);
  if (ui.view !== 'kana-practice') return;
  kp.i++; kp.picked = null;
  kp.opts = kp.i < kp.deck.length ? K.choices(kp.deck[kp.i]) : [];
  render();
}

export function kanjiView() {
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

export async function fillMeanings() {
  const els = main.querySelectorAll('[data-mean]');
  if (!els.length) return;
  let all;
  try { all = await D.allKanjiInfo(); } catch (e) { return; }
  els.forEach(el => { const k = all[el.dataset.mean]; el.textContent = k ? k[0][0] : ''; });
}

export function wordsView() {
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
export const practice = { deck: [], i: 0, shown: false, done: 0 };
export function startPractice() {
  const list = savedWords();
  practice.deck = list.map(w => w.key).sort(() => Math.random() - 0.5).slice(0, 15);
  practice.i = 0; practice.shown = false; practice.done = 0;
}
export function practiceView() {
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

export function render() {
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
