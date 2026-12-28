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

`evaluation.evaluate` remains a stub (later phase). `intervalCoverage` is
implemented as a pairwise metric.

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
\(\Phi^{-1}(0.975)=1.960\)).

## Hitting-time distribution

First time tissue crosses `goalKg`. Loss: \(T=\min\{t:\mathrm{tissue}_t\le
\mathrm{goal}\}\). The date CDF uses the Gaussian tissue marginal:

\[
F_T(t)\approx\Phi\bigl((\mathrm{goal}-\mu_t)/\sigma_t\bigr)
\]

so the \(\alpha\)-quantile of \(T\) is the first day \(\mu_t+\Phi^{-1}(\alpha)\sigma_t\)
is on the goal side. Intervals:

| Interval | Date range |
| --- | --- |
| 50% | \([t_{0.25}, t_{0.75}]\) |
| 80% | \([t_{0.10}, t_{0.90}]\) |
| 95% | \([t_{0.025}, t_{0.975}]\) |

Point date is the median \(t_{0.50}\), **only** when the posterior is
identifiable. A late bound that never crosses inside the horizon is `null`
and `truncated: true`. Horizon clips at 104 weeks (reported, not silent).

## Insufficient data

Copied from the EKF identifiability report. When `status === "insufficient"`,
tissue trend is not identifiable, or \(P\) is ill-conditioned:

- **No single goal date** (`pointDate = null`). Intervals remain.
- Initial \(P\) is scaled by 2; extra \(Q\) on \(b\) (80 kcal/day).
- Ill-conditioned \(P\) is unusable: mean still follows \(f\), SDs are a
  wide default (\(3\,\mathrm{kg}\) tissue, growing with \(\sqrt{t}\)).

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
`heldOutEvaluation` (**not** `parameterSelection`). Seeds 1–5. Scenarios:
`normalLogging`, `systematicUnderReporting`, `missedWeighIns`, `noisyScale`.

Truth is simulator `groundTruth` on the **suffix** (never estimator
internals). Hitting-time error is tissue vs 72 kg. Linear-path and
first–last hitting times are Phase 3 baselines (scale/planner math).

## Held-out results (claim set)

Mean over local seeds 1–5. Coverage is the fraction of suffix days whose
true tissue lies in the forecast **80%** band. `|hit|` is mean absolute
error of the point hitting time vs true tissue crossing (days from the
posterior morning). Linear-path `|hit|` uses NutriTrack `start ± rate ×
week` from day 0. `ident.` is how many of 5 seeds emitted a point date.

### Normal logging

| | RMSE tissue | RMSE scale | 80% cov. | \|hit\| days | ident. |
| --- | --- | --- | --- | --- | --- |
| **EKF forecast** | **0.291** | **0.038** | **1.00** | **5** | **5/5** |
| linear path | — | — | — | 17 | planner |
| first–last | — | — | — | 24 | scale-only |

80% empirical coverage is **≥ 80%** (this quiet cell is conservative at
1.00). Hitting-time error beats linear path (17 d) and first–last (24 d).

### Systematic under-reporting

| | RMSE tissue | 80% cov. | \|hit\| | ident. |
| --- | --- | --- | --- | --- |
| **EKF forecast** | 0.890 | 1.00 | — | **0/5** |

No point goal date. Bands stay wide. Linear path still quotes 17 d because
it ignores logs.

### Missed weigh-ins

Tissue RMSE **0.295**, coverage **1.00**, hit error **5** d, identifiable
**5/5**. Filter predicted through `null` scale on the prefix; forecast
uses the same planned intake.

### Noisy scale (σ = 0.4 kg)

Tissue RMSE **0.685**, coverage **1.00**, hit error **8.8** d vs linear
path **17** d, identifiable **5/5**.

## Development and validation

`normalLogging` matches held-out (zero process/observation noise). Cells
with missingness or intake noise diverge across namespaces, as required.
Validation `missedWeighIns` is identifiable **3/5** — some seeds draw a
≥7-day gap on the prefix and correctly withhold a point date.

`parameterSelection` is never used.

## Not in this phase

- `evaluation.evaluate` combined leaderboard (later)
- Any Q/R grid on `parameterSelection`
- NutriTrack UI / adapter
