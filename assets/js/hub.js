/* ==========================================================
   rose at six — hub page
   To add a tool: add an entry to TOOLS in tools-list.js.
   - status "soon" shows a muted card; "ready" makes it a link.
   - href is relative to the site root, e.g. "tools/journal/".
   ========================================================== */


import { mountThemeControls } from './ui/theme-controls.js';
import { GROUPS, TOOLS, ICONS } from './tools-list.js';

function svgIcon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

function renderTools() {
  const root = document.getElementById('tool-groups');
  const frag = document.createDocumentFragment();

  for (const group of GROUPS) {
    const tools = TOOLS.filter(t => t.group === group.id);
    if (!tools.length) continue;

    const section = document.createElement('section');
    section.className = `group tone-${group.tone}`;
    section.setAttribute('aria-labelledby', `g-${group.id}`);

    const ready = tools.filter(t => t.status === 'ready').length;
    section.innerHTML = `
      <div class="group-head">
        <svg aria-hidden="true"><use href="#blossom"/></svg>
        <h2 class="group-title" id="g-${group.id}">${group.title}</h2>
        ${ready < tools.length ? `<span class="group-count">${ready ? `${ready} of ${tools.length} ready` : `${tools.length} planned`}</span>` : ''}
      </div>
      <div class="grid"></div>`;

    const grid = section.querySelector('.grid');
    for (const tool of tools) {
      const isReady = tool.status === 'ready';
      const el = document.createElement(isReady ? 'a' : 'div');
      el.className = `card${isReady ? '' : ' is-soon'}`;
      if (isReady) el.href = tool.href;
      else el.setAttribute('aria-disabled', 'true');
      el.innerHTML = `
        <span class="card-icon">${svgIcon(tool.icon)}</span>
        <span class="card-body">
          <span class="card-top">
            <h3 class="card-title">${tool.name}</h3>
            ${isReady ? '' : '<span class="tag">Soon</span>'}
          </span>
          <p class="card-desc">${tool.desc}</p>
        </span>`;
      grid.appendChild(el);
    }
    frag.appendChild(section);
  }
  root.replaceChildren(frag);
}

function renderGreeting() {
  const now = new Date();
  const h = now.getHours();
  const greeting =
    h < 5  ? 'Still up?' :
    h < 12 ? 'Good morning' :
    h < 17 ? 'Good afternoon' :
    h < 21 ? 'Good evening' : 'Good night';

  document.getElementById('greeting').textContent = greeting;
  document.getElementById('today').textContent = now.toLocaleDateString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long',
  });
}

renderGreeting();
renderTools();
showRecaptchaNotice();
mountThemeControls();
// Load sign-in separately, so a problem there can never blank the hub.
import('./ui/header.js')
  .then(m => { m.mountHeader(); showInventoryBadge(); showInboxBadge(); import('./hub-today.js').then(t => t.mountToday()); import('./hub-search.js').then(s => s.mountSearch()); })
  .catch(err => {
    console.error('Sign-in failed to load', err);
    const slot = document.getElementById('account-slot');
    if (slot) slot.innerHTML = '<span class="chip" title="Sign-in failed to load. See the browser console.">Sign-in unavailable</span>';
  });

/* Show how many things wait in the inbox, on its card. */
async function showInboxBadge() {
  try {
    const { openStore } = await import('./core/store.js');
    const card = document.querySelector('a.card[href="tools/inbox/"]');
    if (!card) return;
    openStore('inbox').subscribe(list => {
      const n = list.filter(i => i.key.startsWith('in:') && !i.data.sorted).length;
      let badge = card.querySelector('.card-badge');
      if (!n) { badge?.remove(); return; }
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'tag card-badge';
        card.querySelector('.card-top').appendChild(badge);
      }
      badge.textContent = `${n} to sort`;
      badge.dataset.n = n;
    });
  } catch (e) { console.warn('Inbox badge unavailable', e); }
}

/* Show replacements that are due on the inventory card (once unlocked). */
async function showInventoryBadge() {
  try {
    const [{ openStore }, IM] = await Promise.all([import('./core/store.js'), import('../../tools/inventory/model.js')]);
    const card = document.querySelector('a.card[href="tools/inventory/"]');
    if (!card) return;
    openStore('inventory').subscribe(list => {
      IM.setItems(list);
      const due = IM.attention(IM.today(), 7).length;
      let badge = card.querySelector('.card-badge');
      if (!due) { badge?.remove(); return; }
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'tag card-badge';
        card.querySelector('.card-top').appendChild(badge);
      }
      badge.textContent = `${due} need attention`;
      badge.dataset.n = due;
    });
  } catch (e) { console.warn('Inventory badge unavailable', e); }
}

/* Required wording when the reCAPTCHA badge is hidden (see style.css). */
async function showRecaptchaNotice() {
  try {
    const { appCheckOn } = await import('./core/firebase.js');
    if (!appCheckOn()) return;
    const p = document.createElement('p');
    p.className = 'footer-note';
    p.innerHTML = 'Sign-in is protected by reCAPTCHA; the Google <a href="https://policies.google.com/privacy" rel="noopener">Privacy Policy</a> and <a href="https://policies.google.com/terms" rel="noopener">Terms of Service</a> apply.';
    document.querySelector('.footer')?.appendChild(p);
  } catch (e) {}
}
