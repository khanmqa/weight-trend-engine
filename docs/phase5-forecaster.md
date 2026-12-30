# Phase 5 — tissue / scale forecaster

Forecaster lives in `src/forecaster/`. It does **not** import `src/estimator`
internals, `src/simulator`, or `src/baselines`. Input is an EKF posterior
(plain last-day state + 6×6 covariance + identifiability flags + person
priors) plus a planned intake/activity scenario. NutriTrack is not imported.
Deterministic: same posterior + scenario ⇒ same trajectories. No RNG, no
network, no UI.

Reproduce:

```bash
npm test
npm run typecheck
npx tsx examples/forecast-benchmark.ts
```

`evaluation.evaluate` is implemented in Phase 6
([phase6-evaluation.md](phase6-evaluation.md)). Pairwise metrics in this
phase: `intervalCoverage` (daily tissue/scale) and `dateIntervalCoverage`
(goal date, null bound treated as open). Phase 6 **censors** truncated date
intervals instead of counting them as coverage successes. Daily tissue and
goal-date coverage are **not** interchangeable.

## What is propagated

Last-day posterior \(x, P\) is stepped open-loop with the Phase 4 process
\(f\) (Hall/Forbes tissue, glycogen, lumped water/GI, random-walk \(b\))
and \(P \leftarrow FPF^\top + Q\). Planned intake is a **control**, never
0 kcal.

**Tissue** \(\mathrm{FM}+\mathrm{FFM}\) is the goal quantity. **Scale**
\(h = \mathrm{FM}+\mathrm{FFM}+4G+E+\beta\) is a separate trajectory. Goal
hitting times use tissue only.

Each morning gets equal-tailed Gaussian **50 / 80 / 95** bands from the
marginal SD (\(\Phi^{-1}(0.75)=0.674\), \(\Phi^{-1}(0.90)=1.282\),
\(\Phi^{-1}(0.975)=1.960\)), **only** when \(P\) passed the covariance
gate. Invalid \(P\) emits the mean trajectory with **null** bands — not a
wide default that looks like a posterior interval.

## Covariance gate (before propagate)

`inspectCovariance` checks, in order:

1. Finite entries and \(6\times 6\) length
2. Symmetry (\(|P_{ij}-P_{ji}|\) vs `FORECAST_COVARIANCE_LIMITS.maxAsymmetry`)
3. Numerical PSD (Cholesky)
4. 1-norm condition number \(\le 10^8\) (same cutoff as Phase 4)

Any failure sets `flags.covarianceUnusable`, withholds a point date, and
leaves `sd` / `lo*` / `hi*` **null**. Ill-conditioned identifiability flags
take the same path. Insufficient-but-valid \(P\) still gets bands (scaled).

## Hitting time: occupancy vs first-passage

True completion time is the **first-passage**

\[
T=\min\{t:\mathrm{tissue}_t\text{ is on the goal side of }\mathrm{goalKg}\}.
\]

The Gaussian tissue **marginal** at day \(t\) gives occupancy, not \(T\):

\[
F_{\mathrm{occ}}(t)=\Phi\bigl((\mathrm{goal}-\mu_t)/\sigma_t\bigr)
\quad\text{(loss)},
\]

the probability that tissue is already on the goal side at \(t\). That is
**not** \(P(T\le t)\). Occupancy ignores path dependence: a process that
dipped below the goal on day 10 and bounced back still counts as “not on
the goal side” at day 20.

Two deterministic laws are computed (no Monte Carlo):

| Method | `HittingTimeMethod` | What it inverts |
| --- | --- | --- |
| Occupancy (comparison) | `marginalOccupancy` | \(F_{\mathrm{occ}}(t)\) above |
| Lag-1 Markov first-passage (default `hitting`) | `markovFirstPassage` | \(P(T>t)\approx P(S_0)\prod_s P(S_s\mid S_{s-1})\) with bivariate Gaussian joints and Kalman lag-1 tissue correlation |

On this tissue process lag-1 \(\rho\) is near 1, so the two date CDFs are
empirically close. They **diverge** when days are independent (unit test:
occupancy stays truncated, Markov median is tens of days). Default public
`hitting` is the Markov approximation; `hittingOccupancy` is returned for
the comparison. **Neither is a calibrated date probability** unless the
tables below support it.

Date interval endpoints:

| Interval | Quantiles of the chosen CDF |
| --- | --- |
| 50% | \([t_{0.25}, t_{0.75}]\) |
| 80% | \([t_{0.10}, t_{0.90}]\) |
| 95% | \([t_{0.025}, t_{0.975}]\) |

Point date is the median \(t_{0.50}\), **only** when the posterior is
identifiable. A late bound that never crosses inside the horizon is `null`
(`truncated: true`). Scoring treats a null bound as open (\(\pm\infty\));
that is **not** the same as a finite calibrated interval. Horizon clips at
104 weeks (reported, not silent).

## Insufficient data

Copied from the EKF identifiability report. When `status === "insufficient"`,
tissue trend is not identifiable, or \(P\) is unusable:

- **No single goal date** (`pointDate = null`).
- Valid \(P\): intervals remain (initial \(P\) scaled by 2; extra \(Q\) on
  \(b\), 80 kcal/day).
- Unusable \(P\): **no bands** (null SDs), mean still follows \(f\).

Under-reported intake is a planned-scenario forecast of **tissue given
logged \(b\)**, which is biased — so a point date would be false precision.

## Open-loop \(Q\)

