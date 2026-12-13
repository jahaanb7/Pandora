"""Run: python -m unittest sim.tests.test_core -v   (from the repo root, with numpy+scipy)."""
import unittest, numpy as np
from sim import model as M, smc, baselines as B, scoring as S

def fake_temp(n=2556, seed=0):
    rng = np.random.default_rng(seed); t = np.arange(n); return -5.7 + 9 * np.sin(2 * np.pi * (t - 110) / 365.25) + rng.normal(0, 2, n)

class TestModel(unittest.TestCase):
    def test_closed_form_constant_forcing(self):
        z = np.zeros(3000); th = np.array([[np.log(0.04), np.log(0.01), 0.0]])        # g = 1
        v, x, tf = M.trajectories(th, z); v0, A = 0.04, 0.01
        self.assertAlmostEqual(float(tf[0]), (1 / v0 - 1 / M.V_CRIT) / A, delta=2)      # failure day from 1/v = 1/v0 - A t
        t = 800; self.assertAlmostEqual(float(v[0, t]), 1 / (1 / v0 - A * t), delta=0.02 * 1 / (1 / v0 - A * t))
        self.assertAlmostEqual(float(x[0, t]), -np.log(1 - A * v0 * t) / A, delta=0.03 * (-np.log(1 - A * v0 * t) / A))  # integral of v
    def test_no_future_leakage_in_forcing(self):
        temp = fake_temp(); f = M.Forcing(temp); k = 1500; z1 = f.series(k)
        temp2 = temp.copy(); temp2[k + 1:] += 50; z2 = M.Forcing(temp2).series(k)       # change the future drastically
        self.assertTrue(np.allclose(z1, z2))                                            # forecast forcing must not depend on it
    def test_failed_particles_have_nan_after_failure(self):
        th = np.array([[np.log(0.04), np.log(0.05), 0.0]]); v, x, tf = M.trajectories(th, np.zeros(2000))
        self.assertTrue(np.isfinite(tf[0]) and np.isnan(x[0, int(tf[0]) + 1]) and np.isfinite(x[0, int(tf[0]) - 1]))

class TestFilter(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.F = M.Forcing(fake_temp()); cls.z = cls.F.series(2555)   # z is used only to generate the synthetic truth
        cls.truth = np.array([[np.log(0.04), np.log(0.012), 0.5]])
        v, x, tf = M.trajectories(cls.truth, cls.z); cls.tf = int(tf[0]); cls.x = x[0]
        rng = np.random.default_rng(5); cls.days = np.arange(0, cls.tf - 1, 12); cls.sig = 1.0
        cls.obs = cls.x[cls.days] + rng.normal(0, cls.sig, len(cls.days))
    def forecast(self, cutoff, n=1200):
        m = self.days <= cutoff; z = self.F.series(cutoff)          # forecast sees weather only up to the cutoff
        r = smc.run(z, self.days[m], self.obs[m] - self.obs[m][0], np.full(m.sum(), self.sig * 1.4), n=n, seed=3); return r, smc.prob_fail_within(r, cutoff, 30)
    def test_truth_fails_inside_series(self): self.assertTrue(500 < self.tf < 2500, self.tf)
    def test_weights_and_ess(self):
        r, p = self.forecast(self.tf - 300); self.assertAlmostEqual(float(r["w"].sum()), 1.0, places=6)
        self.assertTrue(np.all(np.diff(r['betas']) > 0) and r['betas'][-1] == 1.0)   # tempering schedule is increasing and ends at 1
    def test_probability_rises_toward_failure(self):
        far = self.forecast(self.tf - 600)[1]; near = self.forecast(self.tf - 25)[1]
        self.assertGreater(near, far); self.assertGreater(near, 0.5, f"near={near}"); self.assertLess(far, 0.3, f"far={far}")
    def test_beats_prior_only_near_failure(self):
        c = self.tf - 25; pm = self.forecast(c)[1]; pp = B.prior_only(self.F.series(c), c, 30)
        self.assertLess((1 - pm) ** 2, (1 - pp) ** 2)                                  # truth fails in window: closer to 1 is better
    def test_recovers_acceleration_parameter(self):
        r, _ = self.forecast(self.tf - 25); medA = np.median(r["theta"][:, 1]); self.assertLess(abs(medA - self.truth[0, 1]), np.log(3), f"log A {medA} vs {self.truth[0,1]}")

class TestBaselinesScoring(unittest.TestCase):
    def test_inverse_velocity_on_clean_blowup(self):
        z = np.zeros(1500); th = np.array([[np.log(0.04), np.log(0.03), 0.0]]); v, x, tf = M.trajectories(th, z); tf = int(tf[0])
        days = np.arange(0, tf - 20, 10); p_near = B.inverse_velocity(days, x[0][days], tf - 21, 60); p_far = B.inverse_velocity(days[:20], x[0][days[:20]], int(days[19]), 30)
        self.assertGreater(p_near, 0.5, p_near); self.assertLess(p_far, 0.2, p_far)
    def test_scoring(self):
        self.assertAlmostEqual(S.brier([1, 0], [1, 0]), 0.0); self.assertLess(S.log_score([0.9], [1]), 0.0)
        lo, hi = S.wilson(0, 10); self.assertEqual(lo, 0.0); self.assertGreater(hi, 0.25)   # zero events in 10 windows still allows about 28%
        self.assertEqual(S.first_crossing([1, 2, 3], [0.1, 0.3, 0.6], 0.25), 2)
if __name__ == "__main__": unittest.main()
