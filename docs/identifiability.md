# Identifiability fixtures

The Kalman estimator is **not implemented**. These fixtures exist so neither
baselines nor a later EKF can quietly invert a biased food log into a precise
maintenance number.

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
That is not an estimator posterior.

## Phase 3 baselines

`naiveEnergy` reports `identifiability: "insufficient"` on this fixture (logged
energy vs Mifflin prior disagree by > 200 kcal/day). Scale-only baselines never
claim TDEE. A later EKF must also flag expenditure as not identifiable (or
return intervals that cover truth without collapsing to the under-reported
implied TDEE). Held-out numbers: [phase3-baselines.md](phase3-baselines.md).
