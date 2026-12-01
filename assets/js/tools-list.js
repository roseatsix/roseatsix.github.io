/* ==========================================================
   The tools on this site: the hub's cards and the command
   palette's "Go to" list both come from here.
   - status "soon" shows a muted card; "ready" makes it a link.
   - href is relative to the site root, e.g. "tools/journal/".
   ========================================================== */

/* Groups are areas of life, so a new tool has an obvious home. On wide
   screens they flow into columns; on phones each is a row of small tiles. */
export const GROUPS = [
  { id: 'everyday',  title: 'Day to day', tone: 'flower' },
  { id: 'money',     title: 'Money',      tone: 'sun' },
  { id: 'documents', title: 'Documents',  tone: 'leaf' },
  { id: 'learning',  title: 'Learning',   tone: 'flower' },
];

export const TOOLS = [
  { group: 'everyday', name: 'Journal', desc: 'Tasks, interstitial log, calendars, budget and habits.',
    href: 'tools/journal/', icon: 'journal', status: 'ready' },
  { group: 'everyday', name: 'Inbox', desc: 'Drop links, notes and photos in quickly; sort them later.',
    href: 'tools/inbox/', icon: 'inbox', status: 'ready' },
  { group: 'everyday', name: 'Home inventory', desc: 'What you own, where it lives.',
    href: 'tools/inventory/', icon: 'home', status: 'ready' },
  { group: 'learning', name: 'Lyrics', desc: 'Japanese from the songs you love: kana, furigana, meanings and the kanji they use.',
    href: 'tools/lyrics/', icon: 'music', status: 'ready' },
  { group: 'learning', name: 'Learn to code', desc: 'Case studies of how this site works, through its own code.',
    href: 'tools/learn/', icon: 'learn', status: 'ready' },

  { group: 'money', name: 'Bill splitter', desc: 'Split many receipts with friends, then settle up once.',
    href: 'tools/split/', icon: 'receipt', status: 'ready' },
  { group: 'money', name: 'Subscriptions', desc: 'Recurring payments and renewal dates.',
    href: 'tools/subscriptions/', icon: 'repeat', status: 'ready' },

  { group: 'documents', name: 'Document toolkit', desc: 'Merge, pages, compress, convert, and text from scans. Files stay on your device.',
    href: 'tools/documents/', icon: 'toolkit', status: 'ready' },
  { group: 'documents', name: 'Generate from DOCX', desc: 'Fill Word templates through a form, with formulas and history.',
    href: 'tools/generate/', icon: 'sparkdoc', status: 'ready' },
];

/* Line icons, 24×24, stroke-based */
export const ICONS = {
  journal:  '<path d="M6 3.5h11a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6z"/><path d="M6 3.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2"/><path d="M9.5 8h6M9.5 11.5h6M9.5 15h3.5"/>',
  home:     '<path d="M3.5 10.5 12 4l8.5 6.5"/><path d="M5.5 9v10.5h13V9"/><rect x="9.5" y="13" width="5" height="6.5" rx="1"/>',
  receipt:  '<path d="M6 3.5h12v17l-2.4-1.6-2.4 1.6-2.4-1.6-2.4 1.6L6 20.5z"/><path d="M9 8h6M9 11.5h6M9 15h3"/>',
  repeat:   '<path d="M4 11V9.5a3 3 0 0 1 3-3h12"/><path d="m16 3.5 3 3-3 3"/><path d="M20 13v1.5a3 3 0 0 1-3 3H5"/><path d="m8 20.5-3-3 3-3"/>',
  toolkit:  '<rect x="3.5" y="7" width="17" height="12.5" rx="2.5"/><path d="M9 7V5.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5.5V7"/><path d="M3.5 12.5h17"/><path d="M10.5 12.5v1.5h3v-1.5"/>',
  convert:  '<path d="M7 3.5h6l4 4V12"/><path d="M13 3.5v4h4"/><path d="M7 3.5a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h3"/><path d="M14 17h6"/><path d="m17.5 14.5 2.5 2.5-2.5 2.5"/>',
  compress: '<path d="M12 3v6"/><path d="m9 6 3 3 3-3"/><path d="M12 21v-6"/><path d="m9 18 3-3 3 3"/><path d="M4 12h16"/>',
  merge:    '<rect x="3.5" y="4" width="7" height="9" rx="1.5"/><rect x="13.5" y="4" width="7" height="9" rx="1.5"/><path d="M7 13v2.5a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V13"/><path d="M12 17.5V21"/>',
  extract:  '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5"/><path d="M12 11v6"/><path d="m9.5 14.5 2.5 2.5 2.5-2.5"/>',
  scan:     '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M8 9h8M8 12h8M8 15h5"/>',
  inbox:    '<path d="M4 13.5 6.5 5.5h11l2.5 8"/><path d="M4 13.5v4.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.5h-5a3 3 0 0 1-6 0z"/>',
  music:    '<path d="M9 18V5.5l10-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  learn:    '<path d="M8.5 8 4 12l4.5 4"/><path d="m15.5 8 4.5 4-4.5 4"/><path d="M13.5 5.5 10.5 18.5"/>',
  sparkdoc: '<path d="M13 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9.5"/><path d="M8.5 13h6M8.5 16.5h4"/><path d="M18 2.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z"/>',
};
