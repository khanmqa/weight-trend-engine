# Phase 3 — baseline predictors vs simulator

Baselines live in `src/baselines/`. They share the observation interface
(`scaleKg` / `intakeKcal` / `intakeQuality`) and never call the Kalman stub.
NutriTrack is not imported. 7,700 kcal/kg is **not** simulator tissue density
(9,400 fat / 1,800 lean).

Reproduce:

```bash
npm test
npm run typecheck
npx tsx examples/baseline-benchmark.ts
```

## Predictors

| Name | What it does | Maintenance / TDEE |
| --- | --- | --- |
| `naiveEnergy` | Cumulative logged surplus vs snapshot Mifflin TDEE, divided by **7,700 kcal/kg**. Empty logs skipped, never 0. | Implied TDEE = mean log − 7700 × scale slope. `insufficient` if logs vs Mifflin prior disagree by > 200 kcal/day, or too few complete days / weigh-ins. |
| `movingAverage` | Trailing **7 calendar days** of observed scale; last value persists across gaps. | Always `insufficient` (no energy model). |
| `linearRegression` | OLS of observed scale vs civil day index (whole window). | Always `insufficient`. |
| `firstLast` | Insights first–last delta as a constant daily rate. | Always `insufficient`. |
| `linearPath` | NutriTrack `start ± rate × week`, 104-week cap. Ignores weigh-ins. | Always `insufficient` (planner, not identified from data). |

## Metric protocol (no leakage)

| | Value |
| --- | --- |
| Namespaces | `development`, `validation`, `heldOutEvaluation` |
| **Excluded** | `parameterSelection` (throws if used) |
| Local seeds | 1–5 (`BASELINE_METRIC_LOCAL_SEEDS`) |
| Horizon | 56 days |
| Person | female, 35 y, 165 cm, 80 kg, true maintenance 2200 kcal, intake 1700 kcal, goal 72 kg at 0.5 kg/week |

Scenarios:

| Key | Simulator setup |
| --- | --- |
| `normalLogging` | `consistentTracking` (quiet, complete logs) |
| `systematicUnderReporting` | `underReporting` (20% bias + intake noise) |
| `missedWeighIns` | `irregularWeighIns` (40% missing scale) |
| `noisyScale` | `consistentTracking` + `scaleNoiseSd = 0.4` kg |

Truth is read from `series.groundTruth` (noiseless scale and tissue), never from
estimator internals. RMSE/MAE skip days with a null prediction.

Quiet `normalLogging` is seed-invariant (all process and observation SDs are 0),
so development / validation / held-out numbers match on that cell. Namespaces
diverge once missingness, under-report noise, or scale noise is on. That is
expected, not leakage.

## Held-out results (claim set)

Mean over local seeds 1–5. Scale RMSE is vs noiseless true scale; tissue RMSE
is vs FM+FFM. `|TDEE|` is absolute error of implied maintenance vs true 2200
kcal. `ident.` is how many of 5 seeds the baseline called identifiable.

### Normal logging

| Predictor | RMSE scale | MAE scale | RMSE tissue | tissue Δ err | \|TDEE\| | ident. |
| --- | --- | --- | --- | --- | --- | --- |
| naiveEnergy | 0.393 | 0.331 | 1.566 | −0.745 | 17.4 | 5/5 |
| movingAverage | 0.194 | 0.189 | 2.072 | 0.164 | — | 0/5 |
| linearRegression | 0.013 | 0.011 | 1.882 | −0.031 | — | 0/5 |
| firstLast | 0.029 | 0.027 | 1.909 | −0.029 | — | 0/5 |
| linearPath | 0.113 | 0.090 | 1.794 | −0.262 | — | 0/5 |

OLS tracks noiseless scale almost exactly. Naive energy is worse on scale
because 7,700 ≠ Hall density and it ignores glycogen/water. Its implied TDEE
is close (17 kcal) when logs are honest.

### Systematic under-reporting

| Predictor | RMSE scale | MAE scale | RMSE tissue | tissue Δ err | \|TDEE\| | ident. |
| --- | --- | --- | --- | --- | --- | --- |
| naiveEnergy | 1.806 | 1.548 | 0.998 | −3.203 | 327 | **0/5** |
| movingAverage | 0.194 | 0.189 | 2.072 | 0.164 | — | 0/5 |
| linearRegression | 0.013 | 0.011 | 1.882 | −0.031 | — | 0/5 |
| firstLast | 0.029 | 0.027 | 1.909 | −0.029 | — | 0/5 |
| linearPath | 0.113 | 0.090 | 1.794 | −0.262 | — | 0/5 |

Scale-only fits are unchanged (under-report is an observation-stream bias;
truth is identical). Naive energy over-predicts loss by ~3 kg and its implied
TDEE is **327 kcal** off. It reports `insufficient`, not a precise maintenance
number. Passing by treating that point TDEE as truth is a failure. Tissue RMSE
dropping vs the honest cell is coincidental (over-predicted loss vs a falling
tissue line), not a reason to trust 7700 on a biased log.

### Missed weigh-ins

| Predictor | RMSE scale | MAE scale | RMSE tissue | tissue Δ err | \|TDEE\| | ident. |
| --- | --- | --- | --- | --- | --- | --- |
| naiveEnergy | 0.405 | 0.345 | 1.553 | −0.745 | 17.8 | 5/5 |
| movingAverage | 0.199 | 0.191 | 2.073 | 0.197 | — | 0/5 |
| linearRegression | 0.013 | 0.011 | 1.883 | −0.031 | — | 0/5 |
| firstLast | 0.028 | 0.025 | 1.907 | −0.032 | — | 0/5 |
| linearPath | 0.113 | 0.090 | 1.794 | −0.262 | — | 0/5 |

Missing `scaleKg` is `null`, never 0. The 7-day MA persists across gaps.

### Noisy scale (σ = 0.4 kg)

| Predictor | RMSE scale | MAE scale | RMSE tissue | tissue Δ err | \|TDEE\| | ident. |
| --- | --- | --- | --- | --- | --- | --- |
| naiveEnergy | 0.412 | 0.361 | 1.551 | −0.745 | 83.2 | 5/5 |
| movingAverage | 0.234 | 0.196 | 2.047 | 0.100 | — | 0/5 |
| linearRegression | 0.065 | 0.058 | 1.849 | −0.005 | — | 0/5 |
| firstLast | 0.339 | 0.301 | 1.765 | −0.307 | — | 0/5 |
| linearPath | 0.113 | 0.090 | 1.794 | −0.262 | — | 0/5 |

OLS beats first–last on noisy scale (0.065 vs 0.339 RMSE). First–last is two
noisy endpoints; regression uses every weigh-in.

## Development and validation

Same protocol. `normalLogging` matches held-out (zero noise). Cells with
observation noise differ, as required for disjoint namespaces. Example,
`noisyScale` / `naiveEnergy` mean scale RMSE:

| Namespace | RMSE scale |
| --- | --- |
| development | 0.326 |
| validation | 0.526 |
| heldOutEvaluation | 0.412 |

`parameterSelection` is never used.

## Not in this phase

Phase 4 implements the Kalman / EKF in `src/estimator/` and compares it with
these baselines: [phase4-estimator.md](phase4-estimator.md). Forecaster and
`evaluation.evaluate` remain stubs. RMSE/MAE point errors are implemented
because baselines and the estimator need them; interval coverage is still
Phase 5.
