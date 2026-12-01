/* Home inventory: saving, shared by the dialogs. */

import { toast } from '../../assets/js/ui/dom.js';
import * as M from './model.js';

let store = null;
export function useStore(s) { store = s; }

export const save = (key, data) => store.put(key, data).catch(err => { toast("Couldn't save. " + (err.message || '')); throw err; });
export const remove = key => store.remove(key).catch(err => { toast("Couldn't delete. " + (err.message || '')); throw err; });

export function confirmButton(btn, label, fn) {
  btn.addEventListener('click', () => {
    if (btn.dataset.armed) return fn();
    btn.dataset.armed = '1';
    const old = btn.innerHTML;
    btn.textContent = label;
    setTimeout(() => { delete btn.dataset.armed; btn.innerHTML = old; }, 3000);
  });
}

export const saveConfig = async mutate => {
  const stored = M.clone(M.get('config')) || {};
  mutate(stored);
  await save('config', stored);
};

/** Add a spot to a room; returns its id. */
export async function addSpot(roomId, name) {
  const sid = M.newId();
  const r = M.config().rooms[roomId];
  const order = Math.max(0, ...Object.values((r && r.spots) || {}).map(x => x.order ?? 0)) + 1;
  await saveConfig(c => {
    const cur = { ...M.config().rooms[roomId] };
    delete cur.id;
    c.rooms = { ...(c.rooms || {}), [roomId]: { ...cur, spots: { ...(cur.spots || {}), [sid]: { name, order } } } };
  });
  return sid;
}
