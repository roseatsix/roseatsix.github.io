# rose at six

A personal hub of everyday tools, hosted on GitHub Pages, with Google
sign-in and end-to-end encrypted, item-level sync across devices.

**Setting up sign-in and sync:** see [SETUP.md](SETUP.md).

## Layout

- `index.html`: the hub (main page)
- `assets/css/style.css`: shared styles; colours are mixed from a few palette values
- `assets/js/theme-boot.js`: palettes, light/dark mode, custom colours
- `assets/js/hub.js`: the hub; `assets/js/tools-list.js` is the tool list (add a tool to `TOOLS`)
- `assets/js/config.js`: Firebase connection settings
- `assets/js/core/`: encryption, sign-in/vault session, item-level sync store
- `assets/js/ui/`: shared header, account menu, dialogs, appearance panel, command palette (`palette.js`, Ctrl+K)
- `assets/js/core/ics.js`: calendar files (subscription renewals, dated tasks)
- `firestore.rules`: database rules (owner-only, append-only history)
- `tools/journal/`: tasks, interstitial log, week/month/year calendars with holidays and events, budget, activity, habits
- `tools/inventory/`: home inventory (items, rooms, replacements, declutter suggestions, wishlist).
  The + button opens "Catalogue a spot": pick a room and spot once, then type a thing and
  press Enter (or paste a list). Quantities ("pens x5", "3 gunting") and categories are
  worked out in `quick.js` (learnt from your own items first, then common English and
  Indonesian words); details can be added later. Typing something already catalogued in
  that room and spot (in the quick dialog or the full form) adds to its quantity instead of
  making a duplicate; details from the full form fill only what the item didn't have yet.
  Items → Select picks many things to move (combining with same-named things there),
  re-categorise or delete together.
- `tools/subscriptions/`: subscriptions (price changes, shared plans, renewals)
- `tools/split/`: bill splitter (many receipts, by-item splits, settle up, share picture)
- `tools/documents/`: document toolkit (merge, pages, compress, convert, text & OCR), all in the browser
- `assets/vendor/`: pdf-lib, pdf.js, JSZip, Tesseract (OCR) with English and Indonesian data, and zxing-wasm (barcodes)
- `tools/generate/`: Generate from DOCX (templates with `{{placeholders}}`, form, formulas, history)
- `tools/inbox/`: Inbox (paste, photo, Android share target; sort into task, log or wishlist)
- `tools/learn/`: Learn (case studies of how this site works, through its real code)
- `tools/lyrics/`: Lyrics (Japanese from your songs: hiragana and katakana with romaji that fades as you learn them, furigana, tap a word for meanings and kanji, kanji ranked by your songs, saved words and practice)
- `tools/<name>/`: each further tool gets its own folder
- `scripts/build.mjs`: writes the offline file list into `sw.js` and the security policy into every page
- `tests/`: `npm test` (no dependencies; Node 22). Runs on every push and before each deploy

## Offline

`sw.js` (service worker) keeps a copy of the site so it opens without a
connection: pages load from the network first and fall back to the saved
copy. The OCR engine and language files (~16 MB) sit in a cache of their
own that survives updates; they're saved in the background (only the engine
build this browser uses), so scanning works offline from the start.

After adding or removing files, run `node scripts/build.mjs` (the tests fail
until you do). It rewrites the file lists in `sw.js` and each page's
Content-Security-Policy. The deploy runs it with `--release`, which stamps
`VERSION` with a hash of the files, so caches change exactly when files do.
When adding a new tool, also add its store name to `KNOWN_STORES` in
`assets/js/core/backup.js`.

## Security policy

Every page has a `Content-Security-Policy` `<meta>` tag listing where code may
load from and connect to (this site, Google sign-in and Firestore, reCAPTCHA,
the two holiday sources). Inline scripts and `onclick=""` attributes don't run,
so use `addEventListener`. A tool that needs a new server: add it in
`policy()` in `scripts/build.mjs` and run the script. Learn's practice runner
marks its frame's scripts with a nonce (the frame is sandboxed).

## Tests

`npm test` runs `tests/*.test.js` with Node's built-in runner: receipt
samples (`tests/receipts/*.txt` and `expected.json`; add a scan's text there
when you fix a misread), sync merging, encryption, the Generate engine,
calendar files, subscription payments to log, that `sw.js` and page
policies are current, that local imports resolve, and that Learn's case
studies still match the code they show.

## Styles

- `assets/css/style.css`: colours, fonts, buttons, fields, dialogs, header, hub (every page)
- `assets/css/components.css`: shared pieces for tool pages: panels, toolbar and tabs,
  unlock screen, stats, ticks, chips, search, settings rows, form helpers
- `tools/<name>/<name>.css`: only layouts unique to that tool

A tool page loads those three, in that order. Put anything two tools share in
`components.css` with a neutral name, never in another tool's stylesheet.

## Generate from DOCX

