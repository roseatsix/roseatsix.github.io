/* Lyrics: state and data helpers (store "lyrics", see app.js). */

import { openStore } from '../../assets/js/core/store.js';
import { toast } from '../../assets/js/ui/dom.js';
import * as D from './dict.js';

export const main = document.getElementById('lyrics');
export const tabs = document.querySelector('.tabs');
export const store = openStore('lyrics');

export const PREF = 'ras-lyrics-furigana', SCRIPT_PREF = 'ras-lyrics-kana';
export const readPref = (key, dflt) => { try { return localStorage.getItem(key) || dflt; } catch (e) { return dflt; } };
export const writePref = (key, v) => { try { localStorage.setItem(key, v); } catch (e) { /* ignore */ } };
export const ui = { loaded: false, view: 'songs', song: null, furigana: readPref(PREF, 'all'), kanjiFilter: 'learn', kanaScript: readPref(SCRIPT_PREF, 'hira') };
export let items = new Map();
export const setItems = m => { items = m; };
export const tokenCache = new Map();   // song id → { text, lines: [[token]] }

export const songs = () => [...items].filter(([k]) => k.startsWith('song:')).map(([k, v]) => ({ id: k.slice(5), ...v }))
  .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
export const savedWords = () => [...items].filter(([k]) => k.startsWith('word:')).map(([k, v]) => ({ key: k, ...v })).sort((a, b) => (b.at || 0) - (a.at || 0));
export const knownKanji = () => (items.get('known') || {}).kanji || {};
export const knownKana = () => (items.get('known') || {}).kana || {};
export const kanaStreak = () => (items.get('known') || {}).kanaStreak || {};
export const save = (key, data) => store.put(key, data).catch(err => { toast("Couldn't save. " + (err.message || '')); throw err; });
export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
export const wordKey = (w, r) => 'word:' + w + '|' + r;

export const ICON = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19h3.5L18.5 9a2.1 2.1 0 0 0-3-3L5.5 16z"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4-7 4V4.5a1 1 0 0 1 1-1z"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>',
};

/* ---------- kanji counts across your songs ---------- */

export function kanjiCounts() {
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
