# Phase 4 — Kalman / EKF estimator

Estimator lives in `src/estimator/`. It does **not** import `src/baselines/` or
`src/simulator/`. Inputs are `Observation[]` + `PersonPriors` only. Simulator
ground truth is never an argument. NutriTrack is not imported. Deterministic
recursive filter — not ML training, no model APIs.

Reproduce:

```bash
npm test
npm run typecheck
npx tsx examples/estimator-benchmark.ts
```

Forecaster: [phase5-forecaster.md](phase5-forecaster.md). Combined
leaderboard: [phase6-evaluation.md](phase6-evaluation.md).

## State

Daily morning state, length 6:

\[
x = [\mathrm{FM},\ \mathrm{FFM},\ G,\ E,\ b,\ \beta]^\top
\]

| Index | Symbol | Unit | Meaning |
| --- | --- | --- | --- |
| 0 | FM | kg | Fat mass |
| 1 | FFM | kg | Fat-free tissue (lean) |
| 2 | \(G\) | kg | Glycogen |
| 3 | \(E\) | kg | Lumped extracellular water **+ GI contents** |
| 4 | \(b\) | kcal/day | Expenditure offset (random walk on top of Mifflin×A) |
| 5 | \(\beta\) | kg | Slow scale bias |

**Tissue** (goal-relevant) is \(\mathrm{FM}+\mathrm{FFM}\). It is **not** scale
weight. Constants: 9,400 kcal/kg fat, 1,800 kcal/kg lean, Forbes
\(p = 10.4/(10.4+\mathrm{FM})\). Not 7,700 kcal/kg.

## Observation

Scalar morning scale, missing as `null` (skip update, predict only):

\[
h(x) = \mathrm{FM} + \mathrm{FFM} + 4G + E + \beta
\]

Glycogen is weighted \(1 + 3\) (mass + bound water). \(E\) already includes GI.
\(H = [1,\ 1,\ 4,\ 1,\ 0,\ 1]\).

**Control** (not a measurement): logged `intakeKcal` when quality is
`enough` or `partial`. `empty` / `null` is **missing**, never 0 kcal: the
process does not apply an energy step and \(Q\) on tissue/\(b\)/\(E\) is inflated.

## Process and measurement noise

A priori constants in `EKF_NOISE` (`src/estimator/noise.ts`). **Not** fit on
`heldOutEvaluation` or `validation`. `parameterSelection` is unused in Phase 4.

Daily process SD (diagonal \(Q\)):

| State | SD | Why |
| --- | --- | --- |
| FM | 0.008 kg | Energy model residual |
| FFM | 0.005 kg | Energy model residual |
| \(G\) | 0.05 kg | Fast carb compartment — large vs tissue |
| \(E\) | 0.14 kg | Water/GI dominate day-to-day scale |
| \(b\) | 30 kcal/day | Slow expenditure walk |
| \(\beta\) | 0.008 kg | Slow instrument bias |

Extra \(Q\) when intake is empty (partial uses 0.4× of these): FM 0.03 kg,
FFM 0.02 kg, \(b\) 80 kcal, \(E\) 0.12 kg.

Measurement: \(R = (0.22\,\mathrm{kg})^2\) (home scale). Independent of
simulator `scaleNoiseSd`.

Priors (\(P_0\)): FM 2.0 kg, FFM 1.8 kg, \(G\) 0.12 kg, \(E\) 0.4 kg, \(b\) 180 kcal,
\(\beta\) 0.25 kg. Mifflin×A is a **prior**, not truth.

Filter: EKF predict/update (Joseph form). Optional RTS smoother (default on)
for retrospective trend. Jacobian of \(f\) is numerical; \(H\) is analytic.

## Tissue vs water / scale

Large \(Q\) on \(G\) and \(E\), small \(Q\) on FM/FFM: scale whooshes go into
water/glycogen, not the tissue trend. Goal-relevant output is `tissueKg` with
`tissueKgSd`. `scaleKg` is the predicted noiseless scale band.

## Maintenance only when identifiable

`impliedMaintenanceKcal` is the last-day posterior TDEE **only** if
`identifiability.status === "identifiable"`. Otherwise it is `null`.
`posteriorTdeeKcal` / `posteriorTdeeSdKcal` remain for intervals.

Flags (`identifiability.flags`):

| Flag | When |
| --- | --- |
| `underReportedIntake` | Logged intake + tissue slope imply TDEE **> 200 kcal/day below** the Mifflin prior |
| `sparseWeighIns` | &lt; 8 weigh-ins, span &lt; 14 days, or a gap ≥ 7 days |
| `missingIntake` | &lt; 14 complete intake days |
| `illConditioned` | Posterior condition number &gt; 1e8 |