Filter diagonals match Phase 4 `EKF_NOISE`. Extra daily tissue SD
(`qOpenLoopFatKg = 0.025`, `qOpenLoopLeanKg = 0.015`) is added in quadrature
because filter \(Q\) is a one-step residual; Hall vs TEE walk/adaptation
accumulates without scale updates. Locked from the **development**
namespace; **not** a held-out grid. `parameterSelection` is unused.

## Metric protocol

Prefix **56** observation days → estimate. Forecast **112** future mornings
under planned intake (the logged complete-day kcal, typically 1700). Person
and namespaces match Phases 3–4: `development` / `validation` /
`heldOutEvaluation` (**not** `parameterSelection`). Local seeds **1–21**.
Scenarios: `normalLogging`, `systematicUnderReporting`, `missedWeighIns`,
`noisyScale`.

Truth is simulator `groundTruth` on the **suffix** (never estimator
internals). Hitting-time error is tissue vs 72 kg, from the **same forecast
origin** (last prefix morning).

### Baseline comparison (same origin, same true tissue crossing)

All three hitting times are scored against the same true first tissue
crossing after the origin date:

| Predictor | What it uses | Assumption |
| --- | --- | --- |
| EKF forecast | Posterior tissue at origin + planned intake | Hall/Forbes open loop; date law is a first-passage **approximation** |
| Linear path | NutriTrack `start ± rate × week` from **day-0 start weight** | Constant requested rate; remaining days = planner total − elapsed. Ignores logs and origin tissue |
| First–last | Prefix **scale** slope from last scale kg | Scale, not tissue; two noisy points become a rate |

Linear path and first–last are not tissue first-passage models. Beating
them on \(|hit|\) is a point-error comparison, not a probability claim.

## Held-out results (claim set)

**n = 21** local seeds, namespace `heldOutEvaluation`. Daily tissue
coverage uses **n = 2352** day-pairs (21 × 112). Goal-date coverage uses
**n = 21** true tissue crossings (truncated intervals scored as open on a
null bound). Coverage **1.00** on a 50% band means the band is
**conservative**, not that a 50% interval is calibrated.

Markov and occupancy date coverage matched on every held-out cell (lag-1
\(\rho\approx 1\)). That is **not** evidence that date probabilities are
calibrated: 80/95 date intervals are typically right-truncated at 112 days,
so open-interval coverage of 1.00 is a weak check.

### Daily tissue interval coverage vs goal-date interval coverage

| Scenario | n seeds | tissue RMSE | tissue 50/80/95 | date 50/80/95 (Markov) | \|hit\| d | ident. |
| --- | --- | --- | --- | --- | --- | --- |
| Normal logging | 21 | **0.291** | 1.00 / **1.00** / 1.00 | 1.00 / 1.00 / 1.00 | **5** | **21/21** |
| Under-reporting | 21 | 0.835 | 0.955 / 1.00 / 1.00 | 1.00 / 1.00 / 1.00 | — (no point date) | **0/21** |
| Missed weigh-ins | 21 | 0.294 | 1.00 / 1.00 / 1.00 | 1.00 / 1.00 / 1.00 | **5** | **20/21** |
| Noisy scale (σ = 0.4 kg) | 21 | 0.575 | 0.841 / **0.993** / 1.00 | 0.857 / 1.00 / 1.00 | **8.5** | **21/21** |

Occupancy date coverage is identical to the Markov column on this table.

80% **daily tissue** coverage is **≥ 80%** on all four held-out scenarios.
50% daily tissue coverage is **above** 50% (bands are wide). **Do not**
read the date 80/95 columns as calibrated completion-date probabilities.

### Point hitting-time error vs baselines (same origin)

Normal logging: EKF **5 d** vs linear path **17 d** vs first–last **24 d**.
Noisy scale: EKF **8.5 d** vs path **17 d** vs first–last **26.6 d**.
Under-report: EKF withholds the point date; the planner still quotes 17 d
because it ignores logs.

## Open-loop stress (held-out, n = 21)

Same origin and true tissue crossing. Planned scenario matches the
simulator control except **adaptation** (truth adapts; the forecast process
has no adaptation state).

| Stress | Horizon | tissue 50/80/95 | date 80% (Markov, open truncated) |
| --- | --- | --- | --- |
| Alternate intake 1400/2000 | 112 | 1.00 / 1.00 / 1.00 | 1.00 |
| Activity factor 1.9 | 112 | 1.00 / 1.00 / 1.00 | 1.00 |
| Adaptation preset | 112 | 1.00 / 1.00 / 1.00 | 1.00 |
| Longer horizon | 224 | 1.00 / 1.00 / 1.00 | 1.00 |
| Longer horizon | 364 | 1.00 / 1.00 / 1.00 | 1.00 |

These cells are quiet enough, and open-loop \(Q\) wide enough, that daily
50% coverage is 1.00. That is conservatism, not a claim that 50% bands are
50% calibrated. Date 80% = 1.00 is the same truncated-interval caveat as
above.

## Development and validation

`normalLogging` matches held-out (zero process/observation noise). Cells
with missingness or intake noise diverge across namespaces, as required.
Validation `missedWeighIns` is identifiable **19/21**; development
**18/21** — some seeds draw a ≥7-day gap on the prefix and correctly
withhold a point date.

`parameterSelection` is never used.

## Not in this phase

- Combined leaderboard — see [phase6-evaluation.md](phase6-evaluation.md)
- Any Q/R grid on `parameterSelection`
- NutriTrack UI / adapter
- A claim of calibrated goal-date probabilities
