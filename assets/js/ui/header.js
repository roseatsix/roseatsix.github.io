/* ==========================================================
   Shared header behaviour for every page:
   theme toggle, appearance panel, account button + menu,
   and syncing appearance between devices.

   Each page includes the header markup (see index.html) and calls
   mountHeader(). Pass { autoUnlock: true } on pages that need data,
   so the unlock dialog opens by itself.
   ========================================================== */

import * as S from '../core/session.js';
import { openStore, onSyncStatus } from '../core/store.js';
import { same } from '../core/merge.js';
import { esc, ICON, toast } from './dom.js';
import { isConfigured } from '../core/firebase.js';
import { mountThemeControls } from './theme-controls.js';
import { openBackupDialog } from './backup.js';
import {
  openSetupDialog, openUnlockDialog, openDeniedDialog, openUnconfiguredDialog,
  openChangePassphraseDialog, openLocalDialog,
} from './vault-dialogs.js';

const T = window.RAS_THEME;

const SYNC_TEXT = {
  synced: 'All changes synced',
  syncing: 'Syncing…',
  pending: 'Waiting to sync',
  offline: "Offline: changes are saved on this device and will sync when you're back",
  error: "Couldn't sync, retrying soon",
  local: 'Saved on this device only',
};

export function mountHeader({ autoUnlock = false } = {}) {
  mountThemeControls();
  mountPaletteKey();
  placeToolButtons();

  const slot = document.getElementById('account-slot');
  let justSignedIn = false;
  let openFlow = null;
  let syncState = { state: 'synced', pending: 0 };

  const runFlow = fn => {
    if (openFlow) return openFlow;
    openFlow = Promise.resolve(fn()).finally(() => { openFlow = null; });
    return openFlow;
  };

  const flowFor = status => ({
    unconfigured: openUnconfiguredDialog,
    needsSetup: openSetupDialog,
    locked: openUnlockDialog,
    denied: openDeniedDialog,
  }[status]);

  async function doSignIn(button) {
    button.disabled = true;
    try {
      justSignedIn = await S.signIn();
    } catch (e) {
      toast(e.message);
    } finally {
      button.disabled = false;
    }
  }

  function render(st) {
    closeMenu();
    const u = st.user;
    switch (st.status) {
      case 'loading':
        slot.innerHTML = `<span class="chip" aria-live="polite"><span class="spinner" aria-hidden="true"></span><span class="visually-hidden">Loading account</span></span>`;
        break;
      case 'unconfigured':
      case 'signedOut':
        slot.innerHTML = `<button class="btn btn-ghost" type="button" data-act="signin">Sign in</button>`;
        break;
      case 'needsSetup':
        slot.innerHTML = `<button class="btn btn-primary" type="button" data-act="flow">${ICON.lock}Set up vault</button>`;
        break;
      case 'locked':
        slot.innerHTML = `<button class="btn btn-primary" type="button" data-act="flow">${ICON.unlock}Unlock</button>`;
        break;
      case 'denied':
        slot.innerHTML = avatarButton(u, null);
        break;
      case 'unlocked':
        slot.innerHTML = st.local ? localButton() : avatarButton(u, syncState.state);
        break;
      case 'error':
        slot.innerHTML = `<button class="btn btn-ghost" type="button" data-act="retry" title="${esc(st.error)}">${ICON.refresh}Retry</button>`;
        toast(st.error);
        break;
    }

    // After an explicit sign-in, walk straight into the next step.
    const flow = flowFor(st.status);
    if (flow && st.status !== 'unconfigured' && (justSignedIn || (autoUnlock && st.status !== 'denied'))) {
      justSignedIn = false;
      runFlow(flow);
    }
    if (st.status === 'unlocked' || st.status === 'signedOut') justSignedIn = false;
  }

  slot.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const st = S.getState();
    switch (b.dataset.act) {
      case 'signin':
        if (st.status === 'unconfigured') runFlow(openUnconfiguredDialog);
        else doSignIn(b);
        break;
      case 'flow': runFlow(flowFor(st.status)); break;
      case 'retry': S.retry(); break;
      case 'menu': toggleMenu(); break;
    }
  });

  /* ----- account menu ----- */

  function toggleMenu() {
    const existing = slot.querySelector('.menu');
    if (existing) return closeMenu();
    const st = S.getState();
    const u = st.user;
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    if (st.local) return localMenu(menu);
    const status = st.status === 'unlocked'
      ? `<div class="menu-status"><span class="sync-dot" data-state="${syncState.state}"></span><span data-sync-text>${esc(syncText())}</span></div>`
      : '';
    menu.innerHTML = `
      <div class="menu-head">
        <p class="menu-name">${esc(u.name || u.email)}</p>
        ${u.name && u.email ? `<p class="menu-sub">${esc(u.email)}</p>` : ''}
        ${status}
      </div>
      ${st.status === 'denied' ? `
        <p class="menu-note">The database refused access for this account.</p>
        <button class="menu-item" role="menuitem" data-m="denied">${ICON.lock}Details</button>` : ''}
      ${st.status === 'unlocked' ? `
        <button class="menu-item" role="menuitem" data-m="backup">${ICON.download}Backup &amp; restore</button>
        <button class="menu-item" role="menuitem" data-m="passphrase">${ICON.key}Change passphrase</button>
        <button class="menu-item" role="menuitem" data-m="lock">${ICON.lock}Lock on this device</button>` : ''}
      <button class="menu-item" role="menuitem" data-m="signout">${ICON.logout}Sign out</button>`;
    showMenu(menu);
  }

  /* No account: the data is in this browser only. */
  function localMenu(menu) {
    menu.innerHTML = `
      <div class="menu-head">
        <p class="menu-name">On this device only</p>
        <div class="menu-status"><span class="sync-dot" data-state="local"></span><span>Not synced: kept in this browser</span></div>
      </div>
      ${isConfigured() ? `<button class="menu-item" role="menuitem" data-m="signin">${ICON.google}Sign in to sync</button>` : ''}
      <button class="menu-item" role="menuitem" data-m="backup">${ICON.download}Backup &amp; restore</button>
      <button class="menu-item" role="menuitem" data-m="local-info">${ICON.info}What this means</button>`;
    showMenu(menu);
  }

  function showMenu(menu) {
    slot.appendChild(menu);
    slot.querySelector('[data-act=menu]').setAttribute('aria-expanded', 'true');
    menu.querySelector('.menu-item').focus();

    menu.addEventListener('click', async e => {
      const item = e.target.closest('[data-m]');
      if (!item) return;
      closeMenu();
      if (item.dataset.m === 'signin') { const btn = slot.querySelector('[data-act=menu]'); if (btn) doSignIn(btn); }
      if (item.dataset.m === 'local-info') runFlow(openLocalDialog);
      if (item.dataset.m === 'passphrase') { if (await runFlow(openChangePassphraseDialog)) toast('Passphrase changed'); }
      if (item.dataset.m === 'backup') openBackupDialog();
      if (item.dataset.m === 'lock') { await S.lock(); toast('Locked. Your passphrase is needed again on this device.'); }
      if (item.dataset.m === 'signout') { await S.signOut(); toast('Signed out'); }
      if (item.dataset.m === 'denied') runFlow(openDeniedDialog);
    });
    setTimeout(() => document.addEventListener('click', outside), 0);
    document.addEventListener('keydown', onKey);
  }

  function closeMenu() {
    const menu = slot.querySelector('.menu');
    if (!menu) return;
    menu.remove();
    slot.querySelector('[data-act=menu]')?.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', outside);
    document.removeEventListener('keydown', onKey);
  }

  function outside(e) { if (!slot.contains(e.target)) closeMenu(); }
  function onKey(e) { if (e.key === 'Escape') { closeMenu(); slot.querySelector('[data-act=menu]')?.focus(); } }

  function syncText() {
    const base = SYNC_TEXT[syncState.state] || '';
    return syncState.pending && syncState.state !== 'synced' ? `${base} (${syncState.pending})` : base;
  }

  onSyncStatus(s => {
    syncState = s;
    const dot = slot.querySelector('[data-act=menu] .sync-dot');
    if (dot) {
      dot.dataset.state = s.state;
      dot.parentElement.title = syncText();
    }
    const menuDot = slot.querySelector('.menu .sync-dot');
    if (menuDot) menuDot.dataset.state = s.state;
    const txt = slot.querySelector('[data-sync-text]');
    if (txt) txt.textContent = syncText();
  });

  // "Use on this device only" on a tool's sign-in screen.
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-local-start]');
    if (!b) return;
    b.disabled = true;
    try { await S.useLocally(); } catch (err) { console.error(err); toast("This browser can't keep data here (private window?)."); b.disabled = false; }
  });

  addEventListener('ras:local-adopted', e => {
    const n = e.detail.moved;
    toast(`Moved ${n} ${n === 1 ? 'thing' : 'things'} from this device into your account`);
  });

  S.onChange(render);
  S.start();
  syncAppearance();
}