Also insufficient if posterior TDEE SD &gt; 220 kcal/day, or logs vs prior
disagree by more than 200 kcal either way. Thresholds are documented physics
cutoffs (`IDENTIFIABILITY_THRESHOLDS`), same 200 kcal spirit as Phase 3
`naiveEnergy`.

## Metric protocol

Same as Phase 3: namespaces `development`, `validation`, `heldOutEvaluation`
(**not** `parameterSelection`). Seeds 1–5, 56 days, female 35y/165 cm/80 kg,
true maintenance 2200 kcal, intake 1700 kcal. Scenarios: `normalLogging`,
`systematicUnderReporting`, `missedWeighIns`, `noisyScale`.

Truth is simulator `groundTruth` (noiseless scale and tissue), never estimator
internals. Compare vs all five Phase 3 baselines.

## Held-out results (claim set)

Mean over local seeds 1–5. Scale RMSE vs noiseless true scale; tissue RMSE vs
FM+FFM. `|TDEE|` is absolute error of **claimed** maintenance vs 2200 kcal
(`null` when insufficient). `ident.` is how many of 5 seeds were called
identifiable.

### Normal logging

| Predictor | RMSE scale | RMSE tissue | \|TDEE\| | ident. |
| --- | --- | --- | --- | --- |
| **ekf** | **0.007** | **0.232** | 58 | **5/5** |
| naiveEnergy | 0.393 | 1.566 | 17 | 5/5 |
| linearRegression | 0.013 | 1.882 | — | 0/5 |
| firstLast | 0.029 | 1.909 | — | 0/5 |
| linearPath | 0.113 | 1.794 | — | 0/5 |
| movingAverage | 0.194 | 2.072 | — | 0/5 |

EKF beats every baseline on **tissue** (the goal quantity). OLS still tracks
noiseless scale well; EKF is slightly tighter there too on this quiet cell.
Naive 7700 can be closer on **point TDEE** when logs are honest (it inverts
observed scale slope). EKF’s TDEE is within the 200 kcal identifiability band
and uses Hall density + a Mifflin prior, not 7700.

### Systematic under-reporting

| Predictor | RMSE scale | RMSE tissue | \|TDEE\| | ident. |
| --- | --- | --- | --- | --- |
| **ekf** | 0.013 | **0.529** | — | **0/5** |
| naiveEnergy | 1.806 | 0.998 | 327 | **0/5** |
| linearRegression | 0.013 | 1.882 | — | 0/5 |

EKF flags `underReportedIntake` and **does not emit a point TDEE**. Tissue
stays usable from scale (honest weigh-ins). Passing by recovering a TDEE equal
to the biased log is a failure; this cell does not.

### Missed weigh-ins (40% missing `scaleKg`, never 0)

| Predictor | RMSE scale | RMSE tissue | \|TDEE\| | ident. |
| --- | --- | --- | --- | --- |
| **ekf** | 0.011 | **0.231** | 58 | **5/5** |
| naiveEnergy | 0.405 | 1.553 | 18 | 5/5 |
| linearRegression | 0.013 | 1.883 | — | 0/5 |

Filter predicts through gaps. A **weekly** weigh-in pattern (tested separately)
sets `sparseWeighIns` and refuses maintenance.

### Noisy scale (σ = 0.4 kg)

| Predictor | RMSE scale | RMSE tissue | \|TDEE\| | ident. |
| --- | --- | --- | --- | --- |
| **ekf** | 0.252 | **0.203** | 66 | **5/5** |
| linearRegression | **0.065** | 1.849 | — | 0/5 |
| firstLast | 0.339 | 1.765 | — | 0/5 |
| naiveEnergy | 0.412 | 1.551 | 83 | 5/5 |

OLS wins on noisy **scale** RMSE (it is a scale-only line). EKF wins on
**tissue** by ~9× and still identifies maintenance.

## Development and validation

`normalLogging` matches held-out (zero process/observation noise). Cells with
missingness or intake noise diverge across namespaces, as required.

Validation `missedWeighIns`: EKF identifiable **3/5** — some seeds draw a ≥7-day
weigh-in gap and correctly set `sparseWeighIns`. That is the flag working, not
leakage.

`parameterSelection` is never used.

## Not in this phase (see later docs)

- Forecaster / hitting-time distribution — implemented in [phase5-forecaster.md](phase5-forecaster.md)
- Combined leaderboard — see [phase6-evaluation.md](phase6-evaluation.md). `intervalCoverage` is implemented.
- Any Q/R grid on `parameterSelection`
