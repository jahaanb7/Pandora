"""Write reference outputs from the Python models so the JavaScript ports can be tested against them. Run from the repo root: python pipeline/12_parity_fixtures.py"""
import json, sys, numpy as np
sys.path.insert(0, ".")
from sim import cascade as K, model as M, smc
p = K.load_path("data/processed/flowpath.json"); out = {"cascade": [], "forecast": {}}
base_w = K.defaults["width_m"]
for case in (dict(V_w=50e6, T_s=5400, n=0.07, Cv=0.4, wscale=1.0), dict(V_w=20e6, T_s=3600, n=0.05, Cv=0.3, wscale=1.5), dict(V_w=80e6, T_s=7200, n=0.09, Cv=0.5, wscale=0.8)):
    r = K.route(p, case["V_w"], case["T_s"], n=case["n"], Cv=case["Cv"], width=lambda z, s=case["wscale"]: base_w(z) * s, t_end_s=4 * 3600, stations_km=(10, 30, 50, 70))
    out["cascade"].append(dict(params=case, arrival_min=r["arrival_min"], peak_Q_m3s=r["peak_Q_m3s"], peak_h_m=r["peak_h_m"], mass_balance_rel_error=r["mass_balance_rel_error"]))
# forecast fixture: synthetic truth, noisy observations, Python SMC probabilities at three issue days
W = json.load(open("data/processed/weather.json")); F = M.Forcing(W["temp_c"], start=W["start"]); truth = np.array([[np.log(0.04), np.log(0.012), 0.5]])
z_full = F.series(len(W["temp_c"]) - 1); v, x, tf = M.trajectories(truth, z_full); tf = int(tf[0]); rng = np.random.default_rng(5)
days = np.arange(1100, tf - 1, 12); obs = x[0][days] + rng.normal(0, 0.5, len(days))
fc = dict(temp_c=W["temp_c"], start=W["start"], truth_log=truth[0].tolist(), failure_day=tf, obs_days=days.tolist(), obs_x=obs.tolist(), sigma=0.5, runs=[])
for lead in (500, 150, 25):
    k = tf - lead; m = days <= k; z = F.series(k)
    r = smc.run(z, days[m], obs[m] - obs[m][0], np.full(m.sum(), 0.5), n=2000, seed=1)
    fc["runs"].append(dict(issue_day=k, p30=smc.prob_fail_within(r, k, 30), p14=smc.prob_fail_within(r, k, 14), p7=smc.prob_fail_within(r, k, 7), median_log_A=float(np.median(r["theta"][:, 1])), median_log_v0=float(np.median(r["theta"][:, 0]))))
out["forecast"] = fc; json.dump(out, open("viewer/test/fixtures/parity.json", "w"), separators=(",", ":")); print(json.dumps(out["cascade"][0]["arrival_min"]), [round(r["p30"], 3) for r in fc["runs"]], "failure day", tf)