Templates are ordinary Word files with placeholders: `{{name}}`, optionally with
formats after colons, e.g. `{{jumlah:rp}}`, `{{jumlah:terbilang_rp}}`,
`{{nama:upper}}`, `{{tanggal:terbilang}}`, `{{selisih:abs:persen}}`,
`{{selisih:tanda(naik|turun|tetap)}}`. Word MERGEFIELDs also work. The full list is
in the tool's "How to write placeholders" guide and in `tools/generate/engine.js`.
The template file, field settings and every generated entry (all values, keyed by
timestamp) are stored encrypted in the `docgen` store.

**Auto choice fields** pick their text from another field by rules (first
match wins, then "otherwise"): more/less than, at least/most, is, is not,
contains, empty, filled in. Numbers, dates and text all compare sensibly, so
"from Selisih: more than 0 → naik, less than 0 → turun, otherwise tetap" or
"from Status: is Lunas → Sudah dibayar". Rules are in `engine.js`
(`autoChoice`); the value is filled in like a formula and saved with each
entry.

**Editing a .docx without Word** (`tools/generate/docx-text.js`, `editor.js`):
"Edit a Word file" on the Templates page, "Edit text" on a template, and
"Edit text" on a document you just generated. It changes only the words:
each piece of text is written back into its own run, so fonts, sizes,
colours, styles, tables, images, headers, footers and spacing stay byte for
byte as they were (Pages rewrites all of that when it exports to Word).
Find & replace works across runs; on a template you can insert a
`{{field}}` where the cursor is, and new fields appear in the form. Text can
be typed into empty lines (it takes the paragraph's formatting). Adding or
removing paragraphs, and changing formatting, still needs Word (or Google
Docs, which edits .docx in place).

## Learn

Case studies in `tools/learn/cases.js`: each follows one feature (Log it,
signing in, sync, search…) through the real code, step by step, with the
call chain, where the data is (page, device, Firebase) and what it looks like.
Code shown there is copied from the real files, sometimes shortened. If you
change those files a lot, update the matching steps. Live demos (`demos.js`)
import the real functions. Progress syncs (encrypted) when unlocked.

## Inbox and sharing

`tools/inbox/` collects links, notes and photos (also from the hub's quick
capture box and the command palette) (photos are shrunk to a JPEG
under ~600 KB so they fit in one synced item). On Android, the installed app
appears in the Share menu: `share_target` in `assets/manifest.webmanifest`
posts to `/tools/inbox/share`, which `sw.js` catches and parks in the
`ras-share` cache; the inbox page encrypts and saves it, then clears it.
iPhone web apps can't be share targets, so there it's Paste and Photo.

## Receipt scanning

`assets/js/receipt/`: `scan.js` crops the photo to the paper (bright,
colourless area), cleans it up (size, grey, contrast) and reads it with the
vendored Tesseract (Indonesian + English), on the device. Lines are rebuilt
from word positions (so far-right prices join their items); if the result
doesn't add up to a printed total (or subtotal) it re-reads in other ways
(column layout, one block, straightened, smaller for condensed print, every
word) and keeps the reading that adds up best, preferring believable items
(whole-hundred prices, real words). `parse.js` turns the text into shop, date,
items (qty × price, names that run onto a second line, numbered items with
product codes and a "1,00 PCS x 15.000,00" line), service %, tax %, discount
(including "(2.200)"), rounding (pembulatan) and total (an unlabelled amount
equal to the items, e.g. IDR116,000, counts as the subtotal, and unlabelled
amounts after it are read as tax and total). Prices printed above their names,
or whose names were lost ("x1 Rp 24.000"), are kept. Discounts printed under an
item ("Disc. -300", "MAILER … -16.500") come off that item, so splits stay fair;
option rows with a price ("2 LEVEL 2  910") are added to their item; "@" misread
as 8/6/¢, "162. 500" gaps, postcodes and years on receipts that write prices
with dots, receipt/order numbers and times are handled. Of several total lines,
the grand total (or "Total belanja", "…termasuk pajak") or else the last one
counts; "Total item", "Total disc.", "Total saving" are summaries. When the
reading doesn't add up, the review warns that the photo was hard to read.
Photos added to the Inbox are scanned from the full-size original during that visit. Tax and savings printed after the
total (minimarket "PPN included", "Anda hemat") are ignored. When no total is
printed, the review leaves it blank to fill in. `review.js` is the dialog for checking and
correcting it, then sending it to a bill split or journal spending.
Used from: Inbox (photo → Receipt), Bill splitter (Add receipt → Scan),
Journal → Budget (Scan receipt).

## Document toolkit: Protect, size limits, ID photos

`tools/documents/more.js`. Protect (cover private details and/or watermark)
renders every page to a 150 dpi picture and draws on it, so covered text or a
watermark can't be removed from the saved file (PDFs lose selectable text on
purpose). Text is found through the PDF's own text layer, or OCR word boxes
for photos and scans. Compress → "Under a size limit" searches JPEG quality,
then size; PDFs are re-rendered at falling dpi until they fit. Convert → ID
photo cuts 2×3, 3×4 or 4×6 cm at 300 dpi.

