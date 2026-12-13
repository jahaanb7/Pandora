"""Tempered sequential Monte Carlo (Del Moral et al. style) for the static-parameter model: for a given data cutoff day, move N particles from the prior
to the posterior through adaptive likelihood tempering (target ESS = 0.5 N), with resampling and random-walk Metropolis moves. Student-t likelihood (nu=4) for outlier robustness."""
import numpy as np
from scipy.special import gammaln
from . import model as M
NU = 4.0
def log_t(res, sigma):
    r = res / sigma
    return gammaln((NU + 1) / 2) - gammaln(NU / 2) - 0.5 * np.log(NU * np.pi) - np.log(sigma) - (NU + 1) / 2 * np.log1p(r * r / NU)
def loglik(theta, z, obs_day, obs_x, obs_sigma, x0_day):
    """Log likelihood of observed displacements (relative to the observation at x0_day) under each particle. Particles that have failed before an observation get -inf."""
    v, x, t_f = M.trajectories(theta, z)
    pred = x[:, obs_day] - x[:, [x0_day]]
    ll = log_t(obs_x[None, :] - pred, obs_sigma[None, :]).sum(axis=1)
    return np.where(np.isfinite(ll), ll, -np.inf), t_f
def ess(w): return 1.0 / np.sum(w * w)
def run(z, obs_day, obs_x, obs_sigma, n=1500, seed=0, moves=4, x0_day=None, log=None):
    """Returns dict(theta, w (normalised), t_f, ess_hist, betas). obs arrays are only data on or before the cutoff day (the caller guarantees this)."""
    rng = np.random.default_rng(seed); obs_day = np.asarray(obs_day, int); obs_x = np.asarray(obs_x, float); obs_sigma = np.asarray(obs_sigma, float)
    x0_day = obs_day[0] if x0_day is None else x0_day
    th = M.sample_prior(n, rng); ll, t_f = loglik(th, z, obs_day, obs_x, obs_sigma, x0_day)
    if not np.isfinite(ll).any(): raise ValueError('no prior particle explains the data; widen the priors or check units')
    beta = 0.0; hist = []; betas = [0.0]
    while beta < 1.0:
        lo, hi = 0.0, 1.0 - beta                                           # find the largest step keeping ESS >= n/2
        def w_of(d): lw = d * ll; lw = np.where(np.isfinite(lw), lw, -np.inf); lw -= lw.max(); w = np.exp(lw); return w / w.sum()
        if ess(w_of(hi)) >= n / 2: d = hi
        else:
            for _ in range(40):
                mid = (lo + hi) / 2
                if ess(w_of(mid)) >= n / 2: lo = mid
                else: hi = mid
            d = max(lo, 1e-12)
        beta = min(1.0, beta + d); betas.append(beta); w = w_of(d); hist.append(float(ess(w)))
        idx = rng.choice(n, n, p=w); th, ll, t_f = th[idx], ll[idx], t_f[idx]   # resample
        cov = np.cov(th.T) * (2.38 ** 2 / th.shape[1]) * 0.5 + 1e-9 * np.eye(3)
        L = np.linalg.cholesky(cov)
        for _ in range(moves):                                              # random-walk Metropolis at the current temperature
            prop = th + rng.normal(size=th.shape) @ L.T
            inb = (prop[:, 1] >= M.LOG_A[0]) & (prop[:, 1] <= M.LOG_A[1]) & (prop[:, 2] >= M.GAMMA[0]) & (prop[:, 2] <= M.GAMMA[1])
            llp = np.full(n, -np.inf); tfp = np.full(n, np.inf)
            if inb.any(): llp[inb], tfp[inb] = loglik(prop[inb], z, obs_day, obs_x, obs_sigma, x0_day)
            lp_old = -0.5 * ((th[:, 0] - M.LOG_V0[0]) / M.LOG_V0[1]) ** 2; lp_new = -0.5 * ((prop[:, 0] - M.LOG_V0[0]) / M.LOG_V0[1]) ** 2
            acc = np.log(rng.uniform(size=n)) < beta * (llp - ll) + (lp_new - lp_old)
            acc &= np.isfinite(llp); th[acc], ll[acc], t_f[acc] = prop[acc], llp[acc], tfp[acc]
    w = np.full(n, 1.0 / n)
    return {"theta": th, "w": w, "t_f": t_f, "ess": hist, "betas": betas}
def prob_fail_within(res, from_day, days):
    """P(failure occurs in (from_day, from_day+days]) from the posterior particles. Failures before from_day are excluded (a failure already observed is not a forecast)."""
    tf, w = res["t_f"], res["w"]; alive = tf > from_day            # we know no failure happened up to from_day, so condition on survival
    return float(np.sum(w[alive & (tf <= from_day + days)]) / max(np.sum(w[alive]), 1e-300))
