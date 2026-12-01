/* Home inventory: many things at once. Catalogue a spot (type one
   thing after another), and Items → Select (move, re-categorise,
   delete). */

import { openDialog, esc, toast, busy } from '../../assets/js/ui/dom.js';
import { ICONS } from './views.js';
import { parseLine, guessCategory, findSame, mergeInto } from './quick.js';
import * as M from './model.js';
import { openItemDialog } from './dialogs.js';
import { save, remove, addSpot } from './common.js';

/* ---------- Catalogue a spot: many things, one after another ---------- */

const LAST_SPOT = 'ras-inventory-last-spot';
const readLast = () => { try { return JSON.parse(localStorage.getItem(LAST_SPOT) || 'null') || {}; } catch (e) { return {}; } };
const saveLast = v => { try { localStorage.setItem(LAST_SPOT, JSON.stringify(v)); } catch (e) { /* ignore */ } };

/**
 * Pick the room and spot once, then type a name and press Enter for each
 * thing there (or paste a list, one per line). Each is saved straight away,
 * with its quantity read from what you typed ("pens x5") and its category
 * guessed; details can wait.
 */
export function openSpotSession(start = {}) {
  const cfg = M.config();
  const rooms = M.activeList(cfg.rooms);
  const cats = M.activeList(cfg.categories);
  const last = readLast();
  let room = start.room || (cfg.rooms[last.room] ? last.room : (rooms[0] && rooms[0].id) || '');
  let spotId = start.spotId !== undefined ? start.spotId : (room === last.room ? last.spotId || '' : '');
  const chosen = !!start.room || !!last.room;   // ask where only the first time
  // this session's rows: { key, name, qty, category, created, startQty }
  // created: a new item; otherwise more of one that was already there (startQty is what it had)
  const added = [];
  const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
  const GO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13"/><path d="m13 7 5 5-5 5"/></svg>';
  const SCAN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M8 8v8M11 8v8M14 8v8M17 8v8"/></svg>';
  let pending = null;   // a scanned barcode waiting for its name: { code, category }
  const CARET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';

  return openDialog({
    label: 'Catalogue a spot',
    render(el, close) {
      const spotOpts = () => `<option value="">Anywhere in the room</option>${M.roomSpots(room).map(sp => `<option value="${sp.id}" ${sp.id === spotId ? 'selected' : ''}>${esc(sp.name)}</option>`).join('')}<option value="__new">New spot…</option>`;
      const spotName = () => (spotId && (M.roomSpots(room).find(sp => sp.id === spotId) || {}).name) || '';
      const whereText = () => [M.room(room).name, spotName()].filter(Boolean).join(' › ');
      el.innerHTML = `
        <h2 class="i-q-title">Catalogue a spot</h2>
        <button type="button" class="i-q-where" data-q="where" aria-expanded="${!chosen}">${ICONS.pin}<span data-where>${esc(whereText())}</span>${CARET}</button>
        <div class="i-q-pick" ${chosen ? 'hidden' : ''}>
          <select class="input" data-q="room" aria-label="Room">${rooms.map(r => `<option value="${r.id}" ${r.id === room ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
          <select class="input" data-q="spot" aria-label="Spot">${spotOpts()}</select>
          <div class="i-q-newspot" hidden><input class="input" data-q="newspot" placeholder="New spot, e.g. Table 1" maxlength="40" aria-label="New spot name"><button class="btn btn-ghost btn-sm" type="button" data-q="addspot">Add</button></div>
        </div>
        <form class="i-q-form" autocomplete="off">
          <input class="i-q-in" placeholder="Type a thing, e.g. pens x5" aria-label="Thing to add (paste a list to add many)" enterkeyhint="send" autocapitalize="sentences">
          <button class="i-q-scan" type="button" data-q="scan" aria-label="Scan a barcode" title="Scan a barcode">${SCAN}</button>
          <button class="i-q-go" type="submit" aria-label="Add">${GO}</button>
        </form>
        <p class="i-q-status" hidden aria-live="polite"></p>
        <section class="i-q-added" hidden>
          <h3 class="i-q-head"><span>Added</span><span data-count></span></h3>
          <ul class="i-q-list"></ul>
        </section>
        <div class="i-q-foot"><button class="btn btn-text" type="button" data-q="details">Use the full form</button><button class="btn btn-primary" type="button" data-q="done">Done</button></div>`;

      const $ = sel => el.querySelector(sel);
      const input = $('.i-q-in');
      const list = $('.i-q-list');
      const catSelect = (k, cur) => `<select class="i-q-cat" data-cat="${k}" aria-label="Category">${['', ...cats.map(c => c.id)].map(id => `<option value="${id}" ${id === cur ? 'selected' : ''}>${id ? esc(M.category(id).name) : 'No category'}</option>`).join('')}</select>`;
      const draw = () => {
        $('[data-where]').textContent = whereText();
        $('.i-q-added').hidden = !added.length;
        $('[data-count]').textContent = added.length || '';
        list.innerHTML = added.map(a => `
          <li data-key="${a.key}">
            <span class="i-q-name">${esc(a.name)}${a.qty > 1 ? `<span class="i-q-qty">×${a.qty}</span>` : ''}${!a.created ? `<span class="i-q-more">+${a.qty - a.startQty}</span>` : ''}</span>
            <span class="i-q-catwrap ${a.category ? '' : 'is-none'}">${catSelect(a.key, a.category)}</span>
            <button class="i-q-undo" type="button" data-undo="${a.key}" aria-label="Remove ${esc(a.name)}">${X}</button>
          </li>`).join('');
      };
      const remember = () => saveLast({ room, spotId });
      const togglePick = open => { $('.i-q-pick').hidden = !open; $('[data-q=where]').setAttribute('aria-expanded', String(open)); };

      const status = text => { const p = $('.i-q-status'); p.textContent = text || ''; p.hidden = !text; };
      const addLines = async (text, extra = {}) => {
        const lines = String(text).split(/\r?\n/).map(parseLine).filter(Boolean);
        if (!lines.length) return;
        const spot = spotName();
        const known = M.allItems().map(i => ({ name: i.name, category: i.category })).concat(added);
        const barcode = lines.length === 1 ? extra.barcode || '' : '';
        for (const { name, qty } of lines) {
          // already here (from before, or earlier in this session)? then there's just more of it
          const same = findSame(M.allItems(), name, room, spotId, barcode);
          const row = same ? added.find(x => x.key === 'item:' + same.id) : null;
          if (same) {
            const key = 'item:' + same.id;
            const cur = M.clone(M.get(key));
            const before = Number(cur.qty) || 1;
            cur.qty = before + qty;
            if (barcode && !cur.barcode) cur.barcode = barcode;
            await save(key, cur);
            if (row) { row.qty = cur.qty; added.splice(added.indexOf(row), 1); added.unshift(row); }
            else added.unshift({ key, name: cur.name, qty: cur.qty, category: cur.category || '', created: false, startQty: before });
            continue;
          }
          const key = 'item:' + M.newId();
          const category = (extra.category && cats.some(c => c.id === extra.category) ? extra.category : '') || guessCategory(name, known, cats.map(c => c.id));
          await save(key, { name, qty, category, room, spotId: spotId || null, spot, ...(barcode ? { barcode } : {}), status: 'owned', acquired: null, replace: null, lastReplaced: null,
            price: null, notes: '', link: '', condition: 'good', lastUsed: null, sentimental: false, createdAt: Date.now() });
          const a = { key, name, qty, category, created: true, startQty: 0 };
          added.unshift(a); known.push(a);
        }
        remember();
        togglePick(false);
        draw();
      };

      $('.i-q-form').addEventListener('submit', async e => {
        e.preventDefault();
        const text = input.value;
        if (!text.trim()) return;
        const scanned = pending;
        pending = null; status('');
        input.value = '';
        input.focus();
        try { await addLines(text, scanned ? { barcode: scanned.code, category: scanned.category } : {}); }
        catch (err) { input.value = text; pending = scanned; }
      });
      // pasting a list adds every line
      input.addEventListener('paste', e => {
        const text = e.clipboardData.getData('text/plain');
        if (!/\n/.test(text.trim())) return;
        e.preventDefault();
        addLines(text).catch(() => {});
      });
      el.addEventListener('change', async e => {
        const t = e.target;
        if (t.dataset.q === 'room') {
          room = t.value; spotId = '';
          $('[data-q=spot]').innerHTML = spotOpts();
          $('.i-q-newspot').hidden = true; remember(); draw();
        } else if (t.dataset.q === 'spot') {
          if (t.value === '__new') { $('.i-q-newspot').hidden = false; $('[data-q=newspot]').focus(); return; }
          spotId = t.value; $('.i-q-newspot').hidden = true; remember(); draw(); togglePick(false); input.focus();
        } else if (t.dataset.cat) {
          const a = added.find(x => x.key === t.dataset.cat);
          const cur = M.clone(M.get(a.key));
          if (!cur) return;
          a.category = cur.category = t.value;
          t.parentElement.classList.toggle('is-none', !t.value);
          await save(a.key, cur);
        }
      });
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target.dataset.q === 'newspot') { e.preventDefault(); $('[data-q=addspot]').click(); }
      });
      el.addEventListener('click', async e => {
        const q = e.target.closest('[data-q]')?.dataset.q;
        const undo = e.target.closest('[data-undo]');
        if (undo) {
          const i = added.findIndex(x => x.key === undo.dataset.undo);
          if (i >= 0) {
            const a = added[i];
            if (a.created) await remove(a.key);
            else { const cur = M.clone(M.get(a.key)); if (cur) { cur.qty = a.startQty; await save(a.key, cur); } }   // only take back what was added now
            added.splice(i, 1); draw(); input.focus();
          }
          return;
        }
        if (q === 'where') { togglePick($('.i-q-pick').hidden); return; }
        if (q === 'scan') { scan(); return; }
        if (q === 'addspot') {
          const name = $('[data-q=newspot]').value.trim();
          if (!name) { $('[data-q=newspot]').focus(); return; }
          const same = M.roomSpots(room).find(sp => sp.name.toLowerCase() === name.toLowerCase());
          spotId = same ? same.id : await addSpot(room, name);
          $('[data-q=spot]').innerHTML = spotOpts();
          $('.i-q-newspot').hidden = true; $('[data-q=newspot]').value = '';
          remember(); draw(); togglePick(false); input.focus();
        }
        if (q === 'details') { close(); openItemDialog(null, { room, spotId: spotId || null, spot: spotName() }); }
        if (q === 'done') close();
      });
      /* barcodes: known ones (scanned before, anywhere in the house) go straight in;
         new ones are looked up, or named once and remembered */
      const scan = async () => {
        let code;
        try { code = await (await import('../../assets/js/scan/barcode.js')).openScanner({ title: 'Scan a barcode' }); }
        catch (err) { toast(err.message || "The scanner couldn't start."); return; }
        if (!code) { input.focus(); return; }
        const known = M.allItems().find(i => i.barcode === code && i.name);
        if (known) {
          await addLines(known.name, { barcode: code, category: known.category });
          status('');
          input.focus();
          return;
        }
        const P = await import('../../assets/js/scan/product.js');
        status(P.isProductCode(code) && navigator.onLine !== false ? 'Looking it up…' : '');
        const hit = navigator.onLine !== false ? await P.lookupProduct(code) : null;
        pending = { code, category: hit ? ({ food: 'pantry', beauty: 'care' })[hit.kind] || '' : '' };
        input.value = hit ? hit.name : '';
        // one short line, gone once it's added
        status(hit ? 'Found online. Check the name, press Enter.'
          : P.isProductCode(code) ? 'New barcode: type its name once.' : 'Type a name for this code.');
        input.focus();
        if (hit) input.select();
      };

      draw();
      setTimeout(() => (chosen ? input : $('[data-q=room]')).focus(), 50);
    },
  }).then(() => { if (added.length) toast(`${added.length} ${added.length === 1 ? 'thing' : 'things'} added`); });
}

/* ---------- many at once (Items → Select) ---------- */

const plural2 = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Move things to another room and spot. Something already there under the
    same name gets the quantity instead (like adding it again). */
export function openBulkMove(ids) {
  const cfg = M.config();
  const rooms = M.activeList(cfg.rooms);
  const last = readLast();
  let room = cfg.rooms[last.room] ? last.room : (rooms[0] && rooms[0].id) || '';
  let spotId = room === last.room ? last.spotId || '' : '';
  return openDialog({
    label: 'Move',
    render(el, close) {
      const spotOpts = () => `<option value="">Anywhere in the room</option>${M.roomSpots(room).map(sp => `<option value="${sp.id}" ${sp.id === spotId ? 'selected' : ''}>${esc(sp.name)}</option>`).join('')}<option value="__new">New spot…</option>`;
      el.innerHTML = `
        <h2>Move ${plural2(ids.length, 'thing', 'things')}</h2>
        <div class="i-q-pick">
          <select class="input" data-m="room" aria-label="Room">${rooms.map(r => `<option value="${r.id}" ${r.id === room ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
          <select class="input" data-m="spot" aria-label="Spot">${spotOpts()}</select>
          <div class="i-q-newspot" hidden><input class="input" data-m="newspot" placeholder="New spot, e.g. Box 3" maxlength="40" aria-label="New spot name"></div>
        </div>
        <p class="hint">Anything already there with the same name is combined into one.</p>
        <div class="dialog-actions"><button class="btn btn-ghost" type="button" data-m="cancel">Cancel</button><button class="btn btn-primary" type="button" data-m="go">Move here</button></div>`;
      const $ = s => el.querySelector(s);
      el.addEventListener('change', e => {
        if (e.target.dataset.m === 'room') { room = e.target.value; spotId = ''; $('[data-m=spot]').innerHTML = spotOpts(); $('.i-q-newspot').hidden = true; }
        if (e.target.dataset.m === 'spot') {
          const isNew = e.target.value === '__new';
          $('.i-q-newspot').hidden = !isNew;
          if (isNew) $('[data-m=newspot]').focus(); else spotId = e.target.value;
        }
      });
      $('[data-m=cancel]').addEventListener('click', () => close(false));
      $('[data-m=go]').addEventListener('click', async e => {
        if ($('[data-m=spot]').value === '__new') {
          const name = $('[data-m=newspot]').value.trim();
          if (!name) { $('[data-m=newspot]').focus(); return; }
          const same = M.roomSpots(room).find(sp => sp.name.toLowerCase() === name.toLowerCase());
          spotId = same ? same.id : await addSpot(room, name);
        }
        const spot = spotId ? (M.roomSpots(room).find(sp => sp.id === spotId) || {}).name || '' : '';
        let merged = 0;
        await busy(e.currentTarget, 'Moving…', async () => {
          for (const id of ids) {
            const key = 'item:' + id;
            const cur = M.clone(M.get(key));
            if (!cur) continue;
            const others = M.allItems().filter(i => i.id !== id);
            const same = findSame(others, cur.name, room, spotId, cur.barcode || '');
            if (same) {
              await save('item:' + same.id, mergeInto(M.get('item:' + same.id), cur));
              await remove(key);
              merged++;
            } else {
              cur.room = room; cur.spotId = spotId || null; cur.spot = spot;
              await save(key, cur);
            }
          }
        });
        saveLast({ room, spotId });
        toast(`Moved ${plural2(ids.length, 'thing', 'things')} to ${[M.room(room).name, spot].filter(Boolean).join(' › ')}${merged ? `, ${merged} combined` : ''}`);
        close(true);
      });
    },
  });
}

export function openBulkCategory(ids) {
  const cats = M.activeList(M.config().categories);
  return openDialog({
    label: 'Change category',
    render(el, close) {
      el.innerHTML = `
        <h2>Category for ${plural2(ids.length, 'thing', 'things')}</h2>
        <ul class="nav-list i-cat-pick">${cats.map(c => `<li><button type="button" class="nav-item" data-c="${c.id}"><span class="nav-item-main"><span class="nav-item-name">${esc(c.name)}</span></span></button></li>`).join('')}</ul>
        <div class="dialog-actions"><button class="btn btn-ghost" type="button" data-c-cancel>Cancel</button></div>`;
      el.querySelector('[data-c-cancel]').addEventListener('click', () => close(false));
      el.querySelector('.i-cat-pick').addEventListener('click', async e => {
        const b = e.target.closest('[data-c]');
        if (!b) return;
        for (const id of ids) {
          const cur = M.clone(M.get('item:' + id));
          if (cur && cur.category !== b.dataset.c) { cur.category = b.dataset.c; await save('item:' + id, cur); }
        }
        toast(`${plural2(ids.length, 'thing', 'things')} now in ${M.category(b.dataset.c).name}`);
        close(true);
      });
    },
  });
}

export function openBulkDelete(ids) {
  return openDialog({
    label: 'Delete',
    render(el, close) {
      el.innerHTML = `
        <h2>Delete ${plural2(ids.length, 'thing', 'things')}?</h2>
        <p>They disappear from every device. If they've left the house and you'd like to remember them, use <strong>Declutter → Let go</strong> instead.</p>
        <div class="dialog-actions"><button class="btn btn-ghost" type="button" data-d="cancel">Cancel</button><button class="btn btn-primary erase-btn" type="button" data-d="go">Delete</button></div>`;
      el.querySelector('[data-d=cancel]').addEventListener('click', () => close(false));
      el.querySelector('[data-d=go]').addEventListener('click', async e => {
        await busy(e.currentTarget, 'Deleting…', async () => { for (const id of ids) await remove('item:' + id); });
        toast(`Deleted ${plural2(ids.length, 'thing', 'things')}`);
        close(true);
      });
    },
  });
}
