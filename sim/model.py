"""Failure model. One ensemble member = (v0, A, gamma).
Inverse-velocity law with forcing:  dv/dt = A * v^2 * g(t),  g(t) = exp(gamma * z(t)),  z = standardised 30-day mean temperature.
Then 1/v(t) = 1/v0 - A*G(t), G(t) = integral of g.  Speed blows up when A*G = 1/v0; failure is declared when v reaches V_CRIT.
Units: v in m/day, A in 1/m, time in days from the series start. This is a stylised model (Fukuzono-type), not validated glaciology."""
import numpy as np
V_CRIT = 2.0                      # m/day: speed treated as failure
LOG_V0 = (np.log(0.04), 0.6)      # prior on initial speed: median 0.04 m/day (about 15 m/yr, reported order of magnitude), lognormal sd 0.6
LOG_A = (np.log(1e-4), np.log(1.0))   # log-uniform prior on A (1/m)
GAMMA = (0.0, 1.0)                # uniform prior on temperature sensitivity

class Forcing:
    """Daily temperature series -> z(t). Future days beyond `known_until` are replaced by a climatology built only from earlier years (no peeking)."""
    def __init__(self, temp_c, start="2016-10-01"):
        self.start = np.datetime64(start); self.temp = np.asarray(temp_c, float); self.n = len(self.temp)
    def day(self, date): return int((np.datetime64(date) - self.start).astype(int))
    def series(self, known_until_day):
        t = self.temp.copy(); k = int(known_until_day)
        if k < self.n - 1:                                              # fill the unknown future with the mean of the same day-of-year in known past years
            for d in range(k + 1, self.n):
                past = [t[j] for j in range(d % 365, k + 1, 365) if j <= k]
                t[d] = np.mean(past) if past else np.mean(t[:k + 1])
        sm = np.convolve(np.pad(t, (29, 0), mode="edge"), np.ones(30) / 30, mode="valid")
        return (sm - sm[:k + 1].mean()) / (sm[:k + 1].std() + 1e-9)       # standardise with known-past statistics only

def sample_prior(n, rng):
    return np.column_stack([rng.normal(LOG_V0[0], LOG_V0[1], n), rng.uniform(*LOG_A, n), rng.uniform(*GAMMA, n)])

def trajectories(theta, z):
    """theta (N,3) = (log v0, log A, gamma); z (T,) forcing. Returns velocity v (N,T), displacement x (N,T) (nan after failure), failure day t_f (N,) (inf = none)."""
    v0, A, gam = np.exp(theta[:, 0:1]), np.exp(theta[:, 1:2]), theta[:, 2:3]
    G = np.cumsum(np.exp(gam * z[None, :]), axis=1) - 1.0                  # G(0) = 0 for the first day (integral of g from day 0)
    inv = 1.0 / v0 - A * G
    fail = inv <= 1.0 / V_CRIT
    t_f = np.where(fail.any(axis=1), fail.argmax(axis=1), np.inf)
    v = 1.0 / np.maximum(inv, 1.0 / V_CRIT)
    x = np.cumsum(v, axis=1) - v[:, :1]                                    # displacement since day 0
    after = np.arange(z.size)[None, :] >= np.where(np.isinf(t_f), z.size + 1, t_f)[:, None]
    v = np.where(after, np.nan, v); x = np.where(after, np.nan, x)
    return v, x, t_f
