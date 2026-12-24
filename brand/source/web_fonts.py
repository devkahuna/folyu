"""Cuts the two brand fonts down to what a browser needs, for the app and, smaller still, for the front page.
Run: pip install fonttools brotli; python3 web_fonts.py"""
import io, os
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = os.path.dirname(os.path.abspath(__file__)); FONTS = os.path.join(HERE, '../fonts'); FRONTEND = os.path.join(HERE, '../../frontend')
HANKEN, NEWSREADER = 'HankenGrotesk[wght].ttf', 'Newsreader[opsz,wght].ttf'
r = lambda *ranges: [c for a, b in ranges for c in range(a, b + 1)]

# Names, streets and amounts from anywhere that writes with Latin letters
APP = r((0x20, 0x7E), (0xA0, 0x24F), (0x2C6, 0x2C6), (0x2DA, 0x2DA), (0x2DC, 0x2DC), (0x2010, 0x2026), (0x2030, 0x2033), (0x2039, 0x203A), (0x2044, 0x2044), (0x20A0, 0x20BF), (0x2122, 0x2122), (0x2190, 0x2192), (0x2212, 0x2215), (0xFB01, 0xFB02))
# Our own English, and nothing else
PAGE = [ord(c) for c in ''.join(map(chr, range(0x20, 0x7F))) + '\u00a0\u00a9\u00b7\u00d7\u2013\u2014\u2018\u2019\u201c\u201d\u2026\u2190\u2192\u2191\u2193\u2212\u00bd']
FEW = ['kern', 'liga', 'calt', 'ccmp', 'mark', 'mkmk', 'locl', 'tnum', 'lnum', 'case']

for source, out, characters, features, axes in (
    (HANKEN, 'src/fonts/hanken-grotesk.woff2', APP, ['*'], {}),
    (NEWSREADER, 'src/fonts/newsreader.woff2', APP, ['*'], {'opsz': (16, 40), 'wght': (350, 700)}),
    (HANKEN, 'landing/fonts/hanken.woff2', PAGE, FEW, {'wght': (300, 900)}),
    (NEWSREADER, 'landing/fonts/newsreader.woff2', PAGE, FEW, {'opsz': (16, 48), 'wght': (300, 800)}),
):
    font = TTFont(os.path.join(FONTS, source)); options = subset.Options(); options.layout_features = features; options.notdef_outline = True
    cut = subset.Subsetter(options); cut.populate(unicodes=characters); cut.subset(font)
    kept = io.BytesIO(); font.save(kept); kept.seek(0); font = TTFont(kept)
    if axes: font = instantiateVariableFont(font, axes)
    path = os.path.join(os.environ.get('OUT', FRONTEND), out); os.makedirs(os.path.dirname(path), exist_ok=True); font.flavor = 'woff2'; font.save(path)
    print(out, os.path.getsize(path), 'bytes,', len(TTFont(path).getBestCmap()), 'characters')
