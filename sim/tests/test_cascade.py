"""Run: python -m unittest sim.tests.test_cascade -v"""
import unittest, numpy as np
from sim import cascade as K
FP = "data/processed/flowpath.json"
class T(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.p = K.load_path(FP)
    def test_path_descends(self): self.assertGreater(self.p["z"][0] - self.p["z"][-1], 3000); self.assertTrue(np.all(np.diff(self.p["z"]) <= 1e-9))
    def test_mass_balance(self):
        r = K.route(self.p, V_w=20e6, T_s=3600, t_end_s=3 * 3600); self.assertLess(abs(r["mass_balance_rel_error"]), 0.02, r["mass_balance_rel_error"])
        self.assertAlmostEqual(r["inflow_Mm3"], 20.0, delta=0.6)                                                      # hydrograph integrates to V_w
    def test_manning_normal_depth(self):
        x = np.arange(0, 20000, 200.0); path = dict(x=x, z=3000 - 0.02 * x, lat=x * 0, lon=x * 0); B, n, S = 40.0, 0.05, 0.02
        r = K.route(path, V_w=3600 * 200, T_s=3600, n=n, width=lambda z: B, t_end_s=1.5 * 3600, stations_km=(5,)); Q = r["peak_Q_m3s"][5]
        hn = (Q * n / (B * np.sqrt(S))) ** 0.6; self.assertAlmostEqual(r["peak_h_m"][5], hn, delta=0.25 * hn)         # peak depth matches Manning depth for the peak Q
    def test_bigger_flood_faster_and_higher(self):
        a = K.route(self.p, 10e6, 3600); b = K.route(self.p, 50e6, 3600)
        self.assertGreater(b["peak_Q_m3s"][40], a["peak_Q_m3s"][40]); self.assertLessEqual(b["arrival_min"][40], a["arrival_min"][40] + 1)
    def test_arrival_monotone_downstream(self):
        r = K.route(self.p, 30e6, 3600, t_end_s=6 * 3600); ar = [v for k, v in sorted(r["arrival_min"].items()) if v is not None]; self.assertEqual(ar, sorted(ar)); self.assertGreaterEqual(len(ar), 4)
if __name__ == "__main__": unittest.main()
