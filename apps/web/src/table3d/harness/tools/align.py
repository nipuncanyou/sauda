"""align.py <prefix>: shift between each card in <prefix>-3d.png and <prefix>-dom.png, to a fraction of a pixel, and how sharp each is."""
import sys, json, site
sys.path.append(site.getusersitepackages())
import numpy as np
from PIL import Image
pre = sys.argv[1]; meta = json.load(open(pre + '.json')); d = meta['d']
a, b = (np.asarray(Image.open(f'{pre}-{k}.png').convert('L'), float) for k in ('3d', 'dom'))
def edges(im): gy, gx = np.gradient(im); return np.hypot(gx, gy)
worst = 0; sharp = []
for c in meta['boxes']:
    w, h = c['width'] * d, c['width'] * 88 / 63 * d; x, y = c['x'] * d - w / 2, c['y'] * d - h / 2; m = 6
    x0, y0, x1, y1 = (int(round(v)) for v in (x - m, y - m, x + w + m, y + h + m))
    if x0 < 0 or y0 < 0 or x1 > a.shape[1] or y1 > a.shape[0]: continue
    p, q = edges(a[y0:y1, x0:x1]), edges(b[y0:y1, x0:x1]); p, q = p - p.mean(), q - q.mean()
    win = np.outer(np.hanning(p.shape[0]), np.hanning(p.shape[1])); r = np.fft.fftshift(np.real(np.fft.ifft2(np.fft.fft2(p * win) * np.conj(np.fft.fft2(q * win)))))
    # A card back repeats every 8 px, so a match one star away looks as good as the right one. Search less than half a
    # repeat for backs; a best match on the rim of that window counts as a miss below.
    if c['k'].startswith('hidden'):
        J, I = np.ogrid[:r.shape[0], :r.shape[1]]; n = 3.5 * d; r = np.where((abs(J - r.shape[0] // 2) <= n) & (abs(I - r.shape[1] // 2) <= n), r, -np.inf)
        j, i = np.unravel_index(r.argmax(), r.shape)
        if max(abs(j - r.shape[0] // 2), abs(i - r.shape[1] // 2)) >= n - 1: worst = 99; print('     back does not match', c['k']); continue
    j, i = np.unravel_index(r.argmax(), r.shape); sub = lambda l, m_, n: 0 if l - 2 * m_ + n == 0 else .5 * (l - n) / (l - 2 * m_ + n)
    if not (0 < j < r.shape[0] - 1 and 0 < i < r.shape[1] - 1): dx = dy = 99
    else: dx, dy = i + sub(r[j, i-1], r[j, i], r[j, i+1]) - r.shape[1] // 2, j + sub(r[j-1, i], r[j, i], r[j+1, i]) - r.shape[0] // 2
    e = max(abs(dx), abs(dy)) / d; worst = max(worst, e)
    if e >= 1: print('     off:', c['k'], c['z'], round(dx / d, 2), round(dy / d, 2))
    k = 12; s = lambda im: np.percentile(edges(im[y0+k:y1-k, x0+k:x1-k]), 99) / max(1, np.percentile(im[y0+k:y1-k, x0+k:x1-k], 97) - np.percentile(im[y0+k:y1-k, x0+k:x1-k], 3)); sharp.append(s(a) / s(b))
print(f"     {len(sharp)} cards, largest shift {worst:.2f} css px, edge sharpness against the page {min(sharp):.2f} to {max(sharp):.2f} (1 is the same)")
sys.exit(int(worst >= 1))
