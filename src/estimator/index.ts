import type { Observation, PersonPriors } from "../types.js";

export { checkIdentifiability } from "./identifiability.js";
export { ekfPredict, ekfUpdate } from "./kalman.js";

/**
 * State-space estimator over tissue vs scale compartments.
 * Phase 3 — this module must not generate synthetic data or score forecasts.
 */
export function estimate(_observations: readonly Observation[], _priors: PersonPriors): never {
  throw new Error("estimator.estimate: not implemented (Phase 3)");
}
