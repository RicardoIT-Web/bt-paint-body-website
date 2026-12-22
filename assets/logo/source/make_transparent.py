"""Turns the supplied badge (original-supplied.png, black background) into a transparent logo.png.

Usage: python3 make_transparent.py original-supplied.png logo.png   (needs numpy, scipy, pillow)
The other sizes are plain resizes of logo.png."""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(np.float32)
lum = a.max(axis=2)
dark = lum < 60
lab, n = ndi.label(dark)
outside = np.zeros_like(dark)
H, W = dark.shape
for l in set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1]):
    if l: outside |= lab == l
# the outer white outline separates the outside from the badge interior
near = ndi.binary_dilation(outside, iterations=4) & ~outside
alpha = np.ones((H, W), np.float32)
alpha[outside] = 0
# fringe: edge pixels blend white outline with black bg -> recover coverage from brightness, recolour white
cov = np.clip(lum / 235.0, 0, 1)
alpha[near] = cov[near]
rgb = a.copy()
rgb[near] = 255.0
res = np.dstack([rgb, alpha * 255]).astype(np.uint8)
img = Image.fromarray(res, 'RGBA')
bbox = img.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
pad = 6
img = img.crop((max(bbox[0]-pad,0), max(bbox[1]-pad,0), min(bbox[2]+pad,W), min(bbox[3]+pad,H)))
img.save(out); print(img.size)
