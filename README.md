# weight-trend-engine

Standalone TypeScript library for **weight-trend estimation and forecasting**.
It does not depend on NutriTrack, Expo, React, Supabase, Vercel, HTTP, env
vars, databases, or AI SDKs. Public API is plain objects in, plain objects out.
Entirely offline and deterministic given inputs + seed.

**Phase 5 (this release):** open-loop forecast of tissue vs scale from the
EKF posterior, with 50/80/95 bands (withheld when \(P\) is unusable) and a
tissue first-passage **approximation** (not a calibrated date probability).
Compared with Phase 3 linear-path / first–last on held-out seeds.

| Module | Status |
| --- | --- |
| `simulator` | Implemented (Phase 2) |
| `baselines` | Implemented (Phase 3): 7700 kcal/kg, 7-day MA, OLS, first–last, linear path |
| `estimator` | Implemented (Phase 4): EKF + RTS, identifiability flags |
| `forecaster` | Implemented (Phase 5): tissue/scale trajectories + hitting times |
| `evaluation` | RMSE/MAE + `intervalCoverage` + `dateIntervalCoverage`; `evaluate()` still stub |

Docs: [`docs/assumptions.md`](docs/assumptions.md), [`docs/synthetic-spec.md`](docs/synthetic-spec.md), [`docs/seeds.md`](docs/seeds.md), [`docs/baselines-vs-engine.md`](docs/baselines-vs-engine.md), [`docs/identifiability.md`](docs/identifiability.md), [`docs/phase3-baselines.md`](docs/phase3-baselines.md), [`docs/phase4-estimator.md`](docs/phase4-estimator.md), [`docs/phase5-forecaster.md`](docs/phase5-forecaster.md).

## Install and test

Requires Node 20+. No production dependencies.

```bash
npm install
npm test
npm run typecheck
npx tsx examples/estimator-benchmark.ts
npx tsx examples/forecast-benchmark.ts
```

Tests use Node’s built-in runner via `tsx --test tests/*/*.test.ts`.

## Simulator

```ts
import { namespacedSeed, simulatePerson } from "@nutritrack/weight-engine";

const series = simulatePerson({
  seed: namespacedSeed("development", 1),
  days: 56,
  sex: "female",
  ageYears: 35,
  heightCm: 165,
  startWeightKg: 80,
  trueMaintenanceKcal: 2200,
  dailyIntakeKcal: 1700,
  goalKg: 72,
  preset: "consistentTracking",
});

series.groundTruth;   // hidden generative state
series.observations;  // what a baseline or estimator may see (nulls for missing data)
```

Tissue energy density is 9,400 kcal/kg fat and 1,800 kcal/kg lean, **not** the
app’s 7,700 kcal/kg baseline. Empty intake is `null`, never `0`.

## Estimator

```ts
import { estimate } from "@nutritrack/weight-engine";

const result = estimate(series.observations, {
  sex: "female",
  ageYears: 35,
  heightCm: 165,
  startWeightKg: 80,
});
result.days[0]?.tissueKg;          // FM+FFM, not scale
result.days[0]?.tissueKgSd;        // posterior SD
result.impliedMaintenanceKcal;     // null when unidentifiable
result.identifiability.status;     // "identifiable" | "insufficient"
result.identifiability.flags;      // underReportedIntake, sparseWeighIns, …
```

`estimate` never sees `groundTruth`. Under-reported intake and sparse weigh-ins
refuse a point TDEE. Equations and held-out tables:
[`docs/phase4-estimator.md`](docs/phase4-estimator.md).

## Forecaster

```ts
import { estimate, forecast, posteriorFromEstimate } from "@nutritrack/weight-engine";

const result = estimate(series.observations, priors);
const fc = forecast(posteriorFromEstimate(result, priors), {
  horizonDays: 112,
  dailyIntakeKcal: 1700,
  goalKg: 72,
});
fc.tissue;               // mean + 50/80/95 bands (null bands if P unusable)
fc.scale;                // separate noiseless-scale trajectory
fc.hitting?.pointDate;   // null when unidentifiable
fc.hitting?.method;      // "markovFirstPassage" (occupancy is hittingOccupancy)
fc.hitting?.interval80;  // date interval; not a calibrated probability
fc.flags.insufficientData;
```

Hitting times are **tissue**, not scale. The date law is a lag-1 Markov
first-passage approximation, compared against occupancy inversion; neither
is claimed calibrated without the coverage tables. Same posterior +
scenario is deterministic. Equations and held-out tables:
[`docs/phase5-forecaster.md`](docs/phase5-forecaster.md).

## Baselines

```ts
import {
  naiveEnergy,
  movingAverage,
  linearRegression,
  scoreSeries,
} from "@nutritrack/weight-engine";

const fit = naiveEnergy({
  observations: series.observations,
  priors: {
    sex: "female",
    ageYears: 35,
    heightCm: 165,
    startWeightKg: 80,
  },
});
fit.identifiability; // "identifiable" | "insufficient"
scoreSeries(series, naiveEnergy);
```

Under-reported intake makes `naiveEnergy` report `insufficient` rather than a
precise TDEE. Scale-only methods never claim maintenance. Metrics protocol:
[`docs/phase3-baselines.md`](docs/phase3-baselines.md).

## Layout

```
src/{types,constants,math,simulator,estimator,forecaster,evaluation,baselines,index}.ts
tests/{simulator,estimator,forecaster,evaluation,baselines}/
examples/
docs/
```
