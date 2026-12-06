# Dev-only: generate unique scan-like JPEGs for the realistic large fixtures.
# Deterministic (seeded per page). Each page is photographic noise over a
# paper-like gradient with dark text-like bars, so the JPEGs are large and
# incompressible like real scanned pages — not flat colour blocks.
# Usage: python3 tools/make-large-fixtures.py [count] [width] [height] [quality]
# Writes benchmarks/fixtures/large-src/page-001.jpg ... (gitignored).
import os
import sys

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), '..', 'benchmarks', 'fixtures', 'large-src')
os.makedirs(OUT, exist_ok=True)

COUNT = int(sys.argv[1]) if len(sys.argv) > 1 else 505
W = int(sys.argv[2]) if len(sys.argv) > 2 else 1000
H = int(sys.argv[3]) if len(sys.argv) > 3 else 1300
Q = int(sys.argv[4]) if len(sys.argv) > 4 else 78

total = 0
for n in range(1, COUNT + 1):
    rng = np.random.default_rng(0xC0FFEE + n)
    # Paper gradient (varies per page) + photographic noise.
    gx = np.linspace(0, 1, W, dtype=np.float32)
    gy = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    base = 235 + 18 * gx[None, :] - 12 * gy
    noise = rng.normal(0, 26, (H, W)).astype(np.float32)
    img = np.clip(base + noise, 0, 255)
    # Dark text-like bars: 28-34 lines, jittered per page.
    lines = 28 + (n % 7)
    for li in range(lines):
        y0 = 60 + li * ((H - 120) // lines) + int(rng.integers(-3, 4))
        x0 = 60 + int(rng.integers(0, 80))
        x1 = W - 60 - int(rng.integers(0, 120))
        h = 7 + int(rng.integers(0, 5))
        img[y0:y0 + h, x0:x1] -= rng.uniform(90, 150)
    # A mid-grey "photo" block, position varies per page.
    bx = int(rng.integers(60, W - 420))
    by = int(rng.integers(60, H - 420))
    bw, bh = 320, 300
    block = rng.normal(128, 34, (bh, bw)).astype(np.float32)
    img[by:by + bh, bx:bx + bw] = np.clip(block, 0, 255)
    rgb = np.stack([img, img * 0.985, img * 0.96], axis=-1).clip(0, 255).astype(np.uint8)
    path = os.path.join(OUT, f'page-{n:03d}.jpg')
    Image.fromarray(rgb, 'RGB').save(path, 'JPEG', quality=Q, optimize=False)
    total += os.path.getsize(path)
    if n % 100 == 0 or n == COUNT:
        print(f'{n}/{COUNT} pages, {total / 1048576:.1f} MiB so far', flush=True)

print(f'done: {COUNT} JPEGs, {total} bytes ({total / 1048576:.2f} MiB), mean {total // COUNT} B/page')
