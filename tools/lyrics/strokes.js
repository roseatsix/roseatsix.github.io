/* ==========================================================
   Stroke order (KanjiVG, CC BY-SA 3.0; built by
   scripts/ja/build-strokes.py into assets/vendor/ja/strokes/).

   mountStrokes(el, ch) draws the character stroke by stroke, with
   numbers, a replay button and every step in a row underneath.
   ========================================================== */

const DIR = '/assets/vendor/ja/strokes/';
export const SHARDS = 16;
export const shardOf = ch => ch.codePointAt(0) % SHARDS;

const files = new Map();
/** [[path d per stroke], [[x, y] per stroke number]] for a character, or null. */
export async function strokeData(ch) {
  const n = shardOf(ch);
  if (!files.has(n)) {
    files.set(n, fetch(`${DIR}${String(n).padStart(2, '0')}.json`).then(r => { if (!r.ok) throw new Error('strokes'); return r.json(); })
      .catch(e => { files.delete(n); throw e; }));
  }
  return (await files.get(n))[ch] || null;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const svg = (inner, cls, label) => `<svg class="${cls}" viewBox="0 0 109 109"${label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"'}>${inner}</svg>`;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Draws `ch` (one or more characters) into el. Resolves false when there's no stroke data. */
export async function mountStrokes(el, ch) {
  const chars = [...ch];
  let datas;
  try { datas = await Promise.all(chars.map(strokeData)); } catch (e) { el.innerHTML = '<p class="hint">Stroke order needs a connection the first time.</p>'; return false; }
  if (datas.some(d => !d)) { el.innerHTML = ''; return false; }
  const total = datas.reduce((n, d) => n + d[0].length, 0);
  el.innerHTML = `
    <div class="so-main">
      ${datas.map((d, ci) => svg(`
        <g class="so-ghost">${d[0].map(p => `<path d="${p}"/>`).join('')}</g>
        <g class="so-ink">${d[0].map((p, i) => `<path d="${p}" data-i="${i}"/>`).join('')}</g>
        <g class="so-num">${d[1].map(([x, y], i) => `<text x="${x}" y="${y}" data-i="${i}">${i + 1}</text>`).join('')}</g>`,
        'so-big', `${chars[ci]}: ${d[0].length} strokes`)).join('')}
      <button type="button" class="icon-btn so-play" aria-label="Play the strokes again"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4"/></svg></button>
    </div>
    <p class="hint so-count">${total} ${total === 1 ? 'stroke' : 'strokes'}</p>
    <ol class="so-steps">${datas.map(d => d[0].map((_, i) => `<li>${svg(
      `<g class="so-ghost">${d[0].map(p => `<path d="${p}"/>`).join('')}</g><g class="so-done">${d[0].slice(0, i).map(p => `<path d="${p}"/>`).join('')}</g><path class="so-now" d="${d[0][i]}"/>`, 'so-step')}</li>`).join('')).join('')}</ol>`;
  el.querySelector('.so-play').addEventListener('click', () => play(el));
  play(el);
  return true;
}

/** Animate the big drawing(s): one stroke after another, each at a speed that suits its length. */
function play(el) {
  const paths = [...el.querySelectorAll('.so-big .so-ink path')];
  const nums = [...el.querySelectorAll('.so-big .so-num text')];
  if (reduced()) { paths.forEach(p => { p.style.strokeDasharray = ''; p.style.opacity = 1; }); nums.forEach(t => (t.style.opacity = 1)); return; }
  let t = 150;
  paths.forEach((p, i) => {
    const len = p.getTotalLength();
    const dur = Math.max(260, Math.min(700, len * 7));
    p.getAnimations().forEach(a => a.cancel());
    p.style.strokeDasharray = `${len} ${len}`;
    p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: dur, delay: t, easing: 'ease-in-out', fill: 'both' });
    if (nums[i]) { nums[i].getAnimations().forEach(a => a.cancel()); nums[i].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay: t, fill: 'both' }); }
    t += dur + 120;
  });
}
