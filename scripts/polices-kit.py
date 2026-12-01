"""Polices du site. D79 : Inter seule, titres compris (graisses 400 à 600, axe de taille optique gardé
de 14 à 32 : le navigateur prend le dessin « texte » pour le corps et le dessin « Display » pour les
titres). Kits précédents, gardés dans src/fonts/ pour revenir en arrière : Plus Jakarta Sans 400 à 500
avec Inter à taille optique fixée à 14 (D76), Cormorant Garamond 300 à 400 et EB Garamond 400 à 500 (D43, D50). Polices variables réduites à leur plage de graisses, sous-ensemble latin du
français, en woff2 : deux fichiers préchargés pour un budget de 80 ko (docs/architecture.md).

Prérequis (outil de développement, hors du site) :
  python3 -m venv .venv-kit && .venv-kit/bin/pip install fonttools brotli
  Police (licence OFL) dans <polices>/ : Inter.ttf (fichier Inter[opsz,wght].ttf de
  https://github.com/google/fonts/tree/main/ofl/inter).
Usage :
  .venv-kit/bin/python -I scripts/polices-kit.py <polices> src/fonts
"""
import io
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])

# Latin de base et Latin-1, Œ œ Ÿ, ponctuation française (espaces fines insécables, trait d'union
# insécable de « vous‑même », guillemets, apostrophe typographique, tirets, points de suspension,
# puce, point médian) et l'euro.
UNICODES = [
    *range(0x20, 0x7F), *range(0xA0, 0x100),
    0x131, 0x152, 0x153, 0x178, 0x2C6, 0x2DC,
    0x2009, 0x200A, 0x2011, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E,
    0x2022, 0x2026, 0x202F, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2212,
]

JOBS = [
    # Inter : axe de taille optique gardé (14 à 32), un seul fichier pour le texte et les titres.
    ('Inter.ttf', {'wght': (400, 600), 'opsz': (14, 32)}, 'inter.woff2'),
]

for source, axes, target in JOBS:
    # Réenregistrer la police réduite avant le sous-ensemble (variations gvar à matérialiser).
    buffer = io.BytesIO()
    instantiateVariableFont(TTFont(SRC / source), axes).save(buffer)
    buffer.seek(0)
    font = TTFont(buffer)
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['kern', 'liga', 'calt', 'ccmp', 'locl', 'mark', 'mkmk']
    options.name_IDs = ['*']  # garde le copyright et la licence OFL
    options.hinting = False
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=UNICODES)
    subsetter.subset(font)
    font.flavor = 'woff2'
    font.save(OUT / target)
    print(f'{target} : {(OUT / target).stat().st_size / 1024:.1f} ko, graisses {axes["wght"][0]} à {axes["wght"][1]}')
