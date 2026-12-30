# Phase 6 — `evaluation.evaluate`

Evaluation lives in `src/evaluation/`. `evaluate()` is the **central entry**:
it simulates the four protocol scenarios, runs the Phase 4 EKF on a 56-day
prefix, open-loop forecasts 112 mornings, and scores both against Phase 3
baselines from the **same origin** and the **same true tissue crossing**.

It does **not** implement filter math or choose \(Q\)/\(R\) on the eval seed.
Sibling modules are called only through their public `index.js` APIs. NutriTrack
is not imported. Deterministic: same request ⇒ same JSON. No RNG in the scorer,
no network, no UI.

Reproduce:

```bash
npm test
npm run typecheck
npx tsx examples/evaluate-benchmark.ts
```

## What is scored

| Block | Window | Predictions | Truth |
| --- | --- | --- | --- |
| EKF prefix | first 56 mornings | `estimate` tissue / scale / claimed TDEE | simulator `groundTruth` |
| Forecast suffix | next 112 mornings | `forecast` tissue / scale / hitting time | simulator `groundTruth` |
| Baselines | same prefix, same origin | scale fit vs **true scale**; goal date only if the predictor has a date rule | same origin; date vs true **tissue** crossing |

Truth is never read from estimator internals and never by inverting noisy
scale. Observations have no `fatMassKg` / `trueTeeKcal` fields.

## Daily tissue coverage vs goal-date coverage

These are **separate** 50/80/95 metrics. Do not report one as the other.

| Metric | Helper | Unit | n (held-out, per scenario) |
| --- | --- | --- | --- |
| Daily tissue interval coverage | `coverageByLevel` | kg bands vs true FM+FFM | **2352** day-pairs (21 × 112) |
| Goal-date interval coverage | `dateCoverageByLevel` | civil days vs true first tissue crossing | **21** seeds |

Each coverage number is reported with the **mean finite-interval width** at
that level (kg for tissue, days for dates). Width is undefined when both
bounds are not finite.

## Truncated date intervals are censored

A hitting-time bound that never crosses inside the horizon is stored as
`null` (`truncated: true`). Phase 5’s `dateIntervalCoverage` treated a null
bound as open \((\pm\infty)\) and counted those intervals as covering. That
made date 80/95 coverage **1.00** on right-truncated 112-day horizons — a
weak check, not calibration.

Phase 6 `dateCoverageByLevel` / `dateIntervalVerdict`:

| Verdict | When | Counts as success? |
| --- | --- | --- |
| `inside` | Finite `[lo, hi]` contains the true hitting day | yes |
| `outside` | Finite `[lo, hi]` misses the true hitting day | no |
| `censored` | Exactly one bound is null (truncated / open) | **no** |
| `inconclusive` | No true crossing in the sim window, or both bounds null | **no** |

Coverage at a level is \(\mathrm{inside}/(\mathrm{inside}+\mathrm{outside})\).
Censored and inconclusive runs are **excluded from the denominator**. If
every interval at that level is censored, coverage is **`null`**, not 1.00.

The legacy helper `dateIntervalCoverage` is unchanged so Phase 5 tables stay
reproducible. It is **not** the Phase 6 claim metric.

## Leakage controls

| Rule | Enforcement |
| --- | --- |
| Namespaces | `development` / `validation` / `heldOutEvaluation` only |
| `parameterSelection` | `evaluate({ namespace: "parameterSelection" })` throws |
| Train vs eval seeds | `namespacedSeed` high-16-bit tags; same local seed ≠ same series |
| Hold-out scenarios | under-reporting, irregular weigh-ins, noisy scale are scored, not used to pick \(Q\)/\(R\) |
| TDEE error | claimed maintenance only; `insufficient` contributes **no** TDEE error (not 0) |
| Empty intake | missing, never 0 kcal |

## Metric protocol

| | Value |
| --- | --- |
| Person | female, 35 y, 165 cm, 80 kg, true maintenance 2200 kcal, intake 1700 kcal, goal 72 kg at 0.5 kg/week |
| Prefix / horizon | 56 / 112 civil days |
| Local seeds | **1–21** |
| Claim namespace | `heldOutEvaluation` |
| Scenarios | `normalLogging`, `systematicUnderReporting`, `missedWeighIns`, `noisyScale` |

Hitting quantity is **tissue** (FM+FFM), not scale. Linear-path remaining
days are planner math from day-0 start weight. First–last uses prefix scale
slope from the last weigh-in. Naive 7700 extrapolates from its energy-balance
rate. All three are scored against the same true tissue crossing after the
forecast origin (last prefix morning). **OLS and 7-day MA do not predict a
goal date** (`predictsGoalDate: false`, `nHit = 0`).

Phase 3 predictors emit `estimatedScaleKg` only. Phase 6 **does not** report
baseline tissue RMSE or tissue bias: pairing a scale trajectory with FM+FFM
would imply a tissue estimate that does not exist. Baseline **scale** RMSE
vs noiseless true scale is kept. `hasTissueEstimate` is `false` for every
current baseline.

## Held-out results (claim set)

**n = 21** local seeds. Forecast tissue RMSE is the mean of per-seed RMSEs.
Daily tissue coverage is pooled over **n = 2352** day-pairs. Date coverage
uses the censored rule above.

### Forecast suffix (open-loop)

