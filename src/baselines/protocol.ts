/**
 * Frozen Phase 3 metric protocol.
 * Development / validation / held-out only — never parameterSelection.
 */
import { namespacedSeed, type SeedNamespace } from "../constants.js";
import type { ResolvedSimulateConfig, SimulateConfig } from "../types.js";
import type { BaselinePriors, BaselinePredictor } from "./types.js";
import { firstLast } from "./first-last.js";
import { linearPath } from "./linear-path.js";
import { linearRegression } from "./linear-regression.js";
import { movingAverage } from "./moving-average.js";
import { naiveEnergy } from "./naive-energy.js";

export const BASELINE_METRIC_NAMESPACES = [
  "development",
  "validation",
  "heldOutEvaluation",
] as const satisfies readonly SeedNamespace[];

export type BaselineMetricNamespace = (typeof BASELINE_METRIC_NAMESPACES)[number];

export const BASELINE_METRIC_LOCAL_SEEDS = [1, 2, 3, 4, 5] as const;

export const BASELINE_METRIC_DAYS = 56;

export const BASELINE_METRIC_SCENARIOS = {
  normalLogging: { preset: "consistentTracking" },
  systematicUnderReporting: { preset: "underReporting" },
  missedWeighIns: { preset: "irregularWeighIns" },
  noisyScale: { preset: "consistentTracking", knobs: { scaleNoiseSd: 0.4 } },
} as const;

export type BaselineMetricScenarioName = keyof typeof BASELINE_METRIC_SCENARIOS;

/** Shared person so observation-knob scenarios share process truth at a given seed. */
export const BASELINE_EVAL_PERSON = {
  sex: "female" as const,
  ageYears: 35,
  heightCm: 165,
  startWeightKg: 80,
  startDate: "2024-01-01",
  trueMaintenanceKcal: 2200,
  dailyIntakeKcal: 1700,
  goalKg: 72,
  goalRateKgPerWeek: 0.5,
  days: BASELINE_METRIC_DAYS,
};

export const BASELINE_PREDICTORS: Record<string, BaselinePredictor> = {
  naiveEnergy,
  movingAverage,
  linearRegression,
  firstLast,
  linearPath,
};

export function assertNotParameterSelection(namespace: SeedNamespace): void {
  if (namespace === "parameterSelection") {
    throw new Error(
      "parameterSelection seeds must not be used for baseline metrics (leakage control)",
    );
  }
}

export function baselineEvalConfig(
  namespace: BaselineMetricNamespace,
  localSeed: number,
  scenarioName: BaselineMetricScenarioName,
): SimulateConfig {
  assertNotParameterSelection(namespace);
  const scenario = BASELINE_METRIC_SCENARIOS[scenarioName];
  const config: SimulateConfig = {
    ...BASELINE_EVAL_PERSON,
    seed: namespacedSeed(namespace, localSeed),
    preset: scenario.preset,
  };
  if ("knobs" in scenario) {
    config.knobs = { ...scenario.knobs };
  }
  return config;
}

export function priorsFromConfig(config: SimulateConfig): BaselinePriors {
  const priors: BaselinePriors = {
    sex: config.sex,
    ageYears: config.ageYears,
    heightCm: config.heightCm,
    startWeightKg: config.startWeightKg,
  };
  if (config.bodyFatRatio !== undefined) priors.bodyFatRatio = config.bodyFatRatio;
  if (config.activityFactor !== undefined) priors.activityFactor = config.activityFactor;
  if (config.goalKg !== undefined) priors.goalKg = config.goalKg;
  if (config.goalRateKgPerWeek !== undefined) priors.rateKgPerWeek = config.goalRateKgPerWeek;
  return priors;
}

export function priorsFromResolved(resolved: ResolvedSimulateConfig): BaselinePriors {
  const priors: BaselinePriors = {
    sex: resolved.sex,
    ageYears: resolved.ageYears,
    heightCm: resolved.heightCm,
    startWeightKg: resolved.startWeightKg,
    activityFactor: resolved.activityFactor,
    bodyFatRatio: resolved.bodyFatRatio,
    goalKg: resolved.goalKg,
    rateKgPerWeek: resolved.goalRateKgPerWeek,
  };
  return priors;
}
