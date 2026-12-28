export { diagnoseLoggedIntakeIdentifiability } from "./identifiability-fixtures.js";
export type {
  IdentifiabilityStatus,
  MaintenanceIdentifiabilityReport,
} from "./identifiability-fixtures.js";
export { intervalCoverage, mae, rmse } from "./metrics.js";

/**
 * Score predictions against simulated truth or held-out weigh-ins.
 * Phase 5 — must not implement filter math.
 */
export function evaluate(_predictions: unknown, _truth: unknown): never {
  throw new Error("evaluation.evaluate: not implemented (Phase 5)");
}
