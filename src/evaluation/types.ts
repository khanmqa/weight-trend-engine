import type { SeedNamespace } from "../constants.js";
import type { IdentifiabilityStatus } from "../types.js";
import type { CoverageByLevel, DateCoverageReport } from "./metrics.js";
import type { EvaluationMetricNamespace, EvaluationMetricScenarioName } from "./protocol.js";

export interface EvaluateRequest {
  /**
   * Seed namespace. Default `heldOutEvaluation`.
   * `parameterSelection` is rejected at runtime.
   */
  namespace?: SeedNamespace;
  scenarios?: readonly EvaluationMetricScenarioName[];
  localSeeds?: readonly number[];
  prefixDays?: number;
  horizonDays?: number;
}

export interface PointErrorScore {
  tissueRmseKg: number | null;
  scaleRmseKg: number | null;
  tissueBiasKg: number | null;
  scaleBiasKg: number | null;
  nTissuePairs: number;
  nScalePairs: number;
}

export interface IdentifiabilityScore {
  identifiableCount: number;
  insufficientCount: number;
  n: number;
}

export interface EnginePrefixScore extends PointErrorScore {
  /** Absolute TDEE error of *claimed* maintenance vs true. Nulls (insufficient) excluded. */
  tdeeAbsErrorKcal: number | null;
  nTdee: number;
  tissueCoverage: CoverageByLevel;
}

export interface EngineForecastScore extends PointErrorScore {
  hitAbsErrorDays: number | null;
  nHit: number;
  tissueCoverage: CoverageByLevel;
  /** Goal-date coverage — not interchangeable with daily tissue coverage. */
  dateCoverage: DateCoverageReport;
  dateCoverageOccupancy: DateCoverageReport;
}

export interface EngineScenarioScore {
  prefix: EnginePrefixScore;
  forecast: EngineForecastScore;
  identifiability: IdentifiabilityScore;
}

/**
 * Phase 3 baselines emit `estimatedScaleKg` only. Tissue RMSE/bias are
 * populated only when `hasTissueEstimate` is true — never by pairing a
 * scale trajectory with tissue truth. Goal-date error is populated only
 * when `predictsGoalDate` is true (linear path, first–last, naive 7700).
 * OLS and 7-day MA do not predict a date.
 */
export interface BaselineScenarioScore {
  name: string;
  scaleRmseKg: number | null;
  scaleBiasKg: number | null;
  nScalePairs: number;
  /** Null unless this baseline has a defensible FM+FFM estimate. */
  tissueRmseKg: number | null;
  tissueBiasKg: number | null;
  nTissuePairs: number;
  hasTissueEstimate: boolean;
  predictsGoalDate: boolean;
  /** Claimed maintenance vs true. Null when insufficient, even if implied TDEE is non-null. */
  tdeeAbsErrorKcal: number | null;
  nTdee: number;
  hitAbsErrorDays: number | null;
  nHit: number;
  identifiability: IdentifiabilityScore;
  identifiabilityStatus: IdentifiabilityStatus | null;
}

export interface ScenarioEvaluation {
  scenario: EvaluationMetricScenarioName;
  nSeeds: number;
  engine: EngineScenarioScore;
  baselines: {
    naiveEnergy: BaselineScenarioScore;
    movingAverage: BaselineScenarioScore;
    linearRegression: BaselineScenarioScore;
    firstLast: BaselineScenarioScore;
    linearPath: BaselineScenarioScore;
  };
}

export interface EvaluationProtocol {
  phase: 6;
  namespace: EvaluationMetricNamespace;
  scenarios: readonly EvaluationMetricScenarioName[];
  localSeeds: readonly number[];
  nSeeds: number;
  prefixDays: number;
  horizonDays: number;
  excluded: readonly ["parameterSelection"];
  hittingQuantity: "tissue";
  sameOrigin: true;
  trueCrossing: "tissue";
  dateTruncation: "censored";
  /** Baseline tissue RMSE is omitted unless the predictor estimates tissue. */
  baselineTissue: "onlyWhenEstimated";
  assumptions: readonly string[];
}

export interface EvaluationReport {
  protocol: EvaluationProtocol;
  scenarios: Record<EvaluationMetricScenarioName, ScenarioEvaluation>;
}
