# weight-trend-engine

Standalone TypeScript library for **weight-trend estimation and forecasting**.
It does not depend on NutriTrack, Expo, React, Supabase, Vercel, HTTP, env
vars, or AI SDKs. Public API is plain objects in, plain objects out.

**Phase 2 (this release):** configurable synthetic population simulator, frozen
observation schema, and stubs for later modules.

| Module | Status |
| --- | --- |
| `simulator` | Implemented |
| `estimator` | Stub (Phase 3) |
| `forecaster` | Stub (Phase 4) |
| `evaluation` | Stub (Phase 5) |
| `baselines` | Stub (Phase 6) |

Schema and generative model: [`docs/synthetic-spec.md`](docs/synthetic-spec.md).

## Install and test

Requires Node 20+. No production dependencies.

```bash
npm install
npm test
npm run typecheck
```

Tests use Node’s built-in runner via `tsx --test test/*.test.ts`.

## Simulator

```ts
import { simulatePerson, simulatePopulation } from "@nutritrack/weight-engine";

const series = simulatePerson({
  seed: 1,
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

Presets: `consistentTracking`, `underReporting`, `irregularWeighIns`,
`highWaterFluctuation`, `adaptation`, `combinedError`.

Seeds are reproducible. Observation noise uses a separate RNG stream from the
process, so turning scale noise on does not rewrite ground truth.

Empty intake logs are `intakeKcal: null` with `intakeQuality: "empty"` — never
`0`. Tissue energy density is 9,400 kcal/kg fat and 1,800 kcal/kg lean, not
the app’s 7,700 kcal/kg baseline.

## Layout

```
src/
  types.ts constants.ts math.ts dates.ts index.ts
  simulator/   energy, compartments, noise, presets, rng
  estimator/   stubs
  forecaster/  stubs
  evaluation/  stubs
  baselines/   stubs
test/
docs/synthetic-spec.md
```
