"""G0 measurement: optical offset-tracking noise on real Sentinel-2 pairs (10 m pixels), versus the reported moraine speed."""
import glob, numpy as np
from common import *
from track import track
fs = sorted(glob.glob(f"{RAW}/s2_2020-11-*.npz")); imgs = {f.split("s2_")[1][:10]: np.load(f)["red"] for f in fs}
d = sorted(imgs); base = d[0]
print("pair                 days  patches  median_shift_px(dx,dy)   noise_sigma_px (robust)   noise_m   moraine_15m/yr_in_px")
for other in d[1:]:
    t = track(imgs[base], imgs[other]); t = t[t[:, 4] > 0.3]
    med = np.median(t[:, 2:4], axis=0); res = t[:, 2:4] - med; sig = 1.4826 * np.median(np.abs(res), axis=0).mean()
    days = (np.datetime64(other) - np.datetime64(base)).astype(int); sig_m = sig * 10; mor = 15 / 365 * days / 10
    print(f"{base} -> {other}  {days:3d}  {len(t):6d}   ({med[0]:+.3f},{med[1]:+.3f})            {sig:.3f}                   {sig_m:.2f}      {mor:.3f}")
