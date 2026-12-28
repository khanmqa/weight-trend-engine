# weight-trend-engine

Standalone TypeScript library for **weight-trend estimation and forecasting**.
It does not depend on NutriTrack, Expo, React, Supabase, Vercel, HTTP, env
vars, databases, or AI SDKs. Public API is plain objects in, plain objects out.
Entirely offline and deterministic given inputs + seed.

**Phase 2 (this release):** configurable synthetic population simulator, frozen
observation schema, seed namespaces, identifiability fixtures, NutriTrack
formula copies in baselines, stubs for estimator / forecaster / predictors.

| Module | Status |
| --- | --- |
| `simulator` | Implemented |
| `estimator` | Stub (Phase 3) |
| `forecaster` | Stub (Phase 4) |
| `evaluation` | Fixtures for identifiability; metrics stub (Phase 5) |
| `baselines` | NutriTrack formula copies; predictors stub (Phase 6) |

Docs: [`docs/assumptions.md`](docs/assumptions.md), [`docs/synthetic-spec.md`](docs/synthetic-spec.md), [`docs/seeds.md`](docs/seeds.md), [`docs/baselines-vs-engine.md`](docs/baselines-vs-engine.md), [`docs/identifiability.md`](docs/identifiability.md).

## Install and test

Requires Node 20+. No production dependencies.

```bash
npm install
npm test
npm run typecheck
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
series.observations;  // what an estimator may see (nulls for missing data)
```

Independent knobs (also via `preset`): starting weight, true maintenance, daily
intake, goals, TEE variation, daily scale noise, water/glycogen, missing
weigh-ins, under-reported intake, metabolic adaptation.

Presets: `consistentTracking` (tuning), hold-outs `underReporting`,
`irregularWeighIns`, `highWaterFluctuation`, `adaptation`, `combinedError`.

Tissue energy density is 9,400 kcal/kg fat and 1,800 kcal/kg lean, **not** the
app’s 7,700 kcal/kg baseline. Empty intake is `null`, never `0`.

## Layout

```
src/{types,constants,math,simulator,estimator,forecaster,evaluation,baselines,index}.ts
tests/{simulator,estimator,forecaster,evaluation,baselines}/
examples/
docs/
```
