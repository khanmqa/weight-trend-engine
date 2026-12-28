import type { ActivityLevel } from "../constants.js";
import type { IdentifiabilityStatus, Observation, PersonPriors } from "../types.js";

/** Priors a baseline may use. Mifflin snapshot TDEE is a prior, not truth. */
export interface BaselinePriors extends PersonPriors {
  activity?: ActivityLevel;
  goalKg?: number | null;
  rateKgPerWeek?: number | null;
  /** Overrides Mifflin × activity when set. */
  snapshotTdeeKcal?: number;
}

export interface BaselineRequest {
  observations: readonly Observation[];
  priors: BaselinePriors;
}

export interface BaselineDayEstimate {
  date: string;
  estimatedScaleKg: number | null;
}

/**
 * One baseline's retrospective / causal fit on a series.
 * `identifiability` refers to maintenance / TDEE, not whether a weight line exists.
 */
export interface BaselineFit {
  name: string;
  estimates: readonly BaselineDayEstimate[];
  deltaKg: number | null;
  rateKgPerDay: number | null;
  rateKgPerWeek: number | null;
  impliedMaintenanceKcal: number | null;
  identifiability: IdentifiabilityStatus;
  reason: string;
}

export interface BaselineTruth {
  dates: readonly string[];
  /** Noiseless true scale (tissue + glycogen + water + GI). */
  scaleKg: readonly number[];
  tissueKg: readonly number[];
  trueMaintenanceKcal: number;
}

export interface BaselineScore {
  name: string;
  nPairedScale: number;
  rmseScaleKg: number | null;
  maeScaleKg: number | null;
  nPairedTissue: number;
  rmseTissueKg: number | null;
  maeTissueKg: number | null;
  predictedDeltaKg: number | null;
  trueScaleDeltaKg: number | null;
  trueTissueDeltaKg: number | null;
  scaleDeltaErrorKg: number | null;
  tissueDeltaErrorKg: number | null;
  impliedMaintenanceKcal: number | null;
  trueMaintenanceKcal: number;
  maintenanceAbsErrorKcal: number | null;
  identifiability: IdentifiabilityStatus;
  reason: string;
}

export type BaselinePredictor = (request: BaselineRequest) => BaselineFit;