function localButton() {
  return `<button class="icon-btn" type="button" data-act="menu" aria-haspopup="menu" aria-expanded="false"
            aria-label="On this device only" title="${esc(SYNC_TEXT.local)}">${ICON.device}</button>`;
}

function avatarButton(u, sync) {
  const initial = esc((u.name || u.email || '?').trim().charAt(0).toUpperCase());
  const face = u.photo
    ? `<img class="avatar" src="${esc(u.photo)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="avatar-initial">${initial}</span>`;
  const dot = sync ? `<span class="sync-dot" data-state="${sync}"></span>` : '';
  return `<button class="icon-btn has-avatar" type="button" data-act="menu" aria-haspopup="menu" aria-expanded="false"
            aria-label="Account: ${esc(u.name || u.email)}" title="${esc(sync ? SYNC_TEXT[sync] : 'No access to data')}">${face}${dot}</button>`;
}

/* ----- phones: a tool's settings button joins the top bar ----- */

/* On phones the tab bar moves to the bottom and the add button floats above
   it (see style.css), so the tool's other buttons (settings) move up into
   the top bar instead of keeping a row of their own. They move back on
   wider screens. Their click handlers travel with them. */
function placeToolButtons() {
  const bar = document.querySelector('.toolbar:has(> .tabs)');
  const actions = document.querySelector('.topbar-actions');
  const slot = document.getElementById('account-slot');
  if (!bar || !actions || !slot) return;
  const buttons = [...bar.querySelectorAll(':scope > .icon-btn:not(.add-btn)')];
  if (!buttons.length) return;
  const phone = matchMedia('(max-width: 720px)');
  const place = () => {
    for (const b of buttons) {
      if (phone.matches) { b.classList.add('is-moved'); actions.insertBefore(b, slot); }
      else { b.classList.remove('is-moved'); bar.appendChild(b); }
    }
  };
  place();
  phone.addEventListener('change', place);
}

