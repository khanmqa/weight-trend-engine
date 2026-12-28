export { describeScenario } from "./scenarios.js";

/**
 * Propagate an estimator posterior under a planned intake/activity scenario.
 * Phase 5 — must not mutate a filter or call the simulator except via injected samples.
 */
export function forecast(_posterior: unknown, _scenario: unknown): never {
  throw new Error("forecaster.forecast: not implemented (Phase 5)");
}