## Themes

Appearance has four themes: Rose (the original), Dawn (the "six": a sun rising
over hills on the hub, Bricolage Grotesque titles, Figtree text, sun marks;
palettes Sunrise, Tide, Dusk and Pine), Slate (Plus Jakarta Sans, crisp, one
bright accent) and Paper (id `beacon`; warm paper, Newsreader titles,
Atkinson Hyperlegible Next text, one quiet accent, semi-bold titles, and on the hub an abstract ink drawing:
a brush circle over faint contour lines, with a small red seal). `assets/js/theme-boot.js` holds `STYLES` (fonts, app icon,
manifest, favicon) and the palettes (each belongs to one style); it sets
`data-style` on `<html>`, loads the theme's fonts, swaps the icon links and the
small `#blossom` mark (the rose brand mark stays and takes the palette's
colours; app icons are the rose in each theme's colours). The theme rules are at the end of
`assets/css/style.css`. Display type uses `--display-weight` / `--display-var`
so every heading follows the theme. App icons are generated from SVG into
`assets/icons/{dawn,slate,beacon}-*.png`; phones take the icon at install time.

## Subscriptions in the journal and your calendar

Subscription settings → Journal: "Log payments in my journal's spending"
logs each payment on its due day as a "Bills" entry, so the budget counts it
(`tools/subscriptions/autolog.js`; it marks `sub.logged[date]`, like the
journal's own "Log payment" button, so nothing is logged twice). Settings in
Subscriptions and the Journal can also download a calendar file (`.ics`) of
the next year's renewals or your dated tasks.

## Backup reminder

The hub's highlights suggest a backup when the last one, on any device, is
30 days old (or there's never been one). The time of the last backup syncs as
`settings › backup`.

## Phones

Tool pages with tabs show them as a bar along the bottom of the screen
(icons only); the add button floats above it, and the tool's
settings button moves into the top bar (`placeToolButtons()` in
`assets/js/ui/header.js`). Light/dark lives in Appearance there. The hub's
tools are small tiles, three to a row, grouped by area (`assets/js/tools-list.js`).

## Barcodes

The scan button in "Catalogue a spot" (`assets/js/scan/barcode.js`) reads
product barcodes with the camera, or from a photo, or typed in. It uses the
browser's own BarcodeDetector where there is one (Chrome on Android) and the
vendored zxing reader elsewhere (iPhone); the camera picture never leaves the
device. A barcode you've scanned before (it's kept on the item) fills in by
itself. A new one is looked up on Open Food / Beauty / Products Facts
(`assets/js/scan/product.js`; only the number is sent), and if nobody knows
it, you name it once. The same barcode in the same spot adds to the quantity.
The reader (about 1 MB) is cached with the OCR files, in the background.

## Lyrics (Japanese)

`tools/lyrics/`. Paste a song's lyrics (kept private and encrypted, store
`lyrics`). `dict.js` splits lines into words with kuromoji
(`assets/vendor/kuromoji/`, Apache-2.0, IPADIC) and looks meanings up in
JMdict and kanji in KANJIDIC2 (`assets/vendor/ja/`, EDRDG, CC BY-SA 4.0,
credited in the tool's footer). `assets/vendor/ja/` is built by
`scripts/ja/build-dict.py` from the EDRDG downloads: words on JMdict's
frequency lists (about 30,000), split into 32 files by a hash of each
spelling so a lookup loads one. The dictionaries (~27 MB) are cached when
the tool is first opened, not for every visitor. Furigana goes on the kanji
only (`furigana()` lines kana up as anchors). "New only" hides readings for
kanji you've marked as known. Practice has no schedule.

Kana (`kana.js`, pure, tested): hiragana and katakana charts (basic, ゛/゜,
combinations, katakana's sounds for foreign words, small っ and ー), each
kana's count in your songs, and practice: see a kana, pick its sound from
four (look-alikes such as シ/ツ are asked against each other). A round asks
the kana you're learning, a few new ones (the basic chart first, the most
used in your songs first) and some known ones. Right in 3 rounds in a row →
known; a miss puts it back to learning. The "Romaji" reading mode shows
romaji over the kana you don't know yet (and in the kanji readings), so it
fades as you learn. Stored in `known.kana` / `known.kanaStreak`.

Stroke order (`strokes.js`): KanjiVG (CC BY-SA 3.0, credited in the footer
and `assets/vendor/LICENSE-kanjivg.txt`), built by
`scripts/ja/build-strokes.py` into `assets/vendor/ja/strokes/` (16 files by
code point, ~3.3 MB in all; only the stroke paths and number positions of
~3,100 common kanji and all kana). The kanji sheet and kana sheet draw the
strokes in order, with numbers, a replay button and each step in a row; a
word's sheet has a Stroke order button per kanji.
