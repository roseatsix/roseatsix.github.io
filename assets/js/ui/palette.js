/* ==========================================================
   Command palette: Ctrl+K (⌘K on a Mac), or the search button in
   the top bar. Type to jump to a tool or view, run an action, or
   turn what you typed into a task, an inbox note, or a search.
   Loaded only when opened (see header.js).
   ========================================================== */

import * as S from '../core/session.js';
import { openStore } from '../core/store.js';
import { esc, toast } from './dom.js';
import { TOOLS, ICONS } from '../tools-list.js';
import { fromText, newId, newItem } from '../../../tools/inbox/items.js';

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
const GLYPH = {
  go: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13"/><path d="m13 7 5 5-5 5"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>',
  cog: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6"/></svg>',
};

const norm = s => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
const matches = (q, hay) => norm(q).split(/\s+/).filter(Boolean).every(w => norm(hay).includes(w));

/** Everything the palette can do, for what's typed so far. */
function commands(q) {
  const unlocked = S.getState().status === 'unlocked';
  const today = ymd(new Date());
  const out = [];

  // What you typed, as a task, a note or a search
  const text = q.trim();
  if (text) {
    if (unlocked) {
      out.push({ icon: GLYPH.add, label: `Add task “${text}” for today`, hint: 'Journal', run: () => addTask(text, today) });
      out.push({ icon: GLYPH.add, label: `Add “${text}” to the inbox`, hint: 'Inbox', run: () => addToInbox(text) });
      out.push({ icon: GLYPH.search, label: `Search everything for “${text}”`, hint: 'Hub', href: `/?q=${encodeURIComponent(text)}` });
    }
  }

  const list = [
    ...TOOLS.filter(t => t.status === 'ready').map(t => ({ icon: svg(t.icon), label: t.name, hint: 'Go to', keys: t.desc, href: '/' + t.href })),
    { icon: GLYPH.go, label: 'Home', hint: 'Go to', keys: 'hub start today highlights', href: '/' },
    { icon: GLYPH.go, label: 'Today in the journal', hint: 'Journal', keys: 'day log tasks', href: `/tools/journal/#/day/${today}` },
    { icon: GLYPH.go, label: 'This week', hint: 'Journal', keys: 'week tasks someday', href: `/tools/journal/#/week/${today}` },
    { icon: GLYPH.go, label: 'This month', hint: 'Journal', keys: 'month calendar events holidays', href: `/tools/journal/#/month/${today.slice(0, 7)}` },
    { icon: GLYPH.go, label: 'Budget this month', hint: 'Journal', keys: 'spending money', href: `/tools/journal/#/budget/${today.slice(0, 7)}` },
    { icon: GLYPH.go, label: 'Habits and activity', hint: 'Journal', keys: 'year streaks', href: `/tools/journal/#/activity/${today.slice(0, 4)}` },
    { icon: GLYPH.go, label: 'Wishlist', hint: 'Home inventory', keys: 'want buy', href: '/tools/inventory/#/wishlist' },
    { icon: GLYPH.go, label: 'Declutter', hint: 'Home inventory', keys: 'let go donate', href: '/tools/inventory/#/declutter' },
    { icon: GLYPH.cog, label: 'Backup & restore', hint: 'Account', keys: 'export download file', run: () => import('./backup.js').then(m => m.openBackupDialog()), needs: 'unlocked' },
    { icon: GLYPH.cog, label: 'Appearance', hint: 'Settings', keys: 'theme palette colour color font', run: () => document.getElementById('appearance-btn')?.click() },
    { icon: GLYPH.cog, label: 'Switch light / dark', hint: 'Settings', keys: 'theme night mode', run: () => document.getElementById('theme-toggle')?.click() },
    { icon: GLYPH.cog, label: 'Lock on this device', hint: 'Account', keys: 'passphrase forget', run: async () => { await S.lock(); toast('Locked. Your passphrase is needed again on this device.'); }, needs: 'unlocked' },
  ].filter(c => !c.needs || (c.needs === 'unlocked' && unlocked));

  out.push(...(text ? list.filter(c => matches(text, `${c.label} ${c.hint} ${c.keys || ''}`)) : list));
  return out;
}

async function addTask(title, due) {
  await openStore('journal').put('task:' + newId(), { title, due, time: null, done: false, notes: '', subtasks: {}, createdAt: Date.now() });
  toast('Task added for today');
}

async function addToInbox(text) {
  const item = fromText(text);
  if (!item) return;
  await openStore('inbox').put('in:' + newId(), newItem(item, 'palette'));
  toast('Added to the inbox');
}

let open = null;

export function openPalette() {
  if (open) { open.querySelector('input').focus(); return; }
  const dlg = document.createElement('dialog');
  dlg.className = 'dialog palette';
  dlg.setAttribute('aria-label', 'Go to or do something');
  dlg.innerHTML = `
    <div class="palette-inner">
      <label class="searchbox palette-box">
        ${GLYPH.search}
        <input class="inline-input" type="text" placeholder="Go to, or add a task…" autocomplete="off" spellcheck="false"
               role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list" enterkeyhint="go">
      </label>
      <ul class="palette-list" id="palette-list" role="listbox" aria-label="Results"></ul>
      <p class="palette-foot hint"><kbd>↑</kbd><kbd>↓</kbd> to choose · <kbd>Enter</kbd> to go · <kbd>Esc</kbd> to close</p>
    </div>`;
  document.body.appendChild(dlg);
  open = dlg;

  const input = dlg.querySelector('input');
  const ul = dlg.querySelector('ul');
  let items = [];
  let sel = 0;

  const draw = () => {
    items = commands(input.value);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    ul.innerHTML = items.length ? items.map((c, i) => `
      <li id="pc-${i}" role="option" aria-selected="${i === sel}" data-i="${i}" class="palette-item">
        <span class="palette-icon">${c.icon}</span>
        <span class="palette-label">${esc(c.label)}</span>
        <span class="palette-hint">${esc(c.hint || '')}</span>
      </li>`).join('') : '<li class="palette-empty">Nothing matches. Unlock to add tasks and notes from here.</li>';
    input.setAttribute('aria-activedescendant', items.length ? `pc-${sel}` : '');
    ul.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };

  const choose = async i => {
    const c = items[i];
    if (!c) return;
    dlg.close();
    if (c.href) { location.href = c.href; return; }
    try { await c.run(); } catch (e) { toast("Couldn't do that. " + (e.message || '')); }
  };

  input.addEventListener('input', () => { sel = 0; draw(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
  });
  ul.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) choose(Number(li.dataset.i)); });
  ul.addEventListener('mousemove', e => { const li = e.target.closest('[data-i]'); if (li && Number(li.dataset.i) !== sel) { sel = Number(li.dataset.i); draw(); } });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); open = null; });

  draw();
  dlg.showModal();
  input.focus();
}
