# rose at six

A personal hub of everyday tools on GitHub Pages. Data is end-to-end
encrypted and syncs item by item across devices after Google sign-in, or
stays on one device with no account at all.

- **Setting up sign-in and sync:** [SETUP.md](SETUP.md)
- **Adding a tool:** [checklist below](#adding-a-tool)
- **Running the tests:** [Tests](#tests)

## The tools

| Tool | Folder | What it does |
| --- | --- | --- |
| Journal | `tools/journal/` | Tasks, interstitial log, week/month/year calendars with holidays and events, budget, activity, habits |
| Inbox | `tools/inbox/` | Paste, photo or Android share; sort into a task, log or wishlist |
| Home inventory | `tools/inventory/` | Items, rooms, replacements, declutter suggestions, wishlist, barcodes |
| Bill splitter | `tools/split/` | Many receipts, by-item splits, settle up, share picture |
| Subscriptions | `tools/subscriptions/` | Price changes, shared plans, renewals |
| Document toolkit | `tools/documents/` | Merge, pages, compress, convert, text & OCR, protect; all in the browser |
| Generate from DOCX | `tools/generate/` | Word templates with `{{placeholders}}`, a form, formulas, history |
| Lyrics | `tools/lyrics/` | Japanese from your songs: kana, furigana, meanings, kanji, stroke order, practice |
| Learn to code | `tools/learn/` | Case studies of how this site works, through its real code |

The hub (`index.html`) lists them from `assets/js/tools-list.js`, grouped by
area of life.

## Accounts, sync and privacy

**Two ways to keep data**

- **Signed in (synced):** Google sign-in plus a vault passphrase. Everything
  is encrypted in the browser before it reaches Firestore.
- **On this device only:** no account. Each tool's sign-in screen has "Use on
  this device only". A random key is made on the device, and items stay in the
  browser's encrypted outbox and are never sent anywhere. Signing in later
  moves them into the account, merged field by field with anything already
  there (`adoptLocalData()` in `store.js`). The account menu shows a phone
  icon in this mode.

**Keys** (`assets/js/core/crypto.js`)

- A random master secret is sealed twice: with your passphrase (PBKDF2-SHA256,
  600k rounds) and with a recovery key.
- The data key (AES-GCM) and an ID key (HMAC) are derived from it. They can't
  be exported, so "Remember on this device" keeps them in IndexedDB without
  exposing their bytes.
- Item and tool names reach the server only as HMACs.
- **Change passphrase** (account menu) re-seals only the passphrase copy. The
  recovery key and all data stay as they are.

**Sync** (`assets/js/core/store.js`, `merge.js`)

- Each item is its own Firestore document with a revision number, and every
  version is kept under `versions/`.
- A save is a transaction against the revision it started from. If another
  device got there first, the two are merged field by field.
- Offline edits wait in an encrypted outbox and are sent when you're back.

**Database rules** (`firestore.rules`; paste into the Firebase console and publish)

- Each account can only read and write its own `users/{uid}`.
- Items move forward one revision at a time, and versions are append-only.
- The keys document is written once. After that, only the passphrase's sealed
  copy can change, so a bug or a stray write can't replace the keys and lock
  you out.
- Documents must have the expected shape and size.

**Backups:** Backup & restore (account menu) writes a password-protected file.
The hub suggests one when the last backup on any device is 30 days old. The
time syncs as `settings › backup`.

## Working on the site

### Layout

- `index.html`: the hub; `assets/js/hub*.js`: its pieces (today, search)
- `assets/js/config.js`: Firebase settings (written by the deploy, see below)
- `assets/js/core/`: encryption, session (sign-in, vault, device-only), sync store, backups, calendar files (`ics.js`)
- `assets/js/ui/`: shared header and account menu, dialogs, appearance, command palette (`palette.js`, Ctrl+K)
- `assets/js/theme-boot.js`: themes, palettes, light/dark
- `assets/js/receipt/`, `assets/js/scan/`: receipt OCR and barcodes, used by several tools
- `assets/vendor/`: pdf-lib, pdf.js, JSZip, Tesseract, zxing-wasm, kuromoji, dictionaries
- `tools/<name>/`: one folder per tool
- `scripts/build.mjs`: writes the offline file list into `sw.js` and the security policy into every page
- `firestore.rules`: database rules

### Adding a tool

1. Make `tools/<name>/` with `index.html` (copy another tool's header) and its script.
2. Add it to `TOOLS` in `assets/js/tools-list.js`.
3. Add its store name to `KNOWN_STORES` in `assets/js/core/backup.js`.
4. If it talks to a new server, add it in `policy()` in `scripts/build.mjs`.
5. Run `node scripts/build.mjs`, then `npm test`.
6. Use `localChoice(st)` from `ui/dom.js` on its sign-in screen, so it works without an account.

### Styles

A tool page loads three stylesheets, in this order:

- `assets/css/style.css`: colours, fonts, buttons, fields, dialogs, header, hub (every page)
- `assets/css/components.css`: shared tool-page pieces (panels, toolbar and tabs, sign-in screen, stats, chips, settings rows)
- `tools/<name>/<name>.css`: only layouts unique to that tool

Put anything two tools share in `components.css` with a neutral name.

### Offline

- `sw.js` serves pages network-first and falls back to the saved copy.
- The OCR engine and language files (~16 MB) and the barcode reader (~1 MB)
  sit in a cache of their own that survives updates. They're saved in the
  background, so scanning works offline from the start.
- Lyrics' dictionaries (~30 MB) are cached when that tool is first opened.
- After adding or removing files, run `node scripts/build.mjs` (the tests fail
  until you do). The deploy runs it with `--release`, which stamps `VERSION`
  with a hash of the files.

### Security policy

- Every page has a `Content-Security-Policy` `<meta>` tag listing where code
  may load from and connect to.
- Inline scripts and `onclick=""` don't run, so use `addEventListener`.
- Learn's practice frame is sandboxed and marks its scripts with a nonce.

### Tests

- **`npm test`** (Node 22, no dependencies) runs on every push and before each deploy. It covers:
  - receipt samples (`tests/receipts/`; add a scan's text there when you fix a misread)
  - sync merging and encryption
  - the Generate engine and Word text editing
  - calendar files and subscription payments
  - that `sw.js` and the page policies are current, and that local imports resolve
  - that Learn's case studies still match the code they show
- **`npm run test:browser`** opens every page in Chromium on a small phone, a
  phone and a desktop. It starts each tool on this device only and checks for
  script errors, sideways scrolling, an overlapping header and cut-off tab
  names. It needs Playwright:
  `npm i --no-save playwright && npx playwright install chromium`.
  CI runs it as its own job.

### Deploying

Pushing to the `public` branch runs `.github/workflows/pages.yml`: tests,
then the Firebase config from the `FIREBASE_CONFIG` repository variable
(and optionally App Check), then `build.mjs --release`, then publish.

## Tool notes

### Journal and Subscriptions

- Subscription settings → Journal: "Log payments in my journal's spending"
  logs each payment on its due day as "Bills" (`tools/subscriptions/autolog.js`;
  marks `sub.logged[date]` so nothing is logged twice).
- Both tools' settings can download an `.ics` calendar of the next year's
  renewals or your dated tasks.

### Home inventory

- `inventory.js` routes, `views.js` draws, `dialogs.js` has the item form,
  `settings.js` rooms and categories, `catalogue.js` the "many things at once"
  flows.
- **Catalogue a spot** (the + button): pick a room and spot once, then type a
  thing and press Enter, or paste a list. `quick.js` reads quantities
  ("pens x5", "3 gunting") and guesses categories (your own items first,
  then common English and Indonesian words).
- Typing something already in that room and spot adds to its quantity. Details
  from the full form fill only what the item didn't have yet.
- **Items → Select** moves (combining same-named things), re-categorises or
  deletes many at once.
- **Barcodes** (`assets/js/scan/barcode.js`): camera, photo or typed. It uses
  the browser's BarcodeDetector where there is one, and zxing elsewhere; the
  picture never leaves the device. A known barcode fills in by itself. A new
  one is looked up on Open Food / Beauty / Products Facts (only the number is
  sent).

### Inbox and sharing

- Collects links, notes and photos, also from the hub's quick capture box and
  the command palette. Photos are shrunk to a JPEG under ~600 KB.
- On Android, the installed app appears in the Share menu: `share_target` in
  the manifest posts to `/tools/inbox/share`. `sw.js` parks it in the
  `ras-share` cache, and the inbox encrypts and saves it.
- iPhone web apps can't be share targets, so there it's Paste and Photo.

### Receipt scanning

Used from Inbox (photo → Receipt), Bill splitter (Add receipt → Scan) and
Journal → Budget (Scan receipt).

- **`scan.js`** crops the photo to the paper, cleans it up and reads it with
  Tesseract (Indonesian + English), on the device.
  - It rebuilds lines from word positions, so far-right prices join their items.
  - If the result doesn't add up to a printed total, it re-reads in other ways
    (columns, one block, straightened, smaller, every word) and keeps the best.
- **`parse.js`** turns the text into shop, date, items, service, tax, discount,
  rounding and total. It handles:
  - qty × price, names over two lines, numbered items with product codes,
    and "1,00 PCS x 15.000,00"
  - discounts under an item ("Disc. -300"), which come off that item so
    splits stay fair, and option rows with a price, which are added to theirs
  - common misreads ("@" as 8/6/¢, "162. 500"), postcodes, years, order
    numbers and times
  - several total lines: the grand total wins; "Total item" and "Total disc."
    are summaries; tax and savings after the total are ignored
- **`review.js`** is the dialog for checking it. It warns when the reading
  didn't add up, and leaves the total blank when none was printed.

### Document toolkit

- **Protect** (`more.js`) renders each page to a 150 dpi picture and draws on
  it, so covered text or a watermark can't be removed. Text is found through
  the PDF's text layer, or OCR for photos and scans.
- **Compress → Under a size limit** searches JPEG quality, then size; PDFs are
  re-rendered at falling dpi.
- **Convert → ID photo** cuts 2×3, 3×4 or 4×6 cm at 300 dpi.

### Generate from DOCX

- Code: `app.js` (routes, events), `data.js` (state, templates, values,
  files), `views.js`, `dialogs.js`, `engine.js` (placeholders, formulas),
  `docx-text.js` and `editor.js` (editing text).
- **Placeholders:** `{{name}}`, with formats after colons:
  `{{jumlah:rp}}`, `{{jumlah:terbilang_rp}}`, `{{nama:upper}}`,
  `{{tanggal:terbilang}}`, `{{selisih:abs:persen}}`,
  `{{selisih:tanda(naik|turun|tetap)}}`. Word MERGEFIELDs work too. The full
  list is in the tool's guide and `engine.js`.
- **Auto choice fields** pick text from another field by rules (first match
  wins, then "otherwise"), e.g. "from Selisih: more than 0 → naik, less than
  0 → turun, otherwise tetap" (`autoChoice` in `engine.js`).
- **Editing a .docx without Word:** changes only the words. Each piece of text
  goes back into its own run, so formatting, tables, images and headers stay
  byte for byte. Find & replace works across runs, and you can insert a
  `{{field}}`. Adding paragraphs or changing formatting still needs Word or
  Google Docs.
- Stored encrypted in the `docgen` store: the template file, field settings
  and every generated entry.

### Lyrics (Japanese)

- Code: `app.js` (routes, events), `data.js`, `views.js`, `sheets.js` (word
  and kanji sheets, song dialog), `dict.js`, `kana.js` (pure, tested),
  `strokes.js`.
- `dict.js` splits lines with kuromoji (IPADIC) and looks words up in JMdict
  and kanji in KANJIDIC2 (EDRDG, CC BY-SA 4.0). `scripts/ja/build-dict.py`
  builds `assets/vendor/ja/`: about 30,000 frequent words in 32 files, by a
  hash of each spelling.
- Furigana goes on the kanji only. "New only" hides readings for kanji you
  know. The "Romaji" mode shows romaji over kana you don't know yet, so it
  fades as you learn.
- **Kana practice:** see a kana, pick its sound from four (look-alikes such as
  シ/ツ are asked against each other). Right in 3 rounds in a row → known; a
  miss → learning again. Stored in `known.kana` / `known.kanaStreak`.
- **Stroke order:** KanjiVG (CC BY-SA 3.0), built by
  `scripts/ja/build-strokes.py` into 16 files (~3.3 MB, ~3,100 kanji and all
  kana).

### Learn

- Case studies in `tools/learn/cases.js` follow one feature through the real
  code, step by step: the call chain, where the data is, and what it looks like.
- The code shown is copied from the real files. A test fails when a step's
  code no longer exists, so update the step when you change that code.
- Live demos (`demos.js`) import the real functions.

## Look and feel

**Themes** (Appearance): Rose (the original), Dawn (palettes Sunrise, Tide,
Dusk, Pine), Slate, and Paper (id `beacon`).

- `theme-boot.js` holds `STYLES` (fonts, app icon, manifest, favicon) and
  the palettes. It sets `data-style` on `<html>`.
- Theme rules are at the end of `style.css`. Headings use `--display-weight` /
  `--display-var`.
- App icons are generated from SVG into `assets/icons/{dawn,slate,beacon}-*.png`.

**Phones**

- Tabs become a bar along the bottom, with an icon and a short name each.
- The add button floats above the bar.
- The tool's settings button (a sliders icon) moves into the top bar
  (`placeToolButtons()` in `ui/header.js`).
- Light/dark is in Appearance.
- The hub shows small tiles, three to a row.
