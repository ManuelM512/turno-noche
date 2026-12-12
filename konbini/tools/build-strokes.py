"""Genera data/strokes.json a partir de KanjiVG (https://kanjivg.tagaini.net).

KanjiVG: Copyright (C) 2009-2013 Ulrich Apel, licencia Creative Commons
Attribution-Share Alike 3.0. El archivo generado es una obra derivada y queda
bajo la misma licencia (ver data/strokes.LICENSE.md).

Uso: python -I tools/build-strokes.py ruta/a/kanjivg-AAAAMMDD.xml.gz

Solo se guardan los caracteres que enseña el curso (kana y kanji). El XML se lee
línea por línea con expresiones regulares (no se usa un analizador XML) y cada
trazo se acepta únicamente si es un path SVG simple.
"""
import gzip
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KANJI_RE = re.compile(r'<kanji id="kvg:kanji_([0-9a-f]{5})">')
PATH_RE = re.compile(r'<path id="kvg:[0-9a-f]{5}-s(\d+)"[^>]*? d="([^"]+)"')
SAFE_D = re.compile(r'^[MmCcSsLlHhVvZzQqTt0-9eE.,\-\s]{1,2000}$')


def course_chars():
    chars = []
    kana = json.load(open(os.path.join(ROOT, 'data', 'kana.json'), encoding='utf-8'))
    items = kana if isinstance(kana, list) else kana.get('kana') or kana.get('items') or []
    for k in items:
        for ch in k.get('ch', ''):
            chars.append(ch)
    units_dir = os.path.join(ROOT, 'data', 'units')
    for name in sorted(os.listdir(units_dir)):
        if not name.endswith('.json'):
            continue
        unit = json.load(open(os.path.join(units_dir, name), encoding='utf-8'))
        for kj in unit.get('kanji') or []:
            for ch in kj.get('ch', ''):
                chars.append(ch)
    seen, out = set(), []
    for ch in chars:
        if ch not in seen:
            seen.add(ch)
            out.append(ch)
    return out


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = sys.argv[1]
    release = re.search(r'(\d{8})', os.path.basename(src))
    wanted = {format(ord(ch), '05x'): ch for ch in course_chars()}
    found = {}
    current = None
    with gzip.open(src, 'rt', encoding='utf-8', errors='replace') as f:
        for line in f:
            m = KANJI_RE.search(line)
            if m:
                current = m.group(1) if m.group(1) in wanted else None
                if current:
                    found[current] = []
                continue
            if current is None:
                continue
            p = PATH_RE.search(line)
            if p and SAFE_D.match(p.group(2)):
                found[current].append((int(p.group(1)), p.group(2).strip()))
    chars = {}
    for code, ch in wanted.items():
        strokes = [d for _, d in sorted(found.get(code, []))]
        if strokes:
            chars[ch] = strokes
    missing = [ch for ch in wanted.values() if ch not in chars]
    out = {
        'source': 'KanjiVG' + (' r' + release.group(1) if release else ''),
        'license': 'CC BY-SA 3.0 - (C) 2009-2013 Ulrich Apel - https://kanjivg.tagaini.net',
        'box': 109,
        'chars': chars,
    }
    dest = os.path.join(ROOT, 'data', 'strokes.json')
    with open(dest, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    sys.stdout.buffer.write((f'{len(chars)} caracteres, {sum(len(s) for s in chars.values())} trazos, '
                             f'{os.path.getsize(dest)} bytes -> {dest}\n').encode('utf-8'))
    if missing:
        sys.stdout.buffer.write(('sin trazos: ' + ' '.join(missing) + '\n').encode('utf-8'))


if __name__ == '__main__':
    main()
