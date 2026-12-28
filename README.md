# weight-trend-engine

Standalone TypeScript library for **weight-trend estimation and forecasting**.
It does not depend on NutriTrack, Expo, React, Supabase, Vercel, HTTP, env
vars, databases, or AI SDKs. Public API is plain objects in, plain objects out.
Entirely offline and deterministic given inputs + seed.

**Phase 3 (this release):** baseline predictors on the observation interface,
scored against the Phase 2 simulator on development / validation / held-out
seeds. Kalman / EKF is **not** implemented.

| Module | Status |
| --- | --- |
| `simulator` | Implemented (Phase 2) |
| `baselines` | Implemented (Phase 3): 7700 kcal/kg, 7-day MA, OLS, first–last, linear path |
| `estimator` | Stub (Kalman / EKF not started) |
| `forecaster` | Stub |
| `evaluation` | RMSE/MAE + identifiability fixtures; `evaluate()` leaderboard still stub |

Docs: [`docs/assumptions.md`](docs/assumptions.md), [`docs/synthetic-spec.md`](docs/synthetic-spec.md), [`docs/seeds.md`](docs/seeds.md), [`docs/baselines-vs-engine.md`](docs/baselines-vs-engine.md), [`docs/identifiability.md`](docs/identifiability.md), [`docs/phase3-baselines.md`](docs/phase3-baselines.md).

## Install and test

Requires Node 20+. No production dependencies.

```bash
npm install
npm test
npm run typecheck
npx tsx examples/baseline-benchmark.ts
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