/* ----- command palette: Ctrl+K / ⌘K, or the search button ----- */

function mountPaletteKey() {
  const open = () => import('./palette.js').then(m => m.openPalette()).catch(e => console.error(e));
  const actions = document.querySelector('.topbar-actions');
  if (actions && !actions.querySelector('[data-act=palette]')) {
    const b = document.createElement('button');
    b.className = 'icon-btn';
    b.type = 'button';
    b.dataset.act = 'palette';
    b.setAttribute('aria-label', 'Go to or do something (Ctrl+K)');
    b.title = navigator.platform && /Mac|iP/.test(navigator.platform) ? 'Go to… (⌘K)' : 'Go to… (Ctrl+K)';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>';
    b.addEventListener('click', open);
    actions.insertBefore(b, actions.firstChild);
  }
  addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); open(); }
  });
}

/* ----- keep palette + custom colours in sync across devices ----- */

function syncAppearance() {
  const settings = openStore('settings');
  const pick = p => ({ style: p.style || 'rose', palette: p.palette, custom: p.custom || {} });
  let timer;

  settings.subscribe(items => {
    const remote = items.find(i => i.key === 'appearance');
    const local = T.read();
    if (!remote) {
      // Nothing synced yet: upload this device's choice if it isn't the default.
      if (!same(pick(local), { style: 'rose', palette: 'rose', custom: {} })) {
        settings.put('appearance', pick(local)).catch(err => console.warn('Could not save appearance', err));
      }
      return;
    }
    if (!T.PALETTES[remote.data.palette]) return;
    if (!remote.data.style) remote.data = { ...remote.data, style: T.PALETTES[remote.data.palette].style };
    if (!same(pick(local), pick(remote.data))) {
      T.save({ ...local, ...pick(remote.data) }, { source: 'sync' });
    }
  });

  window.addEventListener('ras:prefs', e => {
    const { source, prefs } = e.detail;
    if (source !== 'user' || S.getState().status !== 'unlocked') return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const remote = settings.get('appearance');
      if (remote && same(remote.data, pick(prefs))) return;
      settings.put('appearance', pick(prefs)).catch(err => console.warn('Could not save appearance', err));
    }, 800);
  });
}
