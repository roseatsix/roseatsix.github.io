/* ==========================================================
   Subscription payments → journal spending, automatically.

   When it's switched on (Subscription settings → "Log payments in
   my journal"), every billing date from that day on is logged as a
   spending entry on its day, so the journal's budget counts it.
   Turned on: config.autoLog = "YYYY-MM-DD" (the day it was turned on).

   Each logged date is marked on the subscription (sub.logged[date],
   the same mark the journal's "Log payment" button sets), so nothing
   is logged twice, and an entry you delete stays deleted. The entry's
   key comes from the subscription and the date, so two devices
   logging the same payment write the same entry.

   Runs on the hub, the journal and the subscriptions page.
   ========================================================== */

import * as S from '../../assets/js/core/session.js';
import { openStore } from '../../assets/js/core/store.js';
import * as SM from './model.js';
import * as J from '../journal/model.js';



let started = false;
let running = false;

export function startAutoLog() {
  if (started) return;
  started = true;
  const subs = openStore('subscriptions');
  const journal = openStore('journal');

  const work = async () => {
    await Promise.all([subs.ready(), journal.ready()]);
    SM.setItems(subs.items());
    J.setItems(journal.items());
    const bySub = new Map();
    for (const p of SM.duePayments()) {
      await journal.put(p.key, p.entry);
      if (!bySub.has(p.sub.id)) bySub.set(p.sub.id, []);
      bySub.get(p.sub.id).push(p.date);
    }
    for (const [id, dates] of bySub) {
      const cur = SM.clone(SM.get('sub:' + id));
      if (!cur) continue;
      cur.logged = { ...(cur.logged || {}), ...Object.fromEntries(dates.map(d => [d, true])) };
      await subs.put('sub:' + id, cur);
    }
  };

  const run = async () => {
    if (running || S.getState().status !== 'unlocked') return;
    running = true;
    try {
      // With several tabs open, one does it (the others would write the same items at once).
      if (navigator.locks) await navigator.locks.request('ras-autolog', { ifAvailable: true }, lock => (lock ? work() : null));
      else await work();
    } catch (e) {
      console.warn('Logging subscription payments failed; will try again', e);
    } finally {
      running = false;
    }
  };

  S.onChange(st => { if (st.status === 'unlocked') run(); });
  subs.subscribe(() => setTimeout(run, 0));               // settings changed, or a new subscription
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') run(); });
  setInterval(run, 60 * 60 * 1000);                        // a payment due later today, with the tab left open
}
