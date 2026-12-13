"""Run the frozen blind hindcast (see docs/PROTOCOL.md). Usage from the repo root: python -m sim.run_blind  -> data/processed/blind_results.json"""
import json, numpy as np
from . import model as M, smc, baselines as B, scoring as S
FAIL = np.datetime64("2023-10-03"); CUT = "2021-12-31"; SIG = 0.5; WIN = 30
W = json.load(open("data/processed/weather.json")); F = M.Forcing(W["temp_c"], start=W["start"])
D = json.load(open("data/processed/disp_series_v2.json")); rows = [r for r in D["rows"] if r.get("north_glacier")]
pre = np.array([[r["north_glacier"]["dx_m"], r["north_glacier"]["dy_m"]] for r in rows if r["date"] <= CUT]); u = np.linalg.svd(pre, full_matrices=False)[2][0]   # direction from pre-cutoff data only
if (pre @ u).sum() < 0: u = -u
ref = D["reference"]; obs = [(F.day(ref), 0.0)] + [(F.day(r["date"]), float(np.dot([r["north_glacier"]["dx_m"], r["north_glacier"]["dy_m"]], u))) for r in rows]
obs.sort(); od = np.array([o[0] for o in obs]); ox = np.array([o[1] for o in obs])
issues = [str(np.datetime64("2020-03") + k) + "-01" for k in range(44)]; res = []
for iss in issues:
    k = F.day(iss); z = F.series(k); m = od <= k; hit_win = bool(np.datetime64(iss) < FAIL <= np.datetime64(iss) + WIN)
    r = smc.run(z, od[m], ox[m] - ox[m][0], np.full(m.sum(), SIG), n=1500, seed=0)
    row = dict(issue=iss, hit_window=hit_win, n_obs=int(m.sum()), p_filter=smc.prob_fail_within(r, k, WIN), p_prior=B.prior_only(z, k, WIN), p_invvel=B.inverse_velocity(od[m], ox[m], k, WIN), p_threshold=B.threshold(od[m], ox[m], k, WIN),
               ess_min=float(min(r["ess"])), median_v0_m_yr=float(np.exp(np.median(r["theta"][:, 0])) * 365), median_A=float(np.exp(np.median(r["theta"][:, 1]))))
    res.append(row); print(iss, "hit" if hit_win else "   ", f"obs={row['n_obs']:3d} filter={row['p_filter']:.3f} prior={row['p_prior']:.3f} invvel={row['p_invvel']:.2f} thr={row['p_threshold']:.0f}  v0~{row['median_v0_m_yr']:.1f} m/yr")
y = [r["hit_window"] for r in res]; summ = {}
for name in ("p_filter", "p_prior", "p_invvel", "p_threshold"):
    p = [r[name] for r in res]; fa = sum(1 for r in res if not r["hit_window"] and r[name] >= 0.25); hits = sum(1 for r in res if r["hit_window"] and r[name] >= 0.25)
    summ[name] = dict(brier=S.brier(p, y), log_score=S.log_score(p, y), hits=hits, hit_windows=sum(y), false_alarms=fa, nonevent_windows=len(y) - sum(y), false_alarm_wilson95=S.wilson(fa, len(y) - sum(y)))
print(json.dumps(summ, indent=1)); json.dump(dict(protocol="PROTOCOL.md", direction=u.tolist(), results=res, summary=summ), open("data/processed/blind_results.json", "w"), indent=1)
