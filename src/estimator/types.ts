import type { IdentifiabilityStatus, IntakeQuality, Observation, PersonPriors, Sex } from "../types.js";

/** EKF state indices. Documented in docs/phase4-estimator.md. */
export const STATE_DIM = 6;

export const IX = {
  /** Fat mass, kg. */
  fm: 0,
  /** Fat-free (lean) tissue, kg. */
  ffm: 1,
  /** Glycogen, kg (observation weight 1 + bound water). */
  g: 2,
  /** Lumped extracellular water + GI contents, kg. */
  e: 3,
  /** Expenditure offset b, kcal/day (random walk). */
  b: 4,
  /** Slow scale bias, kg. */
  bias: 5,
} as const;

export type StateIndex = (typeof IX)[keyof typeof IX];

/** Mean of the 6-vector, same order as `IX`. */
export type StateVector = readonly [
  fm: number,
  ffm: number,
  g: number,
  e: number,
  b: number,
  bias: number,
];

export interface EstimatorState {
  fatMassKg: number;
  leanMassKg: number;
  glycogenKg: number;
  /**
   * Non-tissue, non-glycogen mass: extracellular water plus GI contents.
   * Lumped so the filter stays 6-dimensional (plan freeze).
   */
  extraWaterKg: number;
  expenditureOffsetKcal: number;
  scaleBiasKg: number;
}

export interface ProcessControl {
  intakeKcal: number | null;
  intakeQuality: IntakeQuality;
  carbGrams: number | null;
  sodiumMg: number | null;
  tdeePriorKcal: number;
  activityFactor: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
}

export interface EstimateConfig {
  /** RTS smoother on the completed window. Default true (retrospective trend). */
  smooth?: boolean;
  /** Scale measurement SD, kg. Default `EKF_NOISE.rScaleKg`. */
  measurementSdKg?: number;
}

export interface EstimatorDay {
  date: string;
  state: EstimatorState;
  /** Posterior covariance, row-major 6×6. */
  covariance: readonly number[];
  /** FM + FFM. Goal-relevant tissue, not scale. */
  tissueKg: number;
  /** Predicted noiseless scale: tissue + 4·G + E + bias. */
  scaleKg: number;
  /** BMR(tissue)×A + b. Point value; may be unidentifiable. */
  tdeeKcal: number;
  tissueKgSd: number;
  scaleKgSd: number;
  tdeeKcalSd: number;
  /** True when that morning's `scaleKg` was used in the update. */
  updated: boolean;
}

export interface IdentifiabilityFlags {
  underReportedIntake: boolean;
  sparseWeighIns: boolean;
  illConditioned: boolean;
  missingIntake: boolean;
}

export interface IdentifiabilityReport {
  status: IdentifiabilityStatus;
  maintenanceIdentifiable: boolean;
  tissueTrendIdentifiable: boolean;
  flags: IdentifiabilityFlags;
  reason: string;
  nWeighIns: number;
  nLoggedDays: number;
  spanDays: number;
  maxGapDays: number;
  tdeePriorKcal: number;
  impliedTdeeKcal: number | null;
  tdeeDisagreementKcal: number | null;
  posteriorTdeeSdKcal: number;
}

export interface EstimatorResult {
  days: readonly EstimatorDay[];
  identifiability: IdentifiabilityReport;
  /**
   * Posterior-mean TDEE at the last day, only when maintenance is identifiable.
   * Null on under-report, sparse weigh-ins, or ill-conditioned covariance.
   */
  impliedMaintenanceKcal: number | null;
  /** Last-day posterior mean TDEE even when unidentifiable (for intervals). */
  posteriorTdeeKcal: number;
  posteriorTdeeSdKcal: number;
  tissueDeltaKg: number | null;
  scaleDeltaKg: number | null;
}

export interface EstimateRequest {
  observations: readonly Observation[];
  priors: PersonPriors;
  config?: EstimateConfig;
}
