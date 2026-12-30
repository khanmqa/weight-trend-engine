# Identifiability fixtures

These fixtures exist so neither baselines nor the EKF can quietly invert a
biased food log into a precise maintenance number.

## Setup

Simulator emits **separate** `groundTruth` and `observations`.

- Truth: `trueMaintenanceKcal`, `trueIntakeKcal`, `trueTeeKcal`, tissue, noiseless scale.
- Observations: `scaleKg` (nullable), `intakeKcal` (reported, nullable), `intakeQuality`.
- Observation type has **no** fat/lean/true TEE fields.

Preset `underReporting` (hold-out) sets a systematic under-report fraction.
Ground truth intake stays at the configured true kcal.

## What “insufficient” means

`diagnoseLoggedIntakeIdentifiability(series)` (evaluation **fixture**, not a
filter):

1. Reads true maintenance from simulator truth, not from logs.
2. Compares mean logged vs mean true intake.
3. Builds a naive implied TDEE: logged intake − 7,700 × scale slope
   (NutriTrack-style inversion).
4. If logs are systematically low: **`status: "insufficient"`**. The naive
   point does **not** recover true maintenance. Passing by emitting that
   point TDEE is a **failure**.

Honest logs (`consistentTracking`) are labeled `identifiable` as a contrast.

## Phase 3 baselines

`naiveEnergy` reports `identifiability: "insufficient"` on this fixture (logged
energy vs Mifflin prior disagree by > 200 kcal/day). Scale-only baselines never
claim TDEE. Held-out numbers: [phase3-baselines.md](phase3-baselines.md).

## Phase 4 EKF

`estimate(observations, priors)` never sees ground truth. On under-reported
intake it sets `flags.underReportedIntake` and `impliedMaintenanceKcal = null`.
Sparse weigh-ins (few points or a ≥7-day gap) set `flags.sparseWeighIns`.
Posterior SDs stay on the result for intervals. Held-out numbers:
[phase4-estimator.md](phase4-estimator.md).

## Phase 5 forecast

`forecast(posterior, scenario)` copies those flags. Under-report and
unusable covariance **withhold a point goal date**. Valid-but-insufficient
\(P\) still returns 50/80/95 bands. If \(P\) fails symmetry, PSD, or
condition checks, bands are **null** (mean trajectory only) — not a fake
Gaussian interval. Planned intake is a control, not a biased log inverted
into a date. Held-out numbers:
[phase5-forecaster.md](phase5-forecaster.md).

## Phase 6 evaluation

`evaluate()` copies those flags into the leaderboard. Under-report held-out
cells contribute **no** TDEE error and **no** point hitting-time error
(`nTdee = 0`, `nHit = 0`). Truncated goal-date intervals are scored
**censored**, not as coverage successes. OLS and 7-day MA do not predict a
goal date. Phase 3 baselines are not tissue estimators; their scale RMSE is
vs true scale, not FM+FFM. Held-out numbers:
[phase6-evaluation.md](phase6-evaluation.md).
