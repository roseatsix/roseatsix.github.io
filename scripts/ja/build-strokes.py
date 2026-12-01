#!/usr/bin/env python3
"""
Stroke order for the Lyrics tool, from KanjiVG (https://kanjivg.tagaini.net,
Ulrich Apel and contributors, CC BY-SA 3.0).

Keeps, for each kanji in assets/vendor/ja/kanji.json that has a school grade,
a JLPT level or a frequency rank, and for every hiragana and katakana:
    char -> [[path d of each stroke, in order], [[x, y] of each stroke number]]
in a 109x109 box, split into 16 files by code point (assets/vendor/ja/strokes/NN.json).

    python3 scripts/ja/build-strokes.py [--src DIR]

DIR holds KanjiVG's kanji/*.svg (e.g. from a release zip); without it the
files are downloaded one by one from raw.githubusercontent.com.
"""
import json, os, re, sys, urllib.request, concurrent.futures as cf
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'assets', 'vendor', 'ja', 'strokes')
RAW = 'https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/{:05x}.svg'
SHARDS = 16
SVG = '{http://www.w3.org/2000/svg}'

def wanted():
    k = json.load(open(os.path.join(ROOT, 'assets', 'vendor', 'ja', 'kanji.json'), encoding='utf-8'))
    chars = [c for c, v in k.items() if v[3] or v[4] or v[5]]
    kana = [chr(c) for c in range(0x3041, 0x3097)] + [chr(c) for c in range(0x30A1, 0x30FB)] + ['ー']
    return sorted(set(chars + kana))

def fetch(ch, src):
    name = '{:05x}.svg'.format(ord(ch))
    if src:
        p = os.path.join(src, name)
        return open(p, 'rb').read() if os.path.exists(p) else None
    try:
        with urllib.request.urlopen(RAW.format(ord(ch)), timeout=30) as r:
            return r.read()
    except Exception:
        return None

num = re.compile(r'matrix\(1 0 0 1 ([\d.]+) ([\d.]+)\)')
def parse(data):
    # the DTD's entity declarations aren't needed; drop them before parsing
    text = re.sub(rb'<!DOCTYPE.*?\]>', b'', data, flags=re.S)
    root = ET.fromstring(text)
    strokes = []
    for p in root.iter(SVG + 'path'):
        pid = p.get('id') or ''
        m = re.search(r'-s(\d+)$', pid)
        if m: strokes.append((int(m.group(1)), re.sub(r'\s+', ' ', p.get('d').strip())))
    strokes.sort()
    nums = []
    for t in root.iter(SVG + 'text'):
        m = num.search(t.get('transform') or '')
        if m: nums.append((int(t.text), [round(float(m.group(1)), 1), round(float(m.group(2)), 1)]))
    nums.sort()
    if not strokes: return None
    return [[d for _, d in strokes], [xy for _, xy in nums]]

def main():
    src = sys.argv[sys.argv.index('--src') + 1] if '--src' in sys.argv else None
    chars = wanted()
    out, missing = {}, []
    with cf.ThreadPoolExecutor(16) as ex:
        for ch, data in zip(chars, ex.map(lambda c: fetch(c, src), chars)):
            got = parse(data) if data else None
            if got: out[ch] = got
            else: missing.append(ch)
    os.makedirs(OUT, exist_ok=True)
    shards = [{} for _ in range(SHARDS)]
    for ch, v in out.items(): shards[ord(ch) % SHARDS][ch] = v
    for i, s in enumerate(shards):
        with open(os.path.join(OUT, '{:02d}.json'.format(i)), 'w', encoding='utf-8') as f:
            json.dump(s, f, ensure_ascii=False, separators=(',', ':'))
    print('stroke order for', len(out), 'characters;', len(missing), 'not in KanjiVG:', ''.join(missing[:40]))

if __name__ == '__main__':
    main()
