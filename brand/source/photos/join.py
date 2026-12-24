"""Joins bands made by scenes.py. python3 join.py out.png width band1.png 0.0:0.35 band2.png 0.32:0.68 ..."""
import sys, numpy as np
from PIL import Image
out, W = sys.argv[1], int(sys.argv[2]); acc = wt = None
for f, r in zip(sys.argv[3::2], sys.argv[4::2]):
    im = np.asarray(Image.open(f).convert('RGB')).astype(float); h, w = im.shape[:2]; x = round(float(r.split(':')[0]) * W)
    if acc is None: acc, wt = np.zeros((h, W, 3)), np.zeros((h, W, 1))
    x = min(x, W - w); k = np.minimum(np.arange(w) + 1, np.arange(w)[::-1] + 1).clip(0, 40) / 40
    if x == 0: k[: w // 2] = 1
    if x + w >= W - 1: k[w // 2 :] = 1
    acc[:, x : x + w] += im * k[None, :, None]; wt[:, x : x + w] += k[None, :, None]
Image.fromarray((acc / wt).round().clip(0, 255).astype('uint8')).save(out); print(out, acc.shape)
