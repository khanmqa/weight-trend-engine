# Baselines vs new engine

Two stacks share this repo and must not be confused.

| | Baselines (`src/baselines/`) | Simulator (`src/simulator/`) |
| --- | --- | --- |
| Role | Re-express **NutriTrack** math to beat or fail later | Generative **physics** with known truth |
| Energy of mass | **7,700 kcal/kg** (`KCAL_PER_KG_NAIVE`) | **9,400 fat / 1,800 lean** |
| Weight path | Linear `start ± rate × week`, 104-week cap | Hall/Forbes partition + glycogen/water/GI |
| TDEE | Snapshot Mifflin × activity | Mass-scaled true maintenance + adaptation + offset |
| Trend | First–last, 7-day MA, OLS (Phase 3 predictors) | Not a trend estimator |
| Phase 2 | Formula copies + predictor stubs | Implemented |
| Phase 3 | Full predictors on the observation interface | Unchanged |

Using 7,700 as simulator density would make evaluation tautological: the naive
baseline would match “truth” by construction.

Mifflin–St Jeor and activity factors are **priors** (and baseline TDEE), not
ground-truth expenditure.

Phase 3 metrics (held-out RMSE, under-report → `insufficient`):
[phase3-baselines.md](phase3-baselines.md). Kalman/EKF is not implemented.
