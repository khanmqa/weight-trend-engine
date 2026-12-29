export { diagnoseLoggedIntakeIdentifiability } from "./identifiability-fixtures.js";
export type {
  IdentifiabilityStatus,
  MaintenanceIdentifiabilityReport,
} from "./identifiability-fixtures.js";
export { coverageByLevel, dateIntervalCoverage, intervalCoverage, mae, rmse } from "./metrics.js";
export type { CoverageByLevel, EqualTailedBands } from "./metrics.js";

/**
 * Score predictions against simulated truth or held-out weigh-ins.
 * Leaderboard (RMSE + coverage + hitting-time together) is not this phase.
 * Must not implement filter math.
 */
export function evaluate(_predictions: unknown, _truth: unknown): never {
  throw new Error("evaluation.evaluate: not implemented (Phase 6)");
}
