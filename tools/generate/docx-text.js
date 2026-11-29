/* ==========================================================
   Editing the text of a .docx while keeping its formatting.

   A Word file keeps text in runs (<w:r>), each with its own
   formatting (<w:rPr>: font, size, bold, colour…), inside
   paragraphs (<w:p>) with their own style and spacing. This
   reads every text node (<w:t>) with the look of its run, and
   writes changed text back into the same nodes. Nothing else in
   the file is touched, so styles, tables, images, headers,
   numbering and spacing all stay exactly as they were.

   An empty paragraph (no text at all) can be typed into: the new
   text gets a run with the paragraph's own run formatting.

   No DOM needed (works in Node too).

     const part = parsePart(xml)        // { paras: [{ nodes, style, inTable, … }] }
     part.paras[3].nodes[0].text = 'New words'
     const out = serializePart(part)    // the XML, changed only where the text changed
   ========================================================== */

export const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');
export const escXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// <w:p …> opens a paragraph, <w:p …/> is a whole empty one (Word writes those often)
const TOK = /<w:p(?=[\s>/])([^>]*?)(\/?)>|<\/w:p>|<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:t\s*\/>|<w:tc[\s>]|<\/w:tc>/g;

/* on/off properties: <w:b/>, <w:b w:val="true"/>, but not <w:b w:val="0"/> */
const on = (rpr, tag) => {
  const m = rpr.match(new RegExp(`<w:${tag}(?:\\s+w:val="([^"]*)")?\\s*/>`));
  return !!m && !/^(0|false|off|none)$/i.test(m[1] || '');
};

/** The formatting of the run a text node sits in (for showing it; it's never changed). */
function runLook(xml, at) {
  const r = Math.max(xml.lastIndexOf('<w:r>', at), xml.lastIndexOf('<w:r ', at));
  if (r < 0) return {};
  const seg = xml.slice(r, at);
  const m = seg.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
  const rpr = m ? m[1] : '';
  const size = rpr.match(/<w:sz\s+w:val="(\d+)"/);
  const color = rpr.match(/<w:color\s+w:val="([0-9A-Fa-f]{6})"/);
  return {
    b: on(rpr, 'b'), i: on(rpr, 'i'), u: on(rpr, 'u'), s: on(rpr, 'strike'),
    sup: /<w:vertAlign\s+w:val="superscript"/.test(rpr), sub: /<w:vertAlign\s+w:val="subscript"/.test(rpr),
    size: size ? Number(size[1]) / 2 : null, color: color ? color[1] : null,
  };
}

/** Every paragraph of one XML part, with its text nodes in order. */
export function parsePart(xml) {
  const paras = [];
  let cur = null, cellDepth = 0, m;
  TOK.lastIndex = 0;
  while ((m = TOK.exec(xml))) {
    const tok = m[0];
    if (tok.startsWith('<w:p') && m[2] === '/') {
      // an empty paragraph in one tag: typing into it rewrites the tag
      paras.push({ start: m.index, end: m.index, tagEnd: m.index + tok.length, attrs: m[1] || '', selfClosed: true, nodes: [], inTable: cellDepth > 0, style: '', added: '', markRPr: '', align: '' });
    } else if (tok.startsWith('<w:p')) {
      // a paragraph inside another (a text box) closes nothing: keep the outer one's nodes apart
      cur = { start: m.index, end: -1, nodes: [], inTable: cellDepth > 0, style: '', added: '' };
      paras.push(cur);
    } else if (tok === '</w:p>') {
      if (cur) {
        cur.end = m.index;
        const head = xml.slice(cur.start, m.index);
        const st = head.match(/<w:pStyle\s+w:val="([^"]*)"/);
        cur.style = st ? st[1] : '';
        const ppr = head.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
        const prpr = ppr && ppr[1].match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
        cur.markRPr = prpr ? prpr[0] : '';
        const align = head.match(/<w:jc\s+w:val="([^"]*)"/);
        cur.align = align ? align[1] : '';
      }
      // back to the enclosing paragraph, if any (text boxes)
      cur = [...paras].reverse().find(p => p.end < 0 && !p.selfClosed) || null;
    } else if (tok.startsWith('<w:tc')) cellDepth++;
    else if (tok === '</w:tc>') cellDepth = Math.max(0, cellDepth - 1);
    else if (cur && tok.startsWith('<w:t')) {
      const text = m[3] !== undefined ? unesc(m[3]) : '';
      cur.nodes.push({ start: m.index, end: m.index + tok.length, text, orig: text, look: runLook(xml, m.index) });
    }
  }
  return { xml, paras: paras.filter(p => p.end >= 0) };
}

