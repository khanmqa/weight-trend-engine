# Seed namespaces (no leakage)

All stochasticity is seeded. Same namespaced seed ⇒ same series.

## Namespaces

Mix a small local integer with `namespacedSeed(namespace, localSeed)`.
Namespaces occupy disjoint high 16-bit tags (`SEED_NAMESPACE_TAG`).

| Namespace | Use |
| --- | --- |
| `development` | Interactive examples, debugging, docs |
| `parameterSelection` | Reserved \(Q\)/\(R\) grid. Phase 4 did **not** run a grid; Q/R are a priori. **Not** for claiming the estimator works |
| `validation` | Sanity checks while implementing a filter |
| `heldOutEvaluation` | Metrics that decide “it works”. Disjoint from the three above |

A seed from `parameterSelection` must never be reused as `heldOutEvaluation`.
`seedNamespaceOf(seed)` recovers the namespace (or `null` for raw untagged seeds).

## RNG streams inside one series

Given a (namespaced) series seed, `deriveStreamSeed` splits:

| Stream | Use |
| --- | --- |
| 0 | Process (TEE walk, TEE i.i.d., water shocks) |
| 1 | Observations (scale noise, missingness, under-report) |
| 2 | Population variation |
| 1000+i | Individual `i` in a population |

Observation knobs cannot rewrite ground truth.

## Scenario split

| Set | Presets |
| --- | --- |
| Tuning | `consistentTracking` only (`TUNING_SCENARIOS`) |
| Hold-out | `underReporting`, `irregularWeighIns`, `highWaterFluctuation`, `adaptation`, `combinedError` (`HOLD_OUT_SCENARIOS`) |

Tuning on a hold-out voids that scenario until it is replaced. Phase 3
baseline metrics, Phase 4 estimator metrics, and Phase 5 forecast metrics
use `development`, `validation`, and `heldOutEvaluation` only — **never**
`parameterSelection`. Phase 5 coverage tables use local seeds **1–21** on
those three namespaces. See [phase3-baselines.md](phase3-baselines.md),
[phase4-estimator.md](phase4-estimator.md), and
[phase5-forecaster.md](phase5-forecaster.md).
