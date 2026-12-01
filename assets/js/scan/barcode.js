/* ==========================================================
   Barcode scanning with the phone's camera.

   Reads EAN/UPC (products), Code 128/39, ITF and QR codes. Uses the
   browser's own BarcodeDetector where there is one (Chrome on
   Android), and otherwise the vendored zxing reader (WebAssembly,
   assets/vendor/zxing/; iPhone, Firefox). Everything happens on the
   device: the camera picture never leaves it.

     const code = await openScanner();   // "8998866200301", or null if cancelled
   ========================================================== */

import { openDialog, esc } from '../ui/dom.js';

const ZX = '/assets/vendor/zxing/';
const NATIVE = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];
const ZX_FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'ITF', 'QRCode'];

let readerP = null;

function script(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error("The barcode reader couldn't load. Check your connection."));
    document.head.appendChild(s);
  });
}

/** A reader with detect(canvas) → text or null. */
export function barcodeReader() {
  if (readerP) return readerP;
  readerP = (async () => {
    if ('BarcodeDetector' in window) {
      try {
        const have = await window.BarcodeDetector.getSupportedFormats();
        const formats = NATIVE.filter(f => have.includes(f));
        if (formats.includes('ean_13')) {
          const det = new window.BarcodeDetector({ formats });
          return { kind: 'native', detect: async canvas => ((await det.detect(canvas))[0] || {}).rawValue || null };
        }
      } catch (e) { /* fall back to zxing */ }
    }
    if (!window.ZXingWASM) await script(ZX + 'zxing-reader.js');
    window.ZXingWASM.prepareZXingModule({ overrides: { locateFile: path => ZX + path }, fireImmediately: true });
    return {
      kind: 'zxing',
      detect: async canvas => {
        const img = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
        const found = await window.ZXingWASM.readBarcodes(img, { formats: ZX_FORMATS, tryHarder: true, maxNumberOfSymbols: 1 });
        const hit = found.find(r => r.isValid);
        return hit ? hit.text : null;
      },
    };
  })().catch(e => { readerP = null; throw e; });
  return readerP;
}

/** Read a barcode from a photo (File/Blob). */
export async function readFromImage(file) {
  const reader = await barcodeReader();
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return reader.detect(c);
}

const ICON = {
  photo: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="14" rx="2.5"/><circle cx="12" cy="12.5" r="3.5"/><path d="M8.5 5.5 10 3.5h4l1.5 2"/></svg>',
  keys: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="18" height="11" rx="2.5"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14h8"/></svg>',
};

/**
 * Open the camera and wait for a barcode. Resolves with its text, or null
 * when closed. If the camera can't be used, a photo or typing the number works too.
 */
export function openScanner({ title = 'Scan a barcode' } = {}) {
  let stream = null, timer = null, done = false;
  const stop = () => {
    done = true;
    clearTimeout(timer);
    if (stream) for (const t of stream.getTracks()) t.stop();
    stream = null;
  };
  return openDialog({
    label: title,
    render(el, close) {
      el.closest('dialog').classList.add('scan-dialog');
      el.innerHTML = `
        <h2 class="scan-title">${esc(title)}</h2>
        <div class="scan-view">
          <video playsinline muted autoplay></video>
          <span class="scan-frame" aria-hidden="true"></span>
          <p class="scan-msg" aria-live="polite">Starting the camera…</p>
        </div>
        <div class="scan-alt">
          <label class="btn btn-ghost btn-sm">${ICON.photo}Use a photo<input type="file" accept="image/*" capture="environment" hidden data-photo></label>
          <button class="btn btn-ghost btn-sm" type="button" data-type>${ICON.keys}Type the number</button>
        </div>
        <form class="scan-typed" hidden><input class="input" inputmode="numeric" placeholder="Barcode number" aria-label="Barcode number" autocomplete="off"><button class="btn btn-primary btn-sm" type="submit">Use</button></form>`;
      const video = el.querySelector('video');
      const msg = el.querySelector('.scan-msg');
      const finish = code => { if (done) return; stop(); if (navigator.vibrate) navigator.vibrate(40); close(code); };

      el.querySelector('[data-type]').addEventListener('click', () => {
        const f = el.querySelector('.scan-typed'); f.hidden = false; f.querySelector('input').focus();
      });
      el.querySelector('.scan-typed').addEventListener('submit', e => {
        e.preventDefault();
        const v = e.target.querySelector('input').value.replace(/\s+/g, '');
        if (v) finish(v);
      });
      el.querySelector('[data-photo]').addEventListener('change', async e => {
        const file = e.target.files[0];
        if (!file) return;
        msg.textContent = 'Reading the photo…';
        try {
          const code = await readFromImage(file);
          if (code) finish(code); else msg.textContent = "No barcode found in that photo. Try closer, with the barcode flat and sharp.";
        } catch (err) { msg.textContent = err.message; }
      });

      (async () => {
        let reader;
        try {
          [reader, stream] = await Promise.all([
            barcodeReader(),
            navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }),
          ]);
        } catch (err) {
          msg.textContent = err && err.name === 'NotAllowedError'
            ? 'The camera is blocked for this site. Allow it in the browser settings, or use a photo.'
            : err && /reader/.test(err.message) ? err.message : "The camera isn't available here. Use a photo, or type the number.";
          el.querySelector('.scan-view').classList.add('is-off');
          return;
        }
        if (done) { stop(); return; }
        video.srcObject = stream;
        await video.play().catch(() => {});
        msg.textContent = 'Point at the barcode';
        // the middle of the picture, where the frame is, at a size that reads fast
        const c = document.createElement('canvas');
        const tick = async () => {
          if (done) return;
          const w = video.videoWidth, h = video.videoHeight;
          if (w && h) {
            const cw = Math.round(w * 0.8), ch = Math.round(h * 0.6);
            const scale = Math.min(1, 960 / cw);
            c.width = Math.round(cw * scale); c.height = Math.round(ch * scale);
            c.getContext('2d', { willReadFrequently: true }).drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, c.width, c.height);
            try { const code = await reader.detect(c); if (code) { finish(code); return; } } catch (e) { /* keep trying */ }
          }
          timer = setTimeout(tick, reader.kind === 'native' ? 120 : 220);
        };
        tick();
      })();
    },
  }).then(v => { stop(); return v || null; });
}
