# Makes the ground of a sunlit picture exactly the page colour, so the object stands on the page itself with no visible frame.
# python3 ground.py in.png out.png        (needs numpy and pillow)
import sys, numpy as np
from PIL import Image
a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(float); h, w, _ = a.shape
y, x = np.mgrid[0:h, 0:w]; u, v = x / w * 2 - 1, y / h * 2 - 1
B = np.stack([np.ones_like(u), u, v, u * u, v * v, u * v, u**3, v**3], -1)
lum, sat = a.mean(-1), a.max(-1) - a.min(-1)
edge = np.maximum(abs(u), abs(v)) > .8
ok = edge & (sat < 26) & (lum > 205)                       # plain ground near the border: no object, no shadow
for _ in range(4):                                          # fit a smooth surface, then drop whatever sits below it (soft shadow)
    s = np.flatnonzero(ok)[::37]; X = B.reshape(-1, 8)[s]; fit = [np.linalg.lstsq(X, a[..., c].ravel()[s], rcond=None)[0] for c in range(3)]
    g = np.stack([B @ f for f in fit], -1); ok &= (abs(a - g).max(-1) < 7)
out = a / g * np.array([243, 240, 231.])
Image.fromarray(np.clip(out + .5, 0, 255).astype('uint8')).save(sys.argv[2]); print(sys.argv[2], 'ground was', a[ok].mean(0).round(1), 'used', round(ok.mean() * 100, 1), '% of pixels')
