# Baselines vs new engine

Three stacks share this repo and must not be confused.

| | Baselines (`src/baselines/`) | Simulator (`src/simulator/`) | Estimator (`src/estimator/`) |
| --- | --- | --- | --- |
| Role | Re-express **NutriTrack** math to beat or fail later | Generative **physics** with known truth | EKF over tissue vs scale |
| Energy of mass | **7,700 kcal/kg** (`KCAL_PER_KG_NAIVE`) | **9,400 fat / 1,800 lean** | Same Hall densities as the simulator, not 7700 |
| Weight path | Linear `start ± rate × week`, 104-week cap | Hall/Forbes partition + glycogen/water/GI | Tissue (FM+FFM) vs scale ( + 4G + E + bias ) |
| TDEE | Snapshot Mifflin × activity | Mass-scaled true maintenance + adaptation + offset | Mifflin×A **prior** + learned offset \(b\); null when unidentifiable |
| Trend | First–last, 7-day MA, OLS (Phase 3 predictors) | Not a trend estimator | Filtered/smoothed tissue with covariance |
| Phase 2 | Formula copies + predictor stubs | Implemented | Stub |
| Phase 3 | Full predictors on the observation interface | Unchanged | Stub |
| Phase 4 | Unchanged (comparison target) | Unchanged | Implemented |

Using 7,700 as simulator density would make evaluation tautological: the naive
baseline would match “truth” by construction.

Mifflin–St Jeor and activity factors are **priors** (and baseline TDEE), not
ground-truth expenditure.

Phase 3 metrics (held-out RMSE, under-report → `insufficient`):
[phase3-baselines.md](phase3-baselines.md).

Phase 4 EKF (tissue RMSE, identifiability flags):
[phase4-estimator.md](phase4-estimator.md). The estimator does not import
baselines or the simulator.

Phase 5 forecast vs linear-path / first–last uses the **same forecast
origin** and the **same true tissue crossing**. Linear path remaining days
are planner math from start weight; first–last uses scale slope. See
[phase5-forecaster.md](phase5-forecaster.md).

Phase 6 `evaluate()` scores EKF + forecast against these baselines on the
same origin and the same true tissue crossing, with truncated date intervals
censored. Baseline scale RMSE is vs true scale. Phase 6 does **not** score
a baseline scale trajectory as tissue. Linear path, first–last, and naive
7700 predict a goal date; OLS and 7-day MA do not. See
[phase6-evaluation.md](phase6-evaluation.md).
