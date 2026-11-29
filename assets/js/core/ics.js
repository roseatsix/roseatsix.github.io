/* ==========================================================
   Calendar files (.ics, RFC 5545) for your phone's or computer's
   calendar app: subscription renewals and dated journal tasks.

   A static site can't serve a private live feed, so this makes a
   file to import. Each event has a stable UID, so importing a newer
   file updates events instead of doubling them (Apple Calendar,
   Google Calendar and Outlook all match on UID).
   The file is not encrypted: your calendar app keeps its own copy.
   ========================================================== */

const pad = n => String(n).padStart(2, '0');
const dateValue = ymd => ymd.replace(/-/g, '');
const nextDay = ymd => { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + 1)); return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}`; };
const stamp = (d = new Date()) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

/** Escape text for a property value. */
export const escText = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Fold lines longer than 75 octets (continuation lines start with a space). */
export function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '', size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; size = 0; }
    cur += ch; size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/**
 * events: [{ uid, date: 'YYYY-MM-DD', time?: 'HH:MM', minutes?: 30,
 *            title, description?, remind?: minutes before (all-day: from 09:00 the day before) }]
 */
export function makeCalendar(name, events, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//rose at six//calendar export//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escText(name)}`];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${stamp(now)}`);
    if (e.time) {
      const [h, m] = e.time.split(':').map(Number);
      const end = h * 60 + m + (e.minutes || 30);
      const endDay = end >= 1440;
      // floating local time: shows at that clock time wherever you are
      lines.push(`DTSTART:${dateValue(e.date)}T${pad(h)}${pad(m)}00`);
      lines.push(`DTEND:${endDay ? nextDay(e.date) : dateValue(e.date)}T${pad(Math.floor(end % 1440 / 60))}${pad(end % 60)}00`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${dateValue(e.date)}`, `DTEND;VALUE=DATE:${nextDay(e.date)}`, 'TRANSP:TRANSPARENT');
    }
    lines.push(`SUMMARY:${escText(e.title)}`);
    if (e.description) lines.push(`DESCRIPTION:${escText(e.description)}`);
    if (e.remind != null) {
      const before = e.time ? e.remind : 15 * 60;   // all-day: 09:00 the day before
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escText(e.title)}`, `TRIGGER:-PT${before}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Hand the file to the browser (on phones this offers "Add to Calendar"). */
export function downloadCalendar(filename, text) {
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
