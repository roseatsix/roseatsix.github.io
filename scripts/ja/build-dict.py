#!/usr/bin/env python3
"""
Builds the Japanese dictionary files for the Lyrics tool from the originals
published by the Electronic Dictionary Research and Development Group (EDRDG):

  JMdict_e.gz       https://www.edrdg.org/pub/Nihongo/JMdict_e.gz
  kanjidic2.xml.gz  https://www.edrdg.org/pub/Nihongo/kanjidic2.xml.gz

Both are licensed CC BY-SA 4.0 (https://www.edrdg.org/edrdg/licence.html);
the files written here are derived from them under the same licence.

  python3 scripts/ja/build-dict.py <folder with the two .gz files>

Writes assets/vendor/ja/:
  words/NN.json  JMdict's words that are on its frequency lists (about 30,000:
                 everyday and song vocabulary), split into 32 files by a hash of
                 each spelling, so a lookup loads one small file. { "<spelling>": [entry, ...] }
                 entry = [kanji forms, readings, [[part of speech, meanings], ...], common?]
  kanji.json     { "<kanji>": [meanings, on readings, kun readings, jlpt, grade, frequency, strokes] }
"""
import gzip, json, os, sys
import xml.etree.ElementTree as ET

src = sys.argv[1] if len(sys.argv) > 1 else '.'
out = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'vendor', 'ja')
BUCKETS = 32

def bucket(key):            # FNV-1a over UTF-16 code units, the same as tools/lyrics/dict.js
    h = 0x811c9dc5
    data = key.encode('utf-16-le')
    for i in range(0, len(data), 2):
        h ^= data[i] | (data[i + 1] << 8)
        h = (h * 0x01000193) & 0xffffffff
    return h % BUCKETS

# Short part-of-speech labels for the entity names JMdict uses
POS = {
    'n': 'noun', 'n-adv': 'noun', 'n-t': 'noun', 'n-suf': 'noun', 'n-pref': 'noun', 'pn': 'pronoun',
    'adj-i': 'i-adjective', 'adj-ix': 'i-adjective', 'adj-na': 'na-adjective', 'adj-no': 'no-adjective',
    'adj-pn': 'pre-noun', 'adj-t': 'taru-adjective', 'adj-f': 'adjective', 'adv': 'adverb', 'adv-to': 'adverb',
    'aux': 'auxiliary', 'aux-v': 'auxiliary verb', 'aux-adj': 'auxiliary adjective', 'conj': 'conjunction',
    'cop': 'copula', 'ctr': 'counter', 'exp': 'expression', 'int': 'interjection', 'num': 'numeric',
    'pref': 'prefix', 'suf': 'suffix', 'prt': 'particle',
    'vs': 'suru verb', 'vs-i': 'suru verb', 'vs-s': 'suru verb', 'vk': 'kuru verb', 'vz': 'verb',
    'v1': 'ichidan verb', 'v1-s': 'ichidan verb', 'vi': 'intransitive', 'vt': 'transitive',
}
def pos_label(codes):
    labels = []
    for c in codes:
        l = POS.get(c) or ('godan verb' if c.startswith('v5') else 'verb' if c.startswith('v') else None)
        if l and l not in labels and l not in ('intransitive', 'transitive'):
            labels.append(l)
    return ', '.join(labels[:2])

COMMON = {'news1', 'ichi1', 'spec1', 'spec2', 'gai1'}

def words():
    # JMdict declares its part-of-speech codes as DTD entities (&n; …); keep the codes
    # themselves instead of their long descriptions.
    raw = gzip.open(os.path.join(src, 'JMdict_e.gz')).read().decode('utf-8')
    head, body = raw.split(']>', 1)
    import re
    body = re.sub(r'&([\w-]+);', r'\1', body)
    root = ET.fromstring(body)
    shards = [dict() for _ in range(BUCKETS)]
    n = 0
    for e in root.iter('entry'):
        kebs = [k.findtext('keb') for k in e.findall('k_ele') if not any(i.text in ('sK', 'iK', 'oK') for i in k.findall('ke_inf'))]
        rebs = [r.findtext('reb') for r in e.findall('r_ele') if not any(i.text in ('sk', 'ik', 'ok') for i in r.findall('re_inf'))]
        if not rebs:
            continue
        pri = [p.text for p in e.iter('ke_pri')] + [p.text for p in e.iter('re_pri')]
        if not pri:
            continue            # only words on JMdict's frequency lists: everyday and song vocabulary
        common = any(p in COMMON for p in pri)
        senses, last_pos = [], []
        for s in e.findall('sense'):
            pos = [p.text for p in s.findall('pos')] or last_pos
            last_pos = pos
            gl = [g.text for g in s.findall('gloss') if g.text]
            if gl:
                senses.append([pos_label(pos), '; '.join(gl[:3])])
            if len(senses) >= 3:
                break
        if not senses:
            continue
        entry = [kebs[:3], rebs[:3], senses, 1 if common else 0]
        for key in set(kebs[:3] + rebs[:3]):
            shards[bucket(key)].setdefault(key, []).append(entry)
        n += 1
    os.makedirs(os.path.join(out, 'words'), exist_ok=True)
    total = 0
    for i, sh in enumerate(shards):
        # common words first under each spelling
        for k in sh:
            sh[k].sort(key=lambda en: -en[3])
        data = json.dumps(sh, ensure_ascii=False, separators=(',', ':'))
        open(os.path.join(out, 'words', f'{i:02d}.json'), 'w', encoding='utf-8').write(data)
        total += len(data.encode('utf-8'))
    print(f'words: {n} entries, {total / 1e6:.1f} MB in {BUCKETS} files')

def kanji():
    root = ET.fromstring(gzip.open(os.path.join(src, 'kanjidic2.xml.gz')).read())
    k = {}
    for c in root.iter('character'):
        lit = c.findtext('literal')
        misc = c.find('misc')
        rm = c.find('reading_meaning')
        if rm is None:
            continue
        group = rm.find('rmgroup')
        if group is None:
            continue
        meanings = [m.text for m in group.findall('meaning') if not m.get('m_lang')]
        if not meanings:
            continue
        on = [r.text for r in group.findall('reading') if r.get('r_type') == 'ja_on']
        kun = [r.text for r in group.findall('reading') if r.get('r_type') == 'ja_kun']
        num = lambda tag: int(misc.findtext(tag)) if misc is not None and misc.findtext(tag) else 0
        k[lit] = [meanings[:4], on[:4], kun[:5], num('jlpt'), num('grade'), num('freq'), num('stroke_count')]
    data = json.dumps(k, ensure_ascii=False, separators=(',', ':'))
    open(os.path.join(out, 'kanji.json'), 'w', encoding='utf-8').write(data)
    print(f'kanji: {len(k)} characters, {len(data.encode("utf-8")) / 1e6:.1f} MB')

os.makedirs(out, exist_ok=True)
kanji()
words()
