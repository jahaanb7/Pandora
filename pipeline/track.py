"""Patch-wise normalised cross-correlation offset tracking (numpy only). shift (dx,dy) in pixels of patch content from image a to image b."""
import numpy as np
def _win(n): w = np.hanning(n); return np.outer(w, w)
def track(a, b, patch=64, stride=32, min_std=60.0):
    assert a.shape == b.shape, 'images must be co-registered to the same grid'
    a = a.astype(np.float32); b = b.astype(np.float32); W = _win(patch); out = []
    for y in range(0, a.shape[0] - patch + 1, stride):
        for x in range(0, a.shape[1] - patch + 1, stride):
            pa, pb = a[y:y+patch, x:x+patch], b[y:y+patch, x:x+patch]
            if pa.std() < min_std or pb.std() < min_std or (pa == 0).mean() > 0.01 or (pb == 0).mean() > 0.01: continue
            pa = (pa - pa.mean()) * W; pb = (pb - pb.mean()) * W
            c = np.fft.fftshift(np.fft.ifft2(np.fft.fft2(pb) * np.conj(np.fft.fft2(pa))).real)
            c /= (np.sqrt((pa**2).sum() * (pb**2).sum()) + 1e-9); iy, ix = np.unravel_index(np.argmax(c), c.shape)
            if 1 <= iy < patch - 1 and 1 <= ix < patch - 1:
                def sub(m, z, p):  # parabolic sub-pixel refinement
                    d = m - 2 * z + p; return 0.0 if abs(d) < 1e-9 else 0.5 * (m - p) / d
                dy = iy - patch // 2 + sub(c[iy-1, ix], c[iy, ix], c[iy+1, ix]); dx = ix - patch // 2 + sub(c[iy, ix-1], c[iy, ix], c[iy, ix+1])
                out.append((x + patch // 2, y + patch // 2, dx, dy, float(c[iy, ix])))
    return np.array(out)
