"""Scoring helpers: Brier, log score, Wilson interval, first crossing."""
import numpy as np
def brier(p, y): p, y = np.asarray(p, float), np.asarray(y, float); return float(np.mean((p - y) ** 2))
def log_score(p, y, eps=1e-4): p = np.clip(np.asarray(p, float), eps, 1 - eps); y = np.asarray(y, float); return float(np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))
def wilson(k, n, z=1.96):
    if n == 0: return (0.0, 1.0)
    p = k / n; d = 1 + z * z / n; c = p + z * z / (2 * n); h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return (max(0.0, (c - h) / d), min(1.0, (c + h) / d))
def first_crossing(days, p, level):
    for d, v in zip(days, p):
        if v >= level: return int(d)
    return None
