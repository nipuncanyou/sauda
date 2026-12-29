"""Pack the CC0 downloads into what the table loads.  python3 -I bake.py <downloads> <public/table3d>
wood-colour.webp 1K colour | wood-surface.webp RG normal, B roughness | cotton-surface.webp RG normal, B height
room.hdr 256x128, already turned so world +z is up and the window sits behind the top left of the table."""
import glob, math, os, sys
sys.path.append(os.path.expanduser('~/Library/Python/%d.%d/lib/python/site-packages' % sys.version_info[:2]))
import numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
YAW = float(sys.argv[3]) if len(sys.argv) > 3 else 1.62
PITCH = 0.42   # the window is hung higher than in the photograph, so the varnish can catch it from where you sit
ROOM = sys.argv[4] if len(sys.argv) > 4 else 'kiara_interior'

def load(a, m, size=None):
    im = Image.open(glob.glob(f'{src}/{a}/*_{m}_1k.jpg')[0])
    return im.resize((size, size), Image.LANCZOS) if size else im

W = 'walnut_veneer_02'
load(W, 'diff').convert('RGB').save(f'{out}/wood-colour.webp', quality=86, method=6)
n, r = np.asarray(load(W, 'nor_gl').convert('RGB')), np.asarray(load(W, 'rough').convert('L'))
Image.fromarray(np.dstack([n[..., 0], n[..., 1], r])).save(f'{out}/wood-surface.webp', quality=82, method=6)
L = 'rough_linen'
n, h = np.asarray(load(L, 'nor_gl', 512).convert('RGB')), np.asarray(load(L, 'disp', 512).convert('L')).astype(float)
h = np.clip((h - h.mean()) / (h.std() * 5) + .5, 0, 1) * 255
Image.fromarray(np.dstack([n[..., 0], n[..., 1], h.astype(np.uint8)])).save(f'{out}/cotton-surface.webp', quality=84, method=6)

def read_hdr(p):
    b = open(p, 'rb').read(); i = b.index(b'\n\n') + 2; j = b.index(b'\n', i)
    dims = b[i:j].split(); h, w = int(dims[1]), int(dims[3]); i = j + 1
    img = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        assert b[i] == 2 and b[i+1] == 2; i += 4
        for c in range(4):
            x = 0
            while x < w:
                k = b[i]; i += 1
                if k > 128: img[y, x:x+k-128, c] = b[i]; i += 1; x += k - 128
                else: img[y, x:x+k, c] = np.frombuffer(b[i:i+k], np.uint8); i += k; x += k
    e = np.ldexp(1.0, img[..., 3].astype(int) - 136)
    return img[..., :3] * e[..., None]

env = read_hdr(glob.glob(f'{src}/{ROOM}/*.hdr')[0]); eh, ew = env.shape[:2]
SS, w, h = 4, 256, 128
v, u = np.mgrid[0:h*SS, 0:w*SS]; u = (u + .5) / (w*SS); v = (v + .5) / (h*SS)
phi, el = (u - .5) * 2 * math.pi, (.5 - v) * math.pi
d = np.stack([np.cos(el) * np.cos(phi), np.sin(el), np.cos(el) * np.sin(phi)], -1)   # three.js direction for this texel
up, east, north = d[..., 2], d[..., 0], d[..., 1]                                    # table world: z up, y away from you
north, up = north*math.cos(PITCH) + up*math.sin(PITCH), up*math.cos(PITCH) - north*math.sin(PITCH)
az = np.arctan2(east, north) + YAW
eu, ev = (az / (2*math.pi) + .5) % 1, .5 - np.arcsin(np.clip(up, -1, 1)) / math.pi
s = env[np.clip((ev*eh).astype(int), 0, eh-1), (eu*ew).astype(int) % ew]
s = np.minimum(s, 24).reshape(h, SS, w, SS, 3).mean((1, 3))
s = s * np.array([1.14, 1.0, .83])   # the last warm half hour: the photograph was graded neutral
print('room mean', s.mean((0, 1)), 'max', s.max())
m = s.max(-1); e = np.where(m > 1e-9, np.floor(np.log2(np.maximum(m, 1e-9))) + 1, 0)
rgbe = np.dstack([np.clip(s / np.ldexp(1.0, e.astype(int))[..., None] * 256, 0, 255), e + 128]).astype(np.uint8)
rgbe[m <= 1e-9] = 0
with open(f'{out}/room.hdr', 'wb') as f:
    f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n' % (h, w)); f.write(rgbe.tobytes())
Image.fromarray((np.clip(s / (1 + s), 0, 1) ** (1/2.2) * 255).astype(np.uint8)).save('/private/tmp/claude-501/s/042185219887/scratchpad/ph/room.png')
flat = np.clip(env / (1 + env), 0, 1) ** (1/2.2) * 255
Image.fromarray(flat.astype(np.uint8)).save('/private/tmp/claude-501/s/042185219887/scratchpad/ph/env.png')
