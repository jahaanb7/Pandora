"""Baselines Pandora must beat. All use only data on or before the forecast day."""
import numpy as np
from . import model as M
def prior_only(z, from_day, days, n=20000, seed=1):
    """Probability of failure in the window from the prior alone (no observations), conditioned on survival to from_day."""
    th = M.sample_prior(n, np.random.default_rng(seed)); _, _, tf = M.trajectories(th, z); alive = tf > from_day
    return float(np.sum(alive & (tf <= from_day + days)) / max(alive.sum(), 1))
def _speeds(obs_day, obs_x, min_gap=45):
    """Speed estimates (m/day) between observations at least min_gap days apart: returns (mid_day, speed)."""
    d, x = np.asarray(obs_day, float), np.asarray(obs_x, float); out = []; j = 0
    for i in range(len(d)):
        k = i + 1
        while k < len(d) and d[k] - d[i] < min_gap: k += 1
        if k < len(d): out.append(((d[i] + d[k]) / 2, (x[k] - x[i]) / (d[k] - d[i])))
    return np.array(out)
def inverse_velocity(obs_day, obs_x, from_day, days, n_boot=400, last=8, seed=2):
    """Fukuzono inverse-velocity forecast: fit a line to 1/speed over the last `last` speed estimates, extrapolate to 0, bootstrap the residuals.
    Returns P(failure in window) as the share of bootstrap fits whose zero-crossing lands in the window; 0 if fewer than 5 points or no speeding up."""
    sp = _speeds(obs_day, obs_x)
    if len(sp) < 5: return 0.0
    sp = sp[-last:]; sp = sp[sp[:, 1] > 1e-6]
    if len(sp) < 5: return 0.0
    t, iv = sp[:, 0], 1.0 / sp[:, 1]; rng = np.random.default_rng(seed); hits = 0; ok = 0
    b, a = np.polyfit(t, iv, 1); res = iv - (a + b * t)
    for _ in range(n_boot):
        ivb = a + b * t + rng.choice(res, len(res)); bb, aa = np.polyfit(t, ivb, 1)
        if bb < 0: ok += 1; tf = -aa / bb; hits += (from_day < tf <= from_day + days)
    return float(hits / n_boot)
def threshold(obs_day, obs_x, from_day, days):
    """Alarm (1.0) if the speed over the last ~90 days exceeds twice the speed over the 365 days before that, else 0.0."""
    d, x = np.asarray(obs_day, float), np.asarray(obs_x, float)
    rec = d >= d[-1] - 90; old = (d < d[-1] - 90) & (d >= d[-1] - 455)
    if rec.sum() < 2 or old.sum() < 2: return 0.0
    vr = (x[rec][-1] - x[rec][0]) / max(d[rec][-1] - d[rec][0], 1); vo = (x[old][-1] - x[old][0]) / max(d[old][-1] - d[old][0], 1)
    return 1.0 if vo > 1e-6 and vr > 2 * vo else 0.0
