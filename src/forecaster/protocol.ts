import { MAX_PATH_WEEKS, type SeedNamespace } from "../constants.js";

/** Same metric namespaces as Phases 3–4. Never `parameterSelection`. */
export const FORECAST_METRIC_NAMESPACES = [
  "development",
  "validation",
  "heldOutEvaluation",
] as const satisfies readonly SeedNamespace[];

export type ForecastMetricNamespace = (typeof FORECAST_METRIC_NAMESPACES)[number];

/** Held-out / validation local seeds for coverage tables. Never `parameterSelection`. */
export const FORECAST_METRIC_LOCAL_SEEDS: readonly number[] = Array.from(
  { length: 21 },
  (_, i) => i + 1,
);

/** Prefix the EKF is allowed to see. Forecast is the suffix after this. */
export const FORECAST_PREFIX_DAYS = 56;

/** Future mornings to emit. 16 weeks covers 80→72 kg at 0.5 kg/week from day 0, plus slack. */
export const FORECAST_HORIZON_DAYS = 112;

/** Open-loop stress: twice the protocol horizon. */
export const FORECAST_STRESS_HORIZON_DAYS = 224;

/** Open-loop stress: ~one year of future mornings. */
export const FORECAST_LONG_HORIZON_DAYS = 364;

/** 104-week cap, reported as truncation rather than a silent clip. */
export const FORECAST_MAX_DAYS = MAX_PATH_WEEKS * 7;

export const FORECAST_METRIC_SCENARIOS = {
  normalLogging: { preset: "consistentTracking" },
  systematicUnderReporting: { preset: "underReporting" },
  missedWeighIns: { preset: "irregularWeighIns" },
  noisyScale: { preset: "consistentTracking", knobs: { scaleNoiseSd: 0.4 } },
} as const;

export type ForecastMetricScenarioName = keyof typeof FORECAST_METRIC_SCENARIOS;

export function assertNotParameterSelection(namespace: SeedNamespace): void {
  if (namespace === "parameterSelection") {
    throw new Error(
      "parameterSelection seeds must not be used for forecast metrics (leakage control)",
    );
  }
}
