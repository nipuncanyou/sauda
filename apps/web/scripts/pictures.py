"""Card pictures for the web. Run it again whenever a render is added:  python3 apps/web/scripts/pictures.py

Scenes come from art/scenes3d/out/<group>-<city>.png, printed cloth and actions from art/round2/faces/pics.
Writes public/assets/cards/<key>-<width>.<hash>.webp and the list the faces read, src/render/faces/pictures.ts.
"""
import hashlib, json, re
from io import BytesIO
from pathlib import Path
from PIL import Image

WEB = Path(__file__).resolve().parents[1]
ART = WEB.parents[1] / 'art'
OUT = WEB / 'public/assets/cards'
WIDTHS = {'small': 320, 'large': 760}

# A city without its own picture may borrow one of these from its group. List a picture here only after looking at it:
# nothing in it may belong to one city. A temple, a fort or a known bridge does.
#   hara-bengaluru      glass towers behind rain trees, could be any of the three
# Looked at and kept to their own city: gehra-mumbai (sea link), aasman-bhubaneswar (Kalinga temple), laal-jaipur (fort),
# rail-rajdhani-express (its red livery).
MAY_LEND = {'hara-bengaluru'}

kebab = lambda t: re.sub(r'[^a-z]+', '-', t.lower())
contracts = (WEB.parents[1] / 'packages/contracts/src/cards.ts').read_text()
PLACES = [f'{group}-{kebab(city)}' for group, cities in re.findall(r"info\('(\w+)'(.*?)\]\]", contracts, re.S)
          for city in re.findall(r"\['\w+', '([^']+)'", cities + ']]')]

found = {p.stem: p for p in sorted((ART / 'round2/faces/pics').glob('*.jpg')) if re.match(r'(action|cloth|panel|rent|wild|money)-', p.stem)}
for p in sorted((ART / 'scenes3d/out').glob('*.png')):
    if not re.search(r'-\d+$', p.stem):
        # rail-rajdhani.png is the picture for Rajdhani Express.
        keys = [k for k in PLACES if k == p.stem or k.startswith(p.stem + '-')]
        if len(keys) == 1:
            found[keys[0]] = p
        else:
            print('skipped, no such card:', p.name)

OUT.mkdir(parents=True, exist_ok=True)
wrote, listed, bytes_ = set(), {}, 0
for key, src in found.items():
    try:
        im = Image.open(src).convert('RGB')
    except OSError:
        print('skipped, not finished yet:', src.name)
        continue
    if im.width < 600:
        print('skipped, too small:', src.name)
        continue
    # Same proportions as a card, cut from the middle.
    w = min(im.width, round(im.height * 630 / 880)); h = min(im.height, round(w * 880 / 630))
    x, y = (im.width - w) // 2, (im.height - h) // 2
    im = im.crop((x, y, x + w, y + h))
    listed[key] = {}
    for name, width in WIDTHS.items():
        width = min(width, im.width)
        b = BytesIO()
        im.resize((width, round(width * 880 / 630)), Image.LANCZOS).save(b, 'WEBP', quality=74 if name == 'small' else 78, method=6)
        file = f'{key}-{width}.{hashlib.sha256(b.getvalue()).hexdigest()[:8]}.webp'
        (OUT / file).write_bytes(b.getvalue())
        wrote.add(file); listed[key][name] = file; bytes_ += len(b.getvalue()) if name == 'small' else 0
for old in OUT.glob('*.webp'):
    if old.name not in wrote:
        old.unlink()

# Each borrowed or missing picture goes on the list by name.
borrowed, missing = {}, []
for key in PLACES:
    if key in listed:
        continue
    lender = next((k for k in sorted(MAY_LEND) if k in listed and k.split('-')[0] == key.split('-')[0]), None)
    if lender:
        borrowed[key] = lender
    else:
        missing.append(key)
(WEB / 'src/render/faces/pictures.ts').write_text(f"""/** Written by scripts/pictures.py. Do not edit. */
export const PICTURES: Readonly<Record<string, {{ small: string; large: string }}>> = {json.dumps(listed, indent=2)};
/** Cities showing another city's picture until they have their own. That picture must name no place. */
export const BORROWED: Readonly<Record<string, string>> = {json.dumps(borrowed, indent=2)};
/** Cities with no picture, which show the symbol of their group. */
export const MISSING: readonly string[] = {json.dumps(missing, indent=2)};
""")
scenes = [k for k in listed if not re.match(r'(action|cloth|panel|rent|wild|money)-', k)]
print(f'{len(listed)} pictures, {len(scenes)} places ({", ".join(scenes)}), all small ones together {bytes_ // 1024} KB')
print('borrowed:', borrowed or 'none')
print(f'{len(missing)} without a picture')
