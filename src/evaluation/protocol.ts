/**
 * Frozen Phase 6 metric protocol.
 * Development / validation / held-out only — never parameterSelection.
 * Person, scenarios, and prefix/horizon match Phases 3–5 so comparisons share origin and truth.
 */
import { namespacedSeed, type SeedNamespace } from "../constants.js";
import type { SimulateConfig } from "../types.js";

export const EVALUATION_METRIC_NAMESPACES = [
  "development",
  "validation",
  "heldOutEvaluation",
] as const satisfies readonly SeedNamespace[];

export type EvaluationMetricNamespace = (typeof EVALUATION_METRIC_NAMESPACES)[number];

/** Held-out / validation local seeds. Same 1–21 set as Phase 5 coverage tables. */
export const EVALUATION_METRIC_LOCAL_SEEDS: readonly number[] = Array.from(
  { length: 21 },
  (_, i) => i + 1,
);

/** Prefix the EKF is allowed to see. Forecast scores the suffix after this. */
export const EVALUATION_PREFIX_DAYS = 56;

/** Future mornings scored against simulator truth. */
export const EVALUATION_HORIZON_DAYS = 112;

export const EVALUATION_METRIC_SCENARIOS = {
  normalLogging: { preset: "consistentTracking" },
  systematicUnderReporting: { preset: "underReporting" },
  missedWeighIns: { preset: "irregularWeighIns" },
  noisyScale: { preset: "consistentTracking", knobs: { scaleNoiseSd: 0.4 } },
} as const;

export type EvaluationMetricScenarioName = keyof typeof EVALUATION_METRIC_SCENARIOS;

/** Shared person so observation-knob scenarios share process truth at a given seed. */
export const EVALUATION_PERSON = {
  sex: "female" as const,
  ageYears: 35,
  heightCm: 165,
  startWeightKg: 80,
  startDate: "2024-01-01",
  trueMaintenanceKcal: 2200,
  dailyIntakeKcal: 1700,
  goalKg: 72,
  goalRateKgPerWeek: 0.5,
};

export function assertNotParameterSelection(namespace: SeedNamespace): void {
  if (namespace === "parameterSelection") {
    throw new Error(
      "parameterSelection seeds must not be used for evaluation metrics (leakage control)",
    );
  }
}

export function evaluationConfig(
  namespace: EvaluationMetricNamespace,
  localSeed: number,
  scenarioName: EvaluationMetricScenarioName,
  days: number,
): SimulateConfig {
  assertNotParameterSelection(namespace);
  const scenario = EVALUATION_METRIC_SCENARIOS[scenarioName];
  const config: SimulateConfig = {
    ...EVALUATION_PERSON,
    seed: namespacedSeed(namespace, localSeed),
    days,
    preset: scenario.preset,
  };
  if ("knobs" in scenario) {
    config.knobs = { ...scenario.knobs };
  }
  return config;
}
