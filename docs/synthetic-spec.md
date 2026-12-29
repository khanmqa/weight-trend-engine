# Synthetic series specification (Phase 2 freeze)

This document freezes the engine-owned observation schema and the generative
model used by the simulator. The engine never imports NutriTrack `Profile`,
`MealEntry`, `WeightEntry`, or `Targets`.

## Observation schema

Each day a baseline or (later) estimator is allowed to see:

| Field | Type | Meaning |
| --- | --- | --- |
| `date` | `YYYY-MM-DD` | Civil date. Arithmetic is UTC, never local `Date` midnight. |
| `scaleKg` | `number \| null` | Morning weigh-in. `null` = missing, not 0. |
| `intakeKcal` | `number \| null` | **Reported** intake. May be under-reported. `null` = missing log. |
| `intakeQuality` | `enough \| partial \| empty \| unknown` | Completeness. `empty` must not be treated as 0 kcal. |
| `carbGrams` | `number \| null` | Optional reported carbohydrate. |
| `sodiumMg` | `number \| null` | Optional reported sodium. |

Ground truth is a **separate** array (`SimulatedSeries.groundTruth`) and is not
an observation field.

## Ground truth (hidden)

Per morning:

`fatMassKg`, `leanMassKg`, `glycogenKg`, `glycogenWaterKg`, `extraWaterKg`,
`giContentsKg`, `tissueMassKg` (= FM + lean), `scaleWeightKg` (noiseless scale),
`trueIntakeKcal`, `trueCarbGrams`, `trueSodiumMg`, `trueBmrKcal`, `trueTeeKcal`,
`trueMaintenanceKcal` (unadapted, mass-scaled), `adaptationKcal`,
`expenditureOffsetKcal`.

Protocol: snapshot the morning state, emit the observation, **then** apply that
day's intake vs TEE. The last day's food does not produce a following morning
in the returned series.

## Energy balance

\(\Delta E_t = I_t - \mathrm{TEE}_t\).

\(\mathrm{TEE}_t = M_0 \cdot \mathrm{BMR}(\mathrm{FM}_t+\mathrm{FFM}_t)/\mathrm{BMR}_0 + T^{\mathrm{adapt}}_t + b_t + \varepsilon^{\mathrm{TEE}}_t\)

- BMR: Mifflin–St Jeor on **tissue** mass (FM+lean), same coefficients as NutriTrack.
- \(M_0\): `trueMaintenanceKcal` at day 0 (knob, or BMR₀ × activity factor).
- \(b_t\): random-walk expenditure offset (`teeWalkSd`).
- \(\varepsilon^{\mathrm{TEE}}\): i.i.d. (`teeIidSd`).
- Adaptation: first-order pull \(T \leftarrow T + \lambda( -s \cdot \max(0, \mathrm{TEE}_{\mathrm{unadapted}} - I) - T )\).

Glycogen change is taken out of \(\Delta E\) at 4,000 kcal/kg before the rest is
partitioned to fat vs lean.

## Tissue vs scale

Densities: **9,400 kcal/kg fat**, **1,800 kcal/kg lean**. The app's 7,700 kcal/kg
is `KCAL_PER_KG_NAIVE` and is **not** the process density.

Forbes lean fraction of a tissue change: \(p = 10.4 / (10.4 + \mathrm{FM})\).

Noiseless scale:

\[
W^{\mathrm{scale}} = \mathrm{FM} + \mathrm{FFM} + G + 3G + E + \mathrm{GI}
\]

(3 kg water per kg glycogen). Observed scale adds bias + i.i.d. noise, or is
missing.

`bodyFatRatio` is FM / tissue, not FM / scale. Defaults: female 0.32, male 0.22.

## Independent knobs

`teeWalkSd`, `teeIidSd`, `scaleNoiseSd`, `scaleBiasKg`, `waterNoiseSd`,
`waterTau`, `glycogenTau`, `giTau`, `adaptationStrength`, `adaptationRate`,
`missingWeighInProb`, `missingIntakeProb`, `partialIntakeProb`,
`underreportFraction`, `underreportNoiseSd`.

Plus person/plan knobs: starting weight, true maintenance, daily intake (or
goal rate), carbs, sodium, goal kg.

Observation knobs use a **separate RNG stream** from process knobs. Changing
scale noise, missingness, or under-reporting does not change ground truth for
a fixed seed.

## Seeds

Callers should pass `namespacedSeed(namespace, localSeed)` so development,
parameter selection, validation, and held-out evaluation cannot share series.
Details: [seeds.md](seeds.md).

Inside one series, `mulberry32` with `deriveStreamSeed(seed, stream)`:

| Stream | Use |
| --- | --- |
| 0 | Process (TEE walk, TEE i.i.d., water shocks) |
| 1 | Observations |
| 2 | Population variation |
| 1000+i | Individual `i` in a population |

Same seed ⇒ identical series. Process draws always happen, even at SD = 0.

## Scenario presets

| Name | Intent |
| --- | --- |
| `consistentTracking` | All error knobs off |
| `underReporting` | 20% systematic intake under-report + noise |
| `irregularWeighIns` | 40% missing weigh-ins |
| `highWaterFluctuation` | Large ECW shocks |
| `adaptation` | Metabolic adaptation on; other error off |
| `combinedError` | TEE, scale, water, missingness, under-report, adaptation |

Explicit `knobs` override the preset.

## Population

`simulatePopulation` draws `count` people from `base` with optional Gaussian
variation on start weight, maintenance, intake, and body-fat ratio.

## Out of scope (this package)

Supabase, Expo, Vercel, HTTP, env vars, AI SDKs, databases, and NutriTrack UI
modules. Estimator and forecaster are stubs. RMSE/MAE exist for baselines;
`evaluate()` coverage/hitting-time remain stubs. Baseline **predictors** are
implemented (Phase 3). See [phase3-baselines.md](phase3-baselines.md).
