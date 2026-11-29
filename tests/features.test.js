import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCalendar, fold, escText } from '../assets/js/core/ics.js';
import { fromText } from '../tools/inbox/items.js';
import * as SM from '../tools/subscriptions/model.js';
import * as J from '../tools/journal/model.js';
const { duePayments } = SM;

test('calendar file: all-day and timed events, escaping, reminders', () => {
  const ics = makeCalendar('Tasks', [
    { uid: 'a@x', date: '2026-12-31', title: 'Pay rent, flat; 2', remind: 0 },
    { uid: 'b@x', date: '2026-12-01', time: '23:45', minutes: 30, title: 'Call', remind: 30 },
  ], new Date(Date.UTC(2026, 10, 29, 8, 0, 0)));
  const lines = ics.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20261231'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20270101'), 'all-day ends the next day, across a year');
  assert.ok(lines.includes('SUMMARY:Pay rent\\, flat\\; 2'));
  assert.ok(lines.includes('DTSTART:20261201T234500'));
  assert.ok(lines.includes('DTEND:20261202T001500'), 'a timed event past midnight ends the next day');
  assert.ok(lines.includes('TRIGGER:-PT900M'), 'all-day: 09:00 the day before');
  assert.ok(lines.includes('TRIGGER:-PT30M'));
  assert.ok(lines.includes('DTSTAMP:20261129T080000Z'));
  assert.equal(lines.filter(l => l === 'BEGIN:VEVENT').length, 2);
});

test('calendar lines are folded at 75 bytes, even with multi-byte text', () => {
  const long = 'SUMMARY:' + 'Langganan bulanan — '.repeat(10);
  const folded = fold(long);
  for (const l of folded.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75);
  assert.equal(folded.split('\r\n').map((l, i) => (i ? l.slice(1) : l)).join(''), long);
  assert.equal(escText('a\nb\\c'), 'a\\nb\\\\c');
});

test('inbox: text and links', () => {
  assert.deepEqual(fromText('  buy milk '), { kind: 'text', text: 'buy milk' });
  assert.deepEqual(fromText('read this https://example.com/a?b=1).'), { kind: 'link', url: 'https://example.com/a?b=1', text: 'read this ).' });
  assert.equal(fromText('   '), null);
});

test('subscription payments due since logging was switched on', () => {
  J.setItems([]);
  SM.setItems([
    { key: 'config', data: { autoLog: '2026-11-10' } },
    { key: 'sub:n', data: { name: 'Netflix', price: 54000, cycle: { every: 1, unit: 'months' }, anchor: '2026-01-15', status: 'active' } },
    { key: 'sub:s', data: { name: 'Spotify', price: 60000, cycle: { every: 1, unit: 'months' }, anchor: '2026-01-05', status: 'active', split: { mode: 'equal', count: 3 } } },
    { key: 'sub:w', data: { name: 'Weekly box', price: 100000, cycle: { every: 1, unit: 'weeks' }, anchor: '2026-11-02', status: 'active', logged: { '2026-11-16': true } } },
    { key: 'sub:p', data: { name: 'Paused', price: 1, cycle: { every: 1, unit: 'months' }, anchor: '2026-11-12', status: 'paused' } },
  ]);
  const due = duePayments('2026-11-29');
  const got = due.map(p => [p.sub.id, p.date, p.entry.amount, p.key]).sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  assert.deepEqual(got, [
    ['n', '2026-11-15', 54000, 'log:sub-n-2026-11-15'],
    ['w', '2026-11-23', 100000, 'log:sub-w-2026-11-23'],   // 16th already logged by hand; 9th was before switching on
  ]);
  assert.equal(due[0].entry.spendCat, 'bills');
  assert.equal(due[0].entry.cat, 'spending');
  // Spotify's next payment is 2026-12-05: nothing yet. Then, your share is logged.
  const dec = duePayments('2026-12-05').find(p => p.sub.id === 's');
  assert.equal(dec.entry.amount, 20000);
});

test('no payments are logged while it is switched off', () => {
  SM.setItems([{ key: 'sub:n', data: { name: 'N', price: 1, cycle: { every: 1, unit: 'months' }, anchor: '2026-11-01', status: 'active' } }]);
  assert.deepEqual(duePayments('2026-11-29'), []);
});
