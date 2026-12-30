# Assumptions (Phase 2)

This engine is a **standalone** Node TypeScript library. It does not import
NutriTrack, Expo, React Native, Supabase, Vercel, databases, env vars, or AI
SDKs. It runs entirely offline. Public functions are deterministic given their
arguments and an explicit RNG seed.

## Physics (simulator)

- Daily energy imbalance is true metabolizable intake minus true TEE.
- Tissue energy densities are **9,400 kcal/kg fat** and **1,800 kcal/kg lean**
  (Hall / Forbes order). **Not** 7,700 kcal/kg.
- Fat vs lean partition uses Forbes \(p = 10.4 / (10.4 + \mathrm{FM})\).
- Scale weight is tissue + glycogen + bound water (~3 g/g glycogen) +
  extracellular water + GI contents + measurement noise.
- BMR is Mifflin–St Jeor on **tissue** mass, used to scale a true-maintenance
  knob as mass changes. App TDEE is a prior, not truth.
- Adaptive thermogenesis is a slow first-order pull of TEE toward a deficit.
- Morning protocol: snapshot, emit observation, then apply that day's energy.
  The last day's intake has no following morning in the returned series.
- Empty intake logs are `null` + `intakeQuality: "empty"`, never 0 kcal.

## Baselines vs engine

NutriTrack linear goal-path, first–last delta, 7-day moving average, OLS, and
7,700 kcal/kg live only in `src/baselines/` as Phase 3 predictors. The
simulator must not call those densities or the linear path as process physics.
See [baselines-vs-engine.md](baselines-vs-engine.md) and
[phase3-baselines.md](phase3-baselines.md).

## Seeds and leakage

Development, parameter selection, validation, and held-out evaluation use
**disjoint seed namespaces**. Hold-out scenarios are not the tuning bar.
See [seeds.md](seeds.md).

## Estimator (Phase 4)

EKF over `[FM, FFM, G, E, b, β]`. Tissue (FM+FFM) is the goal quantity; scale
includes glycogen/water/GI. Maintenance is emitted only when identifiable.
Under-report and sparse weigh-ins set `insufficient` and leave
`impliedMaintenanceKcal` null. The filter never reads simulator ground truth.
Q/R are documented a priori constants, not a held-out fit. See
[phase4-estimator.md](phase4-estimator.md) and
[identifiability.md](identifiability.md).

## Forecaster (Phase 5)

Open-loop propagation of the last-day EKF posterior under a planned intake
scenario. Tissue and scale are separate trajectories with 50/80/95 bands
only when \(P\) is symmetric, PSD, and well-conditioned; invalid \(P\)
does not yield fake bands. Hitting times are **tissue** first-crossings of
`goalKg`. The default date law is a lag-1 Markov first-passage
**approximation**, not the occupancy CDF \(\Phi((\mathrm{goal}-\mu_t)/\sigma_t)\)
and not a calibrated probability. No point goal date when the posterior is
insufficient or \(P\) is unusable. Does not call the simulator.
See [phase5-forecaster.md](phase5-forecaster.md).

## Evaluation (Phase 6)

`evaluate()` is the central leaderboard. It reads simulator truth independently,
scores the EKF prefix and the open-loop forecast suffix, and compares both to
Phase 3 baselines from the **same origin** and the **same true tissue
crossing**. Daily tissue 50/80/95 coverage and goal-date 50/80/95 coverage
are **separate**. Truncated date intervals (a null bound) are
**censored/inconclusive**, not coverage successes. Interval width is reported
with coverage. Baseline **scale** RMSE is vs true scale; baseline tissue
RMSE is not reported unless that baseline estimates tissue (Phase 3
predictors do not). Goal-date error is reported only for predictors that
emit a date (linear path, first–last, naive 7700 — not OLS or 7-day MA).
`parameterSelection` seeds throw. See
[phase6-evaluation.md](phase6-evaluation.md).

## Dates

Civil `YYYY-MM-DD` with UTC day arithmetic. NutriTrack local-midnight `Date`
helpers are not copied.

## Policy that is not physics

Calorie floors (1,200 / 1,500 kcal) and exercise-suggestion minutes are app
policy. Floors are not enforced unless a scenario sets that intake. Exercise
kcal are not added on top of TDEE (would double-count the activity factor).
