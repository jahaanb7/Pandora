"""1-D flood routing along the real river path (data/processed/flowpath.json).
Diffusive-wave (inertia ignored) with a rectangular channel of width B(x) and Manning roughness n, explicit finite-volume scheme:
  dA/dt + dQ/dx = 0,  Q = B h * (1/n) * h^(2/3) * sqrt(S_f),  S_f = S0 - dh/dx   (kinematic when dh/dx -> 0).
Source: triangular hydrograph at the lake outlet with total water volume V_w and duration T. Debris bulking: the mixture discharge is the water discharge divided by (1 - Cv).
Everything here is a stylised order-of-magnitude model: channel width, roughness, and bulking are assumptions (declared in `defaults`), not measured."""
import json, numpy as np

defaults = dict(n=0.07, width_m=lambda z: float(np.interp(z, [1000, 3000, 5200], [60.0, 40.0, 25.0])), Cv=0.4, dx_m=200.0)

def load_path(fn, dx_m=200.0):
    p = json.load(open(fn))["path"]; d = np.array([q["d_km"] for q in p]) * 1000; z = np.array([q["z"] for q in p]); lat = np.array([q["lat"] for q in p]); lon = np.array([q["lon"] for q in p])
    x = np.arange(0, d[-1], dx_m); zs = np.interp(x, d, z)
    k = max(1, int(2000 / dx_m)); zs = np.convolve(np.pad(zs, (k, k), mode="edge"), np.ones(2 * k + 1) / (2 * k + 1), mode="valid")   # smooth 60 m grid noise over about 2 km
    zs = np.minimum.accumulate(zs)                                                                                                       # river never runs uphill
    return dict(x=x, z=zs, lat=np.interp(x, d, lat), lon=np.interp(x, d, lon))

def route(path, V_w, T_s, n=0.07, Cv=0.4, width=None, t_end_s=4 * 3600, stations_km=(10, 20, 30, 40, 50, 60, 70), q_min=1.0, snap_every_s=None):
    """Returns dict with arrival times (first Q>q_min m3/s), peak water discharge, peak depth, and mass-balance error. Water volume is conserved (checked)."""
    x, z = path["x"], path["z"]; N = len(x); dx = x[1] - x[0]; width = width or defaults["width_m"]
    B = np.array([width(zz) for zz in z]); S0 = np.maximum(-np.gradient(z, dx), 1e-4); h = np.full(N, 1e-3)
    Qp = 2 * V_w / T_s                                                                                                  # triangular hydrograph, peak at T/2
    def qin(t): return Qp * (t / (T_s / 2) if t < T_s / 2 else max(0.0, 2 - t / (T_s / 2)))
    snaps = []; next_snap = 0.0
    t = 0.0; arr = {s: None for s in stations_km}; peak = {s: 0.0 for s in stations_km}; hpeak = {s: 0.0 for s in stations_km}
    idx = {s: int(s * 1000 / dx) for s in stations_km if int(s * 1000 / dx) < N}; inflow = 0.0; outflow = 0.0
    while t < t_end_s:
        dh = np.gradient(h, dx); Sf = np.maximum(S0 - dh, 1e-5)
        Q = B * h * (1 / n) * h ** (2 / 3) * np.sqrt(Sf)
        c = np.max(Q / np.maximum(B * h, 1e-6) * 5 / 3); dt = min(0.4 * dx / max(c, 0.5), 20.0)                            # CFL on the kinematic celerity (before the boundary override)
        Q[0] = qin(t)                                                                                                   # inflow boundary: prescribed discharge
        Qf = np.empty(N + 1); Qf[0] = Q[0]; Qf[1:N] = Q[:-1]; Qf[N] = Q[-1]                                              # upwind (flow is downstream)
        Qf[1:N] = np.minimum(Qf[1:N], h[:-1] * B[:-1] * dx / dt + 0)                                                      # cannot move more than the cell holds
        h = np.maximum(h + dt * (Qf[:-1] - Qf[1:]) / (B * dx), 1e-3); inflow += Qf[0] * dt; outflow += Qf[N] * dt; t += dt
        if snap_every_s and t >= next_snap: snaps.append((t, h.copy(), Q.copy())); next_snap += snap_every_s
        for s, i in idx.items():
            if Q[i] > q_min and arr[s] is None: arr[s] = t
            peak[s] = max(peak[s], float(Q[i])); hpeak[s] = max(hpeak[s], float(h[i]))
    stored = float(np.sum(h * B * dx)) - float(np.sum(np.full(N, 1e-3) * B * dx))
    err = (inflow - outflow - stored) / max(inflow, 1.0)
    return dict(arrival_min={s: None if v is None else v / 60 for s, v in arr.items()}, peak_Q_m3s={s: v for s, v in peak.items() if s in idx}, peak_h_m={s: v for s, v in hpeak.items() if s in idx},
                peak_Q_bulked={s: v / (1 - Cv) for s, v in peak.items() if s in idx}, mass_balance_rel_error=float(err), inflow_Mm3=inflow / 1e6, snapshots=snaps)