/** The part's XML with edited text written back (only changed nodes are rewritten). */
export function serializePart(part) {
  const edits = [];
  for (const p of part.paras) {
    for (const n of p.nodes) if (n.text !== n.orig) edits.push({ start: n.start, end: n.end, xml: `<w:t xml:space="preserve">${escXml(n.text)}</w:t>` });
    if (!p.nodes.length && p.added) {
      const run = `<w:r>${p.markRPr || ''}<w:t xml:space="preserve">${escXml(p.added)}</w:t></w:r>`;
      if (p.selfClosed) edits.push({ start: p.start, end: p.tagEnd, xml: `<w:p${p.attrs.replace(/\s+$/, '')}>${run}</w:p>` });
      else edits.push({ start: p.end, end: p.end, xml: run });
    }
  }
  if (!edits.length) return part.xml;
  edits.sort((a, b) => a.start - b.start);
  let out = '', pos = 0;
  for (const e of edits) { out += part.xml.slice(pos, e.start) + e.xml; pos = e.end; }
  return out + part.xml.slice(pos);
}

export const paraText = p => p.nodes.length ? p.nodes.map(n => n.text).join('') : (p.added || '');
export const changed = part => part.paras.some(p => p.added || p.nodes.some(n => n.text !== n.orig));

/**
 * Find and replace in every paragraph, also across runs (Word often splits
 * one word over several). The replacement takes the formatting of the run
 * where the match starts. Returns how many were replaced.
 */
export function replaceAll(part, find, repl, { matchCase = false } = {}) {
  if (!find) return 0;
  const needle = matchCase ? find : find.toLowerCase();
  let count = 0;
  for (const p of part.paras) {
    if (!p.nodes.length) {
      if (p.added) { const r = replaceIn(p.added, needle, repl, matchCase); count += r.n; p.added = r.text; }
      continue;
    }
    let full = p.nodes.map(n => n.text).join('');
    let hay = matchCase ? full : full.toLowerCase();
    let i = hay.lastIndexOf(needle);
    // from the end, so earlier offsets stay valid
    while (i >= 0) {
      spliceNodes(p.nodes, i, i + find.length, repl);
      count++;
      full = p.nodes.map(n => n.text).join('');
      hay = matchCase ? full : full.toLowerCase();
      i = i > 0 ? hay.lastIndexOf(needle, i - 1) : -1;
    }
  }
  return count;
}

function replaceIn(text, needle, repl, matchCase) {
  const hay = matchCase ? text : text.toLowerCase();
  let n = 0, out = '', pos = 0, i;
  while ((i = hay.indexOf(needle, pos)) >= 0) { out += text.slice(pos, i) + repl; pos = i + needle.length; n++; }
  return { n, text: out + text.slice(pos) };
}

/** Replace characters [from, to) of a paragraph's joined text with `repl`.
    The replacement goes into the run where the match starts (so it takes that
    run's formatting); the matched characters are removed from any runs after it. */
export function spliceNodes(nodes, from, to, repl) {
  let acc = 0, placed = false;
  for (const n of nodes) {
    const a = acc, b = acc + n.text.length;
    acc = b;
    const s = Math.max(from, a), e = Math.min(to, b);
    const holdsStart = !placed && from >= a && (from < b || (from === b && to === from));
    if (!holdsStart && e <= s) continue;
    n.text = n.text.slice(0, s - a) + (placed ? '' : repl) + n.text.slice(Math.max(e, s) - a);
    placed = true;
  }
}