| Scenario | n seeds | n tissue | tissue RMSE | bias | tissue 50/80/95 (width kg) | date 50 finite | date 80/95 | \|hit\| d | ident. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Normal logging | 21 | 2352 | **0.291** | +0.29 | 1.00 / **1.00** / 1.00 (2.37 / 4.50 / 6.87) | **21/21** (width 35 d) | **censored 21/21** | **5** | **21/21** |
| Under-reporting | 21 | 2352 | 0.835 | +0.66 | 0.955 / 1.00 / 1.00 (5.65 / 10.73 / 16.41) | censored 21/21 | censored 21/21 | — (no point date) | **0/21** |
| Missed weigh-ins | 21 | 2352 | 0.294 | +0.29 | 1.00 / 1.00 / 1.00 (2.56 / 4.87 / 7.45) | 20/21 (1 censored) | censored 21/21 | **5** (nHit=20) | **20/21** |
| Noisy scale (σ = 0.4 kg) | 21 | 2352 | 0.575 | +0.34 | 0.841 / **0.993** / 1.00 (2.36 / 4.49 / 6.87) | 18/21 (3 censored) | 3 finite / 18 censored; 95% all censored | **8.5** | **21/21** |

80% **daily tissue** coverage is **≥ 80%** on all four held-out scenarios.
50% daily tissue coverage on the forecast suffix is **above** 50% (open-loop
\(Q\) is conservative). **Date 80/95 coverage is not 1.00**: those intervals
are right-truncated at 112 days and are scored as censored.

### Point hitting-time error vs baselines (same origin)

Only predictors that emit a date enter this table. OLS and 7-day MA are
**not** date predictors — they have no hitting-time error, not a 0-day error.

| Predictor | Predicts a date? | Normal logging \|hit\| d | Noisy scale | Under-report |
| --- | --- | --- | --- | --- |
| EKF / forecast | yes, when identifiable | **5** (21/21) | **8.5** (21/21) | — (`nHit = 0`) |
| linearPath | yes (planner; ignores logs) | 17 | 17 | 17 |
| firstLast | yes (scale slope from last weigh-in) | 24 | 26.6 | 24 |
| naiveEnergy | yes (7700 kcal/kg rate) | 4.7 | 6.4 | 30.8 |
| linearRegression (OLS) | **no** | — | — | — |
| movingAverage | **no** | — | — | — |

Under-report: EKF withholds the point date (`nHit = 0`); the planner still
quotes 17 d because it ignores logs; naive 7700 still emits a date and is
**30.8 d** off. Missed weigh-ins (not in the table): EKF **5 d** (nHit=20),
path 17, first–last 24.8, naive 4.3; OLS / MA still do not predict a date.

Naive 7700’s point date can land close on this honest-log protocol (energy
rate vs tissue crossing). That is **not** a tissue estimate and is not a
coverage claim.

### EKF prefix (retrospective) vs Phase 3

Prefix **n = 1176** day-pairs (21 × 56). `|TDEE|` is claimed maintenance vs
2200 kcal (`nTdee` identifiable seeds only).

| Scenario | EKF tissue RMSE | EKF \|TDEE\| | naive 7700 \|TDEE\| | OLS **scale** RMSE | ident. |
| --- | --- | --- | --- | --- | --- |
| Normal logging | **0.232** | 58 kcal (21/21) | 17 kcal (21/21) | 0.013 | **21/21** |
| Under-reporting | **0.529** | — (0/21) | — (0/21) | 0.013 | **0/21** |
| Missed weigh-ins | **0.231** | 58 kcal (20/21) | 18 kcal | 0.013 | **20/21** |
| Noisy scale | **0.233** | 70 kcal (21/21) | 76 kcal (19/21) | **0.066** | **21/21** |

EKF is the tissue estimator; Phase 3 baselines are **not**. OLS is compared
on **scale** RMSE, not tissue. Naive 7700 can be closer on point TDEE when
logs are honest (it inverts the observed scale slope with 7700, not Hall
density). Under-report: EKF emits **no** point TDEE. Naive 7700 still
inverts a number (`impliedMaintenanceKcal` non-null) but is flagged
`insufficient`, so Phase 6 does **not** count TDEE error (`nTdee = 0`,
error `null` — not 325 kcal). No baseline tissue RMSE is shown: none of
these predictors estimate FM+FFM.

Prefix 50% tissue bands are **narrower than the bias** on quiet cells
(coverage 0.20 vs nominal 0.50); 80/95 still cover. That is a retrospective
calibration gap, not a forecast-band claim. Forecast 50% bands are wide
because of open-loop \(Q\).

## Assumptions (also on `report.protocol.assumptions`)

1. Truth is simulator `groundTruth`, never estimator internals or inverted noisy scale.
2. `parameterSelection` seeds are rejected.
3. Daily tissue coverage and goal-date coverage are separate metrics.
4. Truncated date intervals are censored/inconclusive, not coverage successes.
5. TDEE error uses claimed maintenance only.
6. Hitting quantity is tissue. Date-predicting baselines (linear path, first–last, naive 7700) share the forecast origin and the true tissue crossing. OLS and 7-day MA do not predict a date.
7. Baseline scale RMSE is vs true scale. Baseline tissue RMSE/bias are omitted unless the predictor has a defensible tissue estimate. Phase 3 predictors do not.
8. 7700 kcal/kg and the linear path are Phase 3 baselines, not process physics.
9. Empty intake is missing data, never 0 kcal.

## Not in this phase

- Any \(Q\)/\(R\) grid on `parameterSelection`
- A claim of calibrated goal-date probabilities
- NutriTrack UI / adapter (later, optional, not this repo)
- Phase 7
